import pytest
from pydantic import SecretStr

from app.core.config import Settings


def make_settings(**overrides) -> Settings:
    defaults = {
        "ai_env": "test",
        "ai_enabled": True,
        "ai_internal_service_token": SecretStr("test-internal-service-token-123456"),
        "gemini_api_key": SecretStr("AIzaFakeTestKeyForUnitTestsOnly1234567890"),
        "gemini_model": "gemini-2.5-flash",
        "ai_request_timeout_ms": 5000,
        "ai_max_output_tokens": 512,
        "ai_max_input_chars": 4000,
        "ai_max_retries": 2,
        "ai_log_level": "INFO",
    }
    defaults.update(overrides)
    return Settings(**defaults)


@pytest.fixture
def ready_settings() -> Settings:
    return make_settings()
