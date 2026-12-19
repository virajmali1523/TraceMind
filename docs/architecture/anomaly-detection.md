# TraceMind Intelligent Operational Anomaly Detection Architecture

## 1. Hybrid Three-Layer Architecture

TraceMind's Operational Anomaly Detection Engine separates **detection** from **natural-language explanation** across three layers so management findings are always deterministic, auditable, and functional even when Gemini is disabled or unreachable:

1. **Layer 1 — Deterministic Rule Engine (`AnomalyDetectionEngineService`)**
   - Evaluates explicit business rules configured per organization over persisted operational tables (`attendance`, `visits`, `assignments`, `customers`, `teams`, `users`).
   - Uses single-pass batched organization queries bounded by `AI_ANOMALY_MAX_WINDOW_DAYS` (default `90`).
2. **Layer 2 — Statistical Baseline Engine (`anomaly-statistics.util.ts`)**
   - Evaluates deviations against historical organization/team/customer baselines using **Median**, **Median Absolute Deviation (MAD)** (`modifiedZScore = 0.6745 * (x - median) / MAD`), and **Interquartile Range (IQR)** (`lowerFence = Q1 - 1.5 * IQR`).
   - Enforces strict **cold-start safeguards** (`INSUFFICIENT_DATA` when comparable historical windows `< minimumSampleSize`), **zero-baseline protection** (suppresses decline triggers when baseline median `<= 0`), and minimum absolute change floors so low-volume denominators never trigger noisy alerts.
3. **Layer 3 — On-Demand AI Explanation Engine (`POST /api/v1/intelligence/anomalies/:id/explain` -> FastAPI -> Gemini)**
   - Optional and triggered only on explicit manager request (or regenerated explicitly).
   - Receives **only sanitized, minimized observation evidence** (no direct DB access, no raw PII such as email/phone/IP/tokens).
   - Enforces neutral operational phrasing (`DISALLOWED_JUDGMENT_TERMS` guardrail rejects punitive/fraud/termination phrasing and substitutes a deterministic system-generated explanation).
   - Falls back cleanly to a deterministic `SYSTEM_FALLBACK` explanation whenever Gemini is disabled, unavailable, rate-limited, or times out.

---

## 2. Anomaly Rules Registry (17 Versioned Rules)

Every rule lives in `apps/api/src/modules/intelligence/anomaly-rule-registry.ts` with Zod-validated thresholds, window bounds, sample-size bounds, and automatic configuration versioning on update.

### Attendance Rules (5)
1. **`REPEATED_LATE_ATTENDANCE`** (`DETERMINISTIC_RULE`, Employee)
   - *Condition*: `count(status = LATE)` in window `>= minLateCount` (default `3`, window `14d`, `minSample = 3`). `HIGH` at `>= highSeverityCount` (`5`), else `MEDIUM`.
2. **`MISSING_PUNCH_OUT`** (`DETERMINISTIC_RULE`, Employee)
   - *Condition*: Records with `punchInAt != null AND punchOutAt == null` excluding today's shift until `organization.workdayEndHour + graceHoursAfterWorkday` (`+3h`) passes. Triggers at `>= minIncompleteCount` (`2`, window `7d`).
3. **`SHORT_RECORDED_WORK_DURATION`** (`DETERMINISTIC_RULE`, Employee)
   - *Condition*: Completed (`punchOutAt != null`) entries **excluding `status = HALF_DAY`** whose `totalMinutes < minDurationMinutes` (`240` min). Triggers at `>= minShortCount` (`2`, window `14d`, `minSample = 3`).
4. **`MISSING_ATTENDANCE_RECORDS`** (`DETERMINISTIC_RULE`, Employee)
   - *Condition*: Calendar days from yesterday backwards (excluding current day and days before `user.createdAt`) lacking any attendance row `>= minMissingDays` (`3`, window `14d`, `minSample = 5`).
   - *Limitation & Guardrail*: Explicitly separates **unlogged days** from confirmed `ABSENT`; weekend schedules, public holidays, and approved leave calendars are not modeled in the schema, so severity is capped at `MEDIUM`.
5. **`ATTENDANCE_RATE_DECLINE`** (`STATISTICAL_BASELINE`, Team)
   - *Condition*: Current window attendance rate (`(PRESENT + LATE + HALF_DAY) / totalRecorded`) compared via Median/MAD/IQR against prior windows (`>= minBaselineWeeks = 3`, drop `>= dropPercentagePoints = 15`).

### Visit Rules (6)
6. **`REPEATED_REJECTED_VISITS`** (`DETERMINISTIC_RULE`, Employee) — `verificationStatus = REJECTED >= 2` (window `14d`, excludes `PENDING`).
7. **`HIGH_VISIT_REJECTION_RATE`** (`DETERMINISTIC_RULE`, Team) — `REJECTED / reviewedVisits >= 25%` with `minSample >= 5` (`PENDING` excluded from numerator/denominator).
8. **`HIGH_MISSED_VISIT_RATE`** (`DETERMINISTIC_RULE`, Team) — `status = MISSED` or overdue `SCHEDULED` visits past `scheduledGraceHours` (`6h`), `CANCELLED` excluded, rate `>= 20%`, `minSample >= 5`.
9. **`REPEATED_GEOFENCE_VERIFICATION_FAILURE`** (`DETERMINISTIC_RULE`, Employee) — Checked-in/out visits with `isWithinGeofence = false >= 3` (`minSample = 3`). Explicit limitation notes GPS drift / customer pin inaccuracy (never infers fraud).
10. **`INCOMPLETE_VISIT_CHECKOUT`** (`DETERMINISTIC_RULE`, Employee) — `status = CHECKED_IN AND checkedOutAt == null` open past `graceHoursOpen` (`12h`).
11. **`VISIT_COMPLETION_DECLINE`** (`STATISTICAL_BASELINE`, Team) — Completed (`CHECKED_OUT`) visits vs prior windows Median/MAD/IQR (`>= 3` baseline windows, drop `>= 30%`, `minAbsoluteDrop = 2`).

### Assignment Rules (4)
12. **`REPEATED_OVERDUE_ASSIGNMENTS`** (`DETERMINISTIC_RULE`, Employee) — Open (`PENDING`/`ASSIGNED`/`IN_PROGRESS`) past `dueAt` `>= 3` (`CANCELLED` and `COMPLETED` excluded).
13. **`HIGH_OVERDUE_ASSIGNMENT_RATE`** (`DETERMINISTIC_RULE`, Team) — Team overdue open + past-due ratio `>= 25%` with `minSample >= 5`.
14. **`HIGH_PRIORITY_ASSIGNMENT_OVERDUE`** (`DETERMINISTIC_RULE`, Employee) — `priority IN (HIGH, URGENT)` open assignments past `dueAt + graceHours (24h)`.
15. **`ASSIGNMENT_COMPLETION_DECLINE`** (`STATISTICAL_BASELINE`, Team) — Verified completions using strictly `completedAt` (never `updatedAt`) vs historical Median/MAD/IQR (`>= 3` windows, drop `>= 30%`, `minAbsoluteDrop = 2`).

### Workforce & Customer Rules (2)
16. **`WORKLOAD_IMBALANCE`** (`STATISTICAL_BASELINE`, Team) — Compares open active assignments across active `FIELD_AGENT` members **within the same team** (`>= minTeamAgents = 3`, `minSample = 6`). Flags when `maxCount / max(1, median) >= 2.0` and `maxCount - minCount >= 3`.
17. **`CUSTOMER_ACTIVITY_DECLINE`** (`STATISTICAL_BASELINE`, Customer) — Compares current window visits (excluding `CANCELLED`) vs prior window visits (`windowDays = 30`). Evaluates **only customers with `>= 4` prior baseline visits** (cold-start safe).

---

## 3. Database Schema, Deduplication & PostgreSQL Runtime Security

### Anomaly Models (`apps/api/prisma/schema.prisma`)
- `AnomalyRuleConfiguration`: Per-organization threshold/window/sample overrides + auto-incremented `version`.
- `OperationalAnomaly`: Detected observations keyed by deterministic `fingerprint = "{orgId}:{ruleCode}:{entityKey}"` and `evidenceHash` (SHA-256 of ruleVersion + severity + metrics + evidence). Stores `occurrenceCount`, `firstDetectedAt`, `lastDetectedAt`, `status`, `aiExplanation`, `explanationStatus`, and review audit metadata.
- `AnomalyReviewEvent`: Immutable status transition timeline (`previousStatus`, `newStatus`, `reviewNotes`, `actorUserId`).
- `AnomalyDetectionRun`: Background execution audit records (`triggerType`, `status`, `evaluatedRuleCount`, `detectedCount`, `skippedCount`, `insufficientDataCount`, `failureMetadata`).

### Deduplication & Recurrence Rules
- **Same fingerprint + unchanged `evidenceHash` while `OPEN` / `ACKNOWLEDGED` / `UNDER_REVIEW`**: Updates `lastDetectedAt` only (`occurrenceCount` stays flat, no duplicate notifications).
- **Same fingerprint + changed `evidenceHash`**: Increments `occurrenceCount`, refreshes metrics/evidence, resets stale `explanationStatus` to `NOT_REQUESTED`. If previously `RESOLVED` or `DISMISSED`, automatically reopens to `OPEN`, clears `resolvedAt`, records a `AnomalyReviewEvent` system note, and triggers deduplicated management alerts (`anomaly-{id}-occ-{occ}-u-{userId}`).

### Least-Privilege Runtime DB & Live RLS (`tracemind_app`)
- **Migration vs Runtime Split**: Schema migrations run with the owner role (`DATABASE_URL`), while NestJS/BullMQ runtime prefers `RUNTIME_DATABASE_URL` (`tracemind_app`: `NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`, denied access to `_prisma_migrations`, provisioned via `infrastructure/scripts/setup-runtime-db-role.sh` + `RUNTIME_DB_PASSWORD`).
- **Transaction-Local RLS (`withPrismaRls` in `apps/api/src/database/rls.util.ts`)**: Wraps queries on all RLS-protected tables inside `PrismaService.withActorContext(...)` setting `app.current_user_id`, `app.current_organization_id`, and `app.current_system_role` locally (`set_config(..., true)`).
- **RLS-Protected Tables (`ENABLE + FORCE ROW LEVEL SECURITY`, 8 total)**: `ai_conversations`, `ai_messages`, `ai_briefings`, `ai_briefing_schedules`, `anomaly_rule_configurations`, `operational_anomalies`, `anomaly_review_events`, `anomaly_detection_runs`.
- **Application-Authorized Core Tables (17 total)**: `users`, `organizations`, `roles`, `permissions`, `role_permissions`, `refresh_tokens`, `password_reset_tokens`, `teams`, `team_members`, `customers`, `assignments`, `visits`, `visit_evidences`, `attendance`, `gps_points`, `activity_events`, `notifications`, `audit_logs` (enforced by `AuthorizationScopeService`, NestJS guards, and scoped Prisma filters).

---

## 4. Queueing, Scheduling, Lifecycle & API Surface

- **Queue**: BullMQ `anomaly-detection` (`TRACEMIND_QUEUES.ANOMALY_DETECTION`, concurrency bounded by `AI_ANOMALY_MAX_CONCURRENCY`).
- **Scheduler**: `AnomalySchedulerService` runs on a configurable cron interval (`AI_ANOMALY_SCHEDULER_ENABLED`, `AI_ANOMALY_EVALUATION_INTERVAL_MIN`) using Redis distributed per-organization interval locks (`ai:anomaly:sched:org:{orgId}:{bucket}`) to avoid duplicate scheduled evaluations.
- **Review State Machine**:
  - `OPEN -> ACKNOWLEDGED | UNDER_REVIEW | RESOLVED | DISMISSED`
  - `ACKNOWLEDGED -> UNDER_REVIEW | RESOLVED | DISMISSED | OPEN`
  - `UNDER_REVIEW -> RESOLVED | DISMISSED | OPEN`
  - `RESOLVED | DISMISSED -> OPEN`
  - Resolving, dismissing, or reopening requires `reviewNotes` (`>= 5` characters). All transitions record `AnomalyReviewEvent` and `AuditLog` rows.
- **Notification Deduplication**: Notifies active `ORGANIZATION_ADMIN` users (and the assigned team's `TEAM_LEADER` if scoped to a team) for anomalies meeting `AI_ANOMALY_NOTIFY_MIN_SEVERITY` (`MEDIUM` default), capped per run and deduplicated per `(anomalyId, occurrenceCount, userId)`.
- **REST Endpoints (`/api/v1/intelligence`)**:
  - `GET /anomalies/overview`
  - `GET /anomalies`
  - `GET /anomalies/:id`
  - `GET /anomalies/:id/history`
  - `PATCH /anomalies/:id/status`
  - `POST /anomalies/:id/explain`
  - `POST /anomalies/:id/discuss` (creates/reuses Ask TraceMind conversation pre-seeded cleanly with anomaly summary)
  - `POST /anomaly-detection/run` (Super Admin / Org Admin)
  - `GET /anomaly-detection/runs`
  - `GET /anomaly-rules`
  - `PATCH /anomaly-rules/:ruleCode` (Super Admin / Org Admin)
  - Plus 9th read-only Ask TraceMind tool `get_operational_anomalies` and briefing snapshot integration (`metricSnapshot.anomalies`).

---

## 5. Responsible Use Guidelines

- Anomaly findings are **operational signals for human review**, never automated disciplinary judgments, rankings, or punitive decisions.
- Missing attendance logs, short sessions, and out-of-geofence flags explicitly communicate schema limitations (no leave/holiday calendar, potential customer pin inaccuracy / GPS drift) and avoid accusatory wording.
- `FIELD_AGENT` accounts have no access to web Anomaly Detection APIs or dashboards.
