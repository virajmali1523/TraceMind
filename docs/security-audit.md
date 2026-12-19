# TraceMind Security Audit & Hardening Report

## 1. Threat Model & Trust Boundaries

| Boundary | Enforcement Mechanism | Verification Status |
| :--- | :--- | :--- |
| Public Browser <-> NestJS API | JWT Bearer access tokens (`JwtAuthGuard` default-deny) + HttpOnly rotated refresh cookies + CSRF CORS whitelist + Zod/class-validator strict DTOs | Verified in NestJS E2E & Playwright |
| Role & Platform Separation | `SUPER_ADMIN` scoped strictly to 8 `platform:*` governance permissions (zero bypass on client operational/AI routes or `/operations` WS); `ORGANIZATION_ADMIN` & `TEAM_LEADER` tenant/team scoped on web; `FIELD_AGENT` strictly blocked from web login, refresh, and web routes (see [platform-governance-access-model.md](./security/platform-governance-access-model.md)) | Verified (`platform-governance.e2e-spec.ts`, `role-hierarchy-rbac.e2e-spec.ts`, Playwright) |
| NestJS API <-> PostgreSQL | Split migration (`DATABASE_URL`) vs runtime (`RUNTIME_DATABASE_URL`, `tracemind_app`: `NOSUPERUSER NOBYPASSRLS`) credentials; production refuses fallback; transaction-local `set_config(..., true)` across 15 RLS-enforced AI tables | Verified live against PostgreSQL (`verify_pg_rls_and_benchmark.mjs`) |
| NestJS API <-> Python AI Service | `X-Internal-Service-Token` (`@SkipThrottle()`), dedicated `AI_EXECUTION_CONTEXT_SECRET` (production refuses `JWT_ACCESS_SECRET` fallback), short-lived HMAC signed `X-AI-Execution-Context` bound to `X-Request-Id` & `userId` | Verified (`security-and-accuracy.e2e-spec.ts`, `intelligence.e2e-spec.ts`) |
| Python AI Service <-> Gemini API | Server-side `GEMINI_API_KEY` confined to `apps/ai`; bounded tool execution against NestJS allowlist (`AI_TOOL_NAMES`); no DB credentials or arbitrary SQL execution inside `apps/ai` | Verified (`apps/ai/tests`, live smoke test skipped in CI) |
| Real-time Socket.IO (`/operations`) | Strict `CORS_ORIGINS` origin policy (`credentials: true`); JWT verified and active user + active organization revalidated against PostgreSQL on every connection | Audited (`operations.gateway.ts`) |
| Report & Visit Storage | `StorageService` supports local disk and real `@aws-sdk/client-s3` adapter; prefix/path traversal guards (`..`, backslash, org scope), SHA-256 checksum verification, sanitized `Content-Disposition`, `X-Content-Type-Options: nosniff` | Verified against local HTTP S3 server (`security-and-accuracy.e2e-spec.ts`) |

## 2. Database Isolation Coverage (Honest Scope)

- **Live PostgreSQL RLS (`ENABLE` + `FORCE ROW LEVEL SECURITY` for `tracemind_app`)**: Enabled across all 15 AI tables (`ai_conversations`, `ai_messages`, `ai_briefing_schedules`, `ai_briefings`, `anomaly_rule_configurations`, `operational_anomalies`, `anomaly_review_events`, `anomaly_detection_runs`, `operational_recommendations`, `recommendation_review_events`, `recommendation_generation_runs`, `intelligence_report_schedules`, `intelligence_reports`, `intelligence_report_files`, `ai_usage_records`).
- **Application-Layer Authorization Scope**: Core non-AI operational tables (`organizations`, `users`, `roles`, `permissions`, `role_permissions`, `refresh_tokens`, `password_reset_tokens`, `teams`, `team_members`, `customers`, `assignments`, `visits`, `visit_evidences`, `attendance`, `gps_points`, `activity_events`, `notifications`, `audit_logs`) enforce multi-tenant & team scoping via `AuthorizationScopeService` and route guards rather than DB RLS policies, as documented in [rls-policies.sql](../infrastructure/docker/postgres/rls-policies.sql).

## 3. Audit Findings Remediated in Phase 2B.3.7

| Severity | Finding & Root Cause | Resolution Applied | Verification |
| :--- | :--- | :--- | :--- |
| **CRITICAL** | Production DB fallback allowed silent fallback to migration `DATABASE_URL` when `RUNTIME_DATABASE_URL` was omitted | `PrismaService` & `env.validation.ts` throw immediately in `NODE_ENV=production` without `RUNTIME_DATABASE_URL` | `production-hardening.spec.ts` |
| **HIGH** | `AIExecutionContextService` could fall back to `JWT_ACCESS_SECRET` if dedicated secret was unset | Dedicated `AI_EXECUTION_CONTEXT_SECRET` (`>= 32` chars) required when `AI_ENABLED=true` in production; fallback disallowed in prod | `production-hardening.spec.ts` |
| **HIGH** | Socket.IO `/operations` allowed wildcard `*` CORS and skipped DB active-org/user status revalidation | Locked WS CORS to `CORS_ORIGINS`; verified active user & active organization in PostgreSQL on handshake | Static inspection & `typecheck` |
| **MEDIUM** | `resolveRequestId` precedence bug could stringify boolean `false`; `listAnomalyRuns` / `listRecommendationRuns` lacked `ParseUUIDPipe`; `/internal/tools/execute` lacked `@SkipThrottle()` | Fixed precedence check, enforced `ParseUUIDPipe({ optional: true })`, added `@SkipThrottle()` on internal controller | `typecheck`, `security-and-accuracy.e2e-spec.ts` |
| **MEDIUM** | Visit evidence download header lacked sanitization + `nosniff`; `ai_usage_records` lacked RLS | Added sanitized `Content-Disposition` + `X-Content-Type-Options: nosniff`; added migration `20261219113000` with RLS + grants on `ai_usage_records` | Migration deployed & PG RLS verified |
| **MEDIUM** | `report-exporter.service.ts` spreadsheet export risk & PDF footer/Unicode defects; `RedisService.getConnectedClient()` concurrent connect race | Preserved CSV/XLSX formula-injection prefix escaping (`sanitizeSpreadsheetText`), added `toPdfSafeText` + `lineBreak: false` footer fix, deduplicated `connectPromise` in `RedisService` | `recommendations-reports.service.spec.ts` + PDF visual inspect |
| **LOW** | `S3` storage adapter was a stub placeholder; `downloadReportFile` skipped 401 refresh retry; unclosed `setTimeout` timer in briefing timeout race & missing `focus()` in WAI-ARIA tab arrows | Implemented full `@aws-sdk/client-s3` adapter + checksums; wired `tryRefreshAccessToken` in file download; cleared timeout in `.finally()`; added `focus()` sync on `ArrowLeft`/`ArrowRight` tabs | `security-and-accuracy.e2e-spec.ts`, `briefings.e2e-spec.ts`, Playwright |

## 4. Dependency & Secret Hygiene

- Tracked files audit (`git ls-files`) confirms zero tracked `.env` secrets (only `.env.example`).
- `pnpm audit --prod` reports 0 critical advisories and 5 upstream advisories (2 moderate, 3 high) inside `@prisma/config` CLI dependency graph (`deepmerge-ts`, `effect`) and `exceljs` write-side transitive graph (`unzipper`, `uuid`, `glob`). Runtime application code does not expose `exceljs` ZIP extraction to untrusted uploads.
- Python virtualenv passes `pip check` with zero broken dependency requirements.
