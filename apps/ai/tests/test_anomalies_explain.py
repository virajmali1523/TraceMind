import json
from types import SimpleNamespace

import httpx
from pydantic import SecretStr

from app.api.dependencies import get_ai_provider, get_internal_tool_client
from app.main import create_app
from app.providers.gemini import GeminiProvider
from app.tools.executor import InternalToolClient
from app.tools.registry import (
    APPROVED_TOOL_REGISTRY,
    get_allowed_tool_specs,
    validate_tool_arguments,
)
from tests.conftest import make_settings


async def test_internal_anomaly_explain_auth_and_structured_output():
    internal_token = "internal-shared-secret-token-987654"
    settings = make_settings(
        ai_internal_service_token=SecretStr(internal_token),
        ai_max_input_chars=4000,
    )
    app = create_app(settings)

    sample_explanation = {
        "summary": "6 late attendance check-ins occurred in Sales Team 1 over 14 days.",
        "whyReviewNeeded": "Recorded late entries exceeded the configured threshold of 3.",
        "evidenceReferences": ["observedMetric.count = 6", "threshold = 3"],
        "dataLimitations": ["Shift exemption metadata is not modeled separately."],
        "suggestedReviewSteps": ["Review the affected attendance entries with the team leader."],
    }

    class MockModelsAPI:
        async def generate_content(self, **_kwargs):
            return SimpleNamespace(
                text=json.dumps(sample_explanation),
                usage_metadata=SimpleNamespace(
                    prompt_token_count=320, candidates_token_count=84, total_token_count=404
                ),
            )

    provider = GeminiProvider(
        settings,
        client_factory=lambda _k, _t: SimpleNamespace(aio=SimpleNamespace(models=MockModelsAPI())),
    )
    app.dependency_overrides[get_ai_provider] = lambda: provider
    app.dependency_overrides[get_internal_tool_client] = lambda: InternalToolClient(settings)

    payload = {
        "requestId": "anom-explain-req-1",
        "ruleCode": "REPEATED_LATE_ATTENDANCE",
        "category": "ATTENDANCE",
        "severity": "MEDIUM",
        "detectionMethod": "DETERMINISTIC_RULE",
        "title": "Repeated late attendance detected",
        "summary": "6 late attendance records detected in the last 14 days.",
        "scopeLabel": "Demo Org / Sales Team 1",
        "observationStart": "2026-12-04T00:00:00.000Z",
        "observationEnd": "2026-12-18T00:00:00.000Z",
        "observedMetric": {"key": "lateCount", "value": 6, "unit": "records"},
        "baselineMetric": {"key": "threshold", "value": 3, "unit": "records"},
        "evidence": {"lateCount": 6, "windowDays": 14, "threshold": 3},
        "limitations": ["Approved shift exceptions are not tracked in a separate calendar."],
        "maxOutputTokens": 800,
    }

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        unauth = await client.post("/internal/v1/intelligence/anomalies/explain", json=payload)
        assert unauth.status_code == 401

        res = await client.post(
            "/internal/v1/intelligence/anomalies/explain",
            headers={"X-Internal-Service-Token": internal_token},
            json=payload,
        )
        assert res.status_code == 200
        body = res.json()
        assert body["status"] == "ok"
        assert body["provider"] == "gemini"
        assert body["usage"]["totalTokens"] == 404
        assert body["explanation"]["summary"].startswith("6 late attendance")
        assert len(body["explanation"]["suggestedReviewSteps"]) == 1


async def test_internal_anomaly_explain_disabled_returns_503():
    internal_token = "internal-shared-secret-token-987654"
    settings = make_settings(
        ai_enabled=False,
        ai_internal_service_token=SecretStr(internal_token),
    )
    app = create_app(settings)

    payload = {
        "requestId": "anom-explain-disabled",
        "ruleCode": "REPEATED_LATE_ATTENDANCE",
        "category": "ATTENDANCE",
        "severity": "LOW",
        "detectionMethod": "DETERMINISTIC_RULE",
        "title": "Repeated late attendance",
        "summary": "4 late records detected.",
        "scopeLabel": "Demo Org",
        "observationStart": "2026-12-04T00:00:00.000Z",
        "observationEnd": "2026-12-18T00:00:00.000Z",
        "observedMetric": {"key": "lateCount", "value": 4, "unit": "records"},
        "evidence": {"lateCount": 4},
        "limitations": [],
    }

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        res = await client.post(
            "/internal/v1/intelligence/anomalies/explain",
            headers={"X-Internal-Service-Token": internal_token},
            json=payload,
        )
        assert res.status_code == 503


async def test_internal_anomaly_explain_rejects_oversized_evidence():
    internal_token = "internal-shared-secret-token-987654"
    settings = make_settings(ai_internal_service_token=SecretStr(internal_token))
    app = create_app(settings)

    class UnusedModelsAPI:
        async def generate_content(self, **_kwargs):
            raise AssertionError("Should not invoke Gemini when payload exceeds limit")

    provider = GeminiProvider(
        settings,
        client_factory=lambda _k, _t: SimpleNamespace(
            aio=SimpleNamespace(models=UnusedModelsAPI())
        ),
    )
    app.dependency_overrides[get_ai_provider] = lambda: provider
    app.dependency_overrides[get_internal_tool_client] = lambda: InternalToolClient(settings)

    payload = {
        "requestId": "anom-explain-oversize",
        "ruleCode": "REPEATED_LATE_ATTENDANCE",
        "category": "ATTENDANCE",
        "severity": "LOW",
        "detectionMethod": "DETERMINISTIC_RULE",
        "title": "Repeated late attendance",
        "summary": "4 late records detected.",
        "scopeLabel": "Demo Org",
        "observationStart": "2026-12-04T00:00:00.000Z",
        "observationEnd": "2026-12-18T00:00:00.000Z",
        "observedMetric": {"key": "lateCount", "value": 4, "unit": "records"},
        "evidence": {"blob": "x" * 17000},
        "limitations": [],
    }

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        res = await client.post(
            "/internal/v1/intelligence/anomalies/explain",
            headers={"X-Internal-Service-Token": internal_token},
            json=payload,
        )
        assert res.status_code == 400


def test_operational_anomalies_tool_registered_and_allowlisted():
    assert "get_operational_anomalies" in APPROVED_TOOL_REGISTRY
    specs = get_allowed_tool_specs(["get_operational_anomalies", "unauthorized_tool"])
    assert len(specs) == 1
    spec = specs[0]
    assert spec.name == "get_operational_anomalies"
    props = spec.parameters_schema["properties"]
    for key in ("preset", "startDate", "endDate", "organizationId", "teamId", "employeeId"):
        assert key in props

    ok, cleaned, err = validate_tool_arguments(
        "get_operational_anomalies",
        {"preset": "last_7_days", "teamId": "11111111-1111-4111-8111-111111111111"},
        {"get_operational_anomalies"},
    )
    assert ok is True
    assert err is None
    assert cleaned["preset"] == "last_7_days"

    ok_bad, _, err_bad = validate_tool_arguments(
        "drop_database", {}, {"get_operational_anomalies"}
    )
    assert ok_bad is False
    assert "allowlist" in (err_bad or "")
