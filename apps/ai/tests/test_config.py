import pytest
from pydantic import SecretStr, ValidationError

from app.core.config import Settings


def test_disabled_settings_allow_empty_credentials():
    settings = Settings(
        ai_enabled=False,
        ai_internal_service_token=SecretStr(""),
        gemini_api_key=SecretStr(""),
    )
    assert settings.ai_enabled is False
    assert settings.is_provider_ready is False
    assert settings.smoke_test_enabled is False


def test_enabled_settings_require_internal_token():
    with pytest.raises(ValidationError, match="AI_INTERNAL_SERVICE_TOKEN"):
        Settings(ai_enabled=True, ai_internal_service_token=SecretStr("short"))


def test_deprecated_gemini_model_is_rejected():
    with pytest.raises(ValidationError, match="deprecated"):
        Settings(ai_enabled=False, gemini_model="gemini-1.0-pro")


def test_production_disables_smoke_test_by_default():
    settings = Settings(
        ai_env="production",
        ai_enabled=True,
        ai_internal_service_token=SecretStr("prod-internal-service-token-123456"),
        gemini_api_key=SecretStr("AIzaFakeTestKeyForUnitTestsOnly1234567890"),
        gemini_model="gemini-2.5-flash",
    )
    assert settings.smoke_test_enabled is False

    override = Settings(
        ai_env="production",
        ai_enabled=True,
        ai_allow_smoke_test_in_prod=True,
        ai_internal_service_token=SecretStr("prod-internal-service-token-123456"),
    )
    assert override.smoke_test_enabled is True


def test_secrets_are_masked_in_repr():
    settings = Settings(
        ai_enabled=True,
        ai_internal_service_token=SecretStr("super-secret-internal-token-123456"),
        gemini_api_key=SecretStr("AIzaSecretValueShouldNeverAppearInLogs"),
    )
    rendered = repr(settings)
    assert "super-secret-internal-token-123456" not in rendered
    assert "AIzaSecretValueShouldNeverAppearInLogs" not in rendered
