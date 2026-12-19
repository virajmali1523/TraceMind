from datetime import UTC, datetime

from fastapi import APIRouter, Depends

from app.core.config import Settings, get_settings
from app.core.exceptions import AIErrorCode
from app.schemas.responses import HealthLiveResponse, HealthReadyResponse

router = APIRouter(prefix="/health", tags=["Health"])


@router.get("/live", response_model=HealthLiveResponse, response_model_by_alias=True)
async def liveness(settings: Settings = Depends(get_settings)) -> HealthLiveResponse:
    return HealthLiveResponse(
        status="ok",
        service=settings.ai_service_name,
        version=settings.ai_service_version,
        timestamp=datetime.now(UTC).isoformat(),
    )


@router.get("/ready", response_model=HealthReadyResponse, response_model_by_alias=True)
async def readiness(settings: Settings = Depends(get_settings)) -> HealthReadyResponse:
    if not settings.ai_enabled:
        return HealthReadyResponse(
            status="disabled",
            ready=False,
            ai_enabled=False,
            provider="gemini",
            provider_configured=settings.has_gemini_api_key,
            model=settings.gemini_model,
            error_code=AIErrorCode.AI_DISABLED,
        )

    if not settings.has_gemini_api_key:
        return HealthReadyResponse(
            status="not_configured",
            ready=False,
            ai_enabled=True,
            provider="gemini",
            provider_configured=False,
            model=settings.gemini_model,
            error_code=AIErrorCode.AI_NOT_CONFIGURED,
        )

    return HealthReadyResponse(
        status="ready",
        ready=True,
        ai_enabled=True,
        provider="gemini",
        provider_configured=True,
        model=settings.gemini_model,
        error_code=None,
    )
