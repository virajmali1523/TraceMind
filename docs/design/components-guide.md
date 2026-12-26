# TraceMind — Design System & Shared Components Guide

This guide documents the TraceMind frontend design tokens, accessible typography, semantic color system, number formatting utilities, reusable UI primitives, global shimmer loading system, and shared operational/dashboard widgets established across **Phase 2C.3.1–2C.3.11**. See [loading-state-system.md](./loading-state-system.md) for route loading boundaries and TanStack Query conventions.

---

## 1. Typography Foundation

Loaded via `next/font/google` in [apps/web/src/app/layout.tsx](../../apps/web/src/app/layout.tsx) and bound to CSS variables on `<html>`:

| Role | Font Family | Weights | CSS Variable | Utility Class / Usage |
| :--- | :--- | :--- | :--- | :--- |
| Primary UI & Headings | **Inter** | `400`, `500`, `600`, `700` | `--font-inter` | `--font-sans` (`font-sans`, body text, headings, KPI numerals with `tabular-nums`) |
| Technical / Code / IDs | **JetBrains Mono** | `400`, `500`, `600` | `--font-jetbrains-mono` | `--font-mono` (`font-mono`, employee/rule codes, request IDs, timestamps, coordinates) |

Use `tabular-nums` on KPI counters, table numeric columns, and durations while keeping **Inter** as the typeface for business readability. Reserve **JetBrains Mono** (`font-mono`) strictly for technical identifiers, codes, coordinates, and hashes.

---

## 2. Design Tokens & Color Contrast (`WCAG 2.2 AA`)

Defined in [apps/web/src/app/globals.css](../../apps/web/src/app/globals.css) and mapped into Tailwind v4 `@theme inline`.

### Brand & Neutral Tokens

| CSS Variable | Tailwind Token | Hex / Value | Usage |
| :--- | :--- | :--- | :--- |
| `--tm-primary` | `primary` | `#98272a` | Deep Crimson brand accent, primary CTAs, active navigation |
| `--tm-primary-hover` | `primary-hover` | `#7a1e21` | Hover/pressed state for primary buttons & selected text on tint |
| `--tm-primary-tint` | `primary-tint` | `#fbeaea` | Selected row backgrounds, subtle crimson callout tint |
| `--tm-primary-foreground` | `primary-foreground` | `#ffffff` | Foreground text/icons on primary fill (`7.1:1` on `#98272a`) |
| `--tm-secondary` | `secondary` | `#334155` | Distinct Deep Slate secondary buttons, secondary chart series |
| `--tm-secondary-hover` | `secondary-hover` | `#1e293b` | Hover state for Deep Slate secondary controls |
| `--tm-ring` | `ring` | `#98272a` | Keyboard `focus-visible` outlines |
| `--tm-background` | `background` | `#f8f9fa` | App canvas and page background |
| `--tm-surface` | `surface` | `#ffffff` | Cards, panels, modals, drawers, popovers |
| `--tm-surface-subtle` | `surface-subtle` | `#f1f3f5` | Table headers, disabled backgrounds, secondary surfaces |
| `--tm-border` | `border` | `#e2e6ea` | Hairline card/table dividers |
| `--tm-border-strong` | `border-strong` | `#d0d6dc` | Input outlines, interactive borders |
| `--tm-text` | `foreground` | `#1e242b` | Primary body copy and headings (`15.6:1` on `#ffffff`) |
| `--tm-muted` | `muted` | `#5c6773` | Captions, metadata, helper labels (`5.7:1` on `#ffffff`) |
| `--tm-disabled` | `disabled` | `#94a3b8` | Disabled iconography and muted borders |
| `--tm-skeleton-base` | — | `#e9edf1` | Neutral skeleton surface fill (`tm-shimmer` & `tm-shimmer-static`) |
| `--tm-skeleton-highlight` | — | `#f5f7f9` | Subtle horizontal shimmer highlight sweep |
| `--tm-skeleton-duration` | — | `1.7s` | CSS `@keyframes tm-shimmer` cycle duration (`prefers-reduced-motion` disables) |

### Accessible Semantic Tokens

Visualization/fill tokens (`--tm-success`, `--tm-warning-viz`, `--tm-danger`, `--tm-info`) remain tuned for charts and solid fills, while `-text` tokens paired with `-tint` surfaces guarantee **WCAG 2.2 AA (>= 4.5:1)** legibility for badges, inline banners, and KPI deltas:

| State | Fill / Chart Hex | Text Token & Hex | Tint Surface & Hex | Contrast (Text on Tint) |
| :--- | :--- | :--- | :--- | :--- |
| **Success** | `#26966a` | `--tm-success-text` (`#166549`) | `--tm-success-tint` (`#ecfdf5`) | `>= 6.7:1` (`>= 7.0:1` on white) |
| **Warning** | `#e8a23b` (`--tm-warning-viz`) | `--tm-warning-text` (`#92400e`) | `--tm-warning-tint` (`#fffbeb`) | `>= 6.9:1` (`>= 7.2:1` on white) |
| **Danger** | `#d9534f` | `--tm-danger-text` (`#b42318`) | `--tm-danger-tint` (`#fef2f2`) | `>= 5.8:1` (`>= 6.4:1` on white) |
| **Info** | `#2563eb` | `--tm-info-text` (`#1d4ed8`) | `--tm-info-tint` (`#eff6ff`) | `>= 6.1:1` (`>= 6.7:1` on white) |

Automated WCAG luminance assertions live in [apps/web/src/lib/tokens.test.ts](../../apps/web/src/lib/tokens.test.ts).

---

## 3. Formatting & Visualization Utilities

### Number & Duration Formatting (`@/lib/format`)

Source: [apps/web/src/lib/format.ts](../../apps/web/src/lib/format.ts)

- `formatCount(value, fallback = '—')`: Locale-formatted integers (`13346` -> `"13,346"`), safe null/NaN fallback (`"—"`).
- `formatDecimal(value, digits = 1, fallback = '—')`: Fixed decimal formatting (`93.64` -> `"93.6"`).
- `formatPercentage(value, digits = 1, fallback = '—')`: Formats percentage points (`93.6` -> `"93.6%"`).
- `formatDuration(minutes, fallback = '—')`: Converts minutes (`145` -> `"2h 25m"`, `45` -> `"45m"`).
- `formatCompactNumber(value, fallback = '—')`: Compact display for dense spaces (`13346` -> `"13.3K"`).

### Shared Chart Theme (`@/features/analytics/charts-theme`)

Source: [apps/web/src/features/analytics/charts-theme.ts](../../apps/web/src/features/analytics/charts-theme.ts)

Always import `CHART_COLORS`, `CHART_AXIS_TICK`, `CHART_AXIS_TICK_COMPACT`, `CHART_GRID_PROPS`, and `TOOLTIP_STYLE` for Recharts views instead of duplicating inline `#E2E6EA`, `#5C6773`, or `#98272A` literals.

---

## 4. Shared UI Primitives (`@/components/ui/*`)

| Component | File | Key Props & Capabilities |
| :--- | :--- | :--- |
| **`Button`** | [button.tsx](../../apps/web/src/components/ui/button.tsx) | Variants: `primary`, `secondary` (`#334155`), `outline`, `ghost`, `danger` / `destructive` (`bg-danger-text` / `>= 6.4:1` contrast), `success` (`bg-success-text` / `>= 6.4:1` contrast), `link`. Sizes: `sm`, `md`, `lg`, `icon` (`h-9 w-9`), `icon-sm`. Supports `isLoading` + accessible `focus-visible:ring-ring`. |
| **`Badge`** | [badge.tsx](../../apps/web/src/components/ui/badge.tsx) | Variants: `default`, `secondary`, `success`, `warning`, `danger`, `info`, `neutral`, `outline`. Uses high-contrast `-text` and `-tint` pairs. |
| **`StatusBadge`** | [status-badge.tsx](../../apps/web/src/components/ui/status-badge.tsx) | Maps domain operational enums (`ACTIVE`, `SUSPENDED`, `PRESENT`, `LATE`, `ABSENT`, `HALF_DAY`, `PENDING`, `ASSIGNED`, `IN_PROGRESS`, `COMPLETED`, `VERIFIED`, `FLAGGED`, `REJECTED`, `OPEN`, `RESOLVED`, `DISMISSED`, etc.) to `Badge` variants with Title Case labels. |
| **`Input`** | [input.tsx](../../apps/web/src/components/ui/input.tsx) | Supports `error?: boolean`, sets `aria-invalid`, handles disabled/readonly surfaces, consistent focus ring (`ring-ring` / `ring-danger`). |
| **`PasswordInput`** | [password-input.tsx](../../apps/web/src/components/ui/password-input.tsx) | Built on `Input` with accessible Show/Hide password toggle button (`aria-label`, `aria-pressed`). |
| **`Select`** | [select.tsx](../../apps/web/src/components/ui/select.tsx) | Accessible custom `combobox`/`listbox` dropdown accepting `options: SelectOption[]`, `label`, `error`, `hint`, `loading`, `emptyLabel`, full keyboard navigation (`ArrowUp`, `ArrowDown`, `Home`, `End`, `Enter`, `Escape`, `Tab`), and non-truncating multiline dropdown options. |
| **`Label`** | [label.tsx](../../apps/web/src/components/ui/label.tsx) | Consistent uppercase label styling with optional `required?: boolean` indicator (`*`). |
| **`Card`** | [card.tsx](../../apps/web/src/components/ui/card.tsx) | Includes `min-w-0` by default to prevent flex/grid overflow on mobile viewports (`390px`). |
| **`DataTable`** | [data-table.tsx](../../apps/web/src/components/ui/data-table.tsx) | Semantic `<th scope="col">`, keyboard-focusable horizontal scroll container (`tabIndex={0}`, `role="region"`), column `align` (`left`/`right`/`center` with `tabular-nums`), `isLoading` (matched `TableSkeleton`), `isFetching` (retains rows + top shimmer bar), optional `onRowClick` (safely ignoring interactive child elements), and `min-h-9` pagination footer. |
| **`Modal`** | [dialog.tsx](../../apps/web/src/components/ui/dialog.tsx) | Neutral slate backdrop (`bg-foreground/45`), `document.body.style.overflow` scroll lock, focus trap + `Escape` focus restoration, `h-9 w-9` (`36px`) close target, `max-h-[90vh]` scroll container, `sm:max-w-lg` drawer width. |
| **`Skeleton`** | [skeleton.tsx](../../apps/web/src/components/ui/skeleton.tsx) | Neutral CSS shimmer (`tm-shimmer` / `animate={false}` -> `tm-shimmer-static`), `width`, `height`, `radius` (`sm`/`md`/`lg`/`full`), `variant` (`rect`/`text`/`circle`/`card`), plus `TextSkeleton`, `AvatarSkeleton`, `ButtonSkeleton`. |
| **`SkeletonPresets`** | [skeleton-presets.tsx](../../apps/web/src/components/ui/skeleton-presets.tsx) | Layout-matched presets: `PageHeaderSkeleton`, `KpiCardSkeleton`, `ChartSkeleton`, `FilterBarSkeleton`, `FormSkeleton`, `ListSkeleton`, `MapSkeleton`, `DetailDrawerSkeleton`, `DashboardSkeleton`, `PlatformDirectorySkeleton`, `HierarchySkeleton`, `WorkforceDirectorySkeleton`, `CustomersPageSkeleton`, `AssignmentsPageSkeleton`, `AttendancePageSkeleton`, `VisitsPageSkeleton`, `VisitEvidenceSkeleton`, `ConversationListSkeleton`, `MessageHistorySkeleton`, `ReportPreviewSkeleton`, `AnalyticsSectionSkeleton`, `PlatformAnalyticsSkeleton`, `IntelligenceWorkspaceSkeleton`, `AskTraceMindWorkspaceSkeleton`, `OperationalBriefingsWorkspaceSkeleton`, `BriefingHistorySkeleton`, `BriefingDetailSkeleton`, `BriefingScheduleSkeleton`, `AnomaliesWorkspaceSkeleton`, `AnomalyListSkeleton`, `AnomalyDetailSkeleton`, `SmartRecommendationsWorkspaceSkeleton`, `RecommendationListSkeleton`, `RecommendationDetailSkeleton`, `SettingsSkeleton`. |
| **`States`** | [states.tsx](../../apps/web/src/components/ui/states.tsx) | `EmptyState`, `ErrorState`, `InlineErrorBanner` (`role="alert"`), `PageSkeleton` (`aria-busy="true"`), and semantic `TableSkeleton` (supports `headers`, `headerClasses`, `rows`, `columns`). |
| **`ToastProvider`** | [toast.tsx](../../apps/web/src/components/ui/toast.tsx) | Positioned `top-right` (`top-20 right-4`) to avoid overlapping bottom-right table actions; supports `success`, `error`, `warning`, `info` tones; `h-9 w-9` (`36x36`) dismiss button; extended `7000ms` retention for errors. |
| **`KpiStatCard`** | [kpi-stat-card.tsx](../../apps/web/src/features/analytics/kpi-stat-card.tsx) | Standardized KPI metric card supporting 2-line non-truncating uppercase labels (`line-clamp-2 leading-snug`), formatted counts/decimals, `unit`, `periodLabel`, `h-6 w-6` (`24x24`) keyboard-accessible metric definition tooltip (`Escape` dismissal), `invertTrend` / `neutralTrend`, `isLoading` shimmer, and `isUnavailable` (`—`) handling (used on `/visits` when `geofenceEvaluatedCount === 0`). |
| **`DashboardWidgets`** | [dashboard-widgets.tsx](../../apps/web/src/features/dashboard/dashboard-widgets.tsx) | Shared role-dashboard building blocks: `DashboardHeader`, `DashboardTrendChart`, `DashboardComparisonChart`, `OperationalStatusCard`, `RecentActivityCard`, `StoredIntelligenceCard`, and `QuickActionsCard`. |
| **`WorkforceWidgets`** | [features/workforce/](../../apps/web/src/features/workforce/) | Workforce & Hierarchy modules (`Phase 2C.3.6`): `EmployeeDetailDrawer` (lazy `GET /users/:id` inspection), `EmployeeProvisioningModal` (Zod + `PasswordInput`), `TeamCreateModal`, `TeamReassignmentModal`, `EmployeeStatusDialog`, and `workforce-helpers.ts` (`computeHierarchyMetrics`, `filterHierarchyOrganizations`, `formatCountWithNoun`). |
| **`CustomerWidgets`** | [features/customers/](../../apps/web/src/features/customers/) | Customers module (`Phase 2C.3.7`): `CustomerDetailDrawer` (lazy `GET /customers/:id` inspection with `SiteMapPreview` or neutral missing-location state, recent assignments, and visits), `CustomerFormModal` (shared Zod create/edit with coordinate pair enforcement & unsaved-changes confirmation), `CustomerArchiveDialog` (OA-only soft-delete confirmation), and `customer-helpers.ts`. |
| **`AssignmentWidgets`** | [features/assignments/](../../apps/web/src/features/assignments/) | Assignments module (`Phase 2C.3.8`): `AssignmentDetailDrawer` (lazy `GET /assignments/:id` dispatch, site, schedule, and instruction inspection), `AssignmentFormModal` (create, edit, reassign with searchable customer/employee pickers & disclosure), `AssignmentStatusDialog` (confirmation workflow replacing inline row dropdowns), and `assignment-helpers.ts`. |
| **`AttendanceWidgets`** | [features/attendance/](../../apps/web/src/features/attendance/) | Attendance module (`Phase 2C.3.9`): `AttendanceDetailDrawer` (lazy `GET /attendance/:id` employee overview, server-authoritative org-timezone timing, incomplete punch-out state, and accuracy metadata), `AttendanceLocationMap` (dual MapLibre punch-in/out coordinate markers without route lines plus `Location Not Recorded` state), and `attendance-helpers.ts`. |
| **`VisitWidgets`** | [features/visits/](../../apps/web/src/features/visits/) | Visits module (`Phase 2C.3.10`): `VisitDetailDrawer` (lazy `GET /visits/:id` inspection + audit `reviewHistory`), `VisitLocationMap` (site, check-in, check-out markers without route lines + 5-state geofence clarity), `VisitEvidencePanel` (lazy per-item authenticated JPEG/PNG/WebP/PDF `Blob` preview + download with `AbortController` and `VisitEvidenceSkeleton`), `VisitReviewDialog` (Verify/Flag/Reject modal confirmation + concurrency lock), `VisitEntityPicker`, and `visit-helpers.ts`. |
| **`AnalyticsWidgets`** | [features/analytics/](../../apps/web/src/features/analytics/) | Analytics module (`Phase 2C.3.11`): `AnalyticsFilters` (`lg:grid-cols-4` `<Select />`, searchable `VisitEntityPicker`, mobile collapsible toggle, CSV export), 7 role-scoped tabs (`Overview`, `Attendance`, `Visits`, `Assignments`, `Workforce`, `Customers`, `Platform`), shared `charts-theme.ts`, and `analytics-helpers.ts` (`validateAnalyticsFilterRange`, `isSingleDayRange`, `hasSinglePlottedPoint`, `paginateSlice`). |
| **`AskTraceMindWidgets`** | [features/intelligence/](../../apps/web/src/features/intelligence/) | Ask TraceMind module (`Phase 2C.3.12`): `AskTraceMindWorkspace` (`100dvh` mobile-safe split workspace, IME-safe composer, in-flight filter snapshot, mid-stream reload recovery), `ConversationSidebar` (org-timezone `Today`/`Yesterday`/`Previous 7 Days`/`Older` groups, inline Rename, soft-delete disclosure `<Modal />`), `FilterContextBar` (`<Select />` + `VisitEntityPicker` + `366`-day validation), `MessageList` (categorized composer-populating prompt chips, pause-on-scroll + `Scroll to latest`, `Retry`/`Regenerate`), `SafeMarkdown`, `StructuredBlocksView` (`kpi`, `table`, `comparison`, `summary`, `recommendation`, validated `chart`), and `ask-tracemind-helpers.ts`. |
| **`BriefingWidgets`** | [features/intelligence/](../../apps/web/src/features/intelligence/) | Operational Briefings module (`Phase 2C.3.13`): `BriefingsWorkspace` (3-card KPI summary strip, `<Select />` Cadence/Status/Scope/Team filters + org-TZ date range, `xl:` master-detail split & `<xl:` view toggle), `BriefingDetailView` (provenance badges, `Authoritative Operational Metrics` `'—'` zero-denominator display, `charts-theme` chronological trend chart, Executive/Anomalies/Recommendations/Focus sections, `Discuss with AI`, `Retry`, `Delete`), `GenerateBriefingModal`, `BriefingSchedulesModal` (`24h` schedule CRUD), `DeleteBriefingModal`, and `briefings-helpers.ts`. |
| **`AnomalyWidgets`** | [features/intelligence/](../../apps/web/src/features/intelligence/) | Anomaly Detection module (`Phase 2C.3.14`): `AnomaliesWorkspace` (4-card role-scoped KPI summary strip, `<Select />` Severity/Status/Type/Rule/Team/Sort + `<VisitEntityPicker />` Employee + org-TZ date range + debounced search, `xl:` master-detail split & `<xl:` toggle, server pagination `limit=15`), `AnomalyChartsSection` (`charts-theme` stacked `BarChart` fixing `UX-004` + filtered `Type`/`Severity`/`Status` distribution), `AnomalyDetailView` (`SeverityBadge` icon+text, `Observed vs Expected` table, formatted metrics with `Unavailable` fallback, supporting evidence, limitations, deterministic vs. AI card, accessible `<Label htmlFor="anomaly-review-notes">`, `Resolve`/`Dismiss`/`Reopen` + `Discuss with AI`, audit history), `AnomalyStatusConfirmModal`, `AnomalyRulesModal`, `AnomalyRunsModal`, and `anomalies-helpers.ts`. |
| **`RecommendationWidgets`** | [features/intelligence/](../../apps/web/src/features/intelligence/) | Smart Recommendations module (`Phase 2C.3.15`): `RecommendationsWorkspace` (4-card role-scoped KPI strip, `<Select />` Priority/Status/Category/Source/Rule/Team/Sort + `<VisitEntityPicker />` Employee + org-TZ date range + debounced search, `xl:` master-detail split & `<xl:` toggle, server pagination `limit=15`), `RecommendationChartsSection` (`charts-theme` stacked `BarChart` + `Category`/`Priority`/`Status`/`Source` distribution), `RecommendationDetailView` (`PriorityBadge` icon+text, `RecStatusBadge`, deterministic trigger context, `Related Operational Anomaly` navigation, `Observed vs Expected` table, structured evidence, `Recommended Corrective Action`, honest `Implementation & Outcome Evaluation Status`, limitations, `AI Explain`, accessible `<Label htmlFor="recommendation-review-notes">`, lifecycle actions, audit history), `RecommendationStatusConfirmModal`, `RecommendationRulesModal`, `RecommendationRunsModal`, and `recommendations-helpers.ts`. |

---

## 5. Deprecated Patterns (Do Not Introduce in New Screens)

- Inline hex colors in Recharts components (`#E2E6EA`, `#5C6773`, `#98272A`) — import `@/features/analytics/charts-theme`.
- Raw text colors `.text-warning` (`#d97706`) or `.text-success` (`#26966a`) for small text on white/tints — use `.text-warning-text` and `.text-success-text`.
- Unformatted raw KPI integers (`{count}`) — use `formatCount`, `formatDecimal`, or `formatPercentage` paired with `tabular-nums`.
- Unlabelled search or date inputs — always associate `<Label htmlFor="...">` or pass explicit `aria-label`.
- `bg-primary/40` modal overlays — always use `<Modal>` (neutral slate scrim `bg-foreground/45`).
- Native `<select>` controls — always use `<Select />` (`UX-027`).
- Non-focusable `overflow-x-auto` table/code wrappers — always provide `tabIndex={0}` and an accessible `aria-label` (`region`) for keyboard scrolling.
- Plain `"Loading..."` strings, generic ad-hoc `animate-pulse` blocks, `0`-valued placeholder KPI cards during initial fetches, or `<PageSkeleton />` inside detail drawers/modals — always adopt layout-matched primitives from [skeleton.tsx](../../apps/web/src/components/ui/skeleton.tsx) and [skeleton-presets.tsx](../../apps/web/src/components/ui/skeleton-presets.tsx).
