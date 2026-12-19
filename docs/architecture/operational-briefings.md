# TraceMind — Automated Operational Briefings Architecture (Phase 2B.3.4)

## 1. Overview
Automated Operational Briefings transform authorized TraceMind analytics into structured **DAILY**, **WEEKLY**, **MONTHLY**, and **CUSTOM** management briefings generated **ON_DEMAND** or via **SCHEDULED** BullMQ background jobs.

All authoritative KPI values and period comparisons are computed deterministically by existing `AnalyticsService` methods before Gemini generates explanatory narrative. Neither FastAPI nor Gemini has direct database access or SQL execution capability.

## 2. Database Models & PostgreSQL RLS
- **`ai_briefing_schedules`** (`AIBriefingSchedule`): Stores user-owned schedule cadence (`DAILY`, `WEEKLY`, `MONTHLY`), organization/platform timezone, local HH:MM run time, weekday (`1..7`) / monthday (`1..28`), `enabled` flag (`false` by default), `nextRunAt`, `lastRunAt`, and `lastStatus`.
- **`ai_briefings`** (`AIBriefing`): Stores generation mode (`SCHEDULED` | `ON_DEMAND`), scope (`PLATFORM` | `ORGANIZATION` | `TEAM`), period bounds (`periodStartKey`..`periodEndKey`, `timezone`, `isPartialPeriod`), `cacheKey` (equivalent briefing reuse), unique `schedulePeriodKey` (`<scheduleId>:<start>:<end>` preventing duplicate scheduled runs), `metricSnapshot`, validated `structuredContent`, `isSystemFallback`, `provider`/`model`, `tokenUsage`, and `generationStatus` (`QUEUED`, `GENERATING`, `COMPLETED`, `FAILED`, `CANCELLED`).
- **`notifications`** (`Notification`): Extended non-destructively with nullable `organizationId` (supporting `SUPER_ADMIN` recipients), unique `dedupeKey` (preventing duplicate completion notifications), and `actionUrl` linking directly to `/intelligence?tab=briefings&briefingId=<id>`.
- **Live PostgreSQL RLS**: Migration `20261218140000_ai_briefings_and_real_rls` creates non-superuser `tracemind_app` (`NOSUPERUSER NOBYPASSRLS`) and enables + forces RLS policies on `ai_conversations`, `ai_messages`, `ai_briefings`, and `ai_briefing_schedules`. Transactions using `PrismaService.withActorContext` bind `app.current_user_id`, `app.current_organization_id`, and `app.current_system_role`.

## 3. Deterministic Snapshot, Accuracy Validation & Fallback
1. `BriefingSnapshotService` reuses `AnalyticsService` (`getExecutiveOverview`, `getAttendanceAnalytics`, `getVisitAnalytics`, `getAssignmentAnalytics`, `getWorkforcePerformance`, `getCustomerAnalytics`, and `getPlatformAnalytics` for `SUPER_ADMIN` platform scope), enforcing response byte limits (`AI_BRIEFING_MAX_SNAPSHOT_BYTES`).
2. `BriefingAccuracyValidator` binds authoritative backend KPI cards (`keyMetrics`) directly and verifies Gemini narrative numbers against the snapshot within rounding tolerance, rejecting fabricated metrics or misleading relative-% claims on zero baselines.
3. When AI is disabled (`AI_ENABLED=false`), unreachable, or fails validation on final attempt, `buildDeterministicFallback` writes a clearly labeled `"System-generated summary..."` briefing (`isSystemFallback=true`).

## 4. BullMQ Queues & Timezone / DST Scheduling
- **Queue**: `TRACEMIND_QUEUES.BRIEFING_GENERATION` (`briefing-generation`) processed by `BriefingProcessor` (`concurrency = AI_BRIEFING_MAX_CONCURRENCY`), with exponential backoff (3 attempts, 3000ms base delay) and graceful `OnModuleDestroy` shutdown.
- **Scheduler**: `BriefingSchedulerService` ticks every 60s (`AI_BRIEFING_SCHEDULER_ENABLED=true`, skipped in `NODE_ENV=test`).
  - **DST-safe wall-clock resolution**: `computeNextBriefingRunAt` uses 2-pass UTC convergence across spring-forward and fall-back transitions.
  - **No backlog explosion on downtime**: `nextRunAt` advances cleanly to the next future run slot before enqueuing only the latest completed period.
  - **Runtime revalidation**: `loadValidatedActorForBriefing` rechecks active user status, role, active organization, and `TEAM_LEADER` team assignments prior to execution.

## 5. Role-Based Access & Data Retention
- **SUPER_ADMIN**: Platform-wide (`UTC`) + organization/team drill-down briefings.
- **ORGANIZATION_ADMIN**: Own organization briefings and team-scoped briefings within own organization.
- **TEAM_LEADER**: Strictly currently assigned team-scoped briefings; revoked team memberships immediately deny historical briefing access (`403`).
- **FIELD_AGENT**: Mobile-only; denied access to all briefing, schedule, and intelligence endpoints (`403`).
- Briefings and schedules support soft deletion (`deletedAt`) and cached completed equivalence reuse (`cacheKey`) to avoid duplicate paid AI runs.

## 6. API Endpoints (`/api/v1/intelligence` & `/api/v1/notifications`)
- `GET /intelligence/briefings` — Filterable, paginated briefing list (`briefingType`, `generationStatus`, `scopeType`, `organizationId`, `teamId`, date range).
- `POST /intelligence/briefings/generate` — Reuses cached equivalent briefing or queues async generation job (`202`).
- `GET /intelligence/briefings/:id` / `GET /intelligence/briefings/:id/status` — Authorized briefing detail & polling status.
- `POST /intelligence/briefings/:id/retry` / `DELETE /intelligence/briefings/:id` — Retry failed/cancelled jobs or soft-delete.
- `POST /intelligence/briefings/:id/discuss` — Creates/reuses authorized Ask TraceMind conversation scoped to briefing period/scope without auto-sending a paid Gemini prompt.
- `GET/POST /intelligence/briefing-schedules` & `PATCH/DELETE /intelligence/briefing-schedules/:id` — Manage personal automated schedules.
- `POST /internal/v1/intelligence/briefings/generate` (`apps/ai`) — Internal token-authenticated Gemini structured narrative generator.
- `GET /notifications`, `PATCH /notifications/read-all`, `PATCH /notifications/:id/read` — Deduplicated in-app notifications.

## 7. Environment Controls & Cost Limits
- `AI_BRIEFING_RATE_LIMIT_PER_HOUR` (default `15` per user)
- `AI_BRIEFING_ORG_SCHEDULED_PER_DAY` (default `25` per organization)
- `AI_BRIEFING_MAX_CONCURRENCY` (default `3`)
- `AI_BRIEFING_MAX_SNAPSHOT_BYTES` (default `24576`)
- `AI_BRIEFING_MAX_OUTPUT_TOKENS` (default `1800`)
- `AI_BRIEFING_JOB_TIMEOUT_MS` (default `45000`)
- `AI_BRIEFING_SCHEDULER_ENABLED` (default `true`)
- `AI_MAX_BRIEFING_SNAPSHOT_CHARS` (`apps/ai`, default `28000`)

## 8. Testing Procedures
- **Python**: `apps/ai/.venv/bin/pytest apps/ai/tests -v && apps/ai/.venv/bin/ruff check apps/ai`
- **NestJS Unit & E2E (mocked)**: `pnpm --filter @tracemind/api test && pnpm --filter @tracemind/api test:e2e`
- **Next.js**: `pnpm --filter @tracemind/web typecheck && pnpm --filter @tracemind/web lint && pnpm --filter @tracemind/web build`
- **Live PostgreSQL RLS, BullMQ & Gemini**: Execute isolated fixture verification against Docker `tracemind-postgres`, `tracemind-redis`, and running `apps/ai` (`--env-file apps/ai/.env`), always cleaning fixture entities in `finally`.
