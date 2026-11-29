# Sprint 2 & Sprint 3 Software Test Specification (STS)

## CPE Equipment & Hardware Inventory and Borrowing System (EquipFlow)

**Document ID:** `STS-S2-S3`  
**Version:** `1.0.0`  
**Status:** Contracted (Issue `#67` — Pending Test Execution in `#68`)  
**Linked Specification:** [Sprint 2 & Sprint 3 Specification](./specification.md)  

---

## 1. Test Strategy & Verification Environment

- **Backend Integration & Domain Rules (Vitest + Supertest):** Executed against isolated PostgreSQL test database (`TEST_DATABASE_URL`, `equipflow_test`). Covers HTTP `200`/`201`/`400`/`401`/`403`/`404`/`409`, database state persistence, concurrency guards, overdue/expiration transitions, `AuditLog` rows, and `NFR-04` p95 latency benchmark.
- **Frontend Component Tests (Vitest + React Testing Library):** Verifies `Catalog.tsx`, `MyRequests.tsx`, `CustodianDesk.tsx` (Operations Desk, Walk-in, Reject, Return, Inventory Manager, Audit History tabs), validation states, and badge rendering.
- **End-to-End & Responsive Tests (Playwright Chromium):** Verifies real browser workflows across Borrower and Custodian roles plus viewport responsive checks (`375x812`, `768x1024`, `1280x800`) proving zero horizontal overflow (`NFR-06`).
- **Final Delivery Exclusion Disclosure:** `API-S3-05`, `UI-S3-02`, and `UAT-FINAL-01` (covering `FR-21` summary reporting and independent Final Delivery retest) are explicitly contracted below as **Planned for Final Delivery (before 13 Dec 2026)** and are NOT marked complete in Deliverable 2.

---

## 2. Sprint 2 Test Suite Matrix (`F-02` – `F-07`)

### 2.1 Backend API, Performance & Security Test Cases

| Test ID | Feature / Req | Scenario & Verification Steps | Expected Result | Implementation Status |
| :--- | :--- | :--- | :--- | :--- |
| **API-S2-01** | `F-02` / `FR-07` | Custodian calls `POST /api/v1/custodian/items` with valid payload (`CPE-NEW-001`). | `201 Created`, `status = AVAILABLE`, `loanPolicy` attached, persisted in DB. | Pending (`#68`) |
| **API-S2-02** | `F-02` / `FR-07` | Custodian submits duplicate `assetTag` or `serialNumber`; Borrower calls same endpoint. | `409 DUPLICATE_ASSET` for duplicate; `403 FORBIDDEN_ROLE` for Borrower; `401` if anon. | Pending (`#68`) |
| **API-S2-03** | `F-02` / `FR-08` | Custodian updates `AVAILABLE` item to `MAINTENANCE` then `RETIRED` via `PATCH /api/v1/custodian/items/:id/status`. | `200 OK`, subsequent borrow request fails `400 ITEM_NOT_AVAILABLE`. | Pending (`#68`) |
| **API-S2-04** | `F-02` / `FR-08` | Custodian tries changing status of `RESERVED` or `CHECKED_OUT` item, or passes invalid enum (`CHECKED_OUT`). | `409 ITEM_STATUS_CONFLICT` when reserved/checked out; `400 INVALID_STATUS` on invalid enum. | Pending (`#68`) |
| **API-S2-05** | `F-03` / `FR-12` | Borrower creates request then cancels own `PENDING` request via `POST /api/v1/requests/:id/cancel`. | `200 OK`, request `CANCELLED`, item `AVAILABLE`, quota restored. | Pending (`#68`) |
| **API-S2-06** | `F-03` / `FR-11`, `FR-12` | Borrower B tries cancelling Borrower A's request; Borrower tries cancelling `APPROVED` request; Custodian tries calling endpoint. | `403 FORBIDDEN_OWNERSHIP` for Borrower B; `409 REQUEST_NOT_CANCELLABLE` if not pending; `403` for Custodian. | Pending (`#68`) |
| **API-S2-07** | `F-04` / `FR-16` | Custodian rejects `PENDING` request with non-empty `rejectionReason`. | `200 OK`, request `REJECTED` with `rejectionReason`, item restored to `AVAILABLE`. | Pending (`#68`) |
| **API-S2-08** | `F-04` / `FR-16` | Custodian omits/blanks `rejectionReason` or rejects non-pending request; Borrower calls reject. | `400 INVALID_REJECTION_REASON`, `409 REQUEST_NOT_PENDING`, `403 FORBIDDEN_ROLE`. | Pending (`#68`) |
| **API-S2-09** | `F-04` / `FR-15`, `BR-05` | Custodian calls `GET /api/v1/custodian/borrowers` then `POST /api/v1/custodian/checkouts/walk-in` for `AVAILABLE` item with valid `loanDurationDays`. | `201 Created`, `Loan` has `requestId: null`, `custodianId`, computed `dueDate`, item `CHECKED_OUT`. | Pending (`#68`) |
| **API-S2-10** | `F-04` / `FR-15`, `BR-04`, `BR-05` | Walk-in rejected when item not `AVAILABLE` (`400/409`), borrower quota at 3 (`400 EXCEEDS_ACTIVE_QUOTA`), `loanDurationDays > maxDays` (`400 INVALID_LOAN_DURATION`), or called by Borrower (`403`). | Rejects cleanly with zero DB mutation. | Pending (`#68`) |
| **API-S2-11** | `F-05` / `FR-17` | Custodian processes return via `POST /api/v1/custodian/returns` with `returnCondition: "GOOD"` and notes. | `200 OK`, loan `RETURNED`, `returnedAt` populated, item restored to `AVAILABLE` (`condition: GOOD`). | Pending (`#68`) |
| **API-S2-12** | `F-05` / `FR-17` | Custodian processes return with `returnCondition: "DAMAGED"`. | `200 OK`, loan `RETURNED`, item status set to `MAINTENANCE` and `condition = DAMAGED`. | Pending (`#68`) |
| **API-S2-13** | `F-05` / `BR-07`, `NFR-02` | Duplicate return on already `RETURNED` loan; invalid `returnCondition`; Borrower attempts return. | `409 LOAN_ALREADY_RETURNED`; `400 INVALID_RETURN_CONDITION`; `403 FORBIDDEN_ROLE`. | Pending (`#68`) |
| **API-S2-14** | `F-06` / `FR-18`, `BR-04` | Past-due `ACTIVE` loan queried via `/requests/my` and `/custodian/requests`; borrower with overdue loan still counts toward quota 3. | Loan transitions to `OVERDUE`, `isOverdue: true`, `daysOverdue >= 1`, counted in `activeQuota`. | Pending (`#68`) |
| **API-S2-15** | `F-06` / `BR-06` | Pending request backdated `49 hours` triggers `expireStaleRequests` via `POST /api/v1/custodian/requests/expire-stale` and read hooks. | Request transitions `PENDING -> EXPIRED`, item returns `RESERVED -> AVAILABLE`, `47h` request stays `PENDING`. | Pending (`#68`) |
| **API-S2-16** | `F-07` / `FR-19` | Query `GET /api/v1/items?search=DS1054Z`, `?category=FPGA`, `?status=MAINTENANCE`, and combined filters. | Filtered items returned with accurate `loanPolicy`; invalid status filter returns `400 INVALID_STATUS_FILTER`. | Pending (`#68`) |
| **PERF-S2-01** | `F-07` / `NFR-04` | Seed 55 `EquipmentItem` records and measure 20 sequential `GET /api/v1/items?search=CPE&status=AVAILABLE` requests locally. | 95th percentile (`p95`) latency `< 200 ms` logged with item count & sample timing. | Pending (`#68`) |

### 2.2 Frontend & E2E Test Cases (`Sprint 2`)

| Test ID | Feature / Req | Scenario & Verification Steps | Expected Result | Implementation Status |
| :--- | :--- | :--- | :--- | :--- |
| **UI-S2-01** | `F-07` | Filter controls in `Catalog.tsx` trigger filtered `GET /api/v1/items` queries and render empty state when 0 matches. | Search input, category select, and status select pass query params cleanly. | Pending (`#68`) |
| **UI-S2-02** | `F-03`, `F-06` | `MyRequests.tsx` displays `Cancel Request` on `PENDING`, displays `OVERDUE` badge + days overdue, and displays rejection reason. | Cancel triggers `POST /api/v1/requests/:id/cancel` and refreshes list; overdue warning shown. | Pending (`#68`) |
| **UI-S2-03** | `F-04`, `F-05` | `CustodianDesk.tsx` opens Walk-in modal, Reject modal (requires reason), and Return modal (selects `DAMAGED`/`GOOD`). | Submits expected API payloads and enforces bounded `loanDurationDays` preview validation. | Pending (`#68`) |
| **UI-S2-04** | `F-02` | `CustodianDesk.tsx` Inventory Manager tab creates new item (`POST /custodian/items`) and changes status (`PATCH /custodian/items/:id/status`). | Form validation works; reserved/checked-out items disable status dropdown. | Pending (`#68`) |
| **E2E-S2-01** | `F-03`, `F-07` | Playwright borrower searches catalog -> reserves item -> cancels own pending request -> item returns to `AVAILABLE`. | End-to-end UI state matches DB state across reload. | Pending (`#68`) |
| **E2E-S2-02** | `F-04`, `F-05`, `F-08` | Playwright custodian performs reject + walk-in checkout + return -> inspects Audit History tab (`F-08`). | Loan closes, item restores, and audit log events display in browser. | Pending (`#68`) |
| **E2E-S2-03** | `NFR-06` | Playwright loads Catalog and Custodian Desk at `375x812`, `768x1024`, and `1280x800`. | `document.documentElement.scrollWidth <= window.innerWidth` at every breakpoint. | Pending (`#68`) |

---

## 3. Sprint 3 Test Suite Matrix (`F-08`)

### 3.1 Delivered in Deliverable 2 (Phase 1 — `FR-20`, `BR-08`)

| Test ID | Feature / Req | Scenario & Verification Steps | Expected Result | Implementation Status |
| :--- | :--- | :--- | :--- | :--- |
| **API-S3-01** | `F-08` / `FR-20`, `BR-08` | Execute item creation, request submit, cancel, reject, walk-in checkout, and return; query DB `AuditLog`. | Append-only `AuditLog` entries created for each transition with accurate `entityId`, `performedById`, `action`, and `details`. | Pending (`#68`) |
| **API-S3-02** | `F-08` / `FR-20`, `NFR-02` | Query `GET /api/v1/custodian/logs?action=LOAN_RETURNED&limit=10` as Custodian, Borrower, and Anonymous. | `200 OK` ordered newest-first for Custodian; `403` for Borrower; `401` for Anonymous; `400` on invalid `limit`. | Pending (`#68`) |
| **UI-S3-01** | `F-08` / `FR-20` | Render `CustodianDesk.tsx` Audit History tab with mocked log payload and switch `action` filter. | Audit entries render asset tag, action badge, actor name, and timestamp cleanly. | Pending (`#68`) |

### 3.2 Remaining for Final Delivery (`before 13 Dec 2026` — `FR-21`, `UAT`)

| Test ID | Feature / Req | Planned Scenario | Target Milestone | Current Status |
| :--- | :--- | :--- | :--- | :--- |
| **API-S3-05** | `F-08` / `FR-21` | `GET /api/v1/custodian/reports/summary` validates utilization ratio, overdue count, and category counts (`CUSTODIAN` only). | Final Delivery (13 Dec) | **Planned — Not Yet Implemented** |
| **UI-S3-02** | `F-08` / `FR-21` | Custodian Analytics panel renders summary metrics from `reports/summary` without overflow. | Final Delivery (13 Dec) | **Planned — Not Yet Implemented** |
| **UAT-FINAL-01** | Full System | Independent Lab 6-style full regression & partner UAT retest on final deployed release candidate. | Final Delivery (13 Dec) | **Planned — Not Yet Executed** |

---

## 4. TDD RED → GREEN Execution Record

*To be populated during Issue `#68` implementation PR (`feat/sprint2-3-delivery`):*
- **RED Commit SHA:** `Pending (#68)`
- **GREEN Commit SHA:** `Pending (#68)`
- **Verification Scope:** Server (`Vitest + Supertest`), Client (`Vitest + RTL`), Build (`npm run build`), Playwright Chromium E2E + `NFR-06` viewports, Docker CI, and Cloud Run live checks.
