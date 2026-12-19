import hmac
import re
import uuid

from fastapi import Depends, Header, Request

from app.core.config import Settings, get_settings
from app.core.exceptions import AIUnauthorizedError
from app.core.logging import correlation_id_var

SAFE_CORRELATION_ID_RE = re.compile(r"^[A-Za-z0-9._-]{1,128}$")


def resolve_correlation_id(
    request_id_header: str | None,
    correlation_id_header: str | None,
) -> str:
    candidate = (correlation_id_header or request_id_header or "").strip()
    if candidate and SAFE_CORRELATION_ID_RE.match(candidate):
        return candidate
    return str(uuid.uuid4())


def constant_time_equals(provided: str, expected: str) -> bool:
    if not provided or not expected:
        return False
    return hmac.compare_digest(provided.encode("utf-8"), expected.encode("utf-8"))


async def verify_internal_service_token(
    request: Request,
    x_internal_service_token: str | None = Header(default=None, alias="X-Internal-Service-Token"),
    settings: Settings = Depends(get_settings),
) -> str:
    expected = settings.ai_internal_service_token.get_secret_value().strip()
    if not expected:
        raise AIUnauthorizedError("Internal service authentication token is not configured.")

    provided = (x_internal_service_token or "").strip()
    if not constant_time_equals(provided, expected):
        raise AIUnauthorizedError("Invalid internal service authentication token.")

    request_id = getattr(request.state, "request_id", None) or correlation_id_var.get() or str(
        uuid.uuid4()
    )
    return request_id
