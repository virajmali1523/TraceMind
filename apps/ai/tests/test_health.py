import httpx
from pydantic import SecretStr

from app.main import create_app
from tests.conftest import make_settings


async def test_health_live_returns_ok_without_auth():
    app = create_app(make_settings(ai_enabled=False, ai_internal_service_token=SecretStr("")))
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.get("/health/live")

    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["service"] == "tracemind-ai"


async def test_health_ready_reflects_disabled_not_configured_and_ready():
    disabled_app = create_app(
        make_settings(ai_enabled=False, ai_internal_service_token=SecretStr(""))
    )
    unconfigured_app = create_app(make_settings(ai_enabled=True, gemini_api_key=SecretStr("")))
    ready_app = create_app(make_settings(ai_enabled=True))

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=disabled_app), base_url="http://test"
    ) as client:
        disabled_res = await client.get("/health/ready")
    assert disabled_res.status_code == 200
    assert disabled_res.json()["status"] == "disabled"
    assert disabled_res.json()["ready"] is False
    assert disabled_res.json()["errorCode"] == "AI_DISABLED"

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=unconfigured_app), base_url="http://test"
    ) as client:
        unconfigured_res = await client.get("/health/ready")
    assert unconfigured_res.status_code == 200
    assert unconfigured_res.json()["status"] == "not_configured"
    assert unconfigured_res.json()["ready"] is False
    assert unconfigured_res.json()["errorCode"] == "AI_NOT_CONFIGURED"

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=ready_app), base_url="http://test"
    ) as client:
        ready_res = await client.get("/health/ready")
    assert ready_res.status_code == 200
    assert ready_res.json()["status"] == "ready"
    assert ready_res.json()["ready"] is True
    assert ready_res.json()["errorCode"] is None
