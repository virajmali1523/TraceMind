# TraceMind — Global Skeleton Shimmer & Loading State System

Established in **Phase 2C.3.3A**, this document defines the reusable CSS shimmer primitives, layout-matched skeleton presets, Next.js App Router `loading.tsx` boundaries, and TanStack Query loading conventions used across the TraceMind web application.

---

## 1. Design Tokens & Neutral Shimmer CSS

Defined in [apps/web/src/app/globals.css](../../apps/web/src/app/globals.css):

| Token / Utility | Value | Purpose |
| :--- | :--- | :--- |
| `--tm-skeleton-base` | `#e9edf1` | Neutral cool-slate skeleton base matching `--tm-surface-subtle` and `#e2e6ea` borders |
| `--tm-skeleton-highlight` | `#f5f7f9` | Soft moving sweep highlight (never Deep Crimson `#98272a`) |
| `--tm-skeleton-duration` | `1.7s` | Continuous linear horizontal sweep cadence (`@keyframes tm-shimmer`) |
| `--tm-skeleton-radius` | `0.5rem` | Default placeholder corner radius |
| `.tm-shimmer` | CSS gradient + `background-size: 200% 100%` | GPU-friendly `background-position` shimmer sweep without JS timers |
| `.tm-shimmer-static` | Solid `--tm-skeleton-base` | Opt-out / reduced-motion static placeholder fill |

Under `@media (prefers-reduced-motion: reduce)`, `.tm-shimmer` sets `animation: none` and renders cleanly in `--tm-skeleton-base`.

---

## 2. Reusable Skeleton Primitives

Source: [apps/web/src/components/ui/skeleton.tsx](../../apps/web/src/components/ui/skeleton.tsx)

- **`<Skeleton />`**: Accepts `width?: string | number`, `height?: string | number`, `radius?: 'sm' | 'md' | 'lg' | 'full'`, `variant?: 'rect' | 'text' | 'circle' | 'card'`, `animate?: boolean`, `aria-hidden="true"`, `pointer-events-none`, and `select-none`.
- **`<TextSkeleton />`**: Renders stacked `lines` of text placeholders (`lastLineWidth` defaults to `w-2/3`).
- **`<AvatarSkeleton />`**: Circular avatar placeholder (`sm` = `32px`, `md` = `40px`, `lg` = `48px`).
- **`<ButtonSkeleton />`**: Button-height placeholder matching standard CTA height (`sm`, `md`, `lg`).

---

## 3. Shared Layout & Section Presets

Source: [apps/web/src/components/ui/skeleton-presets.tsx](../../apps/web/src/components/ui/skeleton-presets.tsx) and [apps/web/src/components/ui/states.tsx](../../apps/web/src/components/ui/states.tsx)

| Preset | Purpose |
| :--- | :--- |
| `PageHeaderSkeleton` | Page title, subtitle, and optional primary CTA placeholder |
| `KpiCardSkeleton` | Responsive KPI stat card grid (with optional `compact` mode and configurable `columnsClass`) |
| `ChartSkeleton` | Card header + vertical bar-profile shimmer matching Recharts panels |
| `FilterBarSkeleton` | Multi-column filter input grid placeholder |
| `FormSkeleton` | Form field label + control rows + submit CTA |
| `ListSkeleton` | Repeating notification, schedule, rule, recommendation, or workflow run items |
| `MapSkeleton` | Non-interactive MapLibre viewport overlay cleared on `map.on('load')` |
| `DetailDrawerSkeleton` | Structured modal/drawer field summary + description blocks (replaces inappropriate full-page skeletons inside drawers) |
| `TableSkeleton` | Semantic `<th scope="col">` table skeleton accepting `headers`, `headerClasses`, `rows`, `columns`, `aria-busy="true"`, and `sr-only` loading label |
| `DashboardSkeleton` | Role-aware `/dashboard` skeleton (`role?: SystemRole`): renders neutral auth-safe placeholder during session restoration (`AppShell`) and matches governance-scoped `Platform Overview` (Phase 2C.3.4A), `Operational Overview`, and `Team Overview` (with `MyAttendanceCardSkeleton`, KPIs, charts, status/AI panels) once role is resolved |
| `MyAttendanceCardSkeleton` | Matches `MyAttendanceCard` (`My Attendance` status header, `Punch In/Out` action button, 4 shift telemetry cards, disclosure/history footer) without replacing the surrounding dashboard during interactive geolocation capture or submissions |
| `PlatformDirectorySkeleton` | Header + 4 `KpiCardSkeleton`s + `FilterBarSkeleton` + column-matched `TableSkeleton` + pagination shimmer bar (`role="status"` strictly on `TableSkeleton` to avoid duplicate announcements) used on `/platform/organizations` and `/platform/users` |
| `HierarchySkeleton` | Multi-team collapsible hierarchy groups, role-scoped KPI summary strip, filter bar, and 36px-compliant team/member placeholders |
| `WorkforceDirectorySkeleton` | `/workforce` route placeholder matching role header, KPI strip, segmented directory/team tabs, filter bar, and 6-column paginated table |
| `CustomersPageSkeleton` | `/customers` route placeholder matching header, 4 customer summary KPI cards, 3-input search/sort toolbar, 6-column directory table, and pagination controls |
| `AssignmentsPageSkeleton` | `/assignments` route placeholder matching header, 4 assignment workload KPI cards, 5-column filter toolbar, 6-column directory table, and pagination controls |
| `AttendancePageSkeleton` | `/attendance` route placeholder matching header, optional Team Leader scope tabs & `MyAttendanceCardSkeleton`, 4 attendance analytics KPI cards, 5-column filter toolbar, 7-column directory table, and pagination controls |
| `ConversationListSkeleton` | Ask TraceMind thread sidebar placeholder |
| `MessageHistorySkeleton` | Alternating user/assistant chat bubble placeholders |
| `ReportPreviewSkeleton` | Briefing and AI Report detail/section preview pane |
| `AnalyticsSectionSkeleton` | Operational Analytics KPI cards (`kpiCount`) + chart grid (`charts`) + table breakdown per active tab |
| `PlatformAnalyticsSkeleton` | Super Admin governance `/analytics` loading boundary (`header + simplified date filter + 6 KPI cards + role bar chart + org breakdown table`) |
| `IntelligenceWorkspaceSkeleton` | Mode-matched workspace skeletons (`chat` via `AskTraceMindWorkspaceSkeleton`, `briefings` via `OperationalBriefingsWorkspaceSkeleton`, `anomalies` via `AnomaliesWorkspaceSkeleton`, `recommendations` via `SmartRecommendationsWorkspaceSkeleton`, `reports`) |
| `AskTraceMindWorkspaceSkeleton` | Dedicated `Ask TraceMind` split-pane placeholder (`320px` sidebar + workspace header/context filter strip + categorized suggested-question cards / thread + composer bar) |
| `OperationalBriefingsWorkspaceSkeleton` | Dedicated `Operational Briefings` split-pane workspace placeholder (header card, 3 KPI summary cards, `BriefingHistorySkeleton`, and `BriefingDetailSkeleton`) |
| `BriefingHistorySkeleton` | Filter bar + compact 2-row history item placeholders (`aspect-neutral`, badge + title + reporting window) matching `BriefingsWorkspace` left history pane |
| `BriefingDetailSkeleton` | Header badges + reporting window + Executive Summary card + 6-card `Authoritative Operational Metrics` grid + operational highlight & trend card placeholders |
| `BriefingScheduleSkeleton` | Recurring schedule card list placeholder inside `BriefingSchedulesModal` matching frequency, scope, next run, and action triggers |
| `AnomaliesWorkspaceSkeleton` | Dedicated `Anomaly Detection` workspace placeholder (header card, 4 KPI cards, 2 chart placeholders, filter bar, `AnomalyListSkeleton`, and `AnomalyDetailSkeleton`) |
| `AnomalyListSkeleton` | Compact anomaly list card placeholders matching severity/status badge, title, 2-line description, entity, and timestamp layout in `AnomaliesWorkspace` |
| `AnomalyDetailSkeleton` | Detail header, badges, entity metadata, `Observed vs Expected` table, metrics grid, supporting evidence, and review workflow card placeholders in `AnomalyDetailView` |
| `SmartRecommendationsWorkspaceSkeleton` | Dedicated `Smart Recommendations` workspace placeholder (header card, 4 KPI cards, 2 chart placeholders, filter bar, `RecommendationListSkeleton`, and `RecommendationDetailSkeleton`) |
| `RecommendationListSkeleton` | Compact recommendation list card placeholders matching priority/status badge, source indicator, title, summary, entity, and evaluation date in `RecommendationsWorkspace` |
| `RecommendationDetailSkeleton` | Detail header, badges, deterministic summary card, `Observed vs Expected` table, supporting evidence, limitations, and review placeholders in `RecommendationDetailView` |
| `SettingsSkeleton` | Profile/security cards + optional Super Admin/Admin audit trail table |

---

## 4. App Router `loading.tsx` Boundaries

Dedicated `loading.tsx` files inside `apps/web/src/app/(dashboard)/` render inside `<AppShell>` so the persistent Sidebar and Header stay mounted during route transitions:

- [apps/web/src/app/(dashboard)/loading.tsx](../../apps/web/src/app/(dashboard)/loading.tsx): Default table-workspace fallback inside `<AppShell>`.
- [apps/web/src/app/(dashboard)/assignments/loading.tsx](../../apps/web/src/app/(dashboard)/assignments/loading.tsx) (renders `AssignmentsPageSkeleton`)
- [apps/web/src/app/(dashboard)/platform/organizations/loading.tsx](../../apps/web/src/app/(dashboard)/platform/organizations/loading.tsx)
- [apps/web/src/app/(dashboard)/platform/users/loading.tsx](../../apps/web/src/app/(dashboard)/platform/users/loading.tsx)
- [apps/web/src/app/(dashboard)/dashboard/loading.tsx](../../apps/web/src/app/(dashboard)/dashboard/loading.tsx)
- [apps/web/src/app/(dashboard)/hierarchy/loading.tsx](../../apps/web/src/app/(dashboard)/hierarchy/loading.tsx)
- [apps/web/src/app/(dashboard)/workforce/loading.tsx](../../apps/web/src/app/(dashboard)/workforce/loading.tsx) (renders `WorkforceDirectorySkeleton`)
- [apps/web/src/app/(dashboard)/customers/loading.tsx](../../apps/web/src/app/(dashboard)/customers/loading.tsx) (renders `CustomersPageSkeleton`)
- [apps/web/src/app/(dashboard)/attendance/loading.tsx](../../apps/web/src/app/(dashboard)/attendance/loading.tsx) (renders `AttendancePageSkeleton`)
- [apps/web/src/app/(dashboard)/visits/loading.tsx](../../apps/web/src/app/(dashboard)/visits/loading.tsx) (renders `VisitsPageSkeleton`; `VisitEvidencePanel` renders `VisitEvidenceSkeleton` on explicit preview stream)
- [apps/web/src/app/(dashboard)/analytics/loading.tsx](../../apps/web/src/app/(dashboard)/analytics/loading.tsx)
- [apps/web/src/app/(dashboard)/intelligence/loading.tsx](../../apps/web/src/app/(dashboard)/intelligence/loading.tsx)
- [apps/web/src/app/(dashboard)/settings/loading.tsx](../../apps/web/src/app/(dashboard)/settings/loading.tsx)

In addition, [apps/web/src/app/(dashboard)/intelligence/page.tsx](../../apps/web/src/app/(dashboard)/intelligence/page.tsx) binds `IntelligenceWorkspaceSkeleton` as the `next/dynamic` loading fallback for each lazily loaded intelligence module (`chat`, `briefings`, `anomalies`, `recommendations`, `reports`) and wraps `<main>` content in `<Suspense>`.

---

## 5. TanStack Query & State Lifecycle Rules

Configured globally in [apps/web/src/providers/app-providers.tsx](../../apps/web/src/providers/app-providers.tsx) (`staleTime: 30_000`, `retry: 1`, `refetchOnWindowFocus: false`):

1. **Initial Load (`isLoading && !data`)**: Render the layout-matched skeleton (`TableSkeleton`, `KpiCardSkeleton`, `AnalyticsSectionSkeleton`, `DetailDrawerSkeleton`, etc.). Never display placeholder `0` counts before initial data resolves.
2. **Disabled / Conditional Queries**: Never gate skeletons on `isPending` alone; TanStack Query v5 marks disabled queries (`enabled: false`) as `isPending: true, isFetching: false`, whereas `isLoading` is strictly `isPending && isFetching`.
3. **Background Refetch (`isFetching && !isLoading`)**: Preserve rendered rows/metrics to prevent jarring table flashes or scroll jumps; pass `isFetching` to `<DataTable />` to show the thin top shimmer activity bar (`role="progressbar"`) and `aria-busy="true"`.
4. **Empty vs Loading Separation**: `<DataTable />` renders `<EmptyState />` strictly when `!isLoading && !isFetching && data.length === 0`.
5. **Error Handling**: Initial fetch failures render `<ErrorState />` (with `Retry`), while refetch/filter errors preserve prior loaded context where appropriate and surface `<InlineErrorBanner />` (`role="alert"`).
6. **Tenant & Role Cache Isolation**: Do not use cross-scope `placeholderData` across organization/team/role switches; logout clears the React Query client cache.

---

## 6. Mandatory Screen Redesign Synchronization Rule

Whenever any Phase 2C.3 or subsequent screen layout (**Steps 4–19** of `phase-2c3-implementation-roadmap.md`) is modified, the engineer **must** simultaneously update and visually verify its matching skeleton preset in [skeleton.tsx](../../apps/web/src/components/ui/skeleton.tsx) / [skeleton-presets.tsx](../../apps/web/src/components/ui/skeleton-presets.tsx) (`#e9edf1` -> `#f5f7f9`, `1.7s` shimmer, `0.5rem` radius, `prefers-reduced-motion: reduce` support) and its route `loading.tsx` boundary so loaded geometry and loading skeletons never drift. Verified in Phase 2C.3.19 via `loading-states.spec.ts` and visual inspection (`states/dashboard-skeleton-1440.png`).
