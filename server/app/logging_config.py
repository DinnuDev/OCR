"""
Structured logging configuration using structlog.

Provides JSON-formatted logs with context (request_id, user_id, duration_ms, etc.)
for easy aggregation and analysis in ELK/Splunk/Datadog.

Usage:
    import logging
    logger = logging.getLogger(__name__)
    logger.info("action", user_id="user123", duration_ms=450, status="success")
"""

import json
import logging
import logging.config
import os
import sys
import uuid
from typing import Any, Dict

try:
    import structlog
    _STRUCTLOG_AVAILABLE = True
except ImportError:
    structlog = None  # type: ignore[assignment]
    _STRUCTLOG_AVAILABLE = False

try:
    from pythonjsonlogger import jsonlogger
    _PYJSONLOGGER_AVAILABLE = True
except ImportError:
    jsonlogger = None  # type: ignore[assignment]
    _PYJSONLOGGER_AVAILABLE = False


def add_request_id(logger: Any, method_name: str, event_dict: Dict[str, Any]) -> Dict[str, Any]:
    """Add request_id to all log events if not present."""
    if "request_id" not in event_dict:
        # Try to get from context (set by middleware)
        try:
            from contextvars import ContextVar
            request_id_var: ContextVar[str] = ContextVar("request_id", default=str(uuid.uuid4()))
            event_dict["request_id"] = request_id_var.get()
        except Exception:
            event_dict["request_id"] = str(uuid.uuid4())
    return event_dict


def setup_logging(level: str = "INFO") -> None:
    """
    Configure structured logging with JSON formatting.

    Supports two modes:
      - Development: Human-readable console output
      - Production: JSON lines for log aggregation
    """
    is_dev = os.environ.get("ENV", "development") == "development"
    log_level = getattr(logging, level.upper(), logging.INFO)

    handler = logging.StreamHandler(sys.stdout)

    if _STRUCTLOG_AVAILABLE and _PYJSONLOGGER_AVAILABLE:
        if is_dev:
            # Development: Pretty-printed to console
            structlog.configure(
                processors=[
                    structlog.stdlib.add_log_level,
                    add_request_id,
                    # PrintLogger can't consume wrap_for_formatter's kwargs
                    # (it raised TypeError on every request); render directly.
                    structlog.dev.ConsoleRenderer(colors=False),
                ],
                context_class=dict,
                logger_factory=structlog.PrintLoggerFactory(),
                cache_logger_on_first_use=False,
            )

            formatter = logging.Formatter(
                fmt="%(asctime)s [%(levelname)s] %(name)s - %(message)s"
            )
        else:
            # Production: JSON lines for aggregation
            structlog.configure(
                processors=[
                    structlog.stdlib.add_log_level,
                    add_request_id,
                    structlog.processors.TimeStamper(fmt="iso"),
                    structlog.stdlib.ProcessorFormatter.wrap_for_formatter,
                ],
                context_class=dict,
                logger_factory=structlog.stdlib.LoggerFactory(),
                cache_logger_on_first_use=True,
            )

            formatter = jsonlogger.JsonFormatter(
                fmt="%(timestamp)s %(level)s %(name)s %(message)s %(request_id)s"
            )
    else:
        # Fallback when optional structured logging dependencies are unavailable.
        formatter = logging.Formatter(
            fmt="%(asctime)s [%(levelname)s] %(name)s - %(message)s"
        )

    handler.setFormatter(formatter)

    # Configure root logger
    root_logger = logging.getLogger()
    root_logger.setLevel(log_level)
    root_logger.handlers = [handler]

    # Suppress verbose debug logs from dependencies
    logging.getLogger("urllib3").setLevel(logging.WARNING)
    logging.getLogger("redis").setLevel(logging.WARNING)
    logging.getLogger("celery").setLevel(logging.WARNING if not is_dev else logging.INFO)


# Context variable for request tracking
try:
    from contextvars import ContextVar
    
    request_id_var: ContextVar[str] = ContextVar("request_id", default="")
    user_id_var: ContextVar[str] = ContextVar("user_id", default="")
    
    def get_request_id() -> str:
        """Get current request ID from context."""
        return request_id_var.get() or str(uuid.uuid4())
    
    def set_request_id(request_id: str) -> None:
        """Set request ID in context."""
        request_id_var.set(request_id)
    
    def get_user_id() -> str:
        """Get current user ID from context."""
        return user_id_var.get()
    
    def set_user_id(user_id: str) -> None:
        """Set user ID in context."""
        user_id_var.set(user_id)

except ImportError:
    # Fallback for older Python versions
    def get_request_id() -> str:
        return str(uuid.uuid4())
    
    def set_request_id(request_id: str) -> None:
        pass
    
    def get_user_id() -> str:
        return ""
    
    def set_user_id(user_id: str) -> None:
        pass


class _StdStructuredLogger:
    """Small adapter so logger calls with keyword fields keep working without structlog."""

    def __init__(self, name: str):
        self._logger = logging.getLogger(name)

    def _emit(self, level: int, event: str, **kwargs: Any) -> None:
        payload = {"event": event, **kwargs}
        self._logger.log(level, json.dumps(payload, default=str))

    def debug(self, event: str, **kwargs: Any) -> None:
        self._emit(logging.DEBUG, event, **kwargs)

    def info(self, event: str, **kwargs: Any) -> None:
        self._emit(logging.INFO, event, **kwargs)

    def warning(self, event: str, **kwargs: Any) -> None:
        self._emit(logging.WARNING, event, **kwargs)

    def error(self, event: str, **kwargs: Any) -> None:
        self._emit(logging.ERROR, event, **kwargs)


def get_logger(name: str) -> Any:
    """Get a configured logger with structlog (or a compatible fallback)."""
    if _STRUCTLOG_AVAILABLE:
        return structlog.get_logger(name)
    return _StdStructuredLogger(name)
