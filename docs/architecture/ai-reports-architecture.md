# AI Reports Architecture (Phase 2C.3.16)

**Status**: Implemented & Verified  
**Phase**: `2C.3.16` — AI Operational Reports & Exports Workspace Redesign  
**Primary Frontend Surface**: `/intelligence?tab=reports` (`ReportsWorkspace`)

---

## 1. Module Overview & Capabilities

TraceMind's AI Reports module enables authorized `ORGANIZATION_ADMIN` and `TEAM_LEADER` users to generate, preview, download, retry, schedule, delete, and discuss point-in-time operational intelligence reports across **8 supported templates** (`EXECUTIVE_PERFORMANCE`, `ATTENDANCE`, `VISIT_PERFORMANCE`, `ASSIGNMENT_PERFORMANCE`, `WORKFORCE_OPERATIONS`, `CUSTOMER_ENGAGEMENT`, `ANOMALY_REVIEW`, `CUSTOM_INTELLIGENCE`).

Key architectural guarantees:
- **Frozen Point-in-Time Snapshots**: Generated reports persist `reportSnapshot`, `narrativeContent`, `dataSources`, and `limitations` in PostgreSQL so historical reports retain their original snapshot values rather than silently recomputing against later operational data.
- **Zero-Paid-AI Deterministic Fallback**: When `AI_ENABLED=false` or the internal AI service is unavailable, `ReportSnapshotService.buildDeterministicFallbackNarrative` generates grounded deterministic summaries labeled `System-Generated Narrative` (`isSystemFallback: true`), while AI-generated reports are clearly labeled `AI-Assisted (${model})`.
- **Three Formula-Safe Export Formats**: `PDF` (`pdfkit`), `XLSX` (`exceljs`), and `CSV` (`ReportExporterService`), all neutralizing spreadsheet formula-injection characters (`=`, `+`, `-`, `@`, `\t`, `\r`).

---

## 2. Backend & Data Architecture

### Controller & Service Layer

Routes in [intelligence.controller.ts](../../apps/api/src/modules/intelligence/intelligence.controller.ts) delegate to `AIReportService` ([ai-report.service.ts](../../apps/api/src/modules/intelligence/ai-report.service.ts)) validated by DTOs in [reports.dto.ts](../../apps/api/src/modules/intelligence/dto/reports.dto.ts):

- `GET /intelligence/reports/overview` (`AIReportService.getReportsOverview`): Role-scoped KPI summary (`totalReports`, `completedCount`, `queuedCount`, `generatingCount`, `processingCount`, `failedCount`, `cancelledCount`, `scheduledCount`, `onDemandCount`), distributions (`byType`, `byStatus`, `byScope`, `byGenerationMode`), and org-timezone-aligned daily `recentTrend` respecting all active filters.
- `GET /intelligence/reports` (`AIReportService.listReports`): Server-paginated list using a lightweight Prisma `select` projection omitting heavy `reportSnapshot`, `narrativeContent`, `dataSources`, `limitations`, `filters`, and `tokenUsage` JSON blobs. Supports `reportType`, `generationStatus`, `scopeType`, `generationMode`, `teamId`, `employeeId`, org-timezone validated `startDate`/`endDate`, `search` (`title`, `team.name`, `organization.name`), and deterministic `sortBy`/`sortOrder`.
- `POST /intelligence/reports/generate`: Validates target scope + `employeeId`/`customerId` ownership (`validateTargetEntityFilters`), reuses matching non-expired `COMPLETED` reports by `cacheKey` unless `forceRegenerate=true`, or queues a BullMQ `report-generation` job.
- `GET /intelligence/reports/:id` & `GET /intelligence/reports/:id/status`: Full authorized snapshot + artifact metadata and lightweight polling endpoint.
- `POST /intelligence/reports/:id/retry`: Atomic `updateMany` transition from `FAILED` or `CANCELLED` to `QUEUED` (`409 Conflict` on concurrent race), preserving requested export formats.
- `POST /intelligence/reports/:id/export`: Renders missing `PDF`/`XLSX`/`CSV` from the persisted `reportSnapshot` without re-invoking Gemini.
- `GET /intelligence/reports/:id/files/:fileId/download`: Independently verifies report authorization, file expiry, scope prefix, path traversal safety (`StorageService`), and SHA-256 `file.checksum` integrity before streaming with `X-Content-Type-Options: nosniff` and `Cache-Control: private, no-store`.
- `DELETE /intelligence/reports/:id`: Atomic soft-delete (`deletedAt`) followed by physical storage artifact cleanup (`StorageService.deleteReportObject`) and cache invalidation (`TEAM_LEADER` restricted to reports they requested).
- `POST /intelligence/reports/:id/discuss`: Opens/reuses an Ask TraceMind conversation seeded with authorized report ID, scope, provenance, snapshot KPIs, summary, and limitations.
- `GET/POST/PATCH/DELETE /intelligence/report-schedules`: Recurring report schedule CRUD (created `enabled: false` by default).

### Caching, Deduplication & Storage Security

- **Role-Scoped Versioned Redis Cache**: `getReportsOverview` caches filtered results under `ai:rep:ov:{orgId}:v{ver}:{roleScope}:{hash}` (`45s` TTL). Mutations (`generateOnDemand`, `retryReport`, `exportReportFormat`, `deleteReport`, `triggerDueSchedules`, `executeReportGenerationJob`) invoke `bumpOrgReportCacheVersion`.
- **Scheduler Deduplication**: `ReportSchedulerService` triggers `triggerDueSchedules`, using unique `schedulePeriodKey` (`rep:{scheduleId}:{start}:{end}`) constraints (`P2002` catch) to guarantee repeated scheduler ticks never create duplicate scheduled reports for the same period.
- **PostgreSQL RLS**: Executed inside `withPrismaRls` under non-superuser `tracemind_app`.

---

## 3. Frontend Workspace Architecture

- [reports-workspace.tsx](../../apps/web/src/features/intelligence/reports-workspace.tsx): KPI strip (`Total`, `Completed`, `Queued / Generating`, `Failed / Attention`), inline Report Builder (`<Select />`, `<VisitEntityPicker />`, custom date validation + period preview, multi-format toggles, 1-click `Generate Report`), `ReportOverviewChartsSection`, server-side filters & pagination (`limit=15`), and `xl:` master-detail split / `<xl:` single-pane toggle (`UX-017`).
- [report-detail-view.tsx](../../apps/web/src/features/intelligence/report-detail-view.tsx): Provenance badge, `UX-006` direct-download optimization (skips `POST /export` when `COMPLETED` file already exists), `Retry Report`, `Discuss with AI`, confirmation-gated `Delete`, snapshot KPIs (`Unavailable` on missing rates), domain tables (`Attendance`, `Visits`, `Customers`), clickable Related Anomalies & Recommendations links, artifact list, and Data Sources & Limitations.
- [report-charts.tsx](../../apps/web/src/features/intelligence/report-charts.tsx): Shared `charts-theme.ts` Recharts visualizations (`ReportOverviewChartsSection`, `ReportSnapshotRatesChart`).
- [report-dialogs.tsx](../../apps/web/src/features/intelligence/report-dialogs.tsx): `DeleteReportConfirmModal` and `ReportSchedulesModal` (using shared `<Select />`, zero native `<select>`).
- [skeleton-presets.tsx](../../apps/web/src/components/ui/skeleton-presets.tsx): `AIReportsWorkspaceSkeleton`, `ReportHistorySkeleton`, and `ReportDetailSkeleton`.
