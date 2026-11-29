# Sprint 1 Test Plan & Traceability Matrix
**EquipFlow Hardware Inventory & Borrowing Verification**

**Document ID:** `TEST-PLAN-SPRINT-01`
**Version:** `1.2.2` (Lab 7 Maintenance Verified `#57` / `#58` / `#59`)
**Status:** Approved & Verified (`v0.1.0-sprint1` baseline; Lab 7 `BR-05` v2 `GREEN` on `feat/lab7-br05-category-loan-policy`)
**Target Release:** `v0.1.0-sprint1`

---

## 1. Test Strategy & Quality Plan

This document establishes the comprehensive Test Driven Development (TDD) and Test Driven Design (Test DD) plan for Sprint 1. In accordance with the CPE 334 engineering baseline, all domain rules, persistence integrity, access boundaries, and end-to-end user journeys are verified through automated test suites:

1. **Backend API & Integration Tests** (`server/tests/sprint-1/` via Vitest & Supertest):
   * Validating REST contracts, Prisma queries, transaction boundaries, optimistic locking, role authorization, and validation rules.
   * Real database integration running against isolated SQLite test databases (`DATABASE_URL="file:./test.db"`).
2. **Frontend UI Component Tests** (`client/tests/sprint-1/` via Vitest & React Testing Library):
   * Validating component rendering, form state management, role-based controls, button debouncing, and empty/error states.
3. **End-to-End (E2E) Browser Tests** (`e2e/sprint-1/` via Playwright):
   * Multi-role user journeys across Borrower and Custodian logins, catalog browsing, request submission, and custodian checkout.
   * Responsive viewport verification across desktop (1280px), tablet (768px), and mobile (375px), asserting zero horizontal scroll and visible keyboard focus rings.
4. **TDD Red-to-Green Evidence Strategy**:
   * For critical domain rules (`BR-01` availability, `BR-02` concurrency conflict, `BR-04` active quota limit $\le 3$, and `FR-03` token revocation), tests are written first.
   * Terminal output demonstrating the initial test failure (Red) is captured before implementing the service layer logic, followed by passing execution (Green).

---

## 2. Requirement & Acceptance Criteria Traceability Matrix

| Test ID | Type | Requirement / AC | What It Tests | Expected Result | Automated Test File | Final Status |
|---|---|---|---|---|---|:---:|
| **API-01-01** | API | FR-01 / AC-AUTH-01 | User login with valid email and password | Returns HTTP 200 with signed JWT Bearer token and sanitized user profile (no passwordHash) | `server/tests/sprint-1/auth.api.test.ts` | **Passed** |
| **API-01-02** | API | FR-01 / AC-AUTH-02 | User login with invalid password | Returns HTTP 401 with error code `INVALID_CREDENTIALS` | `server/tests/sprint-1/auth.api.test.ts` | **Passed** |
| **API-01-03** | API | FR-01 / AC-AUTH-02 | User login with non-existent email | Returns HTTP 401 with error code `INVALID_CREDENTIALS` | `server/tests/sprint-1/auth.api.test.ts` | **Passed** |
| **API-01-04** | API | FR-02 / AC-AUTH-03 | Fetch authenticated identity via `/api/v1/auth/me` | Returns HTTP 200 with matching authenticated user ID, email, and role | `server/tests/sprint-1/auth.api.test.ts` | **Passed** |
| **API-01-05** | API | FR-03 / AC-AUTH-04 | User logout via `POST /api/v1/auth/logout` | Returns HTTP 200; token `jti` persisted to `RevokedToken` table | `server/tests/sprint-1/auth.api.test.ts` | **Passed** |
| **API-01-06** | API | FR-03 / AC-AUTH-04 | Request protected endpoint using revoked token | Returns HTTP 401 Unauthorized with code `TOKEN_REVOKED` | `server/tests/sprint-1/auth.api.test.ts` | **Passed** |
| **API-01-07** | API | FR-03 / AC-AUTH-05 | Two concurrent sessions for same user; logout Session 1 | Session 1 returns HTTP 401; concurrent Session 2 continues to return HTTP 200 | `server/tests/sprint-1/auth.api.test.ts` | **Passed** |
| **API-01-08** | API | FR-04 / AC-AUTH-06 | Request protected endpoint without Authorization header | Returns HTTP 401 Unauthorized with code `UNAUTHENTICATED` | `server/tests/sprint-1/auth.api.test.ts` | **Passed** |
| **API-01-09** | API | FR-04 / AC-AUTH-07 | Borrower attempts to access `/api/v1/custodian/requests` | Returns HTTP 403 Forbidden with code `FORBIDDEN_ROLE` | `server/tests/sprint-1/auth.api.test.ts` | **Passed** |
| **API-01-10** | API | NFR-01 / AC-AUTH-08 | Verify password hashing in database | `passwordHash` string in DB begins with `$2a$` or `$2b$` and salt rounds $\ge 10$ | `server/tests/sprint-1/auth.api.test.ts` | **Passed** |
| **API-01-11** | API | FR-05 / AC-CAT-01 | Browse catalog via `GET /api/v1/items` | Returns HTTP 200 with array of equipment items and accurate availability statuses | `server/tests/sprint-1/catalog.api.test.ts` | **Passed** |
| **API-01-12** | API | FR-06 / AC-CAT-02 | Fetch single item details via `/api/v1/items/:id` | Returns HTTP 200 with technical description, serial number, and condition | `server/tests/sprint-1/catalog.api.test.ts` | **Passed** |
| **API-01-13** | API | FR-06 / AC-CAT-02 | Fetch non-existent item detail ID | Returns HTTP 404 Not Found with code `ITEM_NOT_FOUND` | `server/tests/sprint-1/catalog.api.test.ts` | **Passed** |
| **API-01-14** | API | FR-09 / AC-REQ-01 | Borrower submits request for `AVAILABLE` item | Returns HTTP 201; request status `PENDING`; item status updated to `RESERVED` | `server/tests/sprint-1/requests.api.test.ts` | **Passed** |
| **API-01-15** | API | BR-01 / AC-REQ-02 | Borrower submits request for `RESERVED` or `CHECKED_OUT` item | Returns HTTP 400 Bad Request with code `ITEM_NOT_AVAILABLE`; item status unchanged | `server/tests/sprint-1/requests.api.test.ts` | **Passed** |
| **API-01-16** | API | BR-04 / AC-REQ-03 | Borrower submits request when active quota $\ge 3$ | Returns HTTP 400 Bad Request with code `EXCEEDS_ACTIVE_QUOTA`; no request created | `server/tests/sprint-1/requests.api.test.ts` | **Passed** |
| **API-01-17** | API | BR-02 / AC-REQ-04 | Concurrent requests for the same available item | Exactly 1 request succeeds (HTTP 201); competing request rejected with HTTP 409 Conflict (`CONCURRENT_REQUEST_CONFLICT`) | `server/tests/sprint-1/requests.api.test.ts` | **Passed** |
| **API-01-18** | API | FR-10 / AC-REQ-05 | Borrower queries `/api/v1/requests/my` | Returns HTTP 200 with borrower's personal requests and active loans | `server/tests/sprint-1/requests.api.test.ts` | **Passed** |
| **API-01-19** | API | FR-11 / AC-REQ-06 | Cross-borrower data isolation check | Borrower A cannot view Borrower B's requests/loans; query results strictly scoped | `server/tests/sprint-1/requests.api.test.ts` | **Passed** |
| **API-01-20** | API | FR-13 / AC-CHK-01 | Custodian fetches pending triage queue | Returns HTTP 200 with pending requests, borrower details, item tags, and active loans | `server/tests/sprint-1/checkout.api.test.ts` | **Passed** |
| **API-01-21** | API | FR-14 / AC-CHK-02 | Custodian checks out reserved item | Returns HTTP 201; item status $\rightarrow$ `CHECKED_OUT`; request status $\rightarrow$ `APPROVED`; Loan created | `server/tests/sprint-1/checkout.api.test.ts` | **Passed** |
| **API-01-22** | API | BR-05 / AC-CHK-03 | Due date calculation check on checkout (Sprint 1 baseline) | Loan record stores `dueDate` 7 days after `checkedOutAt` (uses `'Testing'` fixture category, which continues hitting 7d fallback after `BR-05` v2) | `server/tests/sprint-1/checkout.api.test.ts` | **Passed (Sprint 1 baseline)** |
| **API-01-23** | API | BR-08 / AC-CHK-04 | Accountable custodian attribution check | Loan record stores `custodianId` matching authenticated custodian session | `server/tests/sprint-1/checkout.api.test.ts` | **Passed** |
| **API-01-24** | API | BR-02 / AC-CHK-05 | Duplicate checkout attempt on already checked out item | Returns HTTP 409 Conflict with code `CONCURRENT_CHECKOUT_CONFLICT` | `server/tests/sprint-1/checkout.api.test.ts` | **Passed** |
| **API-01-25** | API | BR-02 / AC-CHK-06 | Concurrent checkout calls for same pending request | Exactly 1 checkout succeeds (HTTP 201); second call returns HTTP 409 Conflict | `server/tests/sprint-1/checkout.api.test.ts` | **Passed** |
| **API-01-26** | API | BR-03 / AC-CHK-07 | Borrower attempts to invoke checkout endpoint | Returns HTTP 403 Forbidden with code `FORBIDDEN_ROLE` | `server/tests/sprint-1/checkout.api.test.ts` | **Passed** |
| **API-01-27** | API | BR-04 / AC-REQ-03 | Concurrent requests from same borrower exceeding quota (starts at 2, submits 2 items concurrently) | Exactly 1 request succeeds (total quota reaches 3); second request rejected with HTTP 400 (`EXCEEDS_ACTIVE_QUOTA`) | `server/tests/sprint-1/requests.api.test.ts` | **Passed** |
| **UI-01-01** | UI | AC-AUTH-01 | Login form rendering, credentials input & submit | Form renders email/password, Sprint 1 lending policy note, and loading state during submit *(see §5.2 for pending Lab 7 update)* | `client/tests/sprint-1/Login.test.tsx` | **Passed (Sprint 1 baseline)** |
| **UI-01-02** | UI | AC-AUTH-02 | Invalid login alert banner rendering | Displays red alert banner upon HTTP 401; preserves entered email address | `client/tests/sprint-1/Login.test.tsx` | **Passed** |
| **UI-01-03** | UI | AC-CAT-01 | Catalog grid rendering & status badges | Cards render name, category, and readable Blue Matcha status badges | `client/tests/sprint-1/Catalog.test.tsx` | **Passed** |
| **UI-01-04** | UI | AC-CAT-02 | Detail modal opens with specs and serial number | Clicking item opens modal with full description, serial, condition, and availability *(see §5.1/§5.2 for `loanPolicy` update)* | `client/tests/sprint-1/Catalog.test.tsx` | **Passed (Sprint 1 baseline)** |
| **UI-01-05** | UI | AC-REQ-01 | Request button disabled when item is unavailable | "Request to Borrow" button is disabled with gray badge if status != AVAILABLE | `client/tests/sprint-1/Catalog.test.tsx` | **Passed** |
| **UI-01-06** | UI | AC-REQ-03 | Request button disabled when borrower active quota = 3 | Quota badge displays "3/3"; request buttons disable with "Limit Reached" | `client/tests/sprint-1/Catalog.test.tsx` | **Passed** |
| **UI-01-07** | UI | AC-REQ-05 | My Requests view displays pending requests & loans | Tables render active loans and pending requests with 7-day due date | `client/tests/sprint-1/MyRequests.test.tsx` | **Passed** |
| **UI-01-08** | UI | AC-CHK-01 | Custodian triage queue table rendering | Renders pending requests table with borrower name and "Approve & Checkout" button *(see §5.2 for pending Lab 7 default payload update)* | `client/tests/sprint-1/CustodianDesk.test.tsx` | **Passed (Sprint 1 baseline)** |
| **E2E-01-01** | E2E | AC-REQ-01, AC-CHK-02 | Full Domain Journey: Borrower request to Custodian checkout | Borrower logs in, requests item -> Custodian logs in, checks out item -> DB verified *(see §5.2 for pending Lab 7 `Measurement` 3d update)* | `e2e/sprint-1/domain-journey.spec.ts` | **Passed (Sprint 1 baseline)** |
| **E2E-01-02** | E2E | AC-REQ-02, AC-CHK-05 | Meaningful Business Rule Rejection: Duplicate booking/checkout | Attempt to request or checkout occupied asset displays human-readable error banner | `e2e/sprint-1/rejection-rules.spec.ts` | **Passed** |
| **E2E-01-03** | E2E | AC-AUTH-06, AC-AUTH-07 | Access Control: Borrower forbidden from Custodian desk | Direct navigation to `/custodian/desk` as Borrower redirects with forbidden notice | `e2e/sprint-1/access-control.spec.ts` | **Passed** |
| **E2E-01-04** | E2E | §4.1, §4.2 | Viewport layout audit (375px/768px/1280px) and focus rings | Real browser verification of zero horizontal scroll and visible keyboard focus rings | `e2e/sprint-1/layout-a11y.spec.ts` | **Passed** |

---

## 3. Test Execution Guidelines

> **Seed-State Contract & Deterministic Re-Runnability:**
> Both the backend test runner (`server/vitest.config.ts` via `server/tests/global-setup.ts`) and the Playwright E2E runner (`playwright.config.ts` via `e2e/sprint-1/global-setup.ts` and `global-teardown.ts`) provision a fresh, disposable SQLite test database (`DATABASE_URL="file:./test.db"`), apply migrations (`npx prisma migrate deploy`), and seed baseline fixtures (`npx prisma db seed`) before running tests, then remove `prisma/test.db` upon teardown. Mutating E2E scenarios create dedicated test users and equipment items and clean up strictly their own created IDs.

### 3.1 Backend Integration Tests
Execute all backend API and domain rule tests:
```bash
npm --prefix server test
```

### 3.2 Frontend Component Tests
Execute React Testing Library component tests:
```bash
npm --prefix client test
```

### 3.3 End-to-End (E2E) Playwright Tests
Execute browser automation test journeys:
```bash
npx playwright test
```

### 3.4 Full Test Suite Execution
Execute the entire test battery across backend, frontend, and E2E:
```bash
npm test
npm run test:e2e
```

---

## 4. Sprint 1 Verification Walkthrough & Release Evidence (Part F)

* **Verified PR Commit SHA:** `63e04268449d9ca07b1b8c5a60a044c47854363d` (`63e0426`)
* **Isolated Test Database:** `DATABASE_URL="file:./test.db"` (disposable SQLite instance initialized in `globalSetup` and removed in `globalTeardown`)
* **Target Release Tag:** `v0.1.0-sprint1`
* **Full Command Execution Log:** [`docs/sprints/sprint-1/evidence/test-execution-log.txt`](./evidence/test-execution-log.txt)

### 4.1 Automated Test Suite Summary

| Test Suite Layer | Runner & Framework | Files | Passed / Total | Duration | Status |
|---|---|:---:|:---:|:---:|:---:|
| **Backend API & Domain Integration** | Vitest + Supertest + Prisma (`test.db`) | 4 | **29 / 29** | 14.95s | **Passed** |
| **Frontend UI Components** | Vitest + React Testing Library | 4 | **15 / 15** | 2.54s | **Passed** |
| **End-to-End Browser Journeys** | Playwright (Chromium on `test.db`) | 4 | **4 / 4** | 22.70s | **Passed** |
| **Total Sprint 1 Verification** | — | **12** | **48 / 48** | **40.19s** | **100% Passed** |

### 4.2 Scenario Walkthrough & Captured UI Evidence

#### Scenario 1 — Normal End-to-End Domain Journey (`E2E-01-01`)
* **Test File:** `e2e/sprint-1/domain-journey.spec.ts`
* **Fixture Isolation:** Creates a dedicated test borrower (`E2E Journey Student`) and dedicated equipment item (`CPE-E2E-001` — `Tektronix TBS1052C Digital Oscilloscope`) on the disposable `test.db` database, and cleans up only its own created loan, request, item, and user IDs in `afterAll`.
* **Walkthrough Steps Verified:**
  1. **Login View (`01-login-view.png`):** Renders the Blue Matcha login card with local development quick-fill credentials.
  2. **Borrower Catalog (`02-borrower-catalog.png`):** Dedicated borrower signs in, views real-time availability badges, and observes `📋 My Active Items: 0 / 3`.
  3. **Borrow Request Modal (`03-borrower-request-modal.png`):** Borrower selects `CPE-E2E-001` (`Tektronix TBS1052C Digital Oscilloscope`), enters academic purpose notes (`"E2E Sprint 1 Lab Signal Verification"`), and confirms the reservation.
  4. **Borrower Personal History (`04-borrower-my-requests.png`):** Navigating to `My Requests` displays the updated quota progress bar (`1 / 3`) and lists `CPE-E2E-001` under `Pending Requests`.
  5. **Custodian Triage Queue (`05-custodian-triage-queue.png`):** `CPE Lab Custodian` (`STAFF-001`) signs in and inspects the pending reservation for `CPE-E2E-001` with the borrower's student ID badge.
  6. **Custodian Checkout Confirmation Modal (`06-custodian-checkout-modal.png`):** Displays verified borrower and asset identity, the Frozen Aqua 7-day due date callout (`7 days from checkout`), and staff handover notes.
  7. **Active Loans Monitor & Database Verification (`07-custodian-active-loans.png`):** Confirming physical checkout transitions `CPE-E2E-001` to `CHECKED_OUT`, marks the request `APPROVED`, creates an `ACTIVE` loan attributed to `custodian@cpe.kmutt.ac.th`, and persists `dueDate = checkedOutAt + 7 days` in SQLite.

#### Scenario 2 — Business Rule Rejection (`E2E-01-02`)
* **Test File:** `e2e/sprint-1/rejection-rules.spec.ts`
* **Fixture Isolation:** Performs read-only assertions on seeded non-available items (`CPE-RPI-002` and `CPE-LOG-001`) and creates dedicated test borrowers plus a dedicated test asset (`CPE-E2E-REJ` — `Keysight E36311A DC Power Supply`) to test reservation conflicts without mutating any shared seeded items.
* **Walkthrough Steps Verified:**
  1. Occupied equipment cards (`CPE-RPI-002` in `CHECKED_OUT` and `CPE-LOG-001` in `MAINTENANCE`) render disabled request buttons with explicit non-color status text (`Checked Out`, `Maintenance`).
  2. Competing reservation attempts on the dedicated `CPE-E2E-REJ` asset return HTTP `400`/`409` and surface a high-contrast crimson error alert banner inside the modal (`08-rejection-conflict-banner.png`).

#### Scenario 3 — Access Control & Role Segregation (`E2E-01-03`)
* **Test File:** `e2e/sprint-1/access-control.spec.ts`
* **Walkthrough Steps Verified:**
  1. Unauthenticated calls to `/api/v1/custodian/requests` are rejected with HTTP `401 Unauthorized` (`UNAUTHENTICATED`).
  2. Authenticated Borrowers attempting to navigate to `/custodian/desk` or invoke `/api/v1/custodian/requests` and `/api/v1/custodian/checkouts` are strictly blocked from the Custodian UI (`09-access-control-borrower-boundary.png`) and rejected by the backend role guard with HTTP `403 Forbidden` (`FORBIDDEN_ROLE`).

#### Scenario 4 — Responsive Viewports & Keyboard Accessibility (`E2E-01-04`)
* **Test File:** `e2e/sprint-1/layout-a11y.spec.ts`
* **Walkthrough Steps Verified:**
  1. **Zero Horizontal Scroll Audit:** Verified `document.documentElement.scrollWidth <= window.innerWidth` across Mobile `375px` (`10-viewport-mobile-375px.png`), Tablet `768px` (`10-viewport-tablet-768px.png`), and Desktop `1280px` (`10-viewport-desktop-1280px.png`).
  2. **Keyboard Focus Indicator (`11-keyboard-focus-ring.png`):** Verified keyboard `Tab` navigation renders a `2px solid #31465A` (Deep Ocean, `rgb(49, 70, 90)`) focus ring meeting WCAG 2.1 SC 1.4.11 ($\ge 3:1$ non-text contrast).

---

## 5. Lab 7 Maintenance Verification Matrix (`#57` / `#58` / `#59`)

Per `CHG-LAB7-01` (`v1.0.1`), these cases were executed first against pre-change code at Commit 1 (`ba7e973`) (`5` failed / `42` passed server on contract assertions; `5` failed on client contract assertions plus `1` selector-lookup stop on `UI-07-01` / `18` passed client) and subsequently verified **100% GREEN** in `L7-3` (`49/49` server, `25/25` client, `5/5` E2E; `0` failed, `0` skipped — total `79/79`).

* **Verbatim RED Execution Log:** [docs/labs/lab-07/evidence/red-test-output.txt](../../labs/lab-07/evidence/red-test-output.txt)
* **Verbatim GREEN Execution Log:** [docs/labs/lab-07/evidence/green-test-output.txt](../../labs/lab-07/evidence/green-test-output.txt)

### 5.1 Meaningful RED → GREEN Maintenance Test Cases (`L7-3`)

| Test ID | Type | Requirement / AC | What It Tests | Expected Result | Target Test File | Status |
|---|---|---|---|---|---|---|
| **API-07-01** | API | BR-05 / AC-CHK-03A | Category default durations when `loanDurationDays` is omitted (`{ requestId }`) vs. explicit JSON `null` (`{ requestId, loanDurationDays: null }`) | Both omitted and explicit `null` apply category defaults (`Measurement` → `3d`, `FPGA` → `5d`, `Microcontrollers` → `7d`), returning matching `loanDurationDays` and persisting exact DB `dueDate - checkedOutAt === expectedDays * 86,400,000 ms` | `server/tests/sprint-1/checkout.api.test.ts` | **Passed (`RED` at `ba7e973` → `GREEN`)** |
| **API-07-02** | API | BR-05 / AC-CHK-03B | Custodian valid boundary overrides (`minDays = 1` and category `maxDays`) | `1d` and category `maxDays` (`5d` Measurement, `7d` FPGA, `14d` Microcontrollers) return HTTP `201` with matching `loanDurationDays` and exact persisted DB interval | `server/tests/sprint-1/checkout.api.test.ts` | **Passed (`RED` at `ba7e973` → `GREEN`)** |
| **API-07-03** | API | BR-05 / AC-CHK-03C | Phased invalid duration & conflict precedence (JSON-valid payloads; no JSON `NaN` literal) | **Phase 3** invalid payloads (`0`, `-1`, `2.5`, `"3"`, `true`) return `400 INVALID_LOAN_DURATION` pre-lookup (even when `requestId` is missing or already checked out); **Phase 4** missing `requestId` + positive int (`6`/`99`) returns `404 REQUEST_NOT_FOUND`; **Phase 5** already-checked-out `Measurement` request + `loanDurationDays: 6` returns `409 CONCURRENT_CHECKOUT_CONFLICT`; **Phase 6** `PENDING`/`RESERVED` request + `> maxDays` (`6` Measurement / `8` FPGA / `15` Microcontrollers) returns `400 INVALID_LOAN_DURATION` with zero DB mutation | `server/tests/sprint-1/checkout.api.test.ts` | **Passed (`RED` at `ba7e973` → `GREEN`)** |
| **API-07-05** | API | FR-06 / AC-CAT-02B | `loanPolicy` metadata on `GET /api/v1/items` & `/api/v1/items/:id` | Catalog items expose `{ defaultDays, minDays, maxDays }` matching category policy | `server/tests/sprint-1/catalog.api.test.ts` | **Passed (`RED` at `ba7e973` → `GREEN`)** |
| **API-07-06** | API | FR-13, FR-14 / AC-CAT-02B | `loanPolicy` attached to pending items in `GET /api/v1/custodian/requests` | Each queued `request.item` includes `loanPolicy: { defaultDays, minDays, maxDays }` | `server/tests/sprint-1/checkout.api.test.ts` | **Passed (`RED` at `ba7e973` → `GREEN`)** |
| **UI-07-01** | UI | FR-06 / AC-CAT-02B | `Catalog` detail modal renders equipment category loan policy | Detail dialog shows `7 days default (1–14 days max)` / `3 days default (1–5 days max)` per asset category *(note: at `ba7e973` RED stopped earlier at `View Details<span>` accessible-name lookup while `UI-01-04` captured the missing-policy RED assertion; fixed in `Catalog.tsx` and verified GREEN here)* | `client/tests/sprint-1/Catalog.test.tsx` | **Passed (`GREEN` in `L7-3`)** |
| **UI-07-01B** | UI | FR-06 / AC-CAT-02B | `Catalog` fallback policy for inherited/prototype-named categories | Item with `category: "toString"` and omitted API `loanPolicy` renders `7 days default (1–14 days max)` safely via `Map` lookup | `client/tests/sprint-1/Catalog.test.tsx` | **Passed (`GREEN` in `L7-3`)** |
| **UI-07-02** | UI | FR-14 / AC-CAT-02B | `CustodianDesk` fixed-clock preview (`Asia/Bangkok`) & bounded override payload | Under fixed clock `2026-11-29T05:00:00.000Z` (`29 Nov 2026 12:00 ICT`), opening `Measurement` item shows `loanDurationDays = 3` and `02 Dec 2026`; changing to `5` updates displayed date to `04 Dec 2026` and submits `loanDurationDays: 5` | `client/tests/sprint-1/CustodianDesk.test.tsx` | **Passed (`RED` at `ba7e973` → `GREEN`)** |
| **UI-07-03** | UI | FR-14 / AC-CHK-03C | `CustodianDesk` checkout modal validates bounds in preview & submit without Date overflow | Entering `6` or overflow `99999999999999` hides estimated date, shows validation notice (`between 1 and 5 days to preview`), blocks invalid submit, and recovers when valid input restored | `client/tests/sprint-1/CustodianDesk.test.tsx` | **Passed (`RED` at `ba7e973` → `GREEN`)** |
| **API-07-05B** | API | FR-06 / AC-CAT-02B | Catalog fallback safety for `Object.prototype`-named categories | Item with `category: "toString"` exposes `{ defaultDays: 7, minDays: 1, maxDays: 14 }` on `/items` and `/items/:id` | `server/tests/sprint-1/catalog.api.test.ts` | **Passed (`GREEN` in `L7-3`)** |
| **E2E-07-01** | E2E | FR-14, BR-05 / AC-CHK-03B | Browser custodian bounded override journey | Custodian opens `Measurement` modal (3d default), adjusts `Loan Duration (Days)` to `5`, observes `5 days from checkout`, confirms checkout, and DB persists `diffMs === 5 days` | `e2e/sprint-1/domain-journey.spec.ts` | **Passed (`GREEN` on Chromium)** |

### 5.2 Revised Sprint 1 Baseline Expectations (Updated Alongside Implementation in `L7-3`)

| Test ID | Target File | What Changed from Historic Sprint 1 Assertion | Status |
|---|---|---|---|
| **UI-01-01** | `client/tests/sprint-1/Login.test.tsx:27` | Updated static `"7-day standard loan period"` assertion to `"Category-based loan durations"`. | **Passed (`RED` at `ba7e973` → `GREEN`)** |
| **UI-01-04** | `client/tests/sprint-1/Catalog.test.tsx` | Extended detail-modal fixture with `loanPolicy` and asserted policy display alongside specs/serial. | **Passed (`RED` at `ba7e973` → `GREEN`)** |
| **UI-01-08** | `client/tests/sprint-1/CustodianDesk.test.tsx:60` | Updated `POST /api/v1/custodian/checkouts` payload expectation for `CPE-OSC-001` (`Measurement`) to include pre-filled `loanDurationDays: 3`. | **Passed (`RED` at `ba7e973` → `GREEN`)** |
| **E2E-01-01** | `e2e/sprint-1/domain-journey.spec.ts:153,179` | Updated `CPE-E2E-001` (`Measurement`) checkout modal preview and persisted DB interval expectation from `7 days` to category default `3 days`. | **Passed (`GREEN` on Chromium)** |

### 5.3 Preserved Regression Checks (`GREEN` Before & After `L7-3`)

| Check ID | Scope / What It Verifies | Expected Behavior | Status |
|---|---|---|---|
| **API-01-21..26** | Existing backend checkout & fallback `'Testing'` category assertions (`server/tests/sprint-1/checkout.api.test.ts`) | `'Testing'` hits 7d fallback (`dueDate - checkedOutAt === 7d`), concurrency `409`, and custodian attribution remain green unmodified | **Passed (Regression `GREEN`)** |
| **REG-07-01** | Auth & Role Precedence (`AC-CHK-03D`) in `checkout.api.test.ts` | Unauthenticated returns `401 UNAUTHENTICATED`; `BORROWER` sending `{ requestId, loanDurationDays: 99 }` or `{ requestId, loanDurationDays: "bad" }` still returns `403 FORBIDDEN_ROLE` ahead of validation | **Passed (Regression `GREEN`)** |
| **REG-07-02** | Historical Active Loan Immutability (`AC-REG-01`) | Pre-existing `ACTIVE` loans (`seed_loan_checked_out`) retain their exact original `dueDate` unchanged after new category checkouts | **Passed (Regression `GREEN`)** |
| **REG-07-03** | Unlisted & `Object.prototype` Category Fallback (`BR-05` v2) | Categories `'Robotics'`, `'constructor'`, and `'toString'` expose and enforce `{ minDays: 1, defaultDays: 7, maxDays: 14 }` (`14` succeeds, `15` returns `400 INVALID_LOAN_DURATION`) via `Map` lookup | **Passed (`GREEN` in `L7-3`)** |

