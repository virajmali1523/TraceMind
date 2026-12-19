# TraceMind AI Infrastructure Architecture (Phase 2B.3.1)

## Overview

TraceMind uses a strict **backend-for-frontend + isolated internal AI microservice** architecture:

```text
Next.js (/intelligence UI)
  │  JWT Cookie / Bearer Token
  ▼
NestJS API (/api/v1/intelligence/*)  [Authorization, Tenant Isolation, Rate Limiting]
  │  HTTPS / Internal Docker Network + X-Internal-Service-Token + X-Request-Id
  ▼
Python FastAPI (apps/ai)               [Provider Abstraction, Input/Token Caps, Retries]
  │  google-genai SDK (GEMINI_API_KEY kept strictly here)
  ▼
Google Gemini API
```

## Trust & Security Boundaries

1. **Public Boundary (`Next.js` -> `NestJS`)**:
   - Protected by `JwtAuthGuard`, `PlatformAccessGuard` (`@AllowPlatforms('web')`), `RolesGuard`, and `PermissionsGuard` (`PERMISSIONS.INTELLIGENCE_READ`).
   - `FIELD_AGENT` accounts are blocked from web intelligence routes.
   - `GET /api/v1/intelligence/status` returns tenant-safe availability messages to `ORGANIZATION_ADMIN` and `TEAM_LEADER`, and attaches `diagnostics` **only** when `user.role === 'SUPER_ADMIN'`.
   - `POST /api/v1/intelligence/smoke-test` is restricted strictly via `@Roles(SystemRole.SUPER_ADMIN)`.
2. **Internal Boundary (`NestJS` -> `apps/ai`)**:
   - Authenticated via `X-Internal-Service-Token` checked with constant-time `hmac.compare_digest` in Python.
   - Correlation IDs (`X-Request-Id` / `X-Correlation-Id`) propagate end-to-end across NestJS and FastAPI.
   - Request bodies are bounded to 64 KB at middleware level and schema-validated with Pydantic `extra='forbid'` for the smoke test.
   - In Docker production deployments, `apps/ai` binds only on the private `tracemind_internal` network (`expose: 8000`, never `ports:`), and production traffic between hosts/clusters must terminate over mutual TLS or encrypted private VPC networking.
3. **Database & Secret Isolation**:
   - `apps/ai` has **zero** database credentials (`DATABASE_URL`, Redis passwords) and never performs arbitrary SQL generation or direct database queries.
   - `GEMINI_API_KEY` exists solely inside `apps/ai`; neither NestJS nor Next.js reads or exposes it.
   - Structured JSON logging includes `SecretRedactionFilter` stripping Google `AIza...` keys, `Bearer` tokens, and registered runtime secrets.

## Provider Abstraction (`apps/ai/app/providers/`)

`AIProvider` (`base.py`) defines:

- `provider_name`
- `validate_configuration()`
- `generate_text(ProviderGenerationRequest)`
- `generate_structured(ProviderGenerationRequest)`

`GeminiProvider` (`gemini.py`) implements this contract using `google-genai`:

- Configurable model (`GEMINI_MODEL`, default `gemini-2.5-flash`), rejecting deprecated families (`gemini-1.0*`, `gemini-pro*`).
- Hard timeout enforcement via `HttpOptions.timeout` + `asyncio.wait_for`.
- Capped output tokens (`min(requested, AI_MAX_OUTPUT_TOKENS)`) and input length (`AI_MAX_INPUT_CHARS`).
- Bounded exponential backoff retries (`AI_MAX_RETRIES`) strictly for transient failures (`408`, `429`, `5xx`, timeouts, network errors); permanent auth (`401`/`403`) and validation (`400`) failures fail immediately without retrying.
- Real provider token counts normalized from `usage_metadata` without fabrication when omitted.

## Normalized Error Taxonomy (`AIErrorCode`)

- `AI_DISABLED` — Feature flag `AI_ENABLED=false`
- `AI_NOT_CONFIGURED` — Missing `GEMINI_API_KEY` or internal service configuration
- `AI_SERVICE_UNAVAILABLE` — Internal service unreachable or upstream `5xx`
- `AI_PROVIDER_TIMEOUT` — Timeout between NestJS <-> FastAPI or FastAPI <-> Gemini
- `AI_RATE_LIMITED` — Provider HTTP 429 quota/rate limit
- `AI_PROVIDER_AUTH_ERROR` — Invalid Gemini key or internal service credential mismatch
- `AI_INVALID_RESPONSE` — Empty model output, invalid structured JSON, or schema mismatch
- `AI_INTERNAL_ERROR` — Unhandled unexpected failure

## Readiness for Phase 2B.3.2+

Future capabilities will build cleanly on top of this boundary:

- NestJS will fetch and sanitize **tenant-scoped, pre-aggregated operational metrics** from PostgreSQL via `AuthorizationScopeService` and forward typed summary payloads to new `/internal/v1/...` FastAPI endpoints.
- Planned endpoints: daily operational summary generation, anomaly insights, and natural-language analytics tools gated by role permissions and organization isolation.
