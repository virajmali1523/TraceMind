# TraceMind — Accessibility Audit Report (Phase 2C.3.18)

**Last Updated**: 2026-12-26
**Automated Engine**: `@axe-core/playwright` (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`)
**Audit Scope**: All public, Governance (`SUPER_ADMIN`), Organization Admin (`ORGANIZATION_ADMIN`), and Team Leader (`TEAM_LEADER`) routes, drawers, modals, popovers, and reduced-motion states.

---

## 1. Before-Fix Audit Baseline Findings (`138` Route/Viewport Checks)

Captured via `before-audit.json` against rendered DOM prior to Phase 2C.3.18 fixes:

| ID / Rule | Severity | Affected Surfaces | Root Cause | Fix Applied |
| :--- | :--- | :--- | :--- | :--- |
| `aria-roles` | **Critical** | Super Admin `/dashboard` | Recharts passed data property `.role` onto 16 SVG `<path role="Organization Admins">` elements | Mapped `roleDistribution` to `{ roleLabel, shortLabel, count }` in `super-admin-dashboard.tsx` (`UX-033`) |
| `scrollable-region-focusable` | **Serious** | Tables & Intelligence detail panes (`18` checks) | `.overflow-x-auto` containers lacked keyboard focusability (`tabIndex={0}`) and accessible labels | Added `tabIndex={0}`, `role="region"`, `aria-label`, and `focus-visible:ring-2` in `data-table.tsx`, `states.tsx`, `briefing-detail-view.tsx`, `anomaly-detail-view.tsx`, `recommendation-detail-view.tsx`, `report-detail-view.tsx`, `structured-blocks.tsx`, `safe-markdown.tsx` |
| `color-contrast` | **Serious** | `button.tsx` (`success`, `danger`), `briefing-detail-view.tsx` (`7` checks) | `.bg-success` white text (`3.71:1`) and `.text-danger` (`3.96:1`) failed `4.5:1` threshold | Switched `button.tsx` variants to `bg-success-text`/`bg-danger-text` (`>= 6.4:1`) and `briefing-detail-view.tsx` Delete action to `text-danger-text` |
| `UX-027` (`nativeSelect`) | Accessibility / UX | AI Admin Panel (`/intelligence` SA tab) | 2 raw HTML `<select>` controls bypassed shared combobox/listbox | Replaced both with shared `<Select />` in `ai-admin-panel.tsx` |
| `UX-011` (`unlabelledInputs`) | Form Labels | `/settings?tab=audit` | Audit trail search `<Input>` lacked explicit label/`aria-label` | Added `aria-label="Filter audit trail events"` on audit search `<Input>` |
| `UX-015` (Semantic Color / Headings) | Consistency & Semantics | `/`, `ModuleFoundationView`, Intelligence tabs | `/` and `ModuleFoundationView` had Deep Crimson `<h1>` (`rgb(152, 39, 42)`); Briefings/Recommendations/Reports tabs rendered `<h2>` with zero `<h1>` | Neutralized `<h1>`/`<h2>` to `text-foreground`; promoted workspace tab titles to `<h1>` |
| Interactive Targets & Navigation State | Target Size & Landmarks | `KpiStatCard`, `Modal`, `Toast`, `Sidebar`, `/settings`, `/` | `KpiStatCard` info button (`20x20px`), `Modal`/`Toast`/`Sidebar` icon buttons (`32px`), compact header links (`16-17px`), `/settings` tabs lacked `aria-current="page"`, `/` lacked skip link | Raised targets to `h-6 w-6` (`24px`) / `h-9 w-9` (`36px`) / `min-h-6 py-1`; added `aria-current="page"` on `/settings` nav items; added skip link to `#main-content` on `/` |
| `UX-032` | Usability | `/settings?tab=audit` | Raw IPv6 loopback `::1` shown verbatim | Added `formatAuditIpAddress` (`::1` -> `Localhost (::1)`) in `settings-helpers.ts` |

---

## 2. Post-Fix Verification Results & Keyboard Checks

Executed in `apps/web/tests/e2e/responsive-accessibility.spec.ts` across **Chromium** and **WebKit**:
- **`critical` `axe-core` violations**: `0` across all tested public, `SUPER_ADMIN`, `ORGANIZATION_ADMIN`, and `TEAM_LEADER` routes/tabs.
- **`serious` `axe-core` violations**: `0` across all tested routes/tabs.
- **Native `<select>` count**: `0` application-wide.
- **Unlabelled `<input>` / `<textarea>` count**: `0` across all tested routes.
- **Crimson `<h1>` occurrences**: `0` (`rgb(152, 39, 42)` eliminated from `<h1>`).
- **Interactive `<button>` minimum `< 24px` count**: `0`.
- **Keyboard Flows Verified**:
  - Skip-to-main-content (`/` -> `#main-content` focus; `Shift+Tab`/Chromium `Tab`, WebKit `skipLink.focus()` caveat documented below).
  - Modal focus containment + `Escape` closure + trigger focus restoration.
  - Notification header popover keyboard open + `Escape` closure + trigger focus restoration.
  - Mobile `#mobile-navigation-drawer` open + `Escape` closure + hamburger trigger focus restoration.
  - `prefers-reduced-motion: reduce` respects CSS duration suppression (`tm-shimmer` stops keyframe animation cleanly).

---

## 3. Documented Scope Caveats & Limitations

1. **Automated vs Manual Screen-Reader Audits**: Passing `@axe-core/playwright` (`0` critical/serious) verifies structural, contrast, label, ARIA, and focusable-region rules automatically, **not** full manual WCAG 2.2 AA certification with VoiceOver, NVDA, or JAWS. Dedicated manual screen-reader walkthroughs remain recommended before enterprise GA.
2. **WebKit Anchor Tab Behavior**: Desktop Safari / WebKit excludes `<a href>` elements from default `Tab` traversal unless macOS Full Keyboard Access (`Option+Tab`) is turned on; automated verification calls `skipLink.focus()` directly on WebKit after validating `Tab` on Chromium.
3. **Firefox Engine Blocker**: Playwright `firefox-1589` (`Firefox 162.0.1`) failed to launch on this macOS ARM64 host (`[err] Could not find profile folder.`). See [cross-browser-verification.md](./cross-browser-verification.md).

---

## 4. Phase 2C.3.19 Final Visual & Acceptance Refinements

- **Mobile Drawer Overlay Precedence**: Elevated `#mobile-navigation-drawer` (`apps/web/src/components/layout/sidebar.tsx`) to `z-[60]` above transient `ToastProvider` alerts (`z-50`).
- **KPI Card Heading & Missing-Coordinate Semantics**: Updated `KpiStatCard` (`line-clamp-2 leading-snug`) and `/visits` `Geofence Compliance` card (`isUnavailable` when `geofenceEvaluatedCount === 0`) so labels never truncate unnecessarily at `1440px` and unevaluated sites never render `0.0%` failed compliance.
- **Visual Acceptance Evidence**: 43 screenshots captured & visually inspected in `apps/web/verification-artifacts/phase2c3-19-final-acceptance/` (`landing-320.png`, role dashboards, `visits-1440.png`, `mobile-drawer-390.png`, `dashboard-skeleton-1440.png`, `dashboard-error-1440.png`, and WebKit `1440`/`390`).
