import asyncio
import json
import logging
import time
from collections.abc import AsyncIterator
from typing import Any

from app.core.config import Settings
from app.core.exceptions import (
    AIDisabledError,
    AIErrorCode,
    AIRateLimitedError,
    AIServiceError,
)
from app.prompts.system_prompts import (
    SMOKE_TEST_SYSTEM_PROMPT,
    SMOKE_TEST_USER_PROMPT,
    TRACEMIND_ANOMALY_EXPLANATION_PROMPT,
    TRACEMIND_BRIEFING_SYSTEM_PROMPT,
    TRACEMIND_OPERATIONS_SYSTEM_PROMPT,
    TRACEMIND_RECOMMENDATION_ENHANCEMENT_PROMPT,
    TRACEMIND_REPORT_NARRATIVE_PROMPT,
)
from app.providers.base import (
    AIProvider,
    CancellationCheckCallback,
    OrchestratedQueryRequest,
    ProviderGenerationRequest,
)
from app.schemas.requests import (
    InternalAnomalyExplainRequest,
    InternalBriefingGenerateRequest,
    InternalOperationsQueryRequest,
    InternalRecommendationEnhanceRequest,
    InternalReportGenerateRequest,
)
from app.schemas.responses import (
    AIDataSourceMeta,
    AIGenerationResponse,
    AIQueryOrchestrationResponse,
    AIRelevantDateRange,
    AIStatusResponse,
    AnomalyExplanationPayload,
    BriefingNarrativePayload,
    InternalAnomalyExplainResponse,
    InternalBriefingGenerateResponse,
    InternalRecommendationEnhanceResponse,
    InternalReportGenerateResponse,
    RecommendationEnhancementPayload,
    ReportNarrativePayload,
)
from app.tools.executor import InternalToolClient
from app.tools.registry import get_allowed_tool_specs

logger = logging.getLogger(__name__)

PLANNED_CAPABILITIES = [
    "daily_operations_summary",
    "anomaly_detection",
    "natural_language_analytics",
    "route_insights",
    "authorized_tool_analytics",
    "conversational_assistant_streaming",
]


class IntelligenceService:
    """Orchestrates AI infrastructure checks, smoke tests, and authorized conversational queries."""

    def __init__(
        self,
        settings: Settings,
        provider: AIProvider,
        tool_client: InternalToolClient | None = None,
        concurrency_semaphore: asyncio.Semaphore | None = None,
    ) -> None:
        self._settings = settings
        self._provider = provider
        self._tool_client = tool_client or InternalToolClient(settings=settings)
        self._concurrency_semaphore = concurrency_semaphore or asyncio.Semaphore(
            settings.ai_max_concurrent_requests
        )

    def get_status(self) -> AIStatusResponse:
        if not self._settings.ai_enabled:
            status = "disabled"
        elif not self._settings.has_gemini_api_key:
            status = "not_configured"
        else:
            status = "ready"

        return AIStatusResponse(
            service=self._settings.ai_service_name,
            version=self._settings.ai_service_version,
            ai_enabled=self._settings.ai_enabled,
            status=status,
            provider=self._provider.provider_name,
            provider_configured=self._settings.has_gemini_api_key,
            model=self._settings.gemini_model,
            capabilities=PLANNED_CAPABILITIES,
            smoke_test_enabled=self._settings.smoke_test_enabled,
        )

    async def run_smoke_test(self, *, request_id: str) -> AIGenerationResponse:
        if not self._settings.ai_enabled:
            raise AIDisabledError("AI infrastructure is disabled via AI_ENABLED=false.")

        if not self._settings.smoke_test_enabled:
            raise AIServiceError(
                error_code=AIErrorCode.AI_UNAUTHORIZED,
                message="Infrastructure smoke test endpoint is disabled in production.",
                status_code=403,
            )

        started_at = time.monotonic()
        try:
            result = await self._provider.generate_text(
                ProviderGenerationRequest(
                    prompt=SMOKE_TEST_USER_PROMPT,
                    system_prompt=SMOKE_TEST_SYSTEM_PROMPT,
                    max_output_tokens=min(32, self._settings.ai_max_output_tokens),
                    timeout_seconds=self._settings.request_timeout_seconds,
                    temperature=0.0,
                )
            )
            logger.info(
                "AI infrastructure smoke test succeeded",
                extra={
                    "requestId": request_id,
                    "provider": result.provider,
                    "model": result.model,
                    "durationMs": result.latency_ms,
                    "status": "ok",
                    "retryCount": result.retries,
                    "usage": result.usage.model_dump(by_alias=True) if result.usage else None,
                },
            )
            return AIGenerationResponse(
                request_id=request_id,
                status="ok",
                provider=result.provider,
                model=result.model,
                content=result.text,
                usage=result.usage,
                latency_ms=result.latency_ms,
                retries=result.retries,
            )
        except AIServiceError as exc:
            duration_ms = int((time.monotonic() - started_at) * 1000)
            logger.warning(
                "AI infrastructure smoke test failed",
                extra={
                    "requestId": request_id,
                    "provider": exc.provider or self._provider.provider_name,
                    "model": self._settings.gemini_model,
                    "durationMs": duration_ms,
                    "status": "error",
                    "errorCode": exc.error_code.value,
                    "retryCount": exc.retries,
                },
            )
            raise

    def _build_orchestration_request(
        self,
        payload: InternalOperationsQueryRequest,
        request_id: str,
    ) -> OrchestratedQueryRequest:
        tool_specs = get_allowed_tool_specs(payload.allowed_tools)
        default_filters = payload.default_filters.model_dump(by_alias=True, exclude_none=True)
        history = [item.model_dump(by_alias=True) for item in payload.history]

        async def _run_tool(tool_name: str, args: dict[str, Any]):
            return await self._tool_client.execute_tool(
                tool_name=tool_name,
                arguments=args,
                request_id=request_id,
                execution_context_token=payload.execution_context_token,
            )

        return OrchestratedQueryRequest(
            request_id=request_id,
            question=payload.question,
            system_prompt=TRACEMIND_OPERATIONS_SYSTEM_PROMPT,
            tool_specs=tool_specs,
            default_filters=default_filters,
            tool_runner=_run_tool,
            conversation_summary=payload.conversation_summary,
            history=history,
            max_tool_calls=self._settings.ai_max_tool_calls,
            max_rounds=self._settings.ai_max_orchestration_rounds,
            max_output_tokens=self._settings.ai_max_output_tokens,
            timeout_seconds=self._settings.request_timeout_seconds,
        )

    async def query_operations(
        self,
        *,
        payload: InternalOperationsQueryRequest,
        request_id: str,
    ) -> AIQueryOrchestrationResponse:
        if not self._settings.ai_enabled:
            raise AIDisabledError("AI infrastructure is disabled via AI_ENABLED=false.")

        orchestration_req = self._build_orchestration_request(payload, request_id)

        try:
            await asyncio.wait_for(self._concurrency_semaphore.acquire(), timeout=2.0)
        except TimeoutError as exc:
            raise AIRateLimitedError(
                "AI orchestration service is at maximum concurrent capacity.",
                provider=self._provider.provider_name,
            ) from exc

        started_at = time.monotonic()
        try:
            result = await self._provider.orchestrate_query(orchestration_req)
            logger.info(
                "Completed authorized AI operations query",
                extra={
                    "requestId": request_id,
                    "provider": result.provider,
                    "model": result.model,
                    "status": result.status,
                    "toolCount": len(result.data_sources),
                    "durationMs": result.latency_ms,
                    "usage": result.usage.model_dump(by_alias=True) if result.usage else None,
                },
            )
            return AIQueryOrchestrationResponse(
                request_id=request_id,
                status=result.status,
                answer=result.answer,
                data_sources=[AIDataSourceMeta(**src) for src in result.data_sources],
                applied_filters=result.applied_filters,
                relevant_date_range=(
                    AIRelevantDateRange(**result.relevant_date_range)
                    if result.relevant_date_range
                    else None
                ),
                structured_blocks=result.structured_blocks,
                limitations=result.limitations,
                usage=result.usage,
                latency_ms=result.latency_ms,
                provider=result.provider,
                model=result.model,
                error_code=None,
            )
        except AIServiceError as exc:
            duration_ms = int((time.monotonic() - started_at) * 1000)
            logger.warning(
                "Authorized AI operations query failed",
                extra={
                    "requestId": request_id,
                    "provider": exc.provider or self._provider.provider_name,
                    "model": self._settings.gemini_model,
                    "durationMs": duration_ms,
                    "status": "error",
                    "errorCode": exc.error_code.value,
                },
            )
            raise
        finally:
            self._concurrency_semaphore.release()

    async def stream_operations_query(
        self,
        *,
        payload: InternalOperationsQueryRequest,
        request_id: str,
        is_cancelled: CancellationCheckCallback | None = None,
    ) -> AsyncIterator[str]:
        if not self._settings.ai_enabled:
            yield self._format_sse(
                "response.failed",
                {
                    "errorCode": AIErrorCode.AI_DISABLED.value,
                    "message": "AI infrastructure is disabled.",
                    "partialContent": "",
                },
            )
            return

        orchestration_req = self._build_orchestration_request(payload, request_id)

        try:
            await asyncio.wait_for(self._concurrency_semaphore.acquire(), timeout=2.0)
        except TimeoutError:
            yield self._format_sse(
                "response.failed",
                {
                    "errorCode": AIErrorCode.AI_RATE_LIMITED.value,
                    "message": "AI orchestration service is at maximum concurrent capacity.",
                    "partialContent": "",
                },
            )
            return

        try:
            async for evt in self._provider.orchestrate_query_stream(
                orchestration_req, is_cancelled=is_cancelled
            ):
                event_name = evt.get("event")
                data = evt.get("data", {})
                if isinstance(event_name, str) and event_name:
                    yield self._format_sse(event_name, data)
        finally:
            self._concurrency_semaphore.release()

    async def generate_briefing(
        self,
        *,
        payload: InternalBriefingGenerateRequest,
        request_id: str,
    ) -> InternalBriefingGenerateResponse:
        if not self._settings.ai_enabled:
            raise AIDisabledError("AI infrastructure is disabled via AI_ENABLED=false.")

        try:
            await asyncio.wait_for(self._concurrency_semaphore.acquire(), timeout=2.0)
        except TimeoutError as exc:
            raise AIRateLimitedError(
                "AI service is at maximum concurrent capacity.",
                provider=self._provider.provider_name,
            ) from exc

        started_at = time.monotonic()
        try:
            snapshot_json = json.dumps(payload.metric_snapshot, separators=(",", ":"), default=str)
            prompt = (
                f"Briefing Type: {payload.briefing_type}\n"
                f"Scope Type: {payload.scope_type}\n"
                f"Scope Label: {payload.scope_label}\n"
                f"Period: {payload.period.start_date} to {payload.period.end_date} "
                f"(Timezone: {payload.period.timezone}, "
                f"PartialPeriod: {payload.period.is_partial_period})\n"
                f"Authoritative Snapshot JSON:\n{snapshot_json}"
            )
            response_schema = {
                "type": "object",
                "properties": {
                    "executiveSummary": {"type": "string"},
                    "positiveObservations": {"type": "array", "items": {"type": "string"}},
                    "attentionRequired": {"type": "array", "items": {"type": "string"}},
                    "suggestedFollowUps": {"type": "array", "items": {"type": "string"}},
                    "periodComparisonNotes": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "metricKey": {"type": "string"},
                                "label": {"type": "string"},
                                "summary": {"type": "string"},
                            },
                            "required": ["label", "summary"],
                        },
                    },
                },
                "required": [
                    "executiveSummary",
                    "positiveObservations",
                    "attentionRequired",
                    "suggestedFollowUps",
                ],
            }

            result = await self._provider.generate_structured(
                ProviderGenerationRequest(
                    prompt=prompt,
                    system_prompt=TRACEMIND_BRIEFING_SYSTEM_PROMPT,
                    max_output_tokens=min(
                        payload.max_output_tokens, self._settings.ai_max_output_tokens
                    ),
                    timeout_seconds=self._settings.request_timeout_seconds,
                    response_schema=response_schema,
                    temperature=0.0,
                    max_input_chars=self._settings.ai_max_briefing_snapshot_chars,
                )
            )
            structured = result.structured_data or {}
            narrative = BriefingNarrativePayload.model_validate(structured)
            logger.info(
                "Generated structured operational briefing narrative",
                extra={
                    "requestId": request_id,
                    "provider": result.provider,
                    "model": result.model,
                    "durationMs": result.latency_ms,
                    "status": "ok",
                    "usage": result.usage.model_dump(by_alias=True) if result.usage else None,
                },
            )
            return InternalBriefingGenerateResponse(
                request_id=request_id,
                status="ok",
                narrative=narrative,
                usage=result.usage,
                latency_ms=result.latency_ms,
                provider=result.provider,
                model=result.model,
                error_code=None,
            )
        except AIServiceError as exc:
            duration_ms = int((time.monotonic() - started_at) * 1000)
            logger.warning(
                "Structured briefing generation failed",
                extra={
                    "requestId": request_id,
                    "provider": exc.provider or self._provider.provider_name,
                    "model": self._settings.gemini_model,
                    "durationMs": duration_ms,
                    "status": "error",
                    "errorCode": exc.error_code.value,
                },
            )
            raise
        finally:
            self._concurrency_semaphore.release()

    async def explain_anomaly(
        self,
        *,
        payload: InternalAnomalyExplainRequest,
        request_id: str,
    ) -> InternalAnomalyExplainResponse:
        if not self._settings.ai_enabled:
            raise AIDisabledError("AI infrastructure is disabled via AI_ENABLED=false.")

        try:
            await asyncio.wait_for(self._concurrency_semaphore.acquire(), timeout=2.0)
        except TimeoutError as exc:
            raise AIRateLimitedError(
                "AI service is at maximum concurrent capacity.",
                provider=self._provider.provider_name,
            ) from exc

        started_at = time.monotonic()
        try:
            evidence_json = json.dumps(
                {
                    "ruleCode": payload.rule_code,
                    "category": payload.category,
                    "severity": payload.severity,
                    "detectionMethod": payload.detection_method,
                    "title": payload.title,
                    "summary": payload.summary,
                    "scopeLabel": payload.scope_label,
                    "observationStart": payload.observation_start,
                    "observationEnd": payload.observation_end,
                    "observedMetric": payload.observed_metric,
                    "baselineMetric": payload.baseline_metric,
                    "evidence": payload.evidence,
                    "limitations": payload.limitations,
                },
                separators=(",", ":"),
                default=str,
            )
            prompt = f"Sanitized Anomaly Evidence Payload:\n{evidence_json}"
            response_schema = {
                "type": "object",
                "properties": {
                    "summary": {"type": "string"},
                    "whyReviewNeeded": {"type": "string"},
                    "evidenceReferences": {"type": "array", "items": {"type": "string"}},
                    "dataLimitations": {"type": "array", "items": {"type": "string"}},
                    "suggestedReviewSteps": {"type": "array", "items": {"type": "string"}},
                },
                "required": [
                    "summary",
                    "whyReviewNeeded",
                    "evidenceReferences",
                    "suggestedReviewSteps",
                ],
            }

            result = await self._provider.generate_structured(
                ProviderGenerationRequest(
                    prompt=prompt,
                    system_prompt=TRACEMIND_ANOMALY_EXPLANATION_PROMPT,
                    max_output_tokens=min(
                        payload.max_output_tokens, self._settings.ai_max_output_tokens
                    ),
                    timeout_seconds=self._settings.request_timeout_seconds,
                    response_schema=response_schema,
                    temperature=0.0,
                    max_input_chars=16000,
                )
            )
            explanation = AnomalyExplanationPayload.model_validate(result.structured_data or {})
            logger.info(
                "Generated structured operational anomaly explanation",
                extra={
                    "requestId": request_id,
                    "provider": result.provider,
                    "model": result.model,
                    "durationMs": result.latency_ms,
                    "status": "ok",
                    "usage": result.usage.model_dump(by_alias=True) if result.usage else None,
                },
            )
            return InternalAnomalyExplainResponse(
                request_id=request_id,
                status="ok",
                explanation=explanation,
                usage=result.usage,
                latency_ms=result.latency_ms,
                provider=result.provider,
                model=result.model,
                error_code=None,
            )
        except AIServiceError as exc:
            duration_ms = int((time.monotonic() - started_at) * 1000)
            logger.warning(
                "Structured anomaly explanation failed",
                extra={
                    "requestId": request_id,
                    "provider": exc.provider or self._provider.provider_name,
                    "model": self._settings.gemini_model,
                    "durationMs": duration_ms,
                    "status": "error",
                    "errorCode": exc.error_code.value,
                },
            )
            raise
        finally:
            self._concurrency_semaphore.release()

    async def enhance_recommendation(
        self,
        *,
        payload: InternalRecommendationEnhanceRequest,
        request_id: str,
    ) -> InternalRecommendationEnhanceResponse:
        if not self._settings.ai_enabled:
            raise AIDisabledError("AI infrastructure is disabled via AI_ENABLED=false.")

        try:
            await asyncio.wait_for(self._concurrency_semaphore.acquire(), timeout=2.0)
        except TimeoutError as exc:
            raise AIRateLimitedError(
                "AI service is at maximum concurrent capacity.",
                provider=self._provider.provider_name,
            ) from exc

        started_at = time.monotonic()
        try:
            rec_json = json.dumps(
                {
                    "ruleCode": payload.rule_code,
                    "ruleVersion": payload.rule_version,
                    "category": payload.category,
                    "priority": payload.priority,
                    "title": payload.title,
                    "summary": payload.summary,
                    "scopeLabel": payload.scope_label,
                    "reportingPeriodStart": payload.reporting_period_start,
                    "reportingPeriodEnd": payload.reporting_period_end,
                    "metricReferences": payload.metric_references,
                    "suggestedActions": payload.suggested_actions,
                    "limitations": payload.limitations,
                },
                separators=(",", ":"),
                default=str,
            )
            prompt = f"Sanitized Recommendation Evidence Payload:\n{rec_json}"
            response_schema = {
                "type": "object",
                "properties": {
                    "explanation": {"type": "string"},
                    "whyRelevant": {"type": "string"},
                    "evidenceReferences": {"type": "array", "items": {"type": "string"}},
                    "suggestedReviewSteps": {"type": "array", "items": {"type": "string"}},
                    "limitations": {"type": "array", "items": {"type": "string"}},
                },
                "required": [
                    "explanation",
                    "whyRelevant",
                    "evidenceReferences",
                    "suggestedReviewSteps",
                ],
            }

            result = await self._provider.generate_structured(
                ProviderGenerationRequest(
                    prompt=prompt,
                    system_prompt=TRACEMIND_RECOMMENDATION_ENHANCEMENT_PROMPT,
                    max_output_tokens=min(
                        payload.max_output_tokens, self._settings.ai_max_output_tokens
                    ),
                    timeout_seconds=self._settings.request_timeout_seconds,
                    response_schema=response_schema,
                    temperature=0.0,
                    max_input_chars=16000,
                )
            )
            enhancement = RecommendationEnhancementPayload.model_validate(
                result.structured_data or {}
            )
            return InternalRecommendationEnhanceResponse(
                request_id=request_id,
                status="ok",
                enhancement=enhancement,
                usage=result.usage,
                latency_ms=result.latency_ms,
                provider=result.provider,
                model=result.model,
                error_code=None,
            )
        except AIServiceError as exc:
            duration_ms = int((time.monotonic() - started_at) * 1000)
            logger.warning(
                "Structured recommendation enhancement failed",
                extra={
                    "requestId": request_id,
                    "provider": exc.provider or self._provider.provider_name,
                    "model": self._settings.gemini_model,
                    "durationMs": duration_ms,
                    "status": "error",
                    "errorCode": exc.error_code.value,
                },
            )
            raise
        finally:
            self._concurrency_semaphore.release()

    async def generate_report_narrative(
        self,
        *,
        payload: InternalReportGenerateRequest,
        request_id: str,
    ) -> InternalReportGenerateResponse:
        if not self._settings.ai_enabled:
            raise AIDisabledError("AI infrastructure is disabled via AI_ENABLED=false.")

        try:
            await asyncio.wait_for(self._concurrency_semaphore.acquire(), timeout=2.0)
        except TimeoutError as exc:
            raise AIRateLimitedError(
                "AI service is at maximum concurrent capacity.",
                provider=self._provider.provider_name,
            ) from exc

        started_at = time.monotonic()
        try:
            snap_json = json.dumps(
                {
                    "reportType": payload.report_type,
                    "scopeType": payload.scope_type,
                    "scopeLabel": payload.scope_label,
                    "period": payload.period.model_dump(by_alias=True),
                    "reportSnapshot": payload.report_snapshot,
                },
                separators=(",", ":"),
                default=str,
            )
            prompt = f"Sanitized Deterministic Report Snapshot:\n{snap_json}"
            response_schema = {
                "type": "object",
                "properties": {
                    "executiveSummary": {"type": "string"},
                    "keyFindings": {"type": "array", "items": {"type": "string"}},
                    "periodComparisonSummary": {"type": "string"},
                    "positiveObservations": {"type": "array", "items": {"type": "string"}},
                    "attentionRequired": {"type": "array", "items": {"type": "string"}},
                    "recommendationHighlights": {"type": "array", "items": {"type": "string"}},
                    "dataLimitations": {"type": "array", "items": {"type": "string"}},
                    "managementReviewSuggestions": {"type": "array", "items": {"type": "string"}},
                },
                "required": [
                    "executiveSummary",
                    "keyFindings",
                    "periodComparisonSummary",
                    "positiveObservations",
                    "attentionRequired",
                    "recommendationHighlights",
                    "dataLimitations",
                    "managementReviewSuggestions",
                ],
            }

            result = await self._provider.generate_structured(
                ProviderGenerationRequest(
                    prompt=prompt,
                    system_prompt=TRACEMIND_REPORT_NARRATIVE_PROMPT,
                    max_output_tokens=min(
                        payload.max_output_tokens, self._settings.ai_max_output_tokens
                    ),
                    timeout_seconds=self._settings.request_timeout_seconds,
                    response_schema=response_schema,
                    temperature=0.0,
                    max_input_chars=max(self._settings.ai_max_briefing_snapshot_chars, 36000),
                )
            )
            narrative = ReportNarrativePayload.model_validate(result.structured_data or {})
            return InternalReportGenerateResponse(
                request_id=request_id,
                status="ok",
                narrative=narrative,
                usage=result.usage,
                latency_ms=result.latency_ms,
                provider=result.provider,
                model=result.model,
                error_code=None,
            )
        except AIServiceError as exc:
            duration_ms = int((time.monotonic() - started_at) * 1000)
            logger.warning(
                "Structured report narrative generation failed",
                extra={
                    "requestId": request_id,
                    "provider": exc.provider or self._provider.provider_name,
                    "model": self._settings.gemini_model,
                    "durationMs": duration_ms,
                    "status": "error",
                    "errorCode": exc.error_code.value,
                },
            )
            raise
        finally:
            self._concurrency_semaphore.release()

    @staticmethod
    def _format_sse(event_name: str, data: dict[str, Any]) -> str:
        return f"event: {event_name}\ndata: {json.dumps(data, default=str)}\n\n"
