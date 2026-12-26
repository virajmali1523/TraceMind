# TraceMind — Known Limitations & Scope Boundaries (Phase 2C.3.19)

**Last Updated**: 2026-12-26
**Phase**: Phase 2C.3.19 Final Web UI/UX Acceptance
**Purpose**: Explicit accounting of verified environment, security, browser, infrastructure, and functional boundaries carried into Phase 2C.4 (Live AI Verification) and Phase 2C.5 (Performance & Production Hardening).

---

## 1. Cross-Browser & Assistive Technology Limitations

1. **Firefox Launch Blocker (`BLOCKED` locally)**:
   - `Playwright 1.66.1` / `firefox-1589` (`Mozilla Firefox 162.0.1` ARM64 macOS `Nightly.app`) exits immediately on startup (`exitCode=1`, stderr `[err] Could not find profile folder.`), even when supplied an explicit writable temporary directory via `launchPersistentContext` or custom `HOME`/`TMPDIR`. System `/Applications/Firefox.app` is absent on this host.
   - **Action Needed**: Execute `responsive-accessibility.spec.ts --project=firefox` on Linux CI or after upgrading Playwright Firefox.
2. **WebKit Emulation vs Physical Hardware**:
   - WebKit passed via Playwright `webkit-2413` (`Desktop Safari` emulation), not a physical macOS/iOS Safari device.
   - WebKit omits `<a href>` skip links from default `Tab` traversal unless Full Keyboard Access (`Option+Tab`) is enabled; `responsive-accessibility.spec.ts` asserts `Tab` traversal in Chromium and direct `.focus()` on WebKit.
3. **Automated vs Manual Assistive Technology**:
   - `@axe-core/playwright` (`0` critical/serious violations) and automated keyboard/ARIA flows do not replace manual VoiceOver/NVDA/JAWS screen-reader certification prior to enterprise GA.

---

## 2. Authentication, Session & Infrastructure Boundaries

4. **Stateless JWT Access Token Lifetime on Password Change**:
   - `JWT_ACCESS_EXPIRES_IN=15m` (`900s`) and `JWT_REFRESH_EXPIRES_IN=7d` (`THROTTLE_LIMIT=100`, login `@Throttle` `15/60s`, lockout `5` failed attempts / `15m`).
   - `POST /auth/change-password` and `POST /auth/logout-other-sessions` revoke sibling refresh sessions in PostgreSQL (`401` on refresh), while pre-issued stateless JWT access tokens remain valid until expiry (`<= 15m`) because stateless `GET /auth/me` verification succeeds until expiration. Introducing per-token Redis `jti` blocklisting or token-version checks is an architectural choice deferred for explicit approval.
5. **Password Reset Delivery Infrastructure**:
   - `POST /auth/forgot-password` generates and persists hashed reset tokens (`SHA-256`) and logs audit events (`auth.password_reset_requested`) without exposing reset tokens in HTTP responses; transactional SMTP/email delivery is not configured in local dev.
6. **Database RLS Scope & Development Credentials**:
   - `15` AI/intelligence tables enforce PostgreSQL `ENABLE` + `FORCE ROW LEVEL SECURITY` scoped to non-superuser role `tracemind_app` (`rolsuper=false, rolinherit=true, rolbypassrls=false`).
   - Non-AI operational tables enforce multi-tenant & team scoping at the NestJS application layer (`AuthorizationScopeService` + guards) rather than PostgreSQL RLS.
   - Local `.env` leaves `RUNTIME_DATABASE_URL` empty in `NODE_ENV=development` (verified separately that `NODE_ENV=production` refuses startup without `RUNTIME_DATABASE_URL` via `production-hardening.spec.ts`, and `tracemind_app` RLS is tested directly in verification scripts).
7. **Storage Driver (`local` vs Cloud S3)**:
   - Local verification exercises `STORAGE_DRIVER=local` (`./apps/api/uploads`) and local HTTP S3 adapter unit/E2E mocks (`security-and-accuracy.e2e-spec.ts`), not live AWS S3 / R2 / GCS buckets.

---

## 3. Out-of-Scope & Future-Phase Modules

8. **Live Gemini Reasoning & Quality**: Disabled (`AI_ENABLED=false`) during Phase 2C.3 deterministic UI/UX verification; `ai_usage_records` incurred `0` paid tokens (`$0` USD). Live Gemini prompting, accuracy, and latency belong to **Phase 2C.4**.
9. **Performance Scaling (`Phase 2C.5`)**: Single-node local benchmarks show `< 15 ms` warm latency on 16/19 measured endpoints, while `AnalyticsFilters` remains capped at `250` employees/customers and `/dashboard` issues up to `10` initial client requests.
10. **Mobile & GPS Modules**: `FIELD_AGENT` React Native mobile UI, `/live-tracking` PostGIS continuous GPS routes, and shift/holiday/leave calendars remain intentionally out of scope (`Coming Soon • Preview`).
