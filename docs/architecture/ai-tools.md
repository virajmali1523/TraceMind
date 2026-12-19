# TraceMind Authorized AI Tools & Analytics Integration (Phase 2B.3.2)

## 1. AI Tool Architecture

```text
Authenticated Web User (SUPER_ADMIN | ORGANIZATION_ADMIN | TEAM_LEADER)
  │  POST /api/v1/intelligence/query
  ▼
NestJS IntelligenceController & IntelligenceService
  │  1. JWT, Platform ('web'), Roles, Permissions, Per-User/Org Quotas
  │  2. Mint short-lived HMAC-signed AIExecutionContext (60s TTL, jti, maxToolCalls)
  ▼  POST /internal/v1/intelligence/query (X-Internal-Service-Token + X-Request-Id)
Python FastAPI IntelligenceService & GeminiProvider
  │  3. Register ONLY role-allowed FunctionDeclarations for this request
  │  4. Send user question + default filter context to Gemini
  ▼  Gemini returns FunctionCall(name, args)
FastAPI InternalToolClient
  │  5. Validate allowlist + Pydantic strict argument schema (no arbitrary SQL/names)
  ▼  POST /api/v1/intelligence/internal/tools/execute
     (X-Internal-Service-Token + X-AI-Execution-Context + X-Request-Id)
NestJS InternalIntelligenceController + InternalToolExecutionGuard
  │  6. Constant-time token verify + HMAC context verify + TTL/replay count check
  │  7. Re-validate live DB user status, role, org status, and permissions
  │  8. Execute existing AnalyticsService with server-derived tenant/team scope
  │  9. Minimize/sanitize fields & cap payload bytes (`ai-tool-sanitizer.ts`)
  ▼  Wrapped as untrusted_database_data to Gemini -> Grounded response returned
```

## 2. Centralized Tool Registry & Role Access Matrix

| Tool Name | Underlying Analytics Method | `SUPER_ADMIN` | `ORGANIZATION_ADMIN` | `TEAM_LEADER` | `FIELD_AGENT` |
|---|---|:---:|:---:|:---:|:---:|
| `get_operational_overview` | `AnalyticsService.getExecutiveOverview` | Yes | Own Org | Own Teams | Denied |
| `get_attendance_analytics` | `AnalyticsService.getAttendanceAnalytics` | Yes | Own Org | Own Teams | Denied |
| `get_visit_analytics` | `AnalyticsService.getVisitAnalytics` | Yes | Own Org | Own Teams | Denied |
| `get_assignment_analytics` | `AnalyticsService.getAssignmentAnalytics` | Yes | Own Org | Own Teams | Denied |
| `get_workforce_performance` | `AnalyticsService.getWorkforcePerformance` | Yes | Own Org | Own Teams | Denied |
| `get_customer_analytics` | `AnalyticsService.getCustomerAnalytics` | Yes | Own Org | Team-Engaged Only | Denied |
| `get_platform_analytics` | `AnalyticsService.getPlatformAnalytics` | **Yes** | **Denied** | **Denied** | Denied |
| `get_available_filters` | `AnalyticsService.getFilterOptions` (bounded) | Yes | Own Org | Own Teams | Denied |

## 3. Tool Input & Output Contracts

- **Base Analytics Arguments** (strictly `.strict()` in Zod / `extra="forbid"` in Pydantic):
  - `preset`: `today | yesterday | last_7_days | last_30_days | this_month | last_month | custom`
  - `startDate`, `endDate`: `YYYY-MM-DD` (max 366 days enforced by `resolveAnalyticsDateWindow`)
  - `organizationId`: UUID (accepted only for `SUPER_ADMIN`; non-super-admins have tenant derived from authenticated session and cross-org overrides rejected with `403 Forbidden`)
  - `teamId`, `employeeId`, `customerId`: UUID (independently scope-verified against DB ownership)
- **`get_available_filters` Additions**:
  - `search`: optional string (`<= 80` chars) for resolving entity names to UUIDs inside authorized scope
  - `limit`: integer (`1..25`, default `15`) preventing bulk enumeration
- **Public Query Endpoint (`POST /api/v1/intelligence/query`)**:
  - Request: `{ question: string (1..1000), filters?: AIQueryFilterInput }`
  - Response: `{ requestId, status ('ok' | 'clarification_needed' | 'refused' | 'error'), answer, dataSources[], appliedFilters, relevantDateRange, limitations[], usage, latencyMs }`
  - Documented in Swagger (`/api/docs` in non-production); internal `/api/v1/intelligence/internal/tools/execute` is excluded from Swagger via `@ApiExcludeController()`.

## 4. Security Boundaries & Data Minimization

- **Internal Execution Context**: HMAC-SHA256 signed payload containing `{ jti, requestId, sub, organizationId, role, allowedTools, maxToolCalls, iat, exp }`. Verified on every tool callback along with `X-Internal-Service-Token`, replay budget (`callsUsed <= maxToolCalls`), and live PostgreSQL active user/organization revalidation.
- **Data Minimization (`apps/api/src/modules/intelligence/ai-tool-sanitizer.ts`)**:
  - Never emits emails, passwords, phone numbers, raw GPS coordinates, visit evidence files, IP addresses, or audit payloads.
  - Truncates employee/customer/organization arrays (max 15–25 entries) and enforces `AI_MAX_TOOL_RESPONSE_BYTES` (`16384` default).
  - Tool outputs returned to Gemini are wrapped under `untrusted_database_data` with explicit prompt-injection resistance notice.
- **Log Redaction**: NestJS `LoggerModule` redacts `authorization`, `cookie`, `x-internal-service-token`, and `x-ai-execution-context`. Python `SecretRedactionFilter` redacts API keys (`AIza...`, `AQ....`), `Bearer` tokens, and configured runtime secrets.

## 5. Gemini Model & Cost / Execution Limits

- **Default Model**: `gemini-3.5-flash-lite` (verified live with `google-genai==3.11.1` function calling; configurable via `GEMINI_MODEL`).
- **Execution Limits**:
  - Max input characters: `AI_MAX_INPUT_CHARS=4000` (API DTO `question` max 1000 chars)
  - Max output tokens: `AI_MAX_OUTPUT_TOKENS=2048`
  - Max tool calls per query: `AI_MAX_TOOL_CALLS=6`
  - Max orchestration rounds: `AI_MAX_ORCHESTRATION_ROUNDS=4`
  - Tool callback timeout: `AI_TOOL_TIMEOUT_MS=8000` ms
  - Overall query timeout: `AI_REQUEST_TIMEOUT_MS=30000` ms
  - Per-user concurrency cap: `AI_MAX_QUERY_CONCURRENCY=2`
  - Per-user / per-org query rate limits: `AI_QUERY_RATE_LIMIT_PER_MIN=20`, `AI_ORG_RATE_LIMIT_PER_MIN=100`
  - FastAPI concurrency semaphore: `AI_MAX_CONCURRENT_REQUESTS=8`

## 6. Testing Procedures

```bash
# Python AI unit, tool registry, and orchestration tests
pnpm ai:test
pnpm ai:lint

# NestJS unit, E2E security, typecheck, lint, and build
pnpm --filter @tracemind/api typecheck
pnpm --filter @tracemind/api lint
pnpm --filter @tracemind/api build
pnpm --filter @tracemind/api test
pnpm --filter @tracemind/api test:e2e

# Next.js typecheck, lint, and production build
pnpm --filter @tracemind/web typecheck
pnpm --filter @tracemind/web lint
pnpm --filter @tracemind/web exec next build --webpack
```

## 7. Known Limitations

- No persistent chat session history or conversational memory yet (stateless single-turn queries in Phase 2B.3.2; multi-turn UX belongs to Phase 2B.3.3).
- In-memory rate buckets and `jti` call-count tracking apply per NestJS instance (Redis-backed distributed counters can be wired in multi-instance production deployments).
- Missing attendance records cannot be classified as `ABSENT` without future holiday/leave calendar models; responses report `missingDays` distinctly from recorded `absentDays`.
