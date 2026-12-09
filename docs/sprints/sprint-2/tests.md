# Sprint 2 & Sprint 3 Software Test Specification (STS)

## CPE Equipment & Hardware Inventory and Borrowing System (EquipFlow)

**Document ID:** `STS-S2-S3`  
**Version:** `1.2.0` (Final Delivery FR-21 Test Specification)  
**Status:** Local final-candidate regression passed ([#73](https://github.com/NxNxmm/CPE334-Sec01-Team45/issues/73)); deployed acceptance pending; Deliverable 2 results retained from `#68`  
**Linked Specification:** [Sprint 2 & Sprint 3 Specification](./specification.md)  

---

## 1. Test Strategy & Verification Environment

- **Backend Integration & Domain Rules (`server/tests/sprint-2/sprint2-3.api.test.ts`):** Executed via Vitest + Supertest against isolated PostgreSQL test database (`TEST_DATABASE_URL`, `equipflow_test`). Covers HTTP `200`/`201`/`400`/`401`/`403`/`404`/`409`, atomic transactions, shared `BR-04` quota locking, fixed-clock `BR-06` 48h boundaries & protected fixtures, all 10 `AuditLog` actions, persistence of a newly created `EquipmentItem` and `ITEM_CREATED` `AuditLog` across a second fresh `PrismaClient` (`API-S3-03`; returned-loan reconnection, server restart, and live write-persistence are tracked separately as unverified), and `NFR-04` p95 latency benchmark.
- **Frontend Component Tests (`client/tests/sprint-2/sprint2-3.ui.test.tsx`):** Vitest + React Testing Library verifying `Catalog.tsx`, `MyRequests.tsx`, `CustodianDesk.tsx` (Operations Desk, Walk-in, Reject, Return, Inventory Manager, Audit History tabs), validation states, and badge rendering.
- **End-to-End & Responsive Tests (`e2e/sprint-2/sprint2-3.spec.ts`):** Playwright Chromium verifying real browser journeys across Borrower and Custodian roles plus viewport checks (`375x812`, `768x1024`, `1280x800`) proving zero horizontal overflow (`NFR-06`).
- **Final Delivery:** `API-S3-05` and `UI-S3-02` were outside Deliverable 2. Their local implementation results are in §5. `UAT-FINAL-01` awaits the final deployment.

---

## 2. Sprint 2 Test Suite Matrix (`F-02` – `F-07`)

### 2.1 Backend API, Concurrency, Boundary & Security Test Cases

| Test ID | Feature / Req | Scenario & Verification Steps | Expected Result | Implementation Status |
| :--- | :--- | :--- | :--- | :--- |
| **API-S2-01** | `F-02` / `FR-07` | Custodian calls `POST /api/v1/custodian/items` with valid payload (`CPE-NEW-001`). | `201 Created`, `status = AVAILABLE`, `loanPolicy` attached, persisted with `ITEM_CREATED` audit row. | `PASS (#68)` |
| **API-S2-02** | `F-02` / `FR-07` | Custodian submits duplicate `assetTag` or `serialNumber`; invalid `condition`; invalid payload. | `409 DUPLICATE_ASSET` / `400 INVALID_PAYLOAD` with zero DB/audit mutation. | `PASS (#68)` |
| **API-S2-03** | `F-02` / `FR-08` | Custodian updates `AVAILABLE` item to `MAINTENANCE` then `RETIRED` via `PATCH /api/v1/custodian/items/:id/status`. | `200 OK`, subsequent borrow request fails `400 ITEM_NOT_AVAILABLE`, `ITEM_STATUS_UPDATED` audited. | `PASS (#68)` |
| **API-S2-04** | `F-02` / `FR-08` | Custodian tries changing status of `RESERVED` or `CHECKED_OUT` item, or passes invalid enum. | `409 ITEM_STATUS_CONFLICT` when reserved/checked out; `400 INVALID_STATUS` on invalid enum; zero audit write. | `PASS (#68)` |
| **API-S2-05** | `F-03` / `FR-12` | Borrower creates request then cancels own eligible `PENDING` request via `POST /api/v1/requests/:id/cancel`. | `200 OK`, request `CANCELLED`, item `AVAILABLE`, quota restored, `REQUEST_CANCELLED` audited. | `PASS (#68)` |
| **API-S2-06** | `F-03` / `FR-11`, `FR-12` | Borrower B cancels Borrower A's request; cancel `APPROVED`/`CANCELLED`/`EXPIRED`; Custodian calls cancel. | `403 FORBIDDEN_OWNERSHIP`, `409 REQUEST_NOT_CANCELLABLE` / `409 REQUEST_EXPIRED`, `403 FORBIDDEN_ROLE`. | `PASS (#68)` |
| **API-S2-07** | `F-04` / `FR-16` | Custodian rejects eligible `PENDING` request with non-empty `rejectionReason`. | `200 OK`, request `REJECTED` with `rejectionReason`, item restored `AVAILABLE`, `REQUEST_REJECTED` audited. | `PASS (#68)` |
| **API-S2-08** | `F-04` / `FR-16` | Custodian omits/blanks `rejectionReason` or rejects non-pending request. | `400 INVALID_REJECTION_REASON`, `409 REQUEST_NOT_PENDING` with zero DB/audit mutation. | `PASS (#68)` |
| **API-S2-09** | `F-04` / `FR-15`, `BR-05` | Custodian calls `GET /api/v1/custodian/borrowers` then `POST /api/v1/custodian/checkouts/walk-in` for `AVAILABLE` item with valid `loanDurationDays`. | `201 Created`, `Loan` has `requestId: null`, `custodianId`, computed `dueDate`, item `CHECKED_OUT`, `WALKIN_CHECKOUT` audited. | `PASS (#68)` |
| **API-S2-10** | `F-04` / `FR-15`, `BR-04`, `BR-05` | Walk-in rejected when item not `AVAILABLE` (`400`), borrower quota at 3 (`400 EXCEEDS_ACTIVE_QUOTA`), `loanDurationDays > maxDays` (`400 INVALID_LOAN_DURATION`), or inactive/missing borrower (`400/404`). | Rejects cleanly with **strictly zero DB mutations** across `Loan`, `BorrowRequest`, `EquipmentItem`, and `AuditLog`. | `PASS (#68)` |
| **API-S2-10B** | `F-03`, `F-04` / `BR-04` | **Cross-Process / Cross-Client Quota Concurrency Regression:** Borrower at quota `2` executes simultaneous HTTP `POST /api/v1/requests` (Item A, app's `PrismaClient`) AND walk-in allocation on a **separate independent `PrismaClient`** executing the shared PostgreSQL `SELECT ... FOR UPDATE` row lock (Item B, distinct assets, zero shared in-memory queue). | PostgreSQL row lock serializes across independent clients: strictly one succeeds (`201`/committed) and one fails (`EXCEEDS_ACTIVE_QUOTA`); final borrower quota `=== 3`. | `PASS (#68)` |
| **API-S2-10C** | `F-03`, `F-04` / `BR-04` | **Normal Checkout Conversion Overlapping Admission:** Borrower holds `1` `PENDING` request and `2` open `ACTIVE` loans (`quota === 3`), executes `POST /api/v1/custodian/checkouts` concurrently with `POST /api/v1/requests` on an `AVAILABLE` item. | Shared borrower `FOR UPDATE` lock + single-statement `countBorrowerActiveQuota` snapshot prevent transient double-counting or quota leak: checkout succeeds (`quota === 3`) and competing request is rejected (`400 EXCEEDS_ACTIVE_QUOTA`). | `PASS (#68)` |
| **API-S2-11** | `F-05` / `FR-17` | Custodian processes return via `POST /api/v1/custodian/returns` with `returnCondition: "GOOD"` and notes. | `200 OK`, loan `RETURNED`, `returnedAt` saved, item `AVAILABLE` (`condition: GOOD`), `LOAN_RETURNED` audited. | `PASS (#68)` |
| **API-S2-12** | `F-05` / `FR-17` | Custodian processes return of `ACTIVE` or `OVERDUE` loan with `returnCondition: "DAMAGED"`. | `200 OK`, loan `RETURNED`, item status set to `MAINTENANCE` and `condition = DAMAGED`, `LOAN_RETURNED` audited. | `PASS (#68)` |
| **API-S2-13** | `F-05` / `BR-07` | Duplicate return on already `RETURNED` loan; invalid `returnCondition`; missing loan. | `409 LOAN_ALREADY_RETURNED`; `400 INVALID_RETURN_CONDITION`; `404 LOAN_NOT_FOUND`; zero audit write. | `PASS (#68)` |
| **API-S2-14** | `F-06` / `FR-18`, `BR-04` | Past-due `ACTIVE` loan checked via read endpoints (read-only flags) and transitioned via `POST /api/v1/custodian/loans/sync-overdue`; verify retained `seed_loan_checked_out` remains `ACTIVE` (`skippedProtectedCount >= 1`) while synthetic eligible past-due loan transitions `ACTIVE -> OVERDUE` once (`LOAN_MARKED_OVERDUE`, zero duplicate audit on repeat call); verify `OVERDUE` loan counts toward quota 3 in both paths. | Protected loan preserved intact; eligible synthetic loan marked `OVERDUE` with single `LOAN_MARKED_OVERDUE` audit; `OVERDUE` counts in `BR-04` quota across both paths. | `PASS (#68)` |
| **API-S2-15** | `F-06` / `BR-06` | **Fixed-Clock Expiry, Protected Fixtures & Boundary Races:** (a) Read `GET /api/v1/items` causes 0 mutations; (b) `47h59m59s` stays `PENDING`; (c) exact `48h00m00s` & `49h` expire atomically via sweep (`EXPIRED` + `AVAILABLE` + single `REQUEST_EXPIRED` audit); (d) pre-rollout fixture (`createdAt < policyEffectiveAt`, e.g. retained `CPE-OSC-002`/`CPE-FPG-001`) stays `PENDING`/`RESERVED`; (e) Cancel, Reject, and Normal Checkout at exact `48h00m00s` commit boundary expiry (`seed_user_system`) and return `409 REQUEST_EXPIRED`; (f) deterministic post-first-write `onItemUpdatedBeforeRequestUpdate` sync hook observes `itemUpd.count === 1` (`RESERVED -> AVAILABLE`), commits competing `CANCELLED` via independent `PrismaClient` before `reqUpd`, and verifies full rollback (`item === RESERVED`, `request === CANCELLED`, `expiredRequestIds` omits ID, `0` `REQUEST_EXPIRED` audits). | All fixed-clock boundary, rollout protection, deterministic 2nd-write rollback, attribution, and atomic consistency assertions pass cleanly with zero timing sleeps. | `PASS (#68)` |
| **API-S2-16** | `F-07` / `FR-19` | Query unfiltered `GET /api/v1/items` (Sprint 1 contract compatibility) AND filtered `?search=DS1054Z`, `?category=FPGA`, `?status=MAINTENANCE`, combined filters, and invalid `?status=BOGUS`. | Unfiltered & filtered responses return `{ data: EquipmentItem[], meta: { total, categories, timestamp } }` with `loanPolicy`; `meta.categories` lists all categories even when `data` is narrowed; invalid status returns `400 INVALID_STATUS_FILTER`. | `PASS (#68)` |
| **API-S2-17** | All S2/S3 / `AC-S2-18`, `NFR-02` | **Full Endpoint Role & Auth Matrix:** Send unauthenticated (`401`) and wrong-role (`403`) calls to all Sprint 2 & Sprint 3 endpoints (`POST /custodian/items`, `PATCH /custodian/items/:id/status`, `POST /requests/:id/cancel`, `GET /custodian/borrowers`, `POST /custodian/requests/:id/reject`, `POST /custodian/checkouts/walk-in`, `POST /custodian/returns`, `POST /custodian/requests/expire-stale`, `POST /custodian/loans/sync-overdue`, `GET /custodian/logs`). | 100% of matrix probes return expected `401 UNAUTHENTICATED` or `403 FORBIDDEN_ROLE` with zero data leakage or mutation. | `PASS (#68)` |
| **PERF-S2-01** | `F-07` / `NFR-04` | Seed `55` temporary `EquipmentItem` records and measure 20 sequential `GET /api/v1/items?search=CPE&status=AVAILABLE` requests locally. | `p95` response latency `< 200 ms` measured and recorded with sample timings. | `PASS (#68)` |

### 2.2 Frontend & E2E Test Cases (`Sprint 2`)

| Test ID | Feature / Req | Scenario & Verification Steps | Expected Result | Implementation Status |
| :--- | :--- | :--- | :--- | :--- |
| **UI-S2-01** | `F-07` | Filter controls in `Catalog.tsx` send `search`, `category`, and `status` query parameters to `/api/v1/items`, keep Category `<select>` options from `meta.categories`, and render empty state on 0 matches. | Search input, category select, status select, and reset button behave cleanly. | `PASS (#68)` |
| **UI-S2-02** | `F-03`, `F-06` | `MyRequests.tsx` displays `Cancel Request` on `PENDING`, displays `OVERDUE` badge + days overdue, and displays `rejectionReason` on rejected requests. | Cancel calls `POST /api/v1/requests/:id/cancel` and refreshes; overdue warning & rejection reason render clearly. | `PASS (#68)` |
| **UI-S2-03** | `F-04`, `F-05` | `CustodianDesk.tsx` opens Walk-in modal, Reject modal (requires reason), and Return modal (selects `DAMAGED`/`GOOD`) plus `OVERDUE` badges and maintenance buttons. | Submits expected API payloads and enforces bounded `loanDurationDays` preview validation. | `PASS (#68)` |
| **UI-S2-04** | `F-02` | `CustodianDesk.tsx` Inventory Manager tab creates new item (`POST /custodian/items`) and changes status (`PATCH /custodian/items/:id/status`). | Form validation works; reserved/checked-out items disable status dropdown. | `PASS (#68)` |
| **E2E-S2-01** | `F-03`, `F-07` | Playwright borrower searches catalog -> reserves item -> cancels own pending request -> item returns to `AVAILABLE`. | End-to-end UI state persists across reload. | `PASS (#68)` |
| **E2E-S2-02** | `F-04`, `F-05`, `F-08` | Playwright custodian performs reject + walk-in checkout + return -> inspects Audit History tab (`F-08`). | Loan closes, item restores, and audit log events display in browser. | `PASS (#68)` |
| **E2E-S2-03** | `NFR-06` | Playwright loads Catalog, My Requests, and Custodian Desk at `375x812`, `768x1024`, and `1280x800`. | `document.documentElement.scrollWidth <= window.innerWidth` at every breakpoint. | `PASS (#68)` |

---

## 3. Sprint 3 Test Suite Matrix (`F-08`)

### 3.1 Delivered in Deliverable 2 (Phase 1 — `FR-20`, `BR-08`, `NFR-05`)

| Test ID | Feature / Req | Scenario & Verification Steps | Expected Result | Implementation Status |
| :--- | :--- | :--- | :--- | :--- |
| **API-S3-01** | `F-08` / `FR-20`, `BR-08` | **Complete 10-Transition Atomic Audit & `4xx` Outcome Coverage:** Trigger all 10 transitions (`ITEM_CREATED`, `ITEM_STATUS_UPDATED`, `REQUEST_SUBMITTED`, `REQUEST_CANCELLED`, `REQUEST_REJECTED`, `REQUEST_EXPIRED`, `CHECKOUT_RECORDED`, `WALKIN_CHECKOUT`, `LOAN_MARKED_OVERDUE`, `LOAN_RETURNED`), purely rejected no-op `4xx` calls, and a committed `>= 48h` boundary expiry (`409 REQUEST_EXPIRED`). | Committed transitions write atomic `AuditLog` with exact `entityId`, distinct subject IDs, and actor (`user`/`custodian`/`seed_user_system`); rejected no-ops write **0** audit rows; committed boundary expiry (`409 REQUEST_EXPIRED`) writes **1** `REQUEST_EXPIRED` (`seed_user_system`) audit row and **0** cancel/reject/checkout rows. | `PASS (#68)` |
| **API-S3-02** | `F-08` / `FR-20`, `NFR-02` | Query `GET /api/v1/custodian/logs?action=...&itemId=...&limit=10` as Custodian, Borrower, and Anonymous; test invalid `limit`. | `200 OK` newest-first for Custodian; `403` for Borrower; `401` for Anonymous; `400 INVALID_QUERY` on invalid `limit`. | `PASS (#68)` |
| **API-S3-03** | `F-08` / `AC-S3-04`, `NFR-05` | **Fresh-Client Persistence Check (Created Item & Audit):** Create an `EquipmentItem` via `POST /api/v1/custodian/items`, open a second fresh `PrismaClient`, and verify the persisted `EquipmentItem` and its `ITEM_CREATED` `AuditLog` record. (Contracted `AC-S3-04` returned-loan reconnection, server restart, and live Cloud Run persistence are not exercised by this test.) | Created `EquipmentItem` and `ITEM_CREATED` `AuditLog` persist and read back via fresh `PrismaClient`; returned-loan reconnection, server process restart, and live Cloud Run `AC-S3-04` persistence remain explicitly unverified. | `Partial Local PASS (created item + ITEM_CREATED via fresh PrismaClient #68); Returned-loan reconnection, server restart & live AC-S3-04 Not Verified (20/20 live smoke PASS only)` |
| **UI-S3-01** | `F-08` / `FR-20` | Render `CustodianDesk.tsx` Audit History tab with log payload (including `seed_user_system`) and switch `action` filter. | Audit entries render asset tag, action badge, actor name (`System Automation` for `seed_user_system`), and timestamp cleanly. | `PASS (#68)` |

### 3.2 Final Delivery Verification (`FR-21`, UAT)

| Test ID | Feature / Req | Planned Scenario | Target Milestone | Current Status |
| :--- | :--- | :--- | :--- | :--- |
| **API-S3-05** | `F-08` / `FR-21`, `AC-S3-05` | Exercise the seeded aggregate, ranking, zero-denominator and empty-data cases below. Verify the access matrix, invalid query, generic read failure and read-only behavior. | Final Delivery (13 Dec) | **Local PASS — see §5** |
| **UI-S3-02** | `F-08` / `FR-21`, `AC-S3-06` | Mock full, loading, zero/empty and failed-then-retried responses. Verify all metrics, ranking order and retry; verify browser layout at 375, 768 and 1280 px and that Borrower has no Analytics tab. | Final Delivery (13 Dec) | **Local PASS — see §5** |
| **UAT-FINAL-01** | Full System, including `AC-S3-06` | [Independent Lab 6-style retest on the final deployment](../../final-delivery/uat-plan.md). For Analytics, compare the panel against known synthetic inventory/loans, verify a Borrower is denied the API, and record the expected/actual results, tester, URL, assessed SHA or tag, Cloud Run revision and evidence. | Final Delivery (13 Dec) | **Planned — Not Yet Executed** |

#### API-S3-05 fixture and assertions

Use an isolated test database with no other inventory or loans in scope. Freeze the clock at `2026-12-08T12:00:00.000Z`. Use synthetic asset tags and users.

| Asset tag | Category | Inventory status | Loan history |
| :--- | :--- | :--- | :--- |
| `EQ-01` | Measurement | AVAILABLE | 2 RETURNED |
| `EQ-02` | Measurement | RESERVED | No loans; one pending request |
| `EQ-03` | Measurement | CHECKED_OUT | 2 RETURNED; 1 ACTIVE due one millisecond before the clock |
| `EQ-04` | Measurement | MAINTENANCE | No loans |
| `EQ-05` | FPGA | CHECKED_OUT | 1 RETURNED; 1 OVERDUE walk-in |
| `EQ-06` | FPGA | CHECKED_OUT | 1 ACTIVE due exactly at the clock |
| `EQ-07` | FPGA | RETIRED | 1 RETURNED |

- Expect `200`, total 7, and counts AVAILABLE 1, RESERVED 1, CHECKED_OUT 3, MAINTENANCE 1, RETIRED 1. Category rows are FPGA 3 then Measurement 4. Utilization is `3 / 5 = 0.6`, overdue count is 2, and ranking is EQ-03 (3), EQ-01 (2), EQ-05 (2), EQ-06 (1), EQ-07 (1). Give a returned loan a past due date to verify its exclusion from overdue metrics.
- Add a separate six-item tie with one returned loan per item and assert only the first five asset tags in ascending order are returned. With only maintenance or retired inventory and no loans, assert a zero denominator and ratio while inventory counts remain populated. With no inventory or loans, assert the exact empty response in [SPEC-S2-S3 §3.3](./specification.md#33-get-apiv1custodianreportssummary-fr-21--final-delivery-contract).
- Assert missing, invalid/expired and revoked token cases return the respective `401` codes and Borrower receives `403 FORBIDDEN_ROLE`. A signed-in Custodian sending `?limit=1` receives `400 INVALID_QUERY`. Simulate a report read failure and verify a generic `500 INTERNAL_ERROR`. Assert there is no report data in error responses.
- Compare equipment, loan, request and audit records before and after the successful GET and rejected requests. Assert unchanged rows and no new audit events. Verify the success payload contains no individual loan records or borrower fields.

#### UI-S3-02 assertions

- Use the seeded response values above. Assert the status/category counts, utilization shown as 60%, overdue count 2, and all five items in response order.
- Assert a pending response shows loading. Assert valid empty results display zeroes and explicit empty category/ranking messages. Simulate a failed load, assert an error with retry and no misleading zero-valued results, then retry with a successful response and verify the metrics.
- At each contracted width, assert the Analytics panel and actions are reachable and the document has no horizontal overflow.

---

## 4. TDD RED → GREEN Execution Record

- **RED Evidence Log:** [tdd-red.log](./evidence/tdd-red.log) — **Tested SHA: `4572977`** (atop contract commit `e584f94`). Observed `49` Sprint 1 server PASS + `18` Sprint 2/3 server FAIL (`404`/`400->201`/`83->55` assertions); `25` Sprint 1 client PASS + `5` Sprint 2/3 client FAIL (`UI-S2-01`..`UI-S2-04`, `UI-S3-01` missing element errors).
- **GREEN Evidence Log:** [tdd-green.log](./evidence/tdd-green.log) — **Tested Source Tree:** `534b1e5` + deterministic post-first-write sync hook (`onItemUpdatedBeforeRequestUpdate` in `CustodianService.expireStaleRequests`), `Loan FOR UPDATE` in `processReturn`, zero-sleep 2nd-write rollback test (`sprint2-3.api.test.ts`), and synchronized baseline docs (`SRS v1.3.0`, `SDS v1.3.3`, `TRACE v1.4.0`, `README`). Issue **`#68`** stays linked until the reviewed release merges to `main` and live Cloud Run verification is recorded (`2026-11-29T17:09:29Z`):
  - `npm run build` → PASS (`client/dist` & `server/dist`)
  - `npm test` (PostgreSQL `equipflow_test`) → **6/6 files, 68/68 passed** (`0` failed, `0` skipped)
  - `npm run test:client` → **6/6 files, 30/30 passed** (`0` failed, `0` skipped)
  - `npm run test:e2e` (Full Chromium regression) → **8/8 passed** (`5/5` Sprint 1 access-control/checkout/override/layout/rejection + `3/3` Sprint 2/3 journeys & responsive viewports, `0` failed, `0` skipped)
- **Live Cloud Run Verification Scope:** Executed 20/20 non-destructive live smoke & retained-fixture checks `PASS` on `main` (`e2740518bd996285c135f9df42b59143d56674ed`, tag `v0.3.0-sprint2`, Cloud Run revision `equipflow-00012-wrs`, preserving `CPE-OSC-002`, `CPE-FPG-001`, and `seed_loan_checked_out`) — see [post-deploy-live-check.txt](./evidence/post-deploy-live-check.txt). **Returned-loan (`RETURNED` / `LOAN_RETURNED` audit) persistence across fresh-client reconnection, server process restart persistence, and live Cloud Run `AC-S3-04` write-persistence are NOT VERIFIED** (`API-S3-03` locally verified only created `EquipmentItem` + `ITEM_CREATED` `AuditLog` through a second fresh `PrismaClient`; production kept non-destructive with `logs returned=0`).
- **Deliverable 2 Exclusions:** The remaining `AC-S3-04` persistence checks, `FR-21` tests, and `UAT-FINAL-01` were unexecuted at Deliverable 2. See §5 for the later FR-21 implementation run.

## 5. FR-21 Implementation Verification (#73)

- **RED (`cf637ba`):** `npm test -- fr21.analytics.api.test.ts` had 5 failures. The seeded aggregate check returned `404` where it expected `200` (`AssertionError: expected 404 to be 200`). `npm run test:client -- fr21.analytics.ui.test.tsx` had 3 failures (`Unable to find an accessible element with the role "button" and name "Analytics"`).
- **GREEN re-verification (`1756fc0`, macOS, Node.js 24 and isolated PostgreSQL 16):** `npm run build` passed. `npm test` passed 73/73 (including all five `API-S3-05` cases). `npm run test:client` passed 33/33 (including all three `UI-S3-02` component cases). `npm run test:e2e` passed 9/9 on Chromium. The Browser `UI-S3-02` case exercised the real summary endpoint, confirmed the panel at 375, 768 and 1280 px without horizontal overflow, and confirmed Borrower has no Analytics button. No tests were skipped in these runs.
- **Test setup portability:** The first GREEN implementation was `a4e8b19`. The re-verification above includes the review fix that launches the installed Prisma CLI directly with Node, avoiding the Windows npm command shim. The rerun was on macOS.
- **Scope of this run:** The FR-21 implementation run did not include independent deployed UAT or the expanded `AC-S3-04` persistence check. See §6 for the later local final-candidate regression.

## 6. Local final-candidate regression (#73)

**Tested code and workflow:** `b3a54263e2a51b7a855ee09fde99c53bf9087019` on macOS, Node.js 24 and isolated PostgreSQL 16. The Docker Compose configuration parsed successfully. Local database setup used PostgreSQL 16 directly; the container runtime check runs in GitHub Actions.

| Verification | Command or case | Observed result |
| --- | --- | --- |
| Fresh setup and build | `npm ci`, `npm run db:validate`, `npm run db:migrate`, `npm run db:seed`, `npm run build` | PASS. Migration deployed to a fresh local database, seed completed, and both workspaces built. |
| Server regression | `npm run test --workspace server -- --disableConsoleIntercept --reporter=verbose` | 73/73 PASS, zero failed or skipped. Includes the new checkout benchmark and process restart assertions. |
| Client regression | `npm run test:client` | 33/33 PASS, zero failed or skipped. |
| Chromium regression | `npm run test:e2e` | 9/9 PASS, zero failed or skipped. Includes Analytics availability and overflow at 375/768/1280 px. |
| NFR-04 catalog | `PERF-S2-01` | p95 **1.47 ms** with 20 filtered HTTP requests on 55 synthetic items. |
| NFR-04 normal checkout | `PERF-S2-02` | p95 **2.79 ms** with 20 successful checkouts on the same dataset. Fixture creation and returns are outside the timed requests. Both p95 values use nearest rank and meet `< 200 ms`. |
| NFR-02 / FR-11 backend access | `API-S2-05/06`, `API-S2-17`, `API-S3-05` | Re-ran wrong-owner and role restrictions, unauthenticated access, revoked token denial and no report data on rejected Analytics requests. |
| NFR-05 local persistence | Expanded `API-S3-03` | Created synthetic item, walked in and returned the loan via HTTP. The first process exited. A second process serving the same DB read the same item and return audit ID. A fresh Prisma client read the exact `RETURNED` loan, return timestamp and its audit trail. No reset or reseed between reads. |

**Delivery debt:** `TD-01` is addressed by installing and running Chromium inside `test-and-docker`. `TD-02` is addressed by updating the PostgreSQL/test DB setup and verification steps in README. `TD-03` retains the client fallback map until its maintenance can be consolidated with the backend policy. `TD-04` retains manual closure so final issues can be reconciled after release evidence is recorded.

**Pending on the assessed deployment:** Cloud Run persistence and independent [`UAT-FINAL-01`](../../final-delivery/uat-plan.md), with actual tester, tested release, outcomes and evidence. No result is recorded for either on the new live release yet.
