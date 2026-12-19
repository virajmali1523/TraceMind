# TraceMind — Screen Inventory & Scoring Matrix (Phase 2C.2)

**Audit Environment**: Live Next.js (`:3000`) + NestJS (`:4000`) + PostgreSQL `tracemind_db` (`STANDARD` enterprise dataset: 7 orgs, 185 users, 50,345+ operational rows).  
**Viewports Tested**: `1920px`, `1440px`, `1280px`, `1024px`, `768px`, `390px`.  
**Screenshots Directory**: `apps/web/test-results/phase2c2-screenshots/` (42 screenshots, gitignored).

---

## 1. Scoring Methodology (Scale 1–10 per Dimension)

Each screen was scored across **8 unweighted dimensions**:
1. **Visual Consistency** (`VC`) — Token adherence, neutral vs. crimson heading balance, badge/card uniformity.
2. **Information Hierarchy** (`IH`) — Primary KPI/action clarity vs. visual noise.
3. **Data Readability** (`DR`) — `tabular-nums`, formatting (`13,346` vs `13346`), date/label clarity, chart legibility.
4. **Navigation Clarity** (`NC`) — Active state accuracy, breadcrumbs, tab switching, deep-link support.
5. **Interaction Usability** (`IU`) — Filter ergonomics, drawer/modal discoverability, inline feedback, unnecessary API calls.
6. **Responsive Behavior** (`RB`) — Clean layout at `390px` / `768px` / `1024px` / `1280px` / `1440px` / `1920px`.
7. **Accessibility** (`A11y`) — Input labels, `aria-label` coverage, contrast (`>=4.5:1`), Escape/focus behavior, touch targets.
8. **State Handling** (`SH`) — Skeletons, empty states, error retries, loading/disabled guards.

**Overall Score** = arithmetic mean of the 8 dimensions (rounded to 1 decimal place). No scores were inflated; deductions tie directly to verified DOM/screenshot defects.

---

## 2. Complete Route & Workspace Inventory

| # | Screen / Workspace | Route | Roles Audited | Viewports | Primary Screenshot |
| --- | --- | --- | --- | --- | --- |
| 1 | Landing / Root Redirect | `/` | Public | 1440 | — |
| 2 | Sign In (+ Mobile-Only Block) | `/login` | Public / `FIELD_AGENT` | 1440, 390 | `auth-login-1440.png`, `auth-login-mobile-only-390.png` |
| 3 | Register Organization | `/register` | Public | 1440 | `auth-register-1440.png` |
| 4 | Forgot Password | `/forgot-password` | Public | 1440 | `auth-forgot-password-1440.png` |
| 5 | Reset Password | `/reset-password` | Public | 1440 | `auth-reset-password-1440.png` |
| 6 | Platform Control Dashboard | `/dashboard` | `SUPER_ADMIN` | 1440 | `super-admin-dashboard-1440.png` |
| 7 | Organization Dashboard | `/dashboard` | `ORGANIZATION_ADMIN` | 1920–390 | `org-admin-dashboard-1440.png` |
| 8 | Team Dashboard | `/dashboard` | `TEAM_LEADER` | 1440 | `team-leader-dashboard-1440.png` |
| 9 | Client Organizations | `/platform/organizations` | `SUPER_ADMIN` | 1440 | `super-admin-organizations-1440.png` |
| 10 | Global Platform Users | `/platform/users` | `SUPER_ADMIN` | 1440 | `super-admin-users-1440.png` |
| 11 | Organization & Team Hierarchy | `/hierarchy` | `SA`, `OA` | 1440 | `super-admin-hierarchy-1440.png`, `org-admin-hierarchy-1440.png` |
| 12 | Workforce & Teams | `/workforce` | `OA`, `TL` | 1440 | `org-admin-workforce-1440.png`, `team-leader-workforce-1440.png` |
| 13 | Customer Directory | `/customers` | `OA` | 1440 | `org-admin-customers-1440.png` |
| 14 | Field Assignments | `/assignments` | `OA`, `TL` | 1440 | `org-admin-assignments-1440.png`, `team-leader-assignments-1440.png` |
| 15 | Attendance Management | `/attendance` | `SA`, `OA`, `TL` | 1920–390 | `org-admin-attendance-1440.png`, `team-leader-attendance-1440.png` |
| 16 | Visit Management & Verification | `/visits` | `SA`, `OA`, `TL` | 1920–390 | `org-admin-visits-1440.png`, `org-admin-visits-390.png` |
| 17 | Live Tracking (Foundation Placeholder) | `/live-tracking` | `OA`, `TL` | 1440 | — *(Out-of-scope GPS placeholder)* |
| 18 | Analytics — Overview | `/analytics` | `SA`, `OA`, `TL` | 1920–390 | `org-admin-analytics-overview-1280.png` |
| 19 | Analytics — Attendance / Visits / Assignments / Workforce / Customers | `/analytics` (tabs) | `SA`, `OA`, `TL` | 1440 | `org-admin-analytics-1440.png` |
| 20 | Analytics — Platform Comparison | `/analytics` (Platform tab) | `SUPER_ADMIN` | 1440 | `super-admin-analytics-platform-1440.png` |
| 21 | Intelligence — Ask TraceMind | `/intelligence#chat` | `SA`, `OA`, `TL` | 1920–390 | `intelligence-ask-tracemind-1440.png`, `intelligence-ask-tracemind-390.png` |
| 22 | Intelligence — Operational Briefings | `/intelligence#briefings` | `SA`, `OA`, `TL` | 1440 | `intelligence-briefings-1440.png` |
| 23 | Intelligence — Anomaly Detection | `/intelligence#anomalies` | `SA`, `OA`, `TL` | 1440 | `intelligence-anomalies-1440.png` |
| 24 | Intelligence — Smart Recommendations | `/intelligence#recommendations` | `SA`, `OA`, `TL` | 1440 | `intelligence-recommendations-1440.png` |
| 25 | Intelligence — AI Reports & Exports | `/intelligence#reports` | `SA`, `OA`, `TL` | 1440, 768 | `intelligence-reports-1440.png`, `intelligence-reports-768.png` |
| 26 | Settings, Audit Trail & AI Admin | `/settings` | `SA`, `OA` | 1440 | `super-admin-settings-1440.png`, `org-admin-settings-1440.png` |
| 27 | Global Header & Notifications Popover | Global Shell | `SA`, `OA`, `TL` | 1920–390 | `org-admin-notifications-popover-1440.png` |

---

## 3. Screen-by-Screen Evaluation Scores

| Screen / Group | VC | IH | DR | NC | IU | RB | A11y | SH | Overall | Key Driver of Lowest Scores |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | --- |
| Auth Screens (`/login`, `/register`, `/forgot-password`, `/reset-password`) | 8 | 8 | 8 | 8 | 6 | 9 | 7 | 8 | **7.8** | Missing password Show/Hide toggle; generic placeholder; field error `aria-describedby` missing |
| Application Shell (Sidebar + Header + Notifications) | 7 | 8 | 7 | 5 | 7 | 8 | 6 | 8 | **7.0** | `Analytics` & `Activity` both active simultaneously; notification popover doesn't close on `Escape` |
| Role Dashboards (`/dashboard`) | 7 | 6 | 6 | 8 | 7 | 5 | 7 | 8 | **6.8** | `390px` page horizontal overflow (`411px > 390px`); unformatted KPI counts (`13346`); no operational charts/activity preview |
| Platform Orgs & Users (`/platform/*`) | 7 | 8 | 7 | 8 | 7 | 8 | 6 | 8 | **7.4** | Search input missing `aria-label`; `"1 teams"` plural grammar defect; crimson `<h1>` |
| Hierarchy & Workforce (`/hierarchy`, `/workforce`) | 7 | 7 | 7 | 8 | 7 | 7 | 5 | 8 | **7.0** | `Move` buttons `27px` tall (<36px); `SUSPENDED` amber badge low contrast (`2.15:1`); 50-user filter cap |
| Customers (`/customers`) | 7 | 7 | 7 | 8 | 7 | 7 | 6 | 8 | **7.1** | Search input missing label; crimson `<h1>`; dense coordinates formatting |
| Assignments (`/assignments`) | 6 | 7 | 6 | 8 | 6 | 7 | 6 | 8 | **6.8** | Status rendered twice per row (Badge + inline `<select>`); unlabelled search input |
| Attendance (`/attendance`) | 6 | 7 | 6 | 8 | 6 | 6 | 5 | 8 | **6.5** | Unlabelled `dd/mm/yyyy` date inputs; filter row orphaned wrap; `4536` unformatted; yellow `LATE` contrast fail; `All Employees` 50-cap |
| Visits (`/visits`) | 6 | 7 | 7 | 8 | 6 | 5 | 5 | 8 | **6.5** | Row clicks don't open drawer; 8 stacked filters (`480px+`) on `390px` before table; unlabelled date/search controls |
| Analytics Workspace (`/analytics`) | 8 | 8 | 7 | 5 | 6 | 7 | 6 | 8 | **6.9** | Sidebar double-active highlight; Team `<select>` clipped (`"All Authorized T..."`); raw unformatted integer metrics |
| Ask TraceMind (`/intelligence#chat`) | 8 | 8 | 8 | 7 | 7 | 7 | 7 | 8 | **7.5** | `Context Filters` chip `26px` height; unlabelled conversation search; mobile composer sits tightly near bottom bar |
| Operational Briefings (`/intelligence#briefings`) | 8 | 8 | 8 | 7 | 7 | 7 | 7 | 8 | **7.5** | Inline chart hex colors outside `charts-theme.ts`; tablet layout stacks long list above preview |
| Anomaly Detection (`/intelligence#anomalies`) | 8 | 7 | 5 | 7 | 7 | 7 | 6 | 8 | **6.9** | 30-day trend line `dot={false}` makes single-day spikes nearly invisible; inline chart hexes |
| Smart Recommendations (`/intelligence#recommendations`) | 8 | 8 | 8 | 7 | 7 | 7 | 7 | 8 | **7.5** | Inline chart hex colors; long list stacks above preview on `<1024px` |
| AI Reports (`/intelligence#reports`) | 8 | 8 | 8 | 7 | 6 | 5 | 7 | 8 | **7.1** | Tablet `768px` stacks 21 report cards above preview; header `PDF`/`XLSX`/`CSV` makes extra `POST /export` call |
| Settings & AI Admin (`/settings`) | 8 | 8 | 8 | 8 | 7 | 7 | 6 | 8 | **7.5** | Unlabelled audit action search input; IPv6 `::1` formatting; dense audit list on narrow viewports |

**Portfolio Average Score**: **`7.1 / 10`** (Functional foundation is stable with zero console/page errors; primary deductions center on accessibility labels/contrast, filter ergonomics, responsive `390px`/`768px` layouts, and typography/formatting polish).
