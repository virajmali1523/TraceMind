import asyncio
from functools import lru_cache

from fastapi import Depends

from app.core.config import Settings, get_settings
from app.providers.base import AIProvider
from app.providers.gemini import GeminiProvider
from app.services.intelligence_service import IntelligenceService
from app.tools.executor import InternalToolClient


@lru_cache(maxsize=4)
def _shared_semaphore(limit: int) -> asyncio.Semaphore:
    return asyncio.Semaphore(limit)


def get_ai_provider(settings: Settings = Depends(get_settings)) -> AIProvider:
    return GeminiProvider(settings=settings)


def get_internal_tool_client(settings: Settings = Depends(get_settings)) -> InternalToolClient:
    return InternalToolClient(settings=settings)


def get_intelligence_service(
    settings: Settings = Depends(get_settings),
    provider: AIProvider = Depends(get_ai_provider),
    tool_client: InternalToolClient = Depends(get_internal_tool_client),
) -> IntelligenceService:
    return IntelligenceService(
        settings=settings,
        provider=provider,
        tool_client=tool_client,
        concurrency_semaphore=_shared_semaphore(settings.ai_max_concurrent_requests),
    )
