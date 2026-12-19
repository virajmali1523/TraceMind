# Smart Recommendations & AI Report Generation (Phase 2B.3.6)

This document describes the architecture, security controls, deterministic rule engine, narrative guardrails, export renderers, background job workflows, and database schema additions for **TraceMind Phase 2B.3.6**.

## 1. Hybrid Architecture Overview

Both subsystems follow TraceMind's strict separation between **deterministic operational facts** and **optional Gemini narrative enrichment**:

1. **NestJS Authorization & Evidence Boundary (`apps/api`)**
   - Derives caller role (`SUPER_ADMIN`, `ORGANIZATION_ADMIN`, `TEAM_LEADER`) and organization/team scope strictly from verified server JWT + database state via `AuthorizationScopeService`.
   - `FIELD_AGENT` (mobile role) is denied web intelligence routes (`403 Forbidden`).
   - All intelligence data queries execute inside `withPrismaRls(...)` using transaction-local `set_config(...)` under the non-superuser, `NOBYPASSRLS` PostgreSQL runtime role `tracemind_app`.
2. **Deterministic Rule & Snapshot Engines (`apps/api`)**
   - `RecommendationEngineService` evaluates 17 versioned rules reusing persisted anomalies, explicitly scheduled/missed customer visits, and due-dated assignments. It computes deterministic priority (`LOW`, `MEDIUM`, `HIGH`), SHA-256 `evidenceHash`, bound `RecommendationMetricReference[]`, and TTL expiration (`expiresAt`).
   - `ReportSnapshotService` builds deterministic report snapshots reusing `AnalyticsService`, `AIAnomalyService`, and `AIRecommendationService` with zero duplicate metric formulas.
3. **Optional FastAPI + Gemini Narrative Layer (`apps/ai`)**
   - Receives compact, sanitized evidence/snapshot payloads over internal service authentication (`X-Internal-Service-Token`). Never accesses PostgreSQL directly and never runs arbitrary SQL.
   - `POST /internal/v1/intelligence/recommendations/enhance` generates advisory explanations for management review.
   - `POST /internal/v1/intelligence/reports/generate` generates structured executive report narratives.
   - Every response is checked by NestJS guardrails for negation-aware prohibited HR/disciplinary/compensation language and unbound numeric claims; if rejected or AI is disabled/unavailable, deterministic system-fallback text is recorded (`SYSTEM_FALLBACK`).

## 2. Smart Recommendations Engine

### Rule Registry (`recommendation-rule-registry.ts`)
17 versioned rules (`ruleVersion: 1`) spanning five operational categories:
- **Attendance**: `REVIEW_REPEATED_LATE_ATTENDANCE`, `REVIEW_INCOMPLETE_ATTENDANCE`, `REVIEW_ATTENDANCE_RECORD_GAPS` (capped at `MEDIUM` due to absent leave/holiday tables), `REVIEW_ATTENDANCE_TRENDS`.
- **Visits**: `REVIEW_REPEATED_VISIT_REJECTIONS`, `REVIEW_MISSED_VISITS`, `REVIEW_VISIT_VERIFICATION_ISSUES`, `REVIEW_INCOMPLETE_VISITS`, `REVIEW_VISIT_COMPLETION_DECLINE`.
- **Assignments**: `REVIEW_OVERDUE_ASSIGNMENTS`, `REVIEW_HIGH_PRIORITY_OVERDUE_ASSIGNMENTS`, `REVIEW_ASSIGNMENT_COMPLETION_DECLINE`, `REVIEW_ASSIGNMENT_WORKLOAD_DISTRIBUTION`.
- **Customers**: `REVIEW_CUSTOMER_ENGAGEMENT_DECLINE` (backed by anomaly baselines with `>= 4` prior visits), `REVIEW_MISSED_CUSTOMER_ENGAGEMENTS` (strictly explicit missed visits or due-dated assignments).
- **Workforce & Operations**: `REVIEW_TEAM_OPERATIONAL_TRENDS` (cross-category team synthesis), `REVIEW_OPERATIONAL_DATA_QUALITY` (logging completeness synthesis).

### Lifecycle, Deduplication & Safeguards
- Deduplicated by `${organizationId}:${ruleCode}:${entityKey}` fingerprint with recurrence tracking (`occurrenceCount`, `evidenceVersion`).
- Stale active recommendations (`OPEN` / `ACKNOWLEDGED` / `IN_PROGRESS`) whose fingerprints stop matching are marked `EXPIRED` cleanly on run completion.
- Lifecycle state machine: `OPEN`, `ACKNOWLEDGED`, `IN_PROGRESS`, `IMPLEMENTED`, `DISMISSED`, `EXPIRED`. Meaningful notes (`>= 5` characters) are mandatory for `IMPLEMENTED`, `DISMISSED`, and reopening resolved/expired items.
- **Advisory Only**: Updating recommendation status records a `RecommendationReviewEvent` and an `AuditLog` entry, but never modifies attendance, visit, assignment, or employment records.

### Scheduling & Post-Anomaly Integration
- Executed asynchronously via BullMQ queue `recommendation-generation` (`RecommendationProcessor`) and interval scheduler (`RecommendationSchedulerService`).
- `AIAnomalyService` triggers a non-recursive Redis-NX-debounced `triggerPostAnomalyEvaluation` hook (`5m` cooldown per org) after anomaly detection completion.

## 3. AI Report Generation & Exports

### Report Templates
Supported `IntelligenceReportType` templates:
`EXECUTIVE_PERFORMANCE`, `ATTENDANCE`, `VISIT_PERFORMANCE`, `ASSIGNMENT_PERFORMANCE`, `WORKFORCE_OPERATIONS`, `CUSTOMER_ENGAGEMENT`, `ANOMALY_REVIEW`, `CUSTOM_INTELLIGENCE`.

### Deterministic Export Renderers (`ReportExporterService`)
- **PDF (`pdfkit`)**: Multi-page Deep Crimson (`#98272A`) executive reports with repeated table headers on page breaks, inline distribution bars, narrative findings, data limitations, and consistent `Page X of Y` footers.
- **Excel (`exceljs`)**: Multi-sheet `.xlsx` workbooks (`Summary`, active report sections only, and `Data Definitions`) with frozen Crimson headers, auto-filters, numeric/percentage (`0.0%`) and UTC datetime (`yyyy-mm-dd hh:mm`) formatting, and formula-injection neutralization (`sanitizeSpreadsheetText` prefixes `=`, `+`, `-`, `@`, `\t`, `\r` with `'`).
- **CSV**: Clean tabular export using the same `sanitizeSpreadsheetText` formula neutralization.
- **Export Cache Efficiency**: `POST /api/v1/intelligence/reports/:id/export` renders new formats from the stored `reportSnapshot` and `narrativeContent` without invoking Gemini again.

### Storage & Retention (`StorageService`)
- Export files are stored via `StorageService.putReportObject` under `reports/${scopePrefix}/${uuid}-${safeName}`, validated against path traversal and configured byte caps (`AI_REPORT_MAX_EXPORT_BYTES`), checksummed with SHA-256, audit-logged on every download (`INTELLIGENCE_REPORT_DOWNLOADED`), and purged automatically after retention expiry (`AI_REPORT_RETENTION_DAYS`).

### Recurring Schedules
- `IntelligenceReportSchedule` supports `DAILY`, `WEEKLY`, and `MONTHLY` cadences and always defaults to `enabled: false` until explicitly enabled by an authorized user.
- In `AIReportService.executeReportGenerationJob`, `generationStatus` transitions to `COMPLETED` strictly after snapshot capture, narrative generation, and all requested export files finish persisting.

## 4. Database Tables & Row-Level Security

Migration `20261218170000_recommendations_and_reports` adds 6 tables (`operational_recommendations`, `recommendation_review_events`, `recommendation_generation_runs`, `intelligence_report_schedules`, `intelligence_reports`, `intelligence_report_files`) with `ENABLE` + `FORCE ROW LEVEL SECURITY` for `tracemind_app`, and updates `ai_briefings` / `ai_briefing_schedules` policies to allow `SYSTEM_SCHEDULER` access while preserving strict tenant/owner isolation. See [RLS Policies Template](../../infrastructure/docker/postgres/rls-policies.sql).

## 5. AI Tool & Frontend Integration

- Two new read-only allowlisted tools (`get_operational_recommendations`, `get_intelligence_report_summary`) are registered across NestJS `AIToolRegistryService`, `AIToolSanitizer`, and FastAPI `APPROVED_TOOL_REGISTRY`.
- `BriefingSnapshotService` includes active `recommendations` counts and top priority items when building operational briefings.
- Next.js `/intelligence` exposes tabs **Smart Recommendations** and **AI Reports** using the Deep Crimson (`#98272A`) design system, alongside Ask TraceMind one-click handoffs (`Discuss with AI`).
