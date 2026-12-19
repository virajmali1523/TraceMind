# TraceMind — UI/UX Audit Backlog (Prepared for Phase 2C.2)

Generated during **Phase 2C.1: Web Application Stabilization, Regression Testing & API Optimization** against the populated `STANDARD` enterprise dataset (7 organizations, 185 users, 50,345+ operational records).

No broad redesign was performed in Phase 2C.1; all confirmed visual, layout, usability, and accessibility polish items are cataloged below.

---

## Summary of Findings

| ID | Severity | Screen / Component | Route | Affected Roles |
| --- | --- | --- | --- | --- |
| UX-001 | High | Sidebar Navigation Active State | `/analytics` | All Web Roles |
| UX-002 | Medium | Analytics Filter Select Width | `/analytics` | All Web Roles |
| UX-003 | Medium | KPI Integer Formatting | `/dashboard`, `/analytics` | All Web Roles |
| UX-004 | Medium | Anomaly Detection 30-Day Trend Chart | `/intelligence?tab=anomalies` | All Web Roles |
| UX-005 | Low | Header Signed-In Email Wrapping | `/dashboard` | Super Admin |
| UX-006 | Low | Intelligence Report Toolbar Export UX | `/intelligence?tab=reports` | All Web Roles |
| UX-007 | Low | Mobile / Tablet Filter Bar Wrapping | `/attendance`, `/visits`, `/assignments` | Org Admin, Team Leader |
| UX-008 | Low | Multi-Org Selector & Breadcrumb Hierarchy | Header / Workspace | Super Admin |

---

## Detailed Backlog Items

### UX-001 — Simultaneous Active Highlight on `Analytics` and `Activity` Sidebar Links
- **Severity**: High
- **Screen Name**: Application Sidebar
- **Route**: `/analytics`
- **Affected User Role**: `SUPER_ADMIN`, `ORGANIZATION_ADMIN`, `TEAM_LEADER`
- **Current Behavior**: Navigating to `/analytics` highlights both `Analytics` (`/analytics`) and `Activity` (`/analytics#activity`) in primary Deep Crimson (`#98272A`) simultaneously because `SidebarContent` strips `#hash` fragments via `item.href.split('#')[0]` before comparing `pathname === baseHref`.
- **Expected Behavior**: Only the single navigation item corresponding to the active route/hash (or dedicated `/activity` route) should receive active pill styling.
- **Screenshot Reference**: Verified in `analytics-org-admin.png` (captured during Playwright Phase 2C.1 verification).
- **Suggested Improvement**: Include hash-aware matching (`item.href.includes('#') ? currentFullHref === item.href : pathname === item.href`) or promote `/activity` to a dedicated view/tab query param (`?tab=activity`).
- **Relevant Source Files**:
  - `apps/web/src/components/layout/sidebar.tsx`
  - `apps/web/src/lib/navigation.ts`

---

### UX-002 — Truncated Team Filter Select Label on Analytics Filter Bar
- **Severity**: Medium
- **Screen Name**: Operational Analytics & Reporting Filter Bar
- **Route**: `/analytics`
- **Affected User Role**: `SUPER_ADMIN`, `ORGANIZATION_ADMIN`, `TEAM_LEADER`
- **Current Behavior**: The Team `<select>` displays `"All Authorized T..."`, clipping `"All Authorized Teams"` due to fixed compact width.
- **Expected Behavior**: Full option text (`All Authorized Teams`, plus longer team names such as `Harbour & Commercial Leasing`) should be comfortably legible without premature truncation.
- **Screenshot Reference**: Verified in `analytics-org-admin.png`.
- **Suggested Improvement**: Give dependent filter dropdowns explicit responsive `min-w-[190px]`–`min-w-[220px]` or grid columns with proper label headers above each control (`Period`, `Team`, `Employee`, `Customer`).
- **Relevant Source Files**:
  - `apps/web/src/features/analytics/` (analytics filter bar components)

---

### UX-003 — Large KPI Counts Rendered Without Thousands Separators
- **Severity**: Medium
- **Screen Name**: Platform Control Dashboard, Organization Dashboard, Analytics Overview
- **Route**: `/dashboard`, `/analytics`
- **Affected User Role**: `SUPER_ADMIN`, `ORGANIZATION_ADMIN`, `TEAM_LEADER`
- **Current Behavior**: Large integers such as `13346` (Verified Visits) and `1743` (Active Assignments) render without locale separators, reducing scannability at enterprise scale.
- **Expected Behavior**: Numbers >= `1,000` render cleanly formatted with `.toLocaleString('en-IN')` or `Intl.NumberFormat` (e.g., `13,346`, `1,743`, `20,370`), paired with `tabular-nums`.
- **Screenshot Reference**: Verified in `dashboard-super-admin.png`.
- **Suggested Improvement**: Introduce a shared `formatCount` / `formatMetric` display helper using `tabular-nums` across KPI cards.
- **Relevant Source Files**:
  - `apps/web/src/app/(dashboard)/dashboard/page.tsx`
  - `apps/web/src/features/analytics/`

---

### UX-004 — Anomaly Detection 30-Day Trend Chart Visibility for Concentrated Single-Day Runs
- **Severity**: Medium
- **Screen Name**: Operational Anomaly Detection
- **Route**: `/intelligence?tab=anomalies`
- **Affected User Role**: `SUPER_ADMIN`, `ORGANIZATION_ADMIN`, `TEAM_LEADER`
- **Current Behavior**: When all anomalies are detected on a single run date (e.g., `2026-12-19` initial enterprise population), the line/area chart plots a single dot clipped against the far right axis edge (`2026-12-19`), making the chart appear nearly empty despite `47` detected anomalies.
- **Expected Behavior**: Single-day or sparse multi-day detection spikes should remain clearly legible (e.g., bar chart or dot markers with horizontal domain padding).
- **Screenshot Reference**: Verified in `anomalies-org-admin.png`.
- **Suggested Improvement**: Switch the 30-day detection trend visualization to a stacked BarChart (`Total` + `High Severity`) or add chart domain padding + always-visible point markers.
- **Relevant Source Files**:
  - `apps/web/src/features/intelligence/anomalies-workspace.tsx`

---

### UX-005 — Signed-In Context Card Label Wrapping in Dashboard
- **Severity**: Low
- **Screen Name**: Platform Control Dashboard — Access & Isolation Context Card
- **Route**: `/dashboard`
- **Affected User Role**: `SUPER_ADMIN`, `ORGANIZATION_ADMIN`, `TEAM_LEADER`
- **Current Behavior**: `"Signed in as"` wraps awkwardly onto two lines beside `"Vikramaditya Kulkarni (ent.superadmin@example.com)"`.
- **Expected Behavior**: Label column uses `whitespace-nowrap` and crisp key/value grid alignment.
- **Screenshot Reference**: Verified in `dashboard-super-admin.png`.
- **Suggested Improvement**: Use fixed-width key labels (`w-32 shrink-0 whitespace-nowrap`) in definition rows.
- **Relevant Source Files**:
  - `apps/web/src/app/(dashboard)/dashboard/page.tsx`

---

### UX-006 — Report Toolbar Download Buttons Trigger Extra `POST /export` Instead of Direct Download for Existing Files
- **Severity**: Low
- **Screen Name**: AI Operational Reports & Exports
- **Route**: `/intelligence?tab=reports`
- **Affected User Role**: `SUPER_ADMIN`, `ORGANIZATION_ADMIN`, `TEAM_LEADER`
- **Current Behavior**: Clicking `PDF`, `XLSX`, or `CSV` in the report header triggers `POST /export` first even when `activeReport.files` already has a `COMPLETED` file for that format (while the bottom `Generated Export Artifacts` pills download directly).
- **Expected Behavior**: If a `COMPLETED`, non-expired file already exists in `activeReport.files` for that format, clicking the format button should download directly in one request; only call `POST /export` when that format hasn't been generated yet.
- **Screenshot Reference**: Verified in `reports-org-admin.png` & `reports-workspace.tsx`.
- **Suggested Improvement**: Check `activeReport.files.find(f => f.format === format && f.generationStatus === 'COMPLETED')` inside `exportFormatMutation`.
- **Relevant Source Files**:
  - `apps/web/src/features/intelligence/reports-workspace.tsx`
  - `apps/web/src/services/intelligence.service.ts`

---

### UX-007 — Filter Toolbar Density on Operational Tables at Narrow Viewports
- **Severity**: Low
- **Screen Name**: Attendance, Visits, Assignments Workspaces
- **Route**: `/attendance`, `/visits`, `/assignments`
- **Affected User Role**: `ORGANIZATION_ADMIN`, `TEAM_LEADER`, `SUPER_ADMIN`
- **Current Behavior**: Multi-filter control rows (search, team, status, date from/to) stack tightly on smaller tablet widths without explicit field labels.
- **Expected Behavior**: Add concise above-input micro-labels (`From Date`, `To Date`, `Status`, `Team`) and consistent vertical rhythm (`gap-3`).
- **Relevant Source Files**:
  - `apps/web/src/app/(dashboard)/attendance/page.tsx`
  - `apps/web/src/app/(dashboard)/visits/page.tsx`
  - `apps/web/src/app/(dashboard)/assignments/page.tsx`

---

### UX-008 — Next.js Dev Indicator Overlap & Notification Badge Polish
- **Severity**: Low
- **Screen Name**: Global Header & Viewport Shell
- **Route**: All Dashboard Routes
- **Affected User Role**: All Web Roles
- **Current Behavior**: The notification counter badge shows `9+` in solid crimson cleanly, while the global shell lacks a quick "Mark all read" confirmation count or filter by unread/severity when `250` enterprise notifications exist.
- **Expected Behavior**: Display unread vs total notification count cleanly and support keyboard Escape closure + focus return for Accessibility.
- **Relevant Source Files**:
  - `apps/web/src/components/layout/header.tsx`
