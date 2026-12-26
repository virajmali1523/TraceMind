# Smart Recommendations Verification Report (Phase 2C.3.15)

**Status**: Verified Complete  
**Phase**: `2C.3.15` — Smart Operational Recommendations Workspace Redesign  
**Paid Gemini API Requests**: `0` (`AI_ENABLED=false` during standalone & API verification; AI tests ran exclusively against local deterministic mock harness on `:8010`)

---

## 1. Pre-Implementation vs. Post-Implementation API Benchmarks

Measured locally on built NestJS API (`node apps/api/dist/main.js`, `AI_ENABLED=false`, PostgreSQL + Redis healthy):

| Endpoint | Role | Baseline (Cold / Warm, Size) | Redesigned (Cold / Warm, Size) | Delta |
| :--- | :--- | :--- | :--- | :--- |
| `GET /intelligence/recommendations/overview` | `ORGANIZATION_ADMIN` (`Apex Realty`) | `8.27 ms` / `4.76 ms`, `541 B` | `12.81 ms` / **`3.72 ms`**, `2,436 B` | **1.3x faster warm** (Redis cached); adds filtered `byStatus`, `bySource`, `30d` `recentTrend`, `highPriorityCount`, `timezone` |
| `GET /intelligence/recommendations/overview` | `TEAM_LEADER` (`TL1`) | `16.42 ms` / `4.62 ms`, `541 B` | `18.39 ms` / **`3.46 ms`**, `2,435 B` | **1.3x faster warm** (role-scoped Redis cache) |
| `GET /intelligence/recommendations?page=1&limit=12` | `ORGANIZATION_ADMIN` (`Apex Realty`) | `14.28 ms` / `6.28 ms`, `29,773 B` (`evidenceBytesInList: 7,005 B`) | `17.83 ms` / `7.58 ms`, **`16,132 B`** (`evidenceBytesInList: 20 B`) | **-45.8% total payload**, **-99.7% evidence bytes in list** |
| `GET /intelligence/recommendations?page=1&limit=12` | `TEAM_LEADER` (`TL1`) | `6.95 ms` / `6.03 ms`, `12,381 B` (`evidenceBytesInList: 2,998 B`) | `6.96 ms` / **`5.84 ms`**, **`6,738 B`** (`evidenceBytesInList: 8 B`) | **-45.6% total payload**, **-99.7% evidence bytes in list** |
| `GET /intelligence/recommendations/:id` | `ORGANIZATION_ADMIN` / `TEAM_LEADER` | `5.23 ms` (`3,113 B`) / `5.28 ms` (`3,205 B`) | **`5.55 ms` (`4,007 B`)** / **`4.70 ms` (`4,099 B`)** | Full `evidence`, `metricReferences`, + `ruleDefinition` metadata preserved on detail view |
| `GET /intelligence/recommendation-runs` | `ORGANIZATION_ADMIN` / `TEAM_LEADER` | `4.56 ms` / `3.81 ms`, `12,588 B` | `4.70 ms` / `3.64 ms`, `12,588 B` | Consistent run history (`30` rows) |
| `GET /intelligence/recommendation-rules` | `ORGANIZATION_ADMIN` / `TEAM_LEADER` | *(new endpoint)* | **`2.20 ms`** / **`1.79 ms`**, `12,532 B` | `17` deterministic rule definitions |

---

## 2. Automated Test Suites

All typechecks, builds, lints, unit suites, API E2E suites, Python checks, and Playwright suites passed after application source freeze (with `anomalies.spec.ts` + `recommendations.spec.ts` harness and standalone `recommendations.spec.ts` run after the final test-file edits):

| Check | Command Scope | Result |
| :--- | :--- | :--- |
| Shared Types Typecheck | `tsc -p packages/shared-types/tsconfig.json --noEmit` | **PASS** (`0` errors) |
| API Typecheck & Build | `tsc -p apps/api/tsconfig.json --noEmit` & `nest build` | **PASS** (`0` errors) |
| API ESLint | `eslint "{src,test}/**/*.ts"` | **PASS** (`0` errors) |
| API Jest Unit Suite | `NODE_OPTIONS=--experimental-vm-modules jest` | **PASS** (`13/13` suites, `75/75` tests, incl. `recommendations-reports.service.spec.ts`) |
| API Jest E2E Suite | `NODE_OPTIONS=--experimental-vm-modules jest --config ./test/jest-e2e.json` | **PASS** (`11/11` suites, `46/46` tests, incl. `recommendations-reports.e2e-spec.ts`) |
| Web Typecheck & Build | `tsc -p apps/web/tsconfig.json --noEmit` & `next build --webpack` | **PASS** (`0` errors; 20 routes built) |
| Web ESLint | `eslint .` | **PASS** (`0` errors, `0` warnings) |
| Web Unit Suite | `tsx --test` across `lib`, `features`, `ui` tests | **PASS** (`61/61` tests, incl. `recommendations-helpers.test.ts` & `skeleton.test.tsx`) |
| Python AI Service | `ruff check .` & `pytest` (`apps/ai`) | **PASS** (`0` lint errors; `43/43` tests) |
| AI Harness — Batch 1 (Regression) | `node apps/web/tests/e2e/run-ai-harness.mjs` (`auth-and-intelligence`, `ask-tracemind`, `operational-briefings`) | **PASS** (`9/9` tests) |
| AI Harness — Batch 2 (Anomalies + Recommendations) | `node apps/web/tests/e2e/run-ai-harness.mjs tests/e2e/anomalies.spec.ts tests/e2e/recommendations.spec.ts` | **PASS** (`6/6` tests across `:3010`/`:4010`/`:8010`) |
| Standalone Playwright — Smart Recommendations | `PLAYWRIGHT_BASE_URL=http://localhost:3000 playwright test tests/e2e/recommendations.spec.ts` (`AI_ENABLED=false`) | **PASS** (`3/3` tests against real seeded Apex Realty DB without mutations) |

---

## 3. Security, RLS, & Two-Layer Deduplication Verification

- **24-Check Security Matrix (`verify_recommendations_2c3_15.mjs`)**: **`24/24 PASS`**
  - Unauthenticated calls to overview, list, rules, and status mutation rejected (`401`).
  - `SUPER_ADMIN` blocked from overview, list, manual generation, runs, and rules (`403`).
  - `FIELD_AGENT` (authenticated with `deviceType: 'mobile'`) blocked from web overview, list, and status mutation (`403`).
  - Cross-organization detail, filter (`?organizationId=...`), discuss, and status mutations rejected (`403`).
  - Team Leader cross-team detail, status mutation, discuss, forged `?teamId=...` / `?employeeId=...` filters, and `POST /generate` rejected (`403`).
  - Inverted and `>366`-day date ranges rejected (`400 Bad Request`).
- **Redis Cache Isolation**: Overview cache keys separated strictly under `:ORGANIZATION_ADMIN:` vs `:tl:{userId}:{teamIds}:` (`hasOaKey: true`, `hasTlKey: true`).
- **PostgreSQL Row-Level Security (`tracemind_app`, `rolsuper = false`, `rolbypassrls = false`)**:
  - Unset GUC context: `noCtxRows: 0`.
  - Wrong org GUC context (`app.current_organization_id` mismatch): `wrongOrgRows: 0`.
  - Valid Apex Realty GUC context: `ownOrgRows: 10`.
- **Two-Layer Deduplication (`verify_rec_scheduler_2c3_15.mjs`)**:
  - **Scheduler-Run Deduplication**: Calling `triggerScheduledEvaluations` twice at the same timestamp queued `7` runs (`1` per active org) first and **`0` duplicates** second (`queuedFirst: 7, queuedSecond: 0`).
  - **Record Deduplication & Human-State Preservation**: Running `executeGenerationRunJob` twice on a disposable `[REC_DEDUP_TMP]` org produced `totalRowsAfterTwoRuns: 1` (`evidenceVersionPreserved: 1`), and transitioning the row to `DISMISSED` followed by a 3rd scheduled tick preserved `status === 'DISMISSED'` (`dismissedPreservedAcrossTick: true`). Disposable org and temporary scheduler runs were completely cleaned up.

---

## 4. Visual Verification & Screenshot Artifacts

Captured and inspected before/after screenshots under [verification-artifacts/phase2c3-15-recommendations/](../../apps/web/verification-artifacts/phase2c3-15-recommendations/):

- **Before (`before/`)**: `before-{oa,tl}-recommendations-{1440,768,390}.png`
  - Documented gaps resolved: `4` native `<select>` elements (`UX-027`), `5` unlabelled inputs, missing `<xl:` split-pane navigation (`UX-017`), color-only priority badges, clipped 390px chart labels, missing `Observed vs Expected` table, missing `Outcome Evaluation Status`, and missing confirmation modals for terminal transitions.
- **After (`after-*.png` — Standalone Seeded Enterprise UI, `AI_ENABLED=false`)**:
  - [after-oa-recommendations-1440.png](../../apps/web/verification-artifacts/phase2c3-15-recommendations/after-oa-recommendations-1440.png)
  - [after-oa-recommendations-768.png](../../apps/web/verification-artifacts/phase2c3-15-recommendations/after-oa-recommendations-768.png)
  - [after-oa-recommendations-390.png](../../apps/web/verification-artifacts/phase2c3-15-recommendations/after-oa-recommendations-390.png)
  - [after-oa-recommendations-detail-390.png](../../apps/web/verification-artifacts/phase2c3-15-recommendations/after-oa-recommendations-detail-390.png)
  - [after-tl-recommendations-1440.png](../../apps/web/verification-artifacts/phase2c3-15-recommendations/after-tl-recommendations-1440.png)
  - [after-tl-recommendations-768.png](../../apps/web/verification-artifacts/phase2c3-15-recommendations/after-tl-recommendations-768.png)
  - [after-tl-recommendations-390.png](../../apps/web/verification-artifacts/phase2c3-15-recommendations/after-tl-recommendations-390.png)
- Verified zero horizontal overflow (`1920..390px`), `0` native `<select>`s, `0` unlabelled inputs, non-color-only `PriorityBadge`, crisp `Evaluation Trend` + `Filtered Distribution` charts, deterministic `AI_ENABLED=false` state (`Not Requested`), strict TL scope isolation (`4` team recommendations vs `10` org recommendations; `Evaluate Now` hidden), and clean `<xl:` single-pane switching. (Minor observation at `390px` detail view: the wide 4-column `Observed vs Expected` table scrolls horizontally inside its card `overflow-x-auto` wrapper with zero page-level overflow.)

---

## 5. Database Baseline & Environment Protection

- **Enterprise Seed Verification (`enrich-verify-cli.ts`)**: **`17/17 PASS`**.
- **Pre vs. Post Row Counts (Zero Deviation / Zero Unexplained Growth)**:
  - `organizations`: `7 -> 7`
  - `users`: `191 -> 191`
  - `teams`: `22 -> 22`
  - `operational_anomalies`: `250 -> 250`
  - `operational_recommendations`: `604 -> 604`
  - `recommendation_generation_runs`: `286 -> 286`
  - `recommendation_review_events`: `70 -> 70`
  - `intelligence_reports`: `29 -> 29`
  - `ai_conversations`: `14 -> 14`
  - `ai_usage_records`: `277 -> 277` (**0 paid Gemini API requests**)
  - `gps_points`: `0 -> 0`
  - `RESIDUAL_TMP_ORGS = 0` (`[E2E_TMP]` and `[REC_DEDUP_TMP]` fixtures cleaned up).
- **Environment Hygiene**: PostgreSQL (`ok: 1`) and Redis (`PONG`) verified healthy; `lsof` confirmed zero processes listening on `:3000`, `:4000`, `:3010`, `:4010`, and `:8010`.
