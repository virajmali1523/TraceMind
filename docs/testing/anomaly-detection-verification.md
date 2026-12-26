# Anomaly Detection Verification Report (Phase 2C.3.14)

**Status**: Verified Complete  
**Phase**: `2C.3.14` — Operational Anomaly Detection Workspace Redesign  
**Paid Gemini API Requests**: `0` (`AI_ENABLED=false` during standalone & API verification; AI tests ran against local deterministic FastAPI/mock harness on `:8010`)

---

## 1. Pre-Implementation vs. Post-Implementation API Benchmarks

Measured locally on built NestJS API (`node apps/api/dist/main.js`, `AI_ENABLED=false`, PostgreSQL + Redis healthy):

| Endpoint | Role | Baseline (Cold / Warm, Size) | Redesigned (Cold / Warm, Size) | Delta |
| :--- | :--- | :--- | :--- | :--- |
| `GET /intelligence/anomalies/overview` | `ORGANIZATION_ADMIN` (`Apex Realty`) | `13.32 ms` / `9.65 ms`, `2,002 B` | `11.81 ms` / **`2.76 ms`**, `2,284 B` | **3.5x faster warm** (Redis cached); adds `highSeverityCount`, `timezone`, `periodStart`, `periodEnd`, `byStatus` |
| `GET /intelligence/anomalies/overview` | `TEAM_LEADER` (`TL1`) | `7.48 ms` / `5.12 ms`, `2,002 B` | `13.18 ms` / **`3.25 ms`**, `2,284 B` | **1.6x faster warm** (role-scoped Redis cache) |
| `GET /intelligence/anomalies?page=1&limit=15` | `ORGANIZATION_ADMIN` (`Apex Realty`) | `9.37 ms` / `8.83 ms`, `9,322 B` (`evidenceBytesInList: 958 B`) | `12.33 ms` / **`4.98 ms`**, **`7,609 B`** (`evidenceBytesInList: 19 B`) | **-18.4% total payload**, **-98.0% evidence bytes in list** |
| `GET /intelligence/anomalies?page=1&limit=15` | `TEAM_LEADER` (`TL1`) | `6.70 ms` / `6.69 ms`, `4,815 B` (`evidenceBytesInList: 517 B`) | **`5.74 ms`**, **`3,881 B`** | **-19.4% total payload** |
| `GET /intelligence/anomalies/:id` | `ORGANIZATION_ADMIN` / `TEAM_LEADER` | `5.45 ms` (`OA`) / `6.04 ms` (`TL1`), `1,548 B` | **`4.44 ms`**, `1,951 B` | Full `evidence` + `ruleDefinition` metadata preserved on detail view |
| `GET /intelligence/anomalies/:id/history` | `ORGANIZATION_ADMIN` | `6.33 ms`, `82 B` | **`5.88 ms`**, `82 B` | Preserved audit trail |

---

## 2. Automated Test Suites

All typechecks, builds, lints, unit suites, API E2E suites, Python checks, and Playwright suites passed:

| Check | Command Scope | Result |
| :--- | :--- | :--- |
| Shared Types Typecheck | `tsc -p packages/shared-types/tsconfig.json --noEmit` | **PASS** (`0` errors) |
| API Typecheck & Build | `tsc -p apps/api/tsconfig.json --noEmit` & `nest build` | **PASS** (`0` errors) |
| API ESLint | `eslint "{src,test}/**/*.ts"` | **PASS** (`0` errors) |
| API Jest Unit Suite | `NODE_OPTIONS=--experimental-vm-modules jest` | **PASS** (`13/13` suites, `74/74` tests, incl. `anomalies.service.spec.ts` `8/8`) |
| API Jest E2E Suite | `NODE_OPTIONS=--experimental-vm-modules jest --config ./test/jest-e2e.json` | **PASS** (`11/11` suites, `46/46` tests, incl. `anomalies.e2e-spec.ts`) |
| Web Typecheck & Build | `tsc -p apps/web/tsconfig.json --noEmit` & `next build --webpack` | **PASS** (`0` errors; 20 static/app routes built) |
| Web ESLint | `eslint .` | **PASS** (`0` errors, `0` warnings) |
| Web Unit Suite | `tsx --test` across `lib`, `features`, `ui` tests | **PASS** (`57/57` tests, incl. `anomalies-helpers.test.ts` & `skeleton.test.tsx`) |
| Python AI Service | `ruff check .` & `pytest` (`apps/ai`) | **PASS** (`0` lint errors; `43/43` tests) |
| AI Harness — Existing Intelligence Batch | `node apps/web/tests/e2e/run-ai-harness.mjs` (`auth-and-intelligence`, `ask-tracemind`, `operational-briefings`) | **PASS** (`9/9` tests across prior Intelligence modules; zero app source edits after run) |
| AI Harness — Anomaly Detection | `node apps/web/tests/e2e/run-ai-harness.mjs tests/e2e/anomalies.spec.ts` (`:3010`/`:4010`/`:8010`) | **PASS** (`3/3` tests: `SUPER_ADMIN` block, OA full lifecycle/filters/charts/mock explain/discuss/skeletons/6 viewports, TL scope isolation + read-only rules) |
| Standalone Playwright — Anomaly Detection | `PLAYWRIGHT_BASE_URL=http://localhost:3000 playwright test tests/e2e/anomalies.spec.ts` (`AI_ENABLED=false`) | **PASS** (`3/3` tests against real seeded Apex Realty DB without mutations) |

---

## 3. Security, RLS, & Deduplication Verification

- **20-Check Security Matrix (`verify_anomalies_2c3_14.mjs`)**: **`20/20 PASS`**
  - Unauthenticated requests rejected (`401`).
  - `SUPER_ADMIN` and `FIELD_AGENT` blocked from organization anomaly read, mutation, AI, and run endpoints (`403`).
  - Cross-organization access (`Apex` OA -> `Northwind` anomaly/run/discuss) rejected (`403`).
  - Cross-team Team Leader access (`TL1` -> `TL2`/unassigned anomaly detail, status mutation, discuss, `POST /anomaly-detection/run`, `PATCH /anomaly-rules/:ruleCode`) rejected (`403`).
  - Inverted and forged date filters rejected (`400 Bad Request`).
- **PostgreSQL Row-Level Security (`tracemind_app`, `rolsuper = false`, `rolbypassrls = false`)**:
  - `SET LOCAL ROLE tracemind_app` with unset org context returned `0` rows (`noCtxRows: 0`).
  - `wrongOrgRows: 0`; `ownOrgRows: 6` inside authorized `Apex Realty` context.
- **Scheduler Deduplication (`verify_anomaly_scheduler_2c3_14.mjs`)**:
  - Calling `AIAnomalyService.triggerScheduledEvaluations` twice at the same timestamp queued `7` evaluation runs (1 per active org) on the first tick and **`0` duplicate runs** on the second tick via minute-bucketed `dedupeKey`.

---

## 4. Visual Verification & Screenshot Artifacts

Captured and inspected before/after screenshots under [verification-artifacts/phase2c3-14-anomalies/](../../apps/web/verification-artifacts/phase2c3-14-anomalies/):

- **Before (`before/`)**: `before-{oa,tl}-anomalies-{1440,768,390}.png`
  - Documented gaps resolved: `4` native `<select>` elements (`UX-027`), unlabelled review `<textarea>` (`UX-011`), `<Line dot={false} />` hiding single-day spikes at `390px` (`UX-004`), raw JSON evidence dump, missing Team/Employee/Date filters, and missing destructive/reopen confirmation modals.
- **After (`after-*.png` — Standalone Seeded Enterprise UI, `AI_ENABLED=false`)**:
  - [after-oa-anomalies-1440.png](../../apps/web/verification-artifacts/phase2c3-14-anomalies/after-oa-anomalies-1440.png)
  - [after-oa-anomalies-768.png](../../apps/web/verification-artifacts/phase2c3-14-anomalies/after-oa-anomalies-768.png)
  - [after-oa-anomalies-390.png](../../apps/web/verification-artifacts/phase2c3-14-anomalies/after-oa-anomalies-390.png)
  - [after-oa-anomalies-detail-390.png](../../apps/web/verification-artifacts/phase2c3-14-anomalies/after-oa-anomalies-detail-390.png)
  - [after-tl-anomalies-1440.png](../../apps/web/verification-artifacts/phase2c3-14-anomalies/after-tl-anomalies-1440.png)
  - [after-tl-anomalies-768.png](../../apps/web/verification-artifacts/phase2c3-14-anomalies/after-tl-anomalies-768.png)
  - [after-tl-anomalies-390.png](../../apps/web/verification-artifacts/phase2c3-14-anomalies/after-tl-anomalies-390.png)
  - All viewports (`1920`, `1440`, `1280`, `1024`, `768`, `390`) verified `0` horizontal overflow, `0` native `<select>`s, `0` unlabelled inputs, clear single-day stacked `BarChart` visibility, non-color-only `SeverityBadge`, deterministic vs. AI framing, and clean `<xl:` single-pane navigation.

---

## 5. Database Baseline & Environment Protection

- **Enterprise Seed Verification (`enrich-verify-cli.ts`)**: **`17/17 PASS`**
- **PostgreSQL Baseline Comparison**:
  - Unchanged tables: `organizations: 7`, `users: 191`, `teams: 22`, `attendance: 24,033`, `visits: 18,833`, `assignments: 11,501`, `anomaly_detection_runs: 170`, `anomaly_rule_configurations: 66`, `ai_conversations: 14`, `ai_messages: 64`, `ai_briefings: 30`, `operational_recommendations: 604`, `intelligence_reports: 29`, `ai_usage_records: 277` (**0 paid Gemini requests**).
  - Legitimate operational growth from the deterministic scheduler deduplication verification (`2026-12-21T05:41:06Z` in-process worker evaluation before cleanup): `operational_anomalies` `248 -> 250` (`+2` real detected anomalies in `South & Central Mumbai Sales`), `anomaly_review_events` `21 -> 23` (`+2` automatic recurring-evidence system review events preserving prior review history).
- **Runtime Hygiene**: PostgreSQL (`5432`) and Redis (`6379`, `PONG`) verified healthy; all temporary `:3000`, `:4000`, `:3010`, `:4010`, and `:8010` processes verified stopped (`lsof` empty).
