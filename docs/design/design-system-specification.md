# TraceMind — Design System Specification (Phase 2C.2)

**Status**: Proposed Target Specification (Planned for incremental rollout in Phase 2C.3)  
**Brand Anchor**: Deep Crimson (`#98272A`) preserved as primary brand identity.  
**Basis**: Audited against `apps/web/src/app/globals.css`, `apps/web/src/app/layout.tsx`, `apps/web/src/components/ui/*`, `apps/web/src/components/layout/*`, and `apps/web/src/features/analytics/charts-theme.ts`.

---

## 1. Current vs. Proposed Design Token Audit

### 1.1 Color Palette

| Token | Existing Value | Audit Status | Proposed Phase 2C.3 Value | Rationale & WCAG 2.2 AA Check |
| --- | --- | --- | --- | --- |
| `--tm-primary` | `#98272A` | **Preserve** | `#98272A` | Brand CTA, active nav/tabs, focused highlights (~`6.4:1` vs white) |
| `--tm-primary-hover` | `#7A1E21` | **Preserve** | `#7A1E21` | Hover/pressed state for primary actions (~`8.7:1` vs white) |
| `--tm-primary-tint` | `#FBEAEA` | **Preserve** | `#FBEAEA` | Soft active badges, subtle row hover tints |
| `--tm-secondary` | `#7A1E21` | **Replace** | `#334155` (Slate 700) | Currently duplicates `--tm-primary-hover`, making primary and secondary buttons indistinguishable |
| `--tm-accent` | `#98272A` | **Refine** | `#98272A` (`ring-primary`) | Keep Crimson focus rings; reserve `#B45309` / `#2563EB` strictly for semantic/series differentiation |
| `--tm-background` | `#F8F9FA` | **Preserve** | `#F8F9FA` | Crisp neutral app canvas |
| `--tm-surface` | `#FFFFFF` | **Preserve** | `#FFFFFF` | Cards, drawers, modals, header, sidebar |
| `--tm-surface-subtle` | `#F1F3F5` | **Preserve** | `#F1F3F5` | Table headers, secondary containers |
| `--tm-text` | `#1E242B` | **Preserve** | `#1E242B` | Primary headings & body copy (~`15.4:1` on white) |
| `--tm-muted` | `#5C6773` | **Preserve** | `#5C6773` | Captions, metadata, placeholders (~`5.7:1` on white) |
| `--tm-border` | `#E2E6EA` | **Preserve** | `#E2E6EA` | Hairline card & divider borders |
| `--tm-border-strong` | `#D0D6DC` | **Preserve** | `#D0D6DC` | Input & button outlines |
| `--tm-success` / `--tm-success-text` | `#26966A` | **Add `-text` variant** | `#26966A` fill / `#166549` text | `#26966A` on white/tinted badges is `~3.65:1` (<`4.5:1`); `#166549` achieves `>6.5:1` on white/tint |
| `--tm-warning` / `--tm-warning-text` | `#E8A23B` | **Add `-text` variant** | `#D97706` fill / `#92400E` text | `#E8A23B` on white (`2.15:1`) fails WCAG AA severely (observed on `SUSPENDED` & `LATE` KPIs); `#92400E` achieves `~6.9:1` |
| `--tm-danger` / `--tm-danger-text` | `#D9534F` | **Add `-text` variant** | `#D9534F` fill / `#B42318` text | `#D9534F` text on white is `~4.1:1`; `#B42318` ensures `>= 5.8:1` |
| `--tm-info` / `--tm-info-text` | *(missing)* | **Add** | `#2563EB` fill / `#1D4ED8` text | Needed for informational statuses (`ASSIGNED`, `SCHEDULED`, `IN_PROGRESS` distinction) |

---

## 2. Typography Scale

**Audit Defect**: `apps/web/src/app/globals.css` references `--font-inter` and `--font-jetbrains-mono`, but `apps/web/src/app/layout.tsx` never loads them via `next/font/google`, silently falling back to `system-ui` / `monospace`.

| Role | Class / Token | Size / Line-Height | Weight | Usage Rule |
| --- | --- | --- | --- | --- |
| **Font Families** | `Inter` + `JetBrains Mono` | — | 400–700 | Load via `next/font/google` in `layout.tsx`; bind CSS vars `--font-inter`, `--font-jetbrains-mono` |
| **Page Title (`<h1>`)** | `text-2xl font-semibold tracking-tight` | `24px / 32px` | 600 | Use `#1E242B` (`text-foreground`) — **stop using `#98272A` Crimson on all `<h1>` headings** |
| **Section Title (`<h2>`)** | `text-base font-semibold` | `16px / 24px` | 600 | Card headers, workspace panels |
| **Card / Drawer Title (`<h3>`)** | `text-sm font-semibold` | `14px / 20px` | 600 | Sub-sections, modal headers |
| **Body / Table Cell** | `text-sm` | `14px / 20px` | 400–500 | Default UI text and table rows |
| **Metadata / Table Header** | `text-xs font-medium` | `12px / 16px` | 500–600 | Uppercase `tracking-wider` only on compact table `<th>` & KPI labels |
| **Numeric / KPI Values** | `tabular-nums` + `Intl.NumberFormat` | `24px–30px` | 700 | Mandatory on all counts (`13,346`), rates (`92.4%`), timestamps, durations |
| **Code / Employee IDs / Coords** | `font-mono text-xs` | `12px / 16px` | 400 | `URB-FA-001`, lat/lng, checksums |

---

## 3. Spacing, Layout & Container Dimensions

| Element | Existing | Proposed Standardization |
| --- | --- | --- |
| **Spacing Grid** | Mixed `p-3` to `p-6`, `gap-2` to `gap-6` | Base `4px` scale (`gap-3` filter bars, `gap-4` card grids, `space-y-6` page sections, `p-5` cards) |
| **Radius Scale** | `--tm-radius-sm: 6px`, `md: 8px`, `lg: 12px` | Keep `8px` (`rounded-lg`) for inputs/buttons/dropdowns; `12px` (`rounded-xl`) for cards/modals; `6px` (`rounded-md`) for badges |
| **Elevation / Shadows** | `--tm-shadow-sm`, `--tm-shadow-md` | Reserve shadows for floating popovers/drawers/modals (`shadow-md`); keep inline cards flat (`border border-border shadow-none`) |
| **Sidebar Width** | Expanded `256px` (`w-64`), Collapsed `64px` (`w-16`) | Preserve `256px` / `64px`; fix active-link matcher to respect `#hash` / dedicated routes; increase collapse button touch area (`32px–36px`) |
| **Header Height** | `64px` (`h-16`) | Preserve `h-16`; add responsive breadcrumb truncation & `Escape` + `aria-expanded` on notification & user menus |
| **Main Content Width** | `max-w-7xl` (`1280px`) | Widen to `max-w-[1440px]` on `2xl:` (`>=1536px`) viewports so `1920px` operational tables don't waste 640px side space |

---

## 4. Component Inventory & Reuse Audit

| Component | Source Path | Current State | Phase 2C.3 Action |
| --- | --- | --- | --- |
| `Button` | `apps/web/src/components/ui/button.tsx` | Clean `cva` variants; `secondary` nearly identical to `primary`; `size="sm"` is `h-8` (`32px`) | Differentiate `secondary` (`#334155`); bump mobile interactive icon targets to `>=36px` (`min-h-9`) |
| `Badge` | `apps/web/src/components/ui/badge.tsx` | Uses low-contrast text on `warning` (`#E8A23B`) and `success` (`#26966A`) | Update badge foreground tokens to high-contrast `-text` tokens; add `info` & `neutral` variants |
| `Input` & `Label` | `components/ui/input.tsx`, `label.tsx` | Clean; missing unified `<Select />` & `<PasswordInput />` primitives | Create shared `<Select />` (replacing 15+ raw `<select>` tags) and `<PasswordInput />` with visibility toggle |
| `DataTable` | `apps/web/src/components/ui/data-table.tsx` | Reusable; lacks optional `onRowClick`, sortable column headers, sticky header, and built-in pagination bar | Extend `DataTable` with `<Pagination />` footer, optional row click, and accessible `<caption>`/`scope="col"` |
| `Modal` (Dialog & Drawer) | `apps/web/src/components/ui/dialog.tsx` | Clean focus trap & `Escape` handling; uses crimson-tinted backdrop `bg-primary/40` | Neutralize backdrop to `bg-foreground/45`; widen `drawer` on `lg:` (`max-w-lg`) for map + evidence previews |
| `States` | `apps/web/src/components/ui/states.tsx` | Good `EmptyState`, `ErrorState`, `PageSkeleton`; operational drawers/inline panels occasionally skip `ErrorState` | Add `<TableSkeleton />` and `<InlineErrorBanner />` variants |
| `Toast` | `apps/web/src/components/ui/toast.tsx` | Clean bottom-right stack; overlaps Next.js dev badge and table bottom-right controls | Anchor `top-right` (`top-20 right-4`) below header with `aria-live="polite"` |
| `SiteMapPreview` | `apps/web/src/components/maps/site-map-preview.tsx` | Preserved MapLibre preview; keep existing map logic untouched | Standardize container border/radius & loading placeholder |
| `KpiStatCard` & `AnalyticsFiltersBar` | `features/analytics/kpi-stat-card.tsx`, `analytics-filters.tsx` | Raw unformatted numbers (`current`), narrow `lg:grid-cols-6` select boxes (`172px`) clipping `"All Authorized Teams"` | Apply `formatCount` helper; replace `lg:grid-cols-6` with labeled `flex-wrap` / 4-col grid + `min-w-[200px]` selects |
| `charts-theme.ts` | `features/analytics/charts-theme.ts` | Exists for analytics, but duplicated via inline hex codes in all 4 Intelligence workspaces | Enforce single shared import of `CHART_COLORS` & `TOOLTIP_STYLE` across `features/intelligence/*` |
| `ModuleFoundationView` | `components/layout/module-foundation-view.tsx` | Placeholder component (`Live Tracking`) | Keep isolated; hide/label clearly as "Upcoming Module" in nav if out of current active scope |

---

## 5. Charting, Accessibility & Responsive Standards

1. **Chart Standardization**:
   - All Recharts visualizations must import `CHART_COLORS` and `TOOLTIP_STYLE` from `charts-theme.ts`.
   - Time-series with sparse/single-day points (such as `anomalies-workspace.tsx` 30-day detection trend) must enable `dot={{ r: 3 }}` / `activeDot={{ r: 5 }}` or switch to `BarChart` so single-day anomalies are clearly visible.
2. **Breakpoints**:
   - `sm` (`640px`), `md` (`768px` — tablet drawer nav, 2-col grids), `lg` (`1024px` — persistent sidebar `256px`), `xl` (`1280px`), `2xl` (`1536px` — `1440px` max content width).
   - **Rule**: Zero page-level horizontal overflow (`document.documentElement.scrollWidth <= window.innerWidth`) at `390px`–`1920px`; wide tables scroll strictly inside `.overflow-x-auto`.
3. **WCAG 2.2 AA Targets**:
   - Minimum `4.5:1` contrast for all body/badge/caption text; `3:1` for UI borders & icons.
   - Every `<input>` and `<select>` (including table search bars & date pickers) must have an associated `<label>` or explicit `aria-label` (currently 7+ screens fail on search inputs).
   - Visible `2px` focus ring (`focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2`) on all links, tabs, buttons, and custom triggers.
   - Touch targets `>= 36x36px` on mobile/tablet controls (`h-9 w-9` on dialog close, toast dismiss, sidebar collapse/expand, and mobile header controls; `>= 24x24px` minimum for inline dense triggers such as `KpiStatCard` `<Info>` tooltips and compact card links).
   - Every scrollable `.overflow-x-auto` table or code block must expose `tabIndex={0}` and `aria-label` so keyboard users can pan horizontally without a pointer.
   - Public `/` landing and dashboard workspaces neutralize `<h1>` to Slate Charcoal (`#1E242B` / `text-foreground`) and ensure every route exposes an explicit `<h1>` landmark with skip-link navigation to `#main-content`.
