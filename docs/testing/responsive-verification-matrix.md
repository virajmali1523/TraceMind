# TraceMind — Responsive Verification Matrix (Phase 2C.3.18)

**Last Updated**: 2026-12-26
**Primary Spec**: `apps/web/tests/e2e/responsive-accessibility.spec.ts`
**Visual Evidence Directory**: `apps/web/verification-artifacts/phase2c3-18-responsive-accessibility/`

---

## 1. Viewport Coverage

| Tier | Dimensions (`px`) | Orientation / Scenario | Notes |
| :--- | :--- | :--- | :--- |
| Desktop Wide | `1920x1080` | Expanded & collapsed sidebar | Multi-column grids, split master-detail Intelligence panes |
| Desktop Standard | `1440x900` | Expanded sidebar | Primary enterprise baseline (`apps/web/playwright.config.ts`) |
| Desktop Short | `1440x768` | Laptop height check | Split scroll regions, modals within `max-h-[90vh]`, sticky header clearance |
| Compact Desktop | `1280x800` | Standard notebook viewport | `xl:` Intelligence split layouts and toolbar wrapping |
| Tablet Landscape | `1024x768` | Narrow desktop / tablet breakpoint | KPI `lg:grid-cols-3` reflow on Intelligence workspaces, stacked master-detail toggles |
| Tablet Short | `1024x600` | Short tablet / netbook | Scrollable modal bodies, header & filter spacing |
| Tablet Portrait | `768x1024` | Mobile drawer navigation active | Sidebar switches to accessible focus-trapped `#mobile-navigation-drawer` |
| Mobile Standard | `390x844` | Handheld portrait (iPhone/Android) | Header spacing (`gap-1.5 px-2.5`), card grids, horizontal table containment |
| Mobile Short | `390x600` | Short handheld height | Dialog scroll containment, composer clearance |
| Mobile Small | `320x568` | Minimum supported handheld width | Compact `/` `Register` label, zero horizontal page overflow |

---

## 2. Route × Role × Breakpoint Verification Matrix

| Route / Tab | Public | `SUPER_ADMIN` | `ORGANIZATION_ADMIN` | `TEAM_LEADER` | Viewports Tested (`before` + `after`) | Page Overflow (`scrollWidth <= innerWidth`) | Intentional Inner Scrollable Regions (`tabIndex={0}`) |
| :--- | :---: | :---: | :---: | :---: | :--- | :--- | :--- |
| `/` (Landing) | Allowed | Allowed | Allowed | Allowed | `1920`..`320x568` | Fixed `+35px` overflow at `320px` -> `0px` | None |
| `/login` | Allowed | — | — | — | `1920`..`320x568` | `0px` | None |
| `/register` | Allowed | — | — | — | `1920`..`320x568` | `0px` | None |
| `/forgot-password` | Allowed | — | — | — | `1440`, `768`, `390`, `320` | `0px` | None |
| `/reset-password` | Allowed | — | — | — | `1440`, `390`, `320` | `0px` | None |
| `/dashboard` | Redirect | Governance View | Org View | Team View + `My Attendance` | `1920`..`320x568` | `0px` | Dashboard summary tables |
| `/platform/organizations` | Redirect | Allowed | Blocked | Blocked | `1920`..`320` | `0px` | `DataTable` (`overflow-x-auto`) |
| `/platform/users` | Redirect | Allowed | Blocked | Blocked | `1920`..`320` | `0px` | `DataTable` (`overflow-x-auto`) |
| `/hierarchy` | Redirect | Org Tree (No Ops) | Allowed | Allowed (Scoped) | `1920`..`320` | `0px` | Tree container where wide |
| `/workforce` | Redirect | Blocked | Allowed | Allowed (Scoped) | `1920`..`320` | `0px` | `DataTable` (`overflow-x-auto`) |
| `/customers` | Redirect | Blocked | Allowed | Allowed (Scoped) | `1920`..`320` | `0px` | `DataTable` (`overflow-x-auto`) |
| `/assignments` | Redirect | Blocked | Allowed | Allowed (Scoped) | `1920`..`320` | `0px` | `DataTable` (`overflow-x-auto`) |
| `/attendance` | Redirect | Blocked | Allowed | Scoped + Punch-In/Out | `1920`..`320` | `0px` | `DataTable` (`overflow-x-auto`) |
| `/visits` | Redirect | Blocked | Allowed | Allowed (Scoped) | `1920`..`320` | `0px` | `DataTable` (`overflow-x-auto`) |
| `/live-tracking` | Redirect | Preview (SA UI gated) | Coming Soon • Preview | Coming Soon • Preview | `1440`, `390`, `320` | `0px` | None |
| `/analytics` | Redirect | Platform Tab Only | 6 Org Tabs | Team-Scoped Org Tabs | `1920`..`320x568` | `0px` | Breakdown tables (`overflow-x-auto`) |
| `/intelligence` (`chat`) | Redirect | AI Infra Admin Panel | Ask TraceMind | Ask TraceMind (Scoped) | `1920`..`320x568` | `0px` | `StructuredBlocksView` tables, `SafeMarkdown` `<pre>` |
| `/intelligence?tab=briefings` | Redirect | AI Infra Admin Panel | Briefings Split Pane | Scoped Briefings | `1920`..`320` | `0px` | Split detail + list toggle `<xl:` |
| `/intelligence?tab=anomalies` | Redirect | AI Infra Admin Panel | Anomalies Split Pane | Scoped Anomalies | `1920`..`320` | `0px` | `Observed vs Expected` table (`tabIndex={0}`) |
| `/intelligence?tab=recommendations` | Redirect | AI Infra Admin Panel | Recommendations Split Pane | Scoped Recommendations | `1920`..`320` | `0px` | `Observed vs Expected` table (`tabIndex={0}`) |
| `/intelligence?tab=reports` | Redirect | AI Infra Admin Panel | Reports Split Pane | Scoped Reports | `1920`..`320` | `0px` | Report preview sections (`tabIndex={0}`) |
| `/settings?tab=profile` | Redirect | Allowed | Allowed | Allowed (Personal) | `1920`..`320x568` | `0px` | None |
| `/settings?tab=security` | Redirect | Allowed | Allowed | Allowed (Personal) | `1440`, `390`, `320` | `0px` | None |
| `/settings?tab=notifications` | Redirect | Allowed | Allowed | Allowed (Personal) | `1440`, `390`, `320` | `0px` | Notification message containment |
| `/settings?tab=organization` | Redirect | Blocked | Allowed | Blocked | `1440`, `390`, `320` | `0px` | Form sections |
| `/settings?tab=ai` | Redirect | Infrastructure Controls | Org AI Settings | Blocked | `1440`, `1024`, `390`, `320` | `0px` | None |
| `/settings?tab=audit` | Redirect | Platform Audit Trail | Org Audit Trail | Blocked | `1920`..`320` | `0px` | Audit `DataTable` (`overflow-x-auto`) |
| `FIELD_AGENT` Web Access | — | — | — | — | `1440`, `390` | `0px` | Login fails with portal denial message (`403` / web gate) |

---

## 3. Responsive Fixes Implemented in Phase 2C.3.18

1. **`public-landing@320` Horizontal Overflow (`+35px` -> `0px`)**: `apps/web/src/app/page.tsx` wrapped navigation controls cleanly and rendered `Register` on `<400px` screens instead of pushing past `320px` viewport bounds.
2. **Tablet `1024px` Intelligence KPI Compression**: Updated `briefings-workspace.tsx`, `recommendations-workspace.tsx`, and `reports-workspace.tsx` KPI strips from dense 5-across tablet grids to `sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5`.
3. **Mobile `320px` Header Spacing**: Tightened mobile header spacing (`gap-1.5 px-2.5`) in `apps/web/src/components/layout/header.tsx` so notification trigger, user menu, and mobile hamburger button fit comfortably without wrapping or clipping.
4. **Horizontal Scroll Isolation**: Large tabular grids, audit logs, evidence tables, and code blocks use `overflow-x-auto` containers with `tabIndex={0}` so columns stay readable while `document.documentElement.scrollWidth <= window.innerWidth` holds across every viewport from `320px` to `1920px`.

---

## 4. Phase 2C.3.19 Final Verification Notes

- Verified across 43 final acceptance screenshots under `apps/web/verification-artifacts/phase2c3-19-final-acceptance/` (`1920`, `1440`, `768`, `390`, `320` + WebKit `1440`/`390`).
- Fixed mobile drawer vs toast layering (`z-[60]` on `#mobile-navigation-drawer`) and `/visits` KPI card label truncation (`line-clamp-2`).
