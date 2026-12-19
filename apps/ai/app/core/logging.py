import json
import logging
import re
from contextvars import ContextVar
from datetime import UTC, datetime
from typing import Any

correlation_id_var: ContextVar[str | None] = ContextVar("correlation_id", default=None)

_API_KEY_PATTERN = re.compile(r"(?:AIza[0-9A-Za-z\-_]{20,}|AQ\.[0-9A-Za-z\-._]{20,})")
_BEARER_PATTERN = re.compile(r"(Bearer\s+)[A-Za-z0-9\-._~+/]+=*", re.IGNORECASE)


def redact_sensitive_text(text: str, extra_secrets: list[str] | None = None) -> str:
    redacted = _API_KEY_PATTERN.sub("[REDACTED_API_KEY]", text)
    redacted = _BEARER_PATTERN.sub(r"\1[REDACTED]", redacted)
    for secret in extra_secrets or []:
        if secret and len(secret) >= 6:
            redacted = redacted.replace(secret, "[REDACTED]")
    return redacted


class SecretRedactionFilter(logging.Filter):
    """Redacts credentials, tokens, and API key patterns from structured log records."""

    def __init__(self, extra_secrets: list[str] | None = None) -> None:
        super().__init__()
        self._extra_secrets = extra_secrets or []

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.msg, str):
            record.msg = redact_sensitive_text(record.msg, self._extra_secrets)
        if record.args:
            if isinstance(record.args, tuple):
                record.args = tuple(
                    redact_sensitive_text(arg, self._extra_secrets)
                    if isinstance(arg, str)
                    else arg
                    for arg in record.args
                )
            elif isinstance(record.args, dict):
                record.args = {
                    k: (
                        redact_sensitive_text(v, self._extra_secrets)
                        if isinstance(v, str)
                        else v
                    )
                    for k, v in record.args.items()
                }
        return True


class JsonLogFormatter(logging.Formatter):
    """Single-line JSON formatter with correlation IDs and operational metadata."""

    RESERVED_KEYS = {
        "name",
        "msg",
        "args",
        "levelname",
        "levelno",
        "pathname",
        "filename",
        "module",
        "exc_info",
        "exc_text",
        "stack_info",
        "lineno",
        "funcName",
        "created",
        "msecs",
        "relativeCreated",
        "thread",
        "threadName",
        "processName",
        "process",
        "message",
        "asctime",
    }

    SENSITIVE_FIELDS = {
        "api_key",
        "apikey",
        "authorization",
        "token",
        "x-internal-service-token",
        "secret",
        "password",
        "prompt",
        "response_text",
    }

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "timestamp": datetime.now(UTC).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }

        request_id = correlation_id_var.get()
        if request_id:
            payload["requestId"] = request_id

        for key, value in record.__dict__.items():
            if key in self.RESERVED_KEYS or key.startswith("_"):
                continue
            if key.lower() in self.SENSITIVE_FIELDS:
                payload[key] = "[REDACTED]"
            else:
                payload[key] = value

        if record.exc_info:
            exc_type = record.exc_info[0]
            payload["exceptionType"] = exc_type.__name__ if exc_type else "Error"

        return json.dumps(payload, default=str)


def configure_logging(level: str = "INFO", extra_secrets: list[str] | None = None) -> None:
    root_logger = logging.getLogger()
    root_logger.setLevel(getattr(logging, level.upper(), logging.INFO))

    handler = logging.StreamHandler()
    handler.setFormatter(JsonLogFormatter())
    handler.addFilter(SecretRedactionFilter(extra_secrets))

    root_logger.handlers.clear()
    root_logger.addHandler(handler)
