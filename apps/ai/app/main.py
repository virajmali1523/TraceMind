import logging
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.api.routes.health import router as health_router
from app.api.routes.intelligence import router as intelligence_router
from app.core.config import Settings, get_settings
from app.core.exceptions import AIErrorCode, AIServiceError
from app.core.logging import configure_logging, correlation_id_var
from app.core.security import resolve_correlation_id

MAX_REQUEST_BODY_BYTES = 65536
logger = logging.getLogger(__name__)


def create_app(settings: Settings | None = None) -> FastAPI:
    active_settings = settings or get_settings()
    configure_logging(
        level=active_settings.ai_log_level,
        extra_secrets=active_settings.registered_secrets(),
    )

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        logger.info(
            "Starting TraceMind AI service",
            extra={
                "service": active_settings.ai_service_name,
                "version": active_settings.ai_service_version,
                "aiEnabled": active_settings.ai_enabled,
                "model": active_settings.gemini_model,
            },
        )
        yield
        logger.info("Stopping TraceMind AI service")

    docs_url = None if active_settings.ai_env == "production" else "/docs"
    openapi_url = None if active_settings.ai_env == "production" else "/openapi.json"

    application = FastAPI(
        title="TraceMind Internal AI Service",
        version=active_settings.ai_service_version,
        docs_url=docs_url,
        redoc_url=None,
        openapi_url=openapi_url,
        lifespan=lifespan,
    )
    application.dependency_overrides[get_settings] = lambda: active_settings

    @application.middleware("http")
    async def request_context_and_limits_middleware(request: Request, call_next):
        content_length = request.headers.get("content-length")
        if content_length:
            try:
                if int(content_length) > MAX_REQUEST_BODY_BYTES:
                    return JSONResponse(
                        status_code=413,
                        content={
                            "errorCode": AIErrorCode.AI_VALIDATION_ERROR.value,
                            "message": "Request payload exceeds maximum allowed size.",
                        },
                    )
            except ValueError:
                return JSONResponse(
                    status_code=400,
                    content={
                        "errorCode": AIErrorCode.AI_VALIDATION_ERROR.value,
                        "message": "Invalid Content-Length header.",
                    },
                )

        body = await request.body()
        if len(body) > MAX_REQUEST_BODY_BYTES:
            return JSONResponse(
                status_code=413,
                content={
                    "errorCode": AIErrorCode.AI_VALIDATION_ERROR.value,
                    "message": "Request payload exceeds maximum allowed size.",
                },
            )

        request_id = resolve_correlation_id(
            request.headers.get("x-request-id"),
            request.headers.get("x-correlation-id"),
        )
        request.state.request_id = request_id
        token = correlation_id_var.set(request_id)
        started_at = time.monotonic()

        try:
            response = await call_next(request)
            response.headers["X-Request-Id"] = request_id
            response.headers["X-Content-Type-Options"] = "nosniff"
            response.headers["Cache-Control"] = "no-store"
            duration_ms = int((time.monotonic() - started_at) * 1000)
            logger.info(
                "Completed internal HTTP request",
                extra={
                    "requestId": request_id,
                    "method": request.method,
                    "path": request.url.path,
                    "statusCode": response.status_code,
                    "durationMs": duration_ms,
                },
            )
            return response
        finally:
            correlation_id_var.reset(token)

    @application.exception_handler(AIServiceError)
    async def ai_service_error_handler(request: Request, exc: AIServiceError) -> JSONResponse:
        request_id = getattr(request.state, "request_id", None) or correlation_id_var.get()
        return JSONResponse(
            status_code=exc.status_code,
            headers={"X-Request-Id": request_id or ""},
            content={
                "requestId": request_id,
                "status": "error",
                "provider": exc.provider or "gemini",
                "model": active_settings.gemini_model,
                "errorCode": exc.error_code.value,
                "message": exc.message,
                "retries": exc.retries,
            },
        )

    @application.exception_handler(RequestValidationError)
    async def validation_error_handler(
        request: Request, _: RequestValidationError
    ) -> JSONResponse:
        request_id = getattr(request.state, "request_id", None) or correlation_id_var.get()
        return JSONResponse(
            status_code=400,
            headers={"X-Request-Id": request_id or ""},
            content={
                "requestId": request_id,
                "status": "error",
                "errorCode": AIErrorCode.AI_VALIDATION_ERROR.value,
                "message": "Invalid request payload.",
            },
        )

    @application.exception_handler(Exception)
    async def unexpected_error_handler(request: Request, exc: Exception) -> JSONResponse:
        request_id = getattr(request.state, "request_id", None) or correlation_id_var.get()
        logger.error(
            "Unhandled AI service exception",
            extra={
                "requestId": request_id,
                "errorType": type(exc).__name__,
                "errorCode": AIErrorCode.AI_INTERNAL_ERROR.value,
            },
        )
        return JSONResponse(
            status_code=500,
            headers={"X-Request-Id": request_id or ""},
            content={
                "requestId": request_id,
                "status": "error",
                "errorCode": AIErrorCode.AI_INTERNAL_ERROR.value,
                "message": "Internal AI service error.",
            },
        )

    application.include_router(health_router)
    application.include_router(intelligence_router)
    return application


app = create_app()
