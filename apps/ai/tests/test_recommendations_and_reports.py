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


async def test_internal_recommendation_enhance_auth_and_structured_output():
    internal_token = "internal-shared-secret-token-987654"
    settings = make_settings(
        ai_internal_service_token=SecretStr(internal_token),
        ai_max_input_chars=4000,
    )
    app = create_app(settings)

    sample_enhancement = {
        "explanation": "Sales Team 1 recorded 5 repeated late attendances over 14 days.",
        "whyRelevant": "Exceeds the threshold of 3 late check-ins and impacts punctuality rate.",
        "evidenceReferences": ["lateCount = 5", "threshold = 3"],
        "suggestedReviewSteps": [
            "Review check-in timestamps with Team Leader 1.",
            "Confirm whether shift exemptions apply.",
        ],
        "limitations": ["Leave and shift exemption calendars are not tracked separately."],
    }

    class MockModelsAPI:
        async def generate_content(self, **_kwargs):
            return SimpleNamespace(
                text=json.dumps(sample_enhancement),
                usage_metadata=SimpleNamespace(
                    prompt_token_count=260, candidates_token_count=90, total_token_count=350
                ),
            )

    provider = GeminiProvider(
        settings,
        client_factory=lambda _k, _t: SimpleNamespace(aio=SimpleNamespace(models=MockModelsAPI())),
    )
    app.dependency_overrides[get_ai_provider] = lambda: provider
    app.dependency_overrides[get_internal_tool_client] = lambda: InternalToolClient(settings)

    payload = {
        "requestId": "rec-enhance-req-1",
        "ruleCode": "REVIEW_REPEATED_LATE_ATTENDANCE",
        "ruleVersion": 1,
        "category": "ATTENDANCE",
        "priority": "MEDIUM",
        "title": "Review repeated late attendance in Sales Team 1",
        "summary": "5 late attendance entries recorded across 14 days (threshold: 3).",
        "scopeLabel": "Demo Org / Sales Team 1",
        "reportingPeriodStart": "2026-12-04T00:00:00.000Z",
        "reportingPeriodEnd": "2026-12-18T00:00:00.000Z",
        "metricReferences": [
            {
                "metricKey": "lateCount",
                "label": "Late Check-ins",
                "value": 5,
                "unit": "records",
                "periodLabel": "2026-12-04..2026-12-18",
                "scopeLabel": "Sales Team 1",
            }
        ],
        "suggestedActions": ["Review late check-in timestamps with Team Leader 1."],
        "limitations": ["Leave and holiday calendars are unavailable."],
        "maxOutputTokens": 800,
    }

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        unauth = await client.post(
            "/internal/v1/intelligence/recommendations/enhance", json=payload
        )
        assert unauth.status_code == 401

        res = await client.post(
            "/internal/v1/intelligence/recommendations/enhance",
            headers={"X-Internal-Service-Token": internal_token},
            json=payload,
        )
        assert res.status_code == 200
        body = res.json()
        assert body["status"] == "ok"
        assert body["provider"] == "gemini"
        assert body["usage"]["totalTokens"] == 350
        assert body["enhancement"]["explanation"].startswith("Sales Team 1 recorded 5")
        assert len(body["enhancement"]["suggestedReviewSteps"]) == 2


async def test_internal_recommendation_enhance_disabled_returns_503():
    internal_token = "internal-shared-secret-token-987654"
    settings = make_settings(
        ai_enabled=False,
        ai_internal_service_token=SecretStr(internal_token),
    )
    app = create_app(settings)

    payload = {
        "requestId": "rec-enhance-req-disabled",
        "ruleCode": "REVIEW_OVERDUE_ASSIGNMENTS",
        "ruleVersion": 1,
        "category": "ASSIGNMENT",
        "priority": "HIGH",
        "title": "Review overdue assignments",
        "summary": "4 overdue assignments detected.",
        "scopeLabel": "Demo Org",
        "reportingPeriodStart": "2026-12-04T00:00:00.000Z",
        "reportingPeriodEnd": "2026-12-18T00:00:00.000Z",
        "metricReferences": [],
        "suggestedActions": [],
        "limitations": [],
    }

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        res = await client.post(
            "/internal/v1/intelligence/recommendations/enhance",
            headers={"X-Internal-Service-Token": internal_token},
            json=payload,
        )
        assert res.status_code == 503


async def test_internal_report_generate_auth_and_structured_output():
    internal_token = "internal-shared-secret-token-987654"
    settings = make_settings(
        ai_internal_service_token=SecretStr(internal_token),
        ai_max_input_chars=4000,
    )
    app = create_app(settings)

    sample_narrative = {
        "executiveSummary": (
            "Attendance rate reached 85.0% across Demo Org with 12 completed visits."
        ),
        "keyFindings": [
            "Attendance rate improved to 85.0% from 80.0% in the prior period.",
            "12 visits were completed with 83.3% verification rate.",
        ],
        "periodComparisonSummary": "Attendance improved by 5.0 percentage points versus baseline.",
        "positiveObservations": ["Geofence compliance remained above 90%."],
        "attentionRequired": ["3 overdue assignments require manager follow-up."],
        "recommendationHighlights": ["Review overdue assignments in Sales Team 2."],
        "dataLimitations": ["Leave and holiday calendars are unavailable."],
        "managementReviewSuggestions": ["Audit pending visit verification items with team leads."],
    }

    class MockModelsAPI:
        async def generate_content(self, **_kwargs):
            return SimpleNamespace(
                text=json.dumps(sample_narrative),
                usage_metadata=SimpleNamespace(
                    prompt_token_count=410, candidates_token_count=145, total_token_count=555
                ),
            )

    provider = GeminiProvider(
        settings,
        client_factory=lambda _k, _t: SimpleNamespace(aio=SimpleNamespace(models=MockModelsAPI())),
    )
    app.dependency_overrides[get_ai_provider] = lambda: provider
    app.dependency_overrides[get_internal_tool_client] = lambda: InternalToolClient(settings)

    payload = {
        "requestId": "rep-gen-req-1",
        "reportType": "EXECUTIVE_PERFORMANCE",
        "scopeType": "ORGANIZATION",
        "scopeLabel": "Demo Org",
        "period": {
            "startDate": "2026-12-01",
            "endDate": "2026-12-15",
            "prevStartDate": "2026-11-16",
            "prevEndDate": "2026-11-30",
            "timezone": "Asia/Kolkata",
            "isPartialPeriod": False,
        },
        "reportSnapshot": {
            "kpis": {
                "attendanceRate": {"current": 85.0, "previous": 80.0, "delta": 5.0},
                "completedVisits": {"current": 12, "previous": 10, "delta": 2},
                "overdueAssignments": {"current": 3, "previous": 2, "delta": 1},
            }
        },
        "maxOutputTokens": 1800,
    }

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        unauth = await client.post("/internal/v1/intelligence/reports/generate", json=payload)
        assert unauth.status_code == 401

        res = await client.post(
            "/internal/v1/intelligence/reports/generate",
            headers={"X-Internal-Service-Token": internal_token},
            json=payload,
        )
        assert res.status_code == 200
        body = res.json()
        assert body["status"] == "ok"
        assert body["provider"] == "gemini"
        assert body["usage"]["totalTokens"] == 555
        assert "85.0%" in body["narrative"]["executiveSummary"]
        assert len(body["narrative"]["keyFindings"]) == 2


async def test_recommendation_and_report_tools_registered_in_allowlist():
    assert "get_operational_recommendations" in APPROVED_TOOL_REGISTRY
    assert "get_intelligence_report_summary" in APPROVED_TOOL_REGISTRY

    allowed = {"get_operational_recommendations", "get_intelligence_report_summary"}
    specs = get_allowed_tool_specs(list(allowed))
    assert {s.name for s in specs} == allowed

    ok_rec, args_rec, err_rec = validate_tool_arguments(
        "get_operational_recommendations",
        {"preset": "last_30_days"},
        allowed,
    )
    assert ok_rec is True
    assert err_rec is None
    assert args_rec["preset"] == "last_30_days"

    ok_rep, args_rep, err_rep = validate_tool_arguments(
        "get_intelligence_report_summary",
        {"preset": "last_7_days"},
        allowed,
    )
    assert ok_rep is True
    assert err_rep is None
    assert args_rep["preset"] == "last_7_days"

    ok_disallowed, _, err_disallowed = validate_tool_arguments(
        "get_operational_recommendations",
        {"preset": "last_30_days"},
        {"get_operational_overview"},
    )
    assert ok_disallowed is False
    assert err_disallowed is not None
