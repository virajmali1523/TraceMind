import logging
from dataclasses import dataclass, field
from typing import Any

import httpx

from app.core.config import Settings

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class ToolDispatchOutcome:
    ok: bool
    tool: str
    applied_filters: dict[str, Any]
    data: dict[str, Any]
    latency_ms: int
    structured_blocks: list[dict[str, Any]] = field(default_factory=list)
    truncated: bool = False
    error_code: str | None = None
    error_message: str | None = None


class InternalToolClient:
    """Executes allowlisted tools through the NestJS internal tool execution endpoint."""

    def __init__(
        self,
        settings: Settings,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        self._settings = settings
        self._http_client = http_client

    async def execute_tool(
        self,
        *,
        tool_name: str,
        arguments: dict[str, Any],
        request_id: str,
        execution_context_token: str,
    ) -> ToolDispatchOutcome:
        internal_token = self._settings.ai_internal_service_token.get_secret_value().strip()
        headers = {
            "Content-Type": "application/json",
            "X-Internal-Service-Token": internal_token,
            "X-AI-Execution-Context": execution_context_token,
            "X-Request-Id": request_id,
            "X-Correlation-Id": request_id,
        }
        payload = {"tool": tool_name, "arguments": arguments}
        timeout = self._settings.tool_timeout_seconds

        try:
            if self._http_client is not None:
                response = await self._http_client.post(
                    self._settings.api_internal_tool_url,
                    json=payload,
                    headers=headers,
                    timeout=timeout,
                )
            else:
                async with httpx.AsyncClient(timeout=timeout) as client:
                    response = await client.post(
                        self._settings.api_internal_tool_url,
                        json=payload,
                        headers=headers,
                    )
        except httpx.TimeoutException:
            logger.warning(
                "Internal tool execution timed out",
                extra={"requestId": request_id, "tool": tool_name, "errorCode": "AI_TOOL_TIMEOUT"},
            )
            return ToolDispatchOutcome(
                ok=False,
                tool=tool_name,
                applied_filters=arguments,
                data={},
                latency_ms=int(timeout * 1000),
                error_code="AI_TOOL_TIMEOUT",
                error_message=f"Tool '{tool_name}' execution timed out.",
            )
        except httpx.HTTPError:
            logger.warning(
                "Internal tool endpoint unreachable",
                extra={
                    "requestId": request_id,
                    "tool": tool_name,
                    "errorCode": "AI_SERVICE_UNAVAILABLE",
                },
            )
            return ToolDispatchOutcome(
                ok=False,
                tool=tool_name,
                applied_filters=arguments,
                data={},
                latency_ms=0,
                error_code="AI_SERVICE_UNAVAILABLE",
                error_message="Internal analytics tool service is temporarily unreachable.",
            )

        try:
            body = response.json()
        except ValueError:
            return ToolDispatchOutcome(
                ok=False,
                tool=tool_name,
                applied_filters=arguments,
                data={},
                latency_ms=0,
                error_code="AI_INVALID_RESPONSE",
                error_message="Internal tool service returned invalid JSON.",
            )

        if response.status_code >= 400:
            err = body.get("error") if isinstance(body, dict) else None
            err_code = (
                err.get("code")
                if isinstance(err, dict) and isinstance(err.get("code"), str)
                else f"HTTP_{response.status_code}"
            )
            err_msg = (
                err.get("message")
                if isinstance(err, dict) and isinstance(err.get("message"), str)
                else f"Tool execution denied with status {response.status_code}"
            )
            logger.warning(
                "Internal tool execution rejected",
                extra={
                    "requestId": request_id,
                    "tool": tool_name,
                    "statusCode": response.status_code,
                    "errorCode": err_code,
                },
            )
            return ToolDispatchOutcome(
                ok=False,
                tool=tool_name,
                applied_filters=arguments,
                data={},
                latency_ms=0,
                error_code=err_code,
                error_message=err_msg,
            )

        inner = body.get("data") if isinstance(body, dict) and "data" in body else body
        if not isinstance(inner, dict) or not isinstance(inner.get("data"), dict):
            return ToolDispatchOutcome(
                ok=False,
                tool=tool_name,
                applied_filters=arguments,
                data={},
                latency_ms=0,
                error_code="AI_INVALID_RESPONSE",
                error_message="Internal tool response missing expected payload.",
            )

        raw_blocks = inner.get("structuredBlocks")
        blocks = (
            [b for b in raw_blocks if isinstance(b, dict)]
            if isinstance(raw_blocks, list)
            else []
        )

        return ToolDispatchOutcome(
            ok=True,
            tool=str(inner.get("tool", tool_name)),
            applied_filters=inner.get("appliedFilters")
            if isinstance(inner.get("appliedFilters"), dict)
            else arguments,
            data=inner["data"],
            structured_blocks=blocks,
            latency_ms=int(inner.get("latencyMs", 0)),
            truncated=bool(inner.get("truncated", False)),
        )
