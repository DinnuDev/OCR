"""
Observability middleware for FastAPI.

Provides:
  - Structured request/response logging
  - Request ID tracking
  - Duration measurement
  - Error tracking
  - Prometheus metrics
"""

import time
import uuid
from typing import Callable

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
        
        try:
            response = await call_next(request)
            duration_ms = (time.time() - start_time) * 1000
            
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
