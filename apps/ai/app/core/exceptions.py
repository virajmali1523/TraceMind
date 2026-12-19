from enum import StrEnum


class AIErrorCode(StrEnum):
    AI_DISABLED = "AI_DISABLED"
    AI_NOT_CONFIGURED = "AI_NOT_CONFIGURED"
    AI_SERVICE_UNAVAILABLE = "AI_SERVICE_UNAVAILABLE"
    AI_PROVIDER_TIMEOUT = "AI_PROVIDER_TIMEOUT"
    AI_RATE_LIMITED = "AI_RATE_LIMITED"
    AI_PROVIDER_AUTH_ERROR = "AI_PROVIDER_AUTH_ERROR"
    AI_INVALID_RESPONSE = "AI_INVALID_RESPONSE"
    AI_INTERNAL_ERROR = "AI_INTERNAL_ERROR"
    AI_UNAUTHORIZED = "AI_UNAUTHORIZED"
    AI_VALIDATION_ERROR = "AI_VALIDATION_ERROR"


class AIServiceError(Exception):
    """Base domain exception for normalized AI infrastructure errors."""

    def __init__(
        self,
        *,
        error_code: AIErrorCode,
        message: str,
        status_code: int = 500,
        retryable: bool = False,
        provider: str | None = None,
        retries: int = 0,
    ) -> None:
        super().__init__(message)
        self.error_code = error_code
        self.message = message
        self.status_code = status_code
        self.retryable = retryable
        self.provider = provider
        self.retries = retries


class AIDisabledError(AIServiceError):
    def __init__(self, message: str = "AI service is currently disabled.") -> None:
        super().__init__(
            error_code=AIErrorCode.AI_DISABLED,
            message=message,
            status_code=503,
            retryable=False,
        )


class AINotConfiguredError(AIServiceError):
    def __init__(
        self,
        message: str = "AI provider credentials are not configured.",
        provider: str | None = None,
    ) -> None:
        super().__init__(
            error_code=AIErrorCode.AI_NOT_CONFIGURED,
            message=message,
            status_code=503,
            retryable=False,
            provider=provider,
        )


class AIProviderTimeoutError(AIServiceError):
    def __init__(
        self,
        message: str = "AI provider request timed out.",
        *,
        provider: str | None = None,
        retries: int = 0,
    ) -> None:
        super().__init__(
            error_code=AIErrorCode.AI_PROVIDER_TIMEOUT,
            message=message,
            status_code=504,
            retryable=True,
            provider=provider,
            retries=retries,
        )


class AIRateLimitedError(AIServiceError):
    def __init__(
        self,
        message: str = "AI provider rate limit exceeded.",
        *,
        provider: str | None = None,
        retries: int = 0,
    ) -> None:
        super().__init__(
            error_code=AIErrorCode.AI_RATE_LIMITED,
            message=message,
            status_code=429,
            retryable=True,
            provider=provider,
            retries=retries,
        )


class AIProviderAuthError(AIServiceError):
    def __init__(
        self,
        message: str = "AI provider authentication failed.",
        *,
        provider: str | None = None,
        retries: int = 0,
    ) -> None:
        super().__init__(
            error_code=AIErrorCode.AI_PROVIDER_AUTH_ERROR,
            message=message,
            status_code=502,
            retryable=False,
            provider=provider,
            retries=retries,
        )


class AIInvalidResponseError(AIServiceError):
    def __init__(
        self,
        message: str = "AI provider returned an invalid or empty response.",
        *,
        provider: str | None = None,
        retries: int = 0,
    ) -> None:
        super().__init__(
            error_code=AIErrorCode.AI_INVALID_RESPONSE,
            message=message,
            status_code=502,
            retryable=False,
            provider=provider,
            retries=retries,
        )


class AIUnauthorizedError(AIServiceError):
    def __init__(
        self,
        message: str = "Invalid or missing internal service credentials.",
    ) -> None:
        super().__init__(
            error_code=AIErrorCode.AI_UNAUTHORIZED,
            message=message,
            status_code=401,
            retryable=False,
        )


class AIValidationError(AIServiceError):
    def __init__(self, message: str = "Invalid AI request payload.") -> None:
        super().__init__(
            error_code=AIErrorCode.AI_VALIDATION_ERROR,
            message=message,
            status_code=400,
            retryable=False,
        )
