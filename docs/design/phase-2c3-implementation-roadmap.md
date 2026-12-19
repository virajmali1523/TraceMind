# TraceMind — Phase 2C.3 Incremental Implementation Roadmap

**Goal**: Execute every prioritized improvement from `docs/design/ui-ux-prioritized-backlog.md` incrementally, with zero regressions to multi-tenant authorization, database behavior, or existing API contracts.

Each step below is scoped to be independently buildable, testable, and reviewable.

---

## Sequencing Rationale & Dependency Notes

- Steps 1–3A establish the foundational CSS tokens, typography (`Inter`/`JetBrains Mono`), WCAG contrast variants, shared UI primitives (`<Select />`, `<PasswordInput />`, `formatCount`, `<DataTable />` upgrades), application shell fixes, redesigned authentication screens, and the global CSS shimmer / App Router loading boundary system (`UX-001`, `UX-008`, `UX-009`, `UX-010`, `UX-012`, `UX-016`, `UX-018`, `UX-020`, `UX-023`).
- Operational tables (Steps 7–10) adopt `<Select />`, `<TableFilterBar />`, and unified `DataTable` pagination directly from Step 1 without duplicating filter markup.
- Intelligence workspaces (Steps 12–16) adopt shared `charts-theme.ts` and responsive split-pane containers after Step 1.

---

## Incremental Rollout Sequence

| Step | Scope & Focus | Backlog IDs Resolved | Primary Files | Independent Verification Gate |
| :-: | --- | --- | --- | --- |
| **1** | **Shared Design Tokens & UI Primitives** — Load `Inter` & `JetBrains Mono` in `layout.tsx`, add `-text` WCAG badge/status tokens, differentiate `--tm-secondary`, neutralize modal backdrop, move toast to top-right, add `<Select />`, `<PasswordInput />`, `formatCount()` | `UX-003`, `UX-010`, `UX-012`, `UX-015`, `UX-018`, `UX-020`, `UX-023`, `UX-027` | `app/layout.tsx`, `app/globals.css`, `components/ui/badge.tsx`, `button.tsx`, `dialog.tsx`, `toast.tsx`, `data-table.tsx`, new `select.tsx`, `lib/utils.ts` | Contrast ratio check `>=4.5:1`; `tsc` + `lint` + visual component check |
| **2** | **Application Shell, Sidebar & Header** — Fix `#activity` dual-active match (`UX-001`), add `Escape` + `aria-expanded` on Notification & User menus, widen `2xl` container (`max-w-[1440px]`), polish mobile header wrapping & placeholder labeling | `UX-001`, `UX-008`, `UX-018`, `UX-024`, `UX-029` | `components/layout/sidebar.tsx`, `header.tsx`, `app-shell.tsx`, `lib/navigation.ts` | Playwright active-link test on `/analytics` + `Escape` notification test |
| **3** | **Authentication Screens** — Add Show/Hide toggle via `<PasswordInput />`, bind `aria-describedby` field errors, sanitize demo placeholder email | `UX-016` | `features/auth/login-form.tsx`, `register-organization-form.tsx`, `reset-password-form.tsx` | Keyboard navigation + `FIELD_AGENT` block check |
| **3A** | **Global Skeleton Shimmer & Loading Experience** — Neutral `--tm-skeleton-*` CSS shimmer (`prefers-reduced-motion`), `<Skeleton>` primitives & 16 layout presets, semantic `TableSkeleton` + `DataTable` `isFetching`, App Router `loading.tsx` boundaries, section-level drawer/analytics/intelligence/notification loading, remove initial `0` KPI flashes | Loading UX Foundation (`Phase 2C.3.3A`) | `app/globals.css`, `components/ui/skeleton.tsx`, `skeleton-presets.tsx`, `states.tsx`, `data-table.tsx`, `(dashboard)/**/loading.tsx`, operational & intelligence workspaces | Unit `skeleton.test.tsx`, Playwright delayed-response + `prefers-reduced-motion` checks, 10 loading screenshots (`0` horizontal overflow at `390px`) |
| **4** | **Role-Specific Dashboards** — Fix `390px` email overflow (`UX-009`), apply `formatCount` (`UX-003`), fix `"Signed in as"` wrapping (`UX-005`), add concise 7-day operational summary / recent activity links | `UX-003`, `UX-005`, `UX-009`, `UX-026` | `app/(dashboard)/dashboard/page.tsx` | Playwright `scrollWidth <= 390` at `390px` for SA, OA, TL |
| **5** | **Organization & User Management** — Add `aria-label` to search inputs (`UX-011`), fix `"1 teams"` plural grammar (`UX-030`), format KPI numbers | `UX-003`, `UX-011`, `UX-015`, `UX-030` | `app/(dashboard)/platform/organizations/page.tsx`, `platform/users/page.tsx` | Playwright DOM unlabelled inputs = `0` |
| **6** | **Hierarchy & Workforce** — Fix `Move` button height `>=36px` (`UX-018`), fix `SUSPENDED` contrast (`UX-010`), prevent long email crowding on 2-col team cards (`UX-031`), add search input label | `UX-010`, `UX-011`, `UX-015`, `UX-018`, `UX-031` | `app/(dashboard)/hierarchy/page.tsx`, `workforce/page.tsx` | Hierarchy desktop & mobile layout + contrast check |
| **7** | **Customers** — Neutralize `<h1>`, apply `<Select />` & labeled search input, format coordinates cleanly | `UX-011`, `UX-015`, `UX-027` | `app/(dashboard)/customers/page.tsx` | Customer CRUD modal + search Playwright check |
| **8** | **Assignments** — Remove duplicate Status badge+select pair (`UX-014`), add labeled filter bar & `<Select />` | `UX-007`, `UX-011`, `UX-014`, `UX-015`, `UX-027` | `app/(dashboard)/assignments/page.tsx` | Assignment status transition E2E check |
| **9** | **Attendance** — Add explicit `From Date` / `To Date` & search labels (`UX-007`, `UX-011`), fix `LATE` warning contrast, format `4,536`, collapsible mobile filters (`UX-013`), searchable/higher-limit employee filter (`UX-019`), clickable row inspect | `UX-003`, `UX-007`, `UX-010`, `UX-011`, `UX-013`, `UX-019`, `UX-022` | `app/(dashboard)/attendance/page.tsx` | `390px` filter collapse + drawer inspect check |
| **10** | **Visits** — Same unified labeled filter bar + mobile collapsible filter drawer (`UX-013`), clickable rows opening Visit Verification drawer (`UX-022`), wider drawer on `lg:` for MapLibre + evidence preview | `UX-007`, `UX-011`, `UX-013`, `UX-019`, `UX-022` | `app/(dashboard)/visits/page.tsx` | Visit detail drawer + evidence PNG preview check |
| **11** | **Analytics Workspace** — Fix `"All Authorized T..."` width clipping (`UX-002`) with labeled filter columns + `<Select />`, apply `formatCount` across `KpiStatCard` & breakdown tables | `UX-002`, `UX-003`, `UX-027` | `features/analytics/analytics-filters.tsx`, `kpi-stat-card.tsx`, `*-tab.tsx` | Untruncated select labels at `1280px` & `1440px` |
| **12** | **Ask TraceMind** — Add conversation search `aria-label` (`UX-011`), enlarge touch targets (`>=36px`) on history & context filter triggers (`UX-018`), tighten mobile `390px` sticky composer & scrollable tablist (`UX-025`, `UX-028`) | `UX-011`, `UX-018`, `UX-025`, `UX-028` | `features/intelligence/ask-tracemind-workspace.tsx`, `conversation-sidebar.tsx`, `app/(dashboard)/intelligence/page.tsx` | Mobile `390px` composer clearance & tab scroll test |
| **13** | **Operational Briefings** — Import shared `charts-theme.ts` (`UX-021`), responsive tablet master-detail toggle/drawer (`UX-017`) | `UX-017`, `UX-021` | `features/intelligence/briefings-workspace.tsx` | Tablet `768px` preview visibility check |
| **14** | **Anomaly Detection** — Fix 30-day single-day trend visibility (`UX-004` via markers/BarChart), import shared `charts-theme.ts` (`UX-021`), add search `aria-label` | `UX-004`, `UX-011`, `UX-021` | `features/intelligence/anomalies-workspace.tsx` | Single-day spike clearly visible in chart |
| **15** | **Smart Recommendations** — Import shared `charts-theme.ts` (`UX-021`), improve tablet split-pane behavior | `UX-017`, `UX-021` | `features/intelligence/recommendations-workspace.tsx` | Visual + filter parity check |
| **16** | **AI Reports** — Skip redundant `POST /export` when completed artifact already exists (`UX-006`), fix `768px` report list/preview stacking (`UX-017`), import `charts-theme.ts` | `UX-006`, `UX-017`, `UX-021` | `features/intelligence/reports-workspace.tsx` | Single-request PDF/XLSX/CSV download + `768px` preview test |
| **17** | **Settings & Notifications** — Add search `aria-label` (`UX-011`), humanize `::1` loopback IP (`UX-032`), enhance notification popover unread indicator polish | `UX-008`, `UX-011`, `UX-032` | `app/(dashboard)/settings/page.tsx`, `components/layout/header.tsx` | Settings audit search + notification keyboard test |
| **18** | **Cross-Viewport Responsive & Accessibility Pass** — Re-run 6-viewport Playwright DOM + keyboard-only navigation pass across all routes | All `P0`–`P2` | Cross-cutting | `0` horizontal overflows, `0` unlabelled inputs, `0` `<32px` mobile touch targets |
| **19** | **Final Visual & Functional Regression Verification** — Run full `tsc`, `eslint`, `jest`, `pytest`, `next build`, and full Playwright E2E suite | All | Full monorepo | All builds & tests green; updated screenshots verified |

---

## Mandatory Skeleton Synchronization Rule (Steps 4–19)

Whenever any remaining Phase 2C.3 screen layout (**Steps 4–19**) is modified, the engineer **must** simultaneously update and visually verify its corresponding skeleton preset in `components/ui/skeleton-presets.tsx` (or `TableSkeleton` column headers) and its route `loading.tsx` boundary so loaded geometry and shimmer placeholders never drift out of alignment.
