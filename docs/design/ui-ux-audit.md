# TraceMind — Comprehensive UI/UX Audit Report (Phase 2C.2)

**Audit Date**: 2026-12-19  
**Scope**: Complete functional visual, responsive, accessibility, and state audit of TraceMind web UI against populated `STANDARD` enterprise dataset (`7` orgs, `185` users, `22` teams, `750` customers, `20,370` attendance, `11,360` assignments, `18,615` visits, `218` anomalies, `473` recommendations, `21` briefings, `21` reports, `250` notifications).  
**Constraint Verification**: Zero UI code edits, zero DB edits, zero backend API edits, and zero Gemini API calls were executed during Phase 2C.2.

---

## 1. Status of Prior Backlog Items (`UX-001` through `UX-008`)

Reference: [docs/ui-ux-audit-backlog.md](file:///Users/virajmali/My%20Projects%20/TraceMind/docs/ui-ux-audit-backlog.md)

| ID | Summary | Verification Status | Observed Evidence (Phase 2C.2) |
| --- | --- | --- | --- |
| **UX-001** | Sidebar dual-active highlight on `/analytics` (`Analytics` + `Activity`) | **Confirmed** | `apps/web/src/components/layout/sidebar.tsx:68-71` strips `#activity` via `split('#')[0]`, highlighting both links simultaneously across all web roles. |
| **UX-002** | Truncated `"All Authorized T..."` select label in Analytics filter bar | **Confirmed** | `analytics-filters.tsx:95` renders `lg:grid-cols-6` with `widthPx: 172` per select, visibly clipping `"All Authorized Teams"` in `org-admin-analytics-overview-1280.png`. |
| **UX-003** | Unformatted large KPI integers (`13346`, `4536`, `1743`) | **Confirmed** | `dashboard/page.tsx`, `kpi-stat-card.tsx`, and `attendance/page.tsx` render raw numbers without locale thousand separators or `tabular-nums`. |
| **UX-004** | Anomaly 30-day trend invisible for single-day runs | **Confirmed** | `anomalies-workspace.tsx:413` uses `<Line dot={false} />` across 30 zero-padded days, leaving only a thin hairline against the far-right `2026-12-19` edge. |
| **UX-005** | Dashboard `"Signed in as"` label wrapping | **Confirmed** | `dashboard/page.tsx` renders 2-line wrap `"Signed in / as"` beside long email in `super-admin-dashboard-1440.png`. |
| **UX-006** | Header report toolbar buttons trigger extra `POST /export` | **Confirmed** | `reports-workspace.tsx:197-208` invokes `exportFormatMutation` (`POST /export` + download) even when `activeReport.files` already has a completed artifact. |
| **UX-007** | Unlabelled & dense filter rows on `/attendance`, `/visits`, `/assignments` | **Confirmed** | Verified visually in `org-admin-attendance-1440.png` and `org-admin-visits-390.png`: anonymous `dd/mm/yyyy` inputs without visible labels and 8 stacked controls on 390px. |
| **UX-008** | Notification popover lacks `Escape` closure & unread filtering | **Confirmed** | Playwright `keyboard.press('Escape')` left notification popover open (`notificationClosesOnEscape: false`). |

---

## 2. Design System & Component Audit Findings

1. **Unloaded Font Declarations (`layout.tsx` vs `globals.css`)**:
   - `globals.css` declares `var(--font-inter)` and `var(--font-jetbrains-mono)`, yet `layout.tsx` never imports `next/font/google` fonts. Every page falls back to OS system sans-serif.
2. **Duplicate Brand Tokens (`globals.css` & `button.tsx`)**:
   - `--tm-secondary` (`#7A1E21`) is identical to `--tm-primary-hover` (`#7A1E21`), and `--tm-accent` duplicates `--tm-primary`.
3. **Excessive Crimson `<h1>` Headings**:
   - Operational pages (`Workforce`, `Hierarchy`, `Organizations`, `Attendance`, `Visits`, `Assignments`, `Customers`, `Dashboard`, `Settings`) style `<h1>` in `text-primary` (`#98272A`), whereas `Analytics` uses `text-foreground` (`#1E242B`). Limiting `#98272A` to brand marks, active states, and primary CTAs significantly calms visual noise.
4. **Hardcoded Inline Chart Hexes**:
   - `anomalies-workspace.tsx`, `briefings-workspace.tsx`, `recommendations-workspace.tsx`, and `reports-workspace.tsx` duplicate `#E2E6EA`, `#5C6773`, `#98272A` inline instead of importing `CHART_COLORS` / `TOOLTIP_STYLE` from `apps/web/src/features/analytics/charts-theme.ts`.
5. **Crimson Modal Backdrop (`dialog.tsx`)**:
   - `Modal` applies `bg-primary/40` (a pink/crimson-washed screen overlay) instead of a neutral dark scrim (`bg-foreground/45`).
6. **Toast Positioning (`toast.tsx`)**:
   - Bottom-right toast overlaps table action buttons (`Move`, `Review`, `Deactivate`) and sits right behind/beside the Next.js dev indicator in screenshots.

---

## 3. Role-by-Role & Module Findings

### Application Shell
- **Sidebar**: Clear grouping (`Platform`, `Operations`, `Intelligence & Admin`), responsive collapse (`w-64` -> `w-16`) works on desktop, mobile drawer works at `<1024px`. Confirmed **UX-001** (`Analytics` + `Activity` double active) and noted `Live Tracking` placeholder stays visible in sidebar for OA/TL.
- **Header**: Organization switcher (`All Client Organizations` / active tenant), Notifications bell (`9+`), User menu (`Profile` + `Sign out`) clean on desktop. At `390px`, long page titles (`AI Intelligence`) wrap onto two vertical lines; notification popover omits `Escape` key handler and `aria-expanded`.

### Authentication (`/login`, `/register`, `/forgot-password`, `/reset-password`)
- Clean, calm centered card layout with Deep Crimson CTA (`#98272A`).
- `FIELD_AGENT` restriction tested live at `390px` (`auth-login-mobile-only-390.png`): returns `403`, stays on `/login`, displays crisp `[role="alert"]` message instructing mobile app login.
- **Gaps**: Zero password Show/Hide (`Eye`/`EyeOff`) toggle on any password input across `/login`, `/register`, or `/reset-password`; field-level errors lack `aria-describedby` links.

### Dashboards (`SUPER_ADMIN`, `ORGANIZATION_ADMIN`, `TEAM_LEADER`)
- KPI relevance is strong per role (`7` orgs / `149` agents / `13,346` verified visits for SA; org vs team metrics for OA/TL).
- **Critical Responsive Defect**: At **`390px` viewport, `/dashboard` has unintended horizontal page overflow (`scrollWidth = 411px > 390px`)** caused by unbreakable email/long text rows inside the `"Access & Isolation Context"` grid.
- **Hierarchy/Content Gap**: `/dashboard` shows KPI cards + static Access Context + Quick Links, without a live operational trend mini-chart or recent activity summary directly above the fold.

### Organizations, Users, Hierarchy & Workforce
- **Organizations**: Clean table (`7` orgs); pluralization defect `"4 users · 1 teams"` (`super-admin-organizations-1440.png`); unformatted visit totals (`5343 visits`).
- **Hierarchy**: Dynamic org -> team -> TL -> employee cards work cleanly across 32-40 agent orgs, but inline `Move` buttons measure only `27px` tall (`<36px`), `SUSPENDED` amber badge fails WCAG contrast (`2.15:1`), and right-column email text crowds the badges on `1440px`.
- **Workforce / Attendance Filter Cap**: Employee selector loads `limit: 50` (`attendance/page.tsx:92`), risking missing employees in larger organizations (>50 agents).

### Operational Screens (`/customers`, `/assignments`, `/attendance`, `/visits`)
- **Assignments**: Renders duplicate status per row (`Badge` + inline `<select>` side by side).
- **Attendance & Visits**: Rich data (`20,370` attendance, `18,615` visits, `54` evidence attachments) with MapLibre site preview inside drawers. Major UX issues: unlabelled `dd/mm/yyyy` date inputs, `LATE (PAGE)` count in low-contrast `#E8A23B`, `8` vertically stacked filter inputs pushing `/visits` table below `480px` on `390px` mobile, and row clicks not opening the detail drawer (must click `Review (0)` / `Inspect`).

### Analytics Workspace (`/analytics`)
- All 7 presets (`Today`..`Last month`, `Custom`) and all role tabs work cleanly with `Asia/Kolkata` / `Platform UTC` badges.
- Confirmed **UX-002** (`"All Authorized T..."` truncation at `1280px` and `1440px`), raw integer counts on `KpiStatCard` (`929`, `399`, `348`), and `UX-001` sidebar double-highlight.

### Intelligence Workspaces (`/intelligence`)
- **Ask TraceMind**: Clean split-pane sidebar + composer + empty-state prompt chips + `unavailable` status banner when `:8000` is stopped. Minor touch target sizing (`Context Filters` chip `26px` high, `Toggle history` `28px`), and unlabelled search box.
- **Operational Briefings**: Complete `DAILY`/`WEEKLY`/`MONTHLY`/`TEAM`/`PLATFORM` list + charts; long list stacks above preview on `<1024px` tablet.
- **Anomaly Detection**: **UX-004** (`dot={false}` hides single-day detection trend); clear severity/category/rule metadata without accusatory employee wording.
- **Smart Recommendations**: Clean priority breakdown & lifecycle buttons (`Acknowledge`, `Start`, `Implement`, `Dismiss`, `Discuss`); minor chart token duplication.
- **AI Reports**: `8` templates + `PDF`/`XLSX`/`CSV` downloads work end-to-end; confirmed **UX-006** (redundant `POST /export`) and tablet (`768px`) preview pushed below 21 stacked list cards (`intelligence-reports-768.png`).

### Settings & Notifications
- `AI Intelligence Administration & Usage Quotas` renders cleanly (`246` requests, BullMQ telemetry, Audit Trail). Search input (`Filter audit actions...`) lacks `aria-label`; IPv6 loopback `::1` displays raw instead of `Localhost (::1)` or formatted IP.

---

## 4. Accessibility & Responsive Matrix Summary

- **Page-Level Horizontal Overflow**: `0` failures at `1920px`, `1440px`, `1280px`, `1024px`, `768px`; **`1` confirmed failure at `390px` (`/dashboard`: `scrollWidth=411px`)**.
- **Unlabelled Buttons (DOM)**: `0` across all 30+ views (all icon-only buttons tested carry `aria-label`).
- **Unlabelled Inputs (`unlabelledInputsCount`)**: Search inputs across `Organizations`, `Global Users`, `Workforce`, `Customers`, `Assignments`, `Attendance`, `Visits`, `Ask TraceMind`, and `Settings` Audit Trail lack `<label>` or `aria-label`, and date inputs (`dd/mm/yyyy`) lack visible labels.
- **WCAG Contrast Fails**: `--tm-warning` (`#E8A23B` -> `2.15:1`) and `--tm-success` (`#26966A` -> `3.65:1`) fail `4.5:1` for small text on white/tinted badges and KPI numbers.
- **Touch Targets `<32px` / `<36px`**: Collapse sidebar (`28x28`), `Dismiss notification` (`18x18`), `Move` buttons on Hierarchy (`63x27`), `Context Filters` (`127x26`), `Diagnostics` (`112x28`).
