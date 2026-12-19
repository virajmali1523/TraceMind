import logging
from types import SimpleNamespace

import pytest
from google.genai import errors as genai_errors

from app.core.exceptions import (
    AIInvalidResponseError,
    AINotConfiguredError,
    AIProviderAuthError,
    AIProviderTimeoutError,
    AIRateLimitedError,
)
from app.providers.base import ProviderGenerationRequest
from app.providers.gemini import GeminiProvider
from tests.conftest import make_settings


class FakeModelsAPI:
    def __init__(self, handler):
        self._handler = handler
        self.calls = 0

    async def generate_content(self, **kwargs):
        self.calls += 1
        return await self._handler(self.calls, kwargs)


def build_fake_client(models_api):
    return SimpleNamespace(aio=SimpleNamespace(models=models_api))


async def test_gemini_provider_missing_key_raises_not_configured():
    provider = GeminiProvider(make_settings(gemini_api_key=""))
    with pytest.raises(AINotConfiguredError):
        await provider.generate_text(ProviderGenerationRequest(prompt="hello"))


async def test_gemini_provider_success_and_usage_normalization():
    async def handler(_attempt, kwargs):
        assert kwargs["model"] == "gemini-2.5-flash"
        return SimpleNamespace(
            text="  READY  ",
            usage_metadata=SimpleNamespace(
                prompt_token_count=12,
                candidates_token_count=3,
                total_token_count=15,
            ),
        )

    models_api = FakeModelsAPI(handler)
    provider = GeminiProvider(
        make_settings(ai_max_output_tokens=100),
        client_factory=lambda _key, _timeout: build_fake_client(models_api),
    )
    result = await provider.generate_text(
        ProviderGenerationRequest(prompt="ping", max_output_tokens=32)
    )

    assert result.text == "READY"
    assert result.provider == "gemini"
    assert result.model == "gemini-2.5-flash"
    assert result.usage is not None
    assert result.usage.prompt_tokens == 12
    assert result.usage.completion_tokens == 3
    assert result.usage.total_tokens == 15
    assert models_api.calls == 1


async def test_gemini_provider_structured_json_validation():
    async def bad_handler(_attempt, _kwargs):
        return SimpleNamespace(text="not json", usage_metadata=None)

    provider = GeminiProvider(
        make_settings(),
        client_factory=lambda _key, _timeout: build_fake_client(FakeModelsAPI(bad_handler)),
    )
    with pytest.raises(AIInvalidResponseError):
        await provider.generate_structured(ProviderGenerationRequest(prompt="return json"))


async def test_gemini_provider_timeout_respects_retry_limit():
    async def timeout_handler(_attempt, _kwargs):
        raise TimeoutError("simulated timeout")

    models_api = FakeModelsAPI(timeout_handler)
    provider = GeminiProvider(
        make_settings(ai_max_retries=2),
        client_factory=lambda _key, _timeout: build_fake_client(models_api),
    )
    with pytest.raises(AIProviderTimeoutError) as exc_info:
        await provider.generate_text(ProviderGenerationRequest(prompt="ping"))

    assert models_api.calls == 3  # initial try + 2 retries
    assert exc_info.value.retries == 2


async def test_gemini_provider_rate_limit_retries_then_raises():
    async def rate_limit_handler(_attempt, _kwargs):
        raise genai_errors.APIError(429, {"error": {"message": "Quota exceeded"}})

    models_api = FakeModelsAPI(rate_limit_handler)
    provider = GeminiProvider(
        make_settings(ai_max_retries=1),
        client_factory=lambda _key, _timeout: build_fake_client(models_api),
    )
    with pytest.raises(AIRateLimitedError):
        await provider.generate_text(ProviderGenerationRequest(prompt="ping"))

    assert models_api.calls == 2


async def test_gemini_provider_auth_error_does_not_retry():
    async def auth_handler(_attempt, _kwargs):
        raise genai_errors.APIError(401, {"error": {"message": "API key invalid"}})

    models_api = FakeModelsAPI(auth_handler)
    provider = GeminiProvider(
        make_settings(ai_max_retries=3),
        client_factory=lambda _key, _timeout: build_fake_client(models_api),
    )
    with pytest.raises(AIProviderAuthError):
        await provider.generate_text(ProviderGenerationRequest(prompt="ping"))

    assert models_api.calls == 1


async def test_gemini_provider_empty_response_raises_invalid_response(caplog):
    async def empty_handler(_attempt, _kwargs):
        return SimpleNamespace(text="   ", usage_metadata=None)

    provider = GeminiProvider(
        make_settings(),
        client_factory=lambda _key, _timeout: build_fake_client(FakeModelsAPI(empty_handler)),
    )
    with caplog.at_level(logging.INFO):
        with pytest.raises(AIInvalidResponseError):
            await provider.generate_text(ProviderGenerationRequest(prompt="ping"))
