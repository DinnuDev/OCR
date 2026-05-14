"""
Observability middleware for FastAPI.

Provides:
  - Structured request/response logging
  - Request ID tracking
  - Duration measurement
  - Error tracking
  - Prometheus metrics
  - OpenTelemetry distributed tracing
"""

import os
import time
import uuid
from typing import Callable, Optional

from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import Response

from .logging_config import (
    get_logger,
    get_request_id,
    set_request_id,
    get_user_id,
    set_user_id,
)

logger = get_logger(__name__)

# ── OpenTelemetry setup ───────────────────────────────────────────────────────

_tracer: Optional[object] = None  # opentelemetry.trace.Tracer or None


def setup_telemetry() -> None:
    """Initialize the OpenTelemetry tracer provider.

    Call once at application startup (from main.py startup_event).

    Environment variables:
      OTEL_SERVICE_NAME          - reported service name (default: ocr-engine)
      OTEL_EXPORTER_OTLP_ENDPOINT - gRPC OTLP endpoint, e.g. http://jaeger:4317
                                    Leave unset to disable span export (spans
                                    are still created but silently discarded).
      OTEL_DEBUG                 - set to "1" to print spans to stdout instead.
    """
    global _tracer
    try:
        from opentelemetry import trace
        from opentelemetry.sdk.resources import Resource, SERVICE_NAME
        from opentelemetry.sdk.trace import TracerProvider
        from opentelemetry.sdk.trace.export import BatchSpanProcessor

        resource = Resource.create({
            SERVICE_NAME: os.environ.get("OTEL_SERVICE_NAME", "ocr-engine"),
        })
        provider = TracerProvider(resource=resource)

        endpoint = os.environ.get("OTEL_EXPORTER_OTLP_ENDPOINT", "").strip()
        if endpoint:
            from opentelemetry.exporter.otlp.proto.grpc.trace_exporter import OTLPSpanExporter
            exporter = OTLPSpanExporter(endpoint=endpoint, insecure=True)
            provider.add_span_processor(BatchSpanProcessor(exporter))
            print(f"[OTEL] Tracing → OTLP endpoint: {endpoint}")
        elif os.environ.get("OTEL_DEBUG", "").lower() in ("1", "true"):
            from opentelemetry.sdk.trace.export import SimpleSpanProcessor, ConsoleSpanExporter
            provider.add_span_processor(SimpleSpanProcessor(ConsoleSpanExporter()))
            print("[OTEL] Tracing → stdout (OTEL_DEBUG mode)")
        else:
            # No export destination — tracer still creates spans (for propagation)
            # but they are discarded at the BatchSpanProcessor level.
            print("[OTEL] Tracing initialized (no exporter — set OTEL_EXPORTER_OTLP_ENDPOINT to ship spans)")

        trace.set_tracer_provider(provider)
        _tracer = trace.get_tracer("ocr-engine", schema_url="https://opentelemetry.io/schemas/1.11.0")
    except ImportError:
        print("[OTEL] opentelemetry-sdk not installed — tracing disabled")
        _tracer = None
    except Exception as exc:
        print(f"[OTEL] Tracing setup failed, continuing without traces: {exc}")
        _tracer = None


def get_tracer():
    """Return the configured tracer (or None if not initialised)."""
    return _tracer


class ObservabilityMiddleware(BaseHTTPMiddleware):
    """
    Middleware that adds observability to all requests:
      - Generates and tracks request IDs
      - Measures request duration
      - Logs structured request/response data
      - Tracks metrics (optional via Prometheus)
    """

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        # Generate or get request ID
        request_id = request.headers.get("X-Request-Id") or str(uuid.uuid4())
        set_request_id(request_id)
        request.state.request_id = request_id

        # Extract user ID from JWT if available
        try:
            from .auth import verify_token
            
            auth = request.headers.get("Authorization", "")
            if auth.startswith("Bearer "):
                token = auth[len("Bearer "):].strip()
                payload = verify_token(token)
                user_id = payload.get("sub", "unknown")
                set_user_id(user_id)
                request.state.user_id = user_id
            else:
                request.state.user_id = "anonymous"
        except Exception:
            request.state.user_id = "anonymous"

        # Measure request duration
        start_time = time.time()

        # Create OpenTelemetry span if a tracer is configured
        tracer = get_tracer()
        span_ctx = (
            tracer.start_as_current_span(
                f"{request.method} {request.url.path}",
                attributes={
                    "http.method": request.method,
                    "http.url": str(request.url),
                    "http.route": request.url.path,
                    "request_id": request_id,
                },
            )
            if tracer is not None
            else _null_context()
        )

        with span_ctx as span:
            try:
                response = await call_next(request)
                duration_ms = (time.time() - start_time) * 1000

                if span is not None:
                    try:
                        span.set_attribute("http.status_code", response.status_code)
                        span.set_attribute("duration_ms", round(duration_ms, 2))
                        span.set_attribute("user_id", request.state.user_id)
                    except Exception:
                        pass

                # Log request completion
                logger.info(
                    "request_complete",
                    method=request.method,
                    path=request.url.path,
                    status_code=response.status_code,
                    duration_ms=round(duration_ms, 2),
                    request_id=request_id,
                    user_id=request.state.user_id,
                )

                # Add request ID to response headers
                response.headers["X-Request-Id"] = request_id
                return response

            except Exception as exc:
                duration_ms = (time.time() - start_time) * 1000

                if span is not None:
                    try:
                        from opentelemetry.trace import StatusCode
                        span.set_status(StatusCode.ERROR, str(exc))
                        span.record_exception(exc)
                    except Exception:
                        pass

                # Log error
                logger.error(
                    "request_error",
                    method=request.method,
                    path=request.url.path,
                    error=str(exc),
                    duration_ms=round(duration_ms, 2),
                    request_id=request_id,
                    user_id=request.state.user_id,
                )
                raise


class MetricsMiddleware(BaseHTTPMiddleware):
    """
    Middleware that collects Prometheus metrics.
    (Complementary to prometheus-fastapi-instrumentator if more control needed)
    """

    def __init__(self, app, metrics_dict: dict = None):
        super().__init__(app)
        self.metrics = metrics_dict or {}

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        start_time = time.time()
        response = await call_next(request)
        duration = time.time() - start_time
        
        # Track metrics (implementation depends on metrics backend)
        key = f"{request.method}_{request.url.path.split('/')[1] or 'root'}"
        if key not in self.metrics:
            self.metrics[key] = {"count": 0, "total_duration": 0}
        
        self.metrics[key]["count"] += 1
        self.metrics[key]["total_duration"] += duration
        
        return response


# ── Null context manager (used when tracer is None) ───────────────────────────

from contextlib import contextmanager

@contextmanager
def _null_context():
    """A no-op context manager used when OpenTelemetry is not configured."""
    yield None

