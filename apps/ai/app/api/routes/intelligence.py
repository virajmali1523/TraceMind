from fastapi import APIRouter, Body, Depends, Request
from fastapi.responses import StreamingResponse

from app.api.dependencies import get_intelligence_service
from app.core.security import verify_internal_service_token
from app.schemas.requests import (
    InternalAnomalyExplainRequest,
    InternalBriefingGenerateRequest,
    InternalOperationsQueryRequest,
    InternalRecommendationEnhanceRequest,
    InternalReportGenerateRequest,
    SmokeTestRequest,
)
from app.schemas.responses import (
    AIGenerationResponse,
    AIQueryOrchestrationResponse,
    AIStatusResponse,
    InternalAnomalyExplainResponse,
    InternalBriefingGenerateResponse,
    InternalRecommendationEnhanceResponse,
    InternalReportGenerateResponse,
)
from app.services.intelligence_service import IntelligenceService

router = APIRouter(prefix="/internal/v1/intelligence", tags=["Internal Intelligence"])


@router.get("/status", response_model=AIStatusResponse, response_model_by_alias=True)
async def get_intelligence_status(
    _: str = Depends(verify_internal_service_token),
    service: IntelligenceService = Depends(get_intelligence_service),
) -> AIStatusResponse:
    return service.get_status()


@router.post("/test", response_model=AIGenerationResponse, response_model_by_alias=True)
async def run_smoke_test(
    _: SmokeTestRequest | None = Body(default=None),
    request_id: str = Depends(verify_internal_service_token),
    service: IntelligenceService = Depends(get_intelligence_service),
) -> AIGenerationResponse:
    return await service.run_smoke_test(request_id=request_id)


@router.post("/query", response_model=AIQueryOrchestrationResponse, response_model_by_alias=True)
async def run_operations_query(
    payload: InternalOperationsQueryRequest,
    request_id: str = Depends(verify_internal_service_token),
    service: IntelligenceService = Depends(get_intelligence_service),
) -> AIQueryOrchestrationResponse:
    return await service.query_operations(payload=payload, request_id=request_id)


@router.post("/conversations/stream")
async def stream_operations_query(
    http_request: Request,
    payload: InternalOperationsQueryRequest,
    request_id: str = Depends(verify_internal_service_token),
    service: IntelligenceService = Depends(get_intelligence_service),
) -> StreamingResponse:
    async def is_disconnected() -> bool:
        return await http_request.is_disconnected()

    return StreamingResponse(
        service.stream_operations_query(
            payload=payload,
            request_id=request_id,
            is_cancelled=is_disconnected,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-store",
            "X-Accel-Buffering": "no",
        },
    )


@router.post(
    "/briefings/generate",
    response_model=InternalBriefingGenerateResponse,
    response_model_by_alias=True,
)
async def generate_operational_briefing(
    payload: InternalBriefingGenerateRequest,
    request_id: str = Depends(verify_internal_service_token),
    service: IntelligenceService = Depends(get_intelligence_service),
) -> InternalBriefingGenerateResponse:
    return await service.generate_briefing(payload=payload, request_id=request_id)


@router.post(
    "/anomalies/explain",
    response_model=InternalAnomalyExplainResponse,
    response_model_by_alias=True,
)
async def explain_operational_anomaly(
    payload: InternalAnomalyExplainRequest,
    request_id: str = Depends(verify_internal_service_token),
    service: IntelligenceService = Depends(get_intelligence_service),
) -> InternalAnomalyExplainResponse:
    return await service.explain_anomaly(payload=payload, request_id=request_id)


@router.post(
    "/recommendations/enhance",
    response_model=InternalRecommendationEnhanceResponse,
    response_model_by_alias=True,
)
async def enhance_operational_recommendation(
    payload: InternalRecommendationEnhanceRequest,
    request_id: str = Depends(verify_internal_service_token),
    service: IntelligenceService = Depends(get_intelligence_service),
) -> InternalRecommendationEnhanceResponse:
    return await service.enhance_recommendation(payload=payload, request_id=request_id)


@router.post(
    "/reports/generate",
    response_model=InternalReportGenerateResponse,
    response_model_by_alias=True,
)
async def generate_report_narrative(
    payload: InternalReportGenerateRequest,
    request_id: str = Depends(verify_internal_service_token),
    service: IntelligenceService = Depends(get_intelligence_service),
) -> InternalReportGenerateResponse:
    return await service.generate_report_narrative(payload=payload, request_id=request_id)
