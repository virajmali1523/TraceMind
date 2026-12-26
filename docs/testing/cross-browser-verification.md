# TraceMind — Cross-Browser Verification Report (Phase 2C.3.18)

**Last Updated**: 2026-12-26
**Test Suite**: `apps/web/tests/e2e/responsive-accessibility.spec.ts`
**Command**: `PLAYWRIGHT_CROSS_BROWSER=1 pnpm --filter @tracemind/web exec playwright test tests/e2e/responsive-accessibility.spec.ts --project=chromium --project=webkit`

---

## 1. Engine Status Summary

| Browser Engine | Playwright Revision / Device Profile | Status | Result | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Chromium** | `chromium-1260` (`Desktop Chrome`) | **Executed & Passed** | Executed in Phase 2C.3.18 | Full responsive sweep (`1920`..`320x568`), `axe-core` audit, keyboard focus/Escape restoration, reduced motion, zero overflow |
| **WebKit** | `webkit-2413` (`Desktop Safari` emulation) | **Executed & Passed** | Executed in Phase 2C.3.18 | Rendered via Playwright Linux/macOS WebKit build (`Desktop Safari` emulation, **not** physical Apple Safari hardware); note WebKit anchor `Tab` preference without `Option+Tab` |
| **Firefox** | `firefox-1589` (`Firefox 162.0.1`) | **BLOCKED (Environment Launch Error)** | Not Executed | Fails at browser startup on this macOS ARM64 host before page load: `browserType.launch` exits with code `1` and stderr `[err] Could not find profile folder.` (reproduced with both default `TMPDIR` and `TMPDIR=/tmp`) |

---

## 2. WebKit-Specific Observations

- **Anchor Keyboard Traversal**: Default macOS Safari/WebKit settings skip `<a href>` skip links during `Tab` unless "Press Tab to highlight each item on a webpage" is enabled; `responsive-accessibility.spec.ts` uses direct focus (`skipLink.focus()`) on WebKit while retaining `Tab` traversal on Chromium.
- **Sticky Header, Backdrop Blur & Custom `<Select>` Menus**: Tested on WebKit (`Desktop Safari` emulation) across `/dashboard`, `/platform/organizations`, `/settings`, and `/intelligence`; popover positioning, modal focus locks, `overflow-x-auto` table scrolling, and Recharts SVG rendering behaved consistently with Chromium.

---

## 3. Firefox Launch Blocker Details

- Binary path installed by Playwright: `~/Library/Caches/ms-playwright/firefox-1589/firefox/Nightly.app/Contents/MacOS/firefox` (`Firefox 162.0.1`).
- Launching headless or headed Firefox through Playwright fails immediately during profile directory initialization (`[err] Could not find profile folder.`).
- No TraceMind application code defect was indicated; Firefox execution requires either an upgraded Playwright Firefox build compatible with this macOS ARM64 environment or running the cross-browser suite on a Linux CI runner.

---

## 4. Phase 2C.3.19 Diagnostic Update (`Playwright 1.66.1` / `firefox-1589`)

Reproduced and verified root cause locally on macOS ARM64 (`2026-12-26`):
- Binary tested: `/Users/virajmali/Library/Caches/ms-playwright/firefox-1589/firefox/Nightly.app/Contents/MacOS/firefox` (`Mozilla Firefox 162.0.1`, `Mach-O 64-bit executable arm64`, `com.apple.provenance`).
- `system Firefox.app`: `false` (no native Firefox install present).
- Multiple isolated launch attempts (`firefox.launch()`, `firefox.launchPersistentContext('/tmp/pw-ff-diag-*')`, isolated `HOME`/`TMPDIR` in `/tmp`) all terminated immediately (`exitCode=1`) with `[err] Could not find profile folder.`.
- **Conclusion**: Confined to Playwright `firefox-1589` ARM64 Nightly runtime on this host rather than TraceMind code; `responsive-accessibility.spec.ts` remains `PASS` across Chromium (`1260`) and WebKit (`2413`).
