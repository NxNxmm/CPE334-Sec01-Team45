# Lab 7 Change Request, Impact Analysis & Contract Revision Register

**Document ID:** `CHG-LAB7-01`  
**Version:** `1.0.0`  
**Status:** Proposed for Teammate Review (Pre-Implementation)  
**Date:** 2026-11-29  
**Team:** `TH-045_P2` — Norawit Mahaprom (`67070501026`, `@NxNxmm`) & Pawarisa Thongchua (`67070501032`, `@itspxsh`)  
**Repository:** `https://github.com/NxNxmm/CPE334-Sec01-Team45`  
**Tracked Issues:** `#57` (`L7-1`), `#58` (`L7-2`), `#59` (`L7-3`), `#60` (`L7-4`), `#61` (`L7-5`)  
**Branch / PR:** `docs/lab7-contract-change` → `sprint-1-staging`

---

## Governance & Baseline Metadata

* **Course Spec Sheet Governance Note:** Per the course Lab 7 spec-sheet announcement, teams self-approve a substantial bounded change to Sprint 1 without waiting for Instructor/TA sign-off. However, **teammate review and approval of this Part A contract PR (`#58`) by `@itspxsh` is strictly enforced before any `L7-3` (`#59`) implementation commit.**
* **Accepted Sprint 1 Release (`main`):** `0ecf793e1b3e849cb483dec133dd5623768874be` (`0ecf793`, Release PR `#54`; Sprint 1 tag `v0.1.0-sprint1` at `e661a2090bf82c1bcef465d81a8513f0eb8be2cc`)
* **Accepted Cloud Run Revision:** `equipflow-00010-czr` (`https://equipflow-ddqo5fpv2a-as.a.run.app`, 100% traffic, signed `Accepted` by independent UAT team `TH-017` on 28 Nov 2026)
* **Pre-Change Staging Commit (`sprint-1-staging`):** `dea51c4926650c0bdfed6c72e038cf0998a00381` (`dea51c4`)

---

## 1. Bounded Change Request (`#57` — `L7-1`)

### 1.1 Reason for Change
In Department of Computer Engineering laboratory operations, high-demand bench test instruments (`Measurement`, e.g., digital oscilloscopes and logic analyzers) cannot safely be locked for a flat 7-day default without starving other lab sections, whereas microcontroller development boards (`Microcontrollers`) are routinely used for multi-week project builds and occasionally require custodian-authorized extensions up to 14 days. Replacing the hardcoded 7-day due-date calculation with a deterministic category-based policy and custodian-only bounded override improves equipment turnover while preserving strict backend authorization and transactional concurrency safety.

### 1.2 Old Rule vs. New Rule (`BR-05`, `FR-06`, `FR-14`)

| Aspect | Sprint 1 Baseline (`BR-05` v1 / `0ecf793`) | Maintained Sprint 1 (`BR-05` v2 / Lab 7 Target) |
| :--- | :--- | :--- |
| **Duration Calculation** | Hardcoded `checkedOutAt + 7 days` (`7 * 86,400,000 ms`) in `CustodianService.checkout` regardless of item category. | Deterministic policy resolved from `EquipmentItem.category` with optional custodian integer override `loanDurationDays` within `[minDays, maxDays]`. |
| **Custodian Override** | Not supported. Payload `loanDurationDays` ignored. | Optional `loanDurationDays` in `POST /api/v1/custodian/checkouts`; omitted/`null` defaults to category `defaultDays`; invalid/out-of-range values return HTTP `400 INVALID_LOAN_DURATION`. |
| **API Policy Visibility** | `loanPolicy` absent on item and desk responses. | Additive `loanPolicy: { defaultDays, minDays, maxDays }` included on `GET /api/v1/items`, `GET /api/v1/items/:id`, and `requests[].item` in `GET /api/v1/custodian/requests`; `loanDurationDays` returned on `201 Created` checkout payload. |
| **Frontend UI** | Static 7-day deadline notice in `CustodianDesk` modal, `Login`, and `App` footer; no loan policy shown in `Catalog` detail modal. | `Catalog` detail modal displays category `Loan Policy`; `CustodianDesk` checkout modal pre-fills `defaultDays`, enforces `1..maxDays` input validation, and updates Scheduled Due Date live; `Login`/`App` static copy updated. |
| **Historical Data** | Pre-existing active loans persist 7-day `dueDate`. | Historical `ACTIVE` loans remain completely immutable with their originally persisted `dueDate`. |

### 1.3 Authoritative Category Loan Duration Policy

| Equipment Category (`EquipmentItem.category`) | Representative Seeded Assets | `minDays` | `defaultDays` | `maxDays` |
| :--- | :--- | :---: | :---: | :---: |
| `Measurement` | `CPE-OSC-001`, `CPE-OSC-002`, `CPE-LOG-001` | `1` | `3` | `5` |
| `FPGA` | `CPE-FPG-001` | `1` | `5` | `7` |
| `Microcontrollers` | `CPE-RPI-001`, `CPE-RPI-002` | `1` | `7` | `14` |
| *Fallback (any other category)* | Generic/unlisted categories (e.g., `Testing`) | `1` | `7` | `14` |

### 1.4 Acceptance Criteria, Boundaries & Invalid Input Matrix

* **AC-CHK-03A (Category Defaults):** Omitting `loanDurationDays` (or passing `null`) on `POST /api/v1/custodian/checkouts` persists `dueDate = checkedOutAt + defaultDays * 86,400,000 ms` (`3` days for `Measurement`, `5` days for `FPGA`, `7` days for `Microcontrollers` and unlisted fallback categories) and returns matching `loanDurationDays`.
* **AC-CHK-03B (Valid Bounded Override):** An authenticated `CUSTODIAN` passing integer `loanDurationDays` at exact lower (`1`), default (`defaultDays`), or upper (`maxDays`) bounds receives HTTP `201 Created` with `dueDate = checkedOutAt + loanDurationDays * 86,400,000 ms`.
* **AC-CHK-03C (Invalid Duration Rejection):** Passing `0`, negative integer (`-1`), float (`2.5`), non-number type (`"3"`, `true`, `NaN`), or integer above category maximum (`6` for `Measurement`, `8` for `FPGA`, `15` for `Microcontrollers`) returns HTTP `400 Bad Request` (`error.code = "INVALID_LOAN_DURATION"`), performing **zero** state mutations (request stays `PENDING`, item stays `RESERVED`, no `Loan` created).
* **AC-CHK-03D (Access & Evaluation Order Preserved):** Unauthenticated calls return HTTP `401 UNAUTHENTICATED`; `BORROWER` calling `POST /api/v1/custodian/checkouts` (with valid or invalid `loanDurationDays`) returns HTTP `403 FORBIDDEN_ROLE` (`BR-03`). Backend evaluation order remains strictly: `401 Unauthorized` → `403 Forbidden` → `400 Bad Request` (`INVALID_REQUEST_ID`, `INVALID_CHECKOUT_NOTES`, `INVALID_LOAN_DURATION`) → `404 REQUEST_NOT_FOUND` → `409 CONCURRENT_CHECKOUT_CONFLICT`.
* **AC-CAT-02B (Catalog & Desk Policy Visibility):** `GET /api/v1/items`, `GET /api/v1/items/:id`, and `requests[].item` in `GET /api/v1/custodian/requests` return `loanPolicy: { defaultDays, minDays, maxDays }`; `Catalog` detail modal shows `Loan Policy`; `CustodianDesk` checkout modal pre-fills `defaultDays`, validates `1..maxDays`, and updates the live Scheduled Due Date preview before submitting `loanDurationDays`.
* **AC-REG-01 (Regression & Historical Immutability):** Preserves `BR-01`, `BR-02`, `BR-03`, `BR-04`, `BR-08`, `FR-01`–`FR-05`, `FR-09`–`FR-13`, `NFR-01`–`NFR-05`, and leaves pre-existing `ACTIVE` loans (`CPE-RPI-001`, `CPE-RPI-002`, `CPE-OSC-001` in Cloud SQL and `seed_loan_checked_out` in `prisma/seed.ts`) untouched.

**Boundary & Invalid Case Verification Cases:**
- Valid lower boundary: `loanDurationDays = 1` across `Measurement`, `FPGA`, `Microcontrollers` → `201 Created`.
- Valid upper boundary: `loanDurationDays = 5` (`Measurement`), `7` (`FPGA`), `14` (`Microcontrollers`) → `201 Created`.
- Invalid lower boundary: `0`, `-1` → `400 INVALID_LOAN_DURATION`.
- Invalid upper boundary: `6` (`Measurement`), `8` (`FPGA`), `15` (`Microcontrollers`) → `400 INVALID_LOAN_DURATION`.
- Invalid type/format: `2.5` (float), `"3"` (string), `true` (boolean), `NaN` → `400 INVALID_LOAN_DURATION`.
- Role boundary precedence: `BORROWER` sending `{ requestId, loanDurationDays: 99 }` → `403 FORBIDDEN_ROLE` (must not leak/trigger `400` validation before role check).

### 1.5 Explicitly Out of Scope
* Overdue warning/expiration scheduler (`BR-06`, `FR-18` — Sprint 2), equipment returns (`FR-17`), direct walk-in checkouts (`FR-15`), custom per-item database policy configuration UI, and database schema migrations.

---

## 2. Impact Analysis & Traceability Table

| Req ID & Feature | Affected Contract Docs & Sections | Affected ACs & STS Test IDs | Affected Code Modules & Callers | Validation / Roles / Persistence / Migration Impact |
| :--- | :--- | :--- | :--- | :--- |
| **`BR-05`** (`F-04`) Category Loan Policy & Bounded Override | `SRS-01` §2, §5 (`BR-05`); `FEAT-01` §1 (`F-04`, `F-06`), §2; `TRACE-01` §2, §4; `SPEC-SPRINT-01` §1–3.1, §5 (`BR-05`), §7; `SDS-SYS-01` §2.2, §3.3 | `AC-CHK-03A`, `AC-CHK-03B`, `AC-CHK-03C`, `AC-CHK-03D` · `API-01-22`, `API-07-01`, `API-07-02`, `API-07-03`, `API-07-04` | New `server/src/domain/loan-policy.ts`; `server/src/services/custodian.service.ts` (`CustodianService.checkout`); `server/src/routes/custodian.routes.ts` | Backend-authoritative integer & range check inside `CustodianService.checkout` using `pendingRequest.item.category`; `403` role guard runs in route middleware prior to service `400 INVALID_LOAN_DURATION`; persists computed `dueDate` on `Loan`. |
| **`FR-14`** (`F-04`) Checkout API & Custodian Desk Modal | `SRS-01` §4.4 (`FR-14`); `SPEC-SPRINT-01` §4, §7; `API-SPEC-SPRINT-01` §1.1, §5.1, §5.2; `UI-SPEC-SPRINT-01` §3.1, §3.2; `SDS-SYS-01` §3.4 | `AC-CHK-03A`..`D`, `AC-CAT-02B` · `UI-01-08`, `UI-07-02`, `UI-07-03`, `E2E-01-01`, `E2E-07-01` | `server/src/services/custodian.service.ts` (`getDeskData`, `checkout`), `server/src/routes/custodian.routes.ts`, `client/src/components/CustodianDesk.tsx` | Desk request queue attaches `item.loanPolicy`; modal pre-fills `loanDurationDays` with `defaultDays`, restricts numeric input to `1..maxDays` with live preview & error feedback, and forwards `loanDurationDays` in `POST /api/v1/custodian/checkouts`. `CUSTODIAN` role only. |
| **`FR-06`** (`F-02`) Catalog Policy Visibility & Detail Modal | `SRS-01` §4.2 (`FR-06`); `FEAT-01` §2 (`F-02`); `TRACE-01` §2; `SPEC-SPRINT-01` §4 (`FR-06`); `API-SPEC-SPRINT-01` §3.1, §3.2; `UI-SPEC-SPRINT-01` §2.3 | `AC-CAT-02B`, `AC-REG-01` · `API-01-11`, `API-01-12`, `API-07-05`, `API-07-06`, `UI-01-04`, `UI-07-01` | `server/src/routes/catalog.routes.ts`, `client/src/components/Catalog.tsx` (both consume shared `getLoanPolicyForCategory` helper) | Additive read-only `loanPolicy: { defaultDays, minDays, maxDays }` appended to `GET /api/v1/items` and `GET /api/v1/items/:id`; `Catalog.tsx` displays Loan Policy in detail dialog; accessible to both `BORROWER` and `CUSTODIAN`. |
| **Secondary UI Copy** (`F-01`, Global Shell) | `UI-SPEC-SPRINT-01` §2.1 | `UI-01-01` | `client/src/components/Login.tsx` (line 146), `client/src/App.tsx` (line 171) | Replaces static `"7-day"` policy footer/banner wording with accurate `"Category-based loan durations"` copy. No auth/API impact. |
| **Persistence, Historical Data & Migrations** (`N/A` rationale) | `SDS-SYS-01` §2.2, §4.1; `SPEC-SPRINT-01` §6.1 | `AC-REG-01` · `API-07-01` | `prisma/schema.prisma`, `prisma/postgres/schema.prisma`, `prisma/seed.ts` | **No DB migration (`N/A`):** `EquipmentItem.category` (`String`) and `Loan.dueDate` (`DateTime`) already exist in both SQLite and PostgreSQL schemas. Category policy is deterministic domain logic, leaving all pre-existing `ACTIVE` loans immutable and preserving zero-downtime Cloud SQL compatibility. |

---

## 3. Unchanged Behavior & Regression Protection Matrix

### 3.1 Preserved Sprint 1 Invariants
1. **Borrow Request Lifecycle (`FR-09`–`FR-11`, `BR-01`, `BR-04`):** Submitting `POST /api/v1/requests` still requires `AVAILABLE` status, enforces combined quota $\le 3$ inside `prisma.$transaction`, enforces borrower isolation in `/api/v1/requests/my`, and requires no `loanDurationDays`.
2. **Exclusive Allocation & Concurrency Lock (`BR-02`, `NFR-03`):** Conditional updates in `CustodianService.checkout` remain unchanged inside `prisma.$transaction`; duplicate or concurrent checkouts continue returning HTTP `409 CONCURRENT_CHECKOUT_CONFLICT` with zero duplicate `Loan` rows.
3. **Authentication, Session Revocation & Accountability (`FR-01`–`FR-04`, `BR-03`, `BR-08`, `NFR-01`, `NFR-02`):** JWT transport, per-token `jti` revocation via `RevokedToken`, server-side role guards (`401`/`403`), and server-injected `custodianId` attribution remain untouched.
4. **Backward-Compatible Fallback Category:** Unlisted/generic categories (including `'Testing'` used in Sprint 1 server fixtures) resolve deterministically to `defaultDays = 7, minDays = 1, maxDays = 14`, ensuring existing backend regression assertions (`API-01-21..26`) pass without relaxation.
5. **Pre-Existing Active Loans:** Live Cloud SQL `ACTIVE` loans (`CPE-RPI-001`, `CPE-RPI-002`, `CPE-OSC-001`) and seeded `seed_loan_checked_out` (`CPE-RPI-002`) retain their original persisted `dueDate` values untouched.

### 3.2 Legitimately Updated Existing Sprint 1 Test Expectations (Scheduled for `L7-3`)

| Existing Test ID / File | Previous Sprint 1 Assertion | Updated Maintained Expectation | Rationale Under `BR-05` v2 |
| :--- | :--- | :--- | :--- |
| **`UI-01-01`** (`client/tests/sprint-1/Login.test.tsx:27`) | Asserts static copy `/7-day standard loan period/i`. | Asserts `/category-based loan durations/i`. | Login policy banner must accurately reflect variable category loan durations rather than stale 7-day text. |
| **`UI-01-08`** (`client/tests/sprint-1/CustodianDesk.test.tsx:60`) | Asserts `POST /api/v1/custodian/checkouts` body omits `loanDurationDays` for `CPE-OSC-001` (`Measurement`). | Asserts request body includes `loanDurationDays: 3` (pre-filled `Measurement` default) alongside `requestId` & `checkoutNotes`. | Modal now pre-fills and submits the item category's `defaultDays`; default payload expectations match the revised `API-SPEC-SPRINT-01` §5.2 contract. |
| **`E2E-01-01`** (`e2e/sprint-1/domain-journey.spec.ts:153,179`) | Asserts `7 days from checkout` text in modal and `diffMs === 7 days` in DB for `CPE-E2E-001` (`Measurement` oscilloscope). | Asserts 3-day `Measurement` default preview & policy bounds in modal and `diffMs === 3 days` in DB. | `CPE-E2E-001` is categorized as `Measurement`, whose authoritative default period under `BR-05` v2 is 3 days (max 5 days). |

*(Note: `server/tests/sprint-1/checkout.api.test.ts` uses `category: 'Testing'`, which hits the 7-day fallback default, so `API-01-21..23` stays intact while new `API-07-01..06` cases verify `Measurement`, `FPGA`, `Microcontrollers`, overrides, boundaries, and rejections.)*

---

## 4. Revised Contract Version Register

| Document | Path | Baseline Version | Maintained Version | Summary of Revision |
| :--- | :--- | :---: | :---: | :--- |
| **SRS** | `docs/srs.md` | `1.1.0` | `1.2.0` | Updated `System` actor description, `FR-06`, `FR-14`, and `BR-05` for category-based loan durations and custodian bounded override. |
| **Feature Inventory** | `docs/features.md` | `1.1.0` | `1.2.0` | Updated `F-02`, `F-04`, and `F-06` summaries and verification notes to reflect category-based loan policies and bounded override. |
| **Traceability Matrix** | `docs/traceability.md` | `1.1.0` | `1.2.0` | Updated `FR-06`, `FR-14`, `BR-05` mappings and recorded Lab 7 Maintenance Change (`#57`/`#58`) in §4. |
| **System-Level SDS** | `docs/system-sds.md` | `1.1.0` | `1.2.0` | Updated `Loan.dueDate` definition (§2.2), HTTP `400` validation scope (§3.3), and `POST /api/v1/custodian/checkouts` guard note (§3.4). |
| **Sprint 1 Specification** | `docs/sprints/sprint-1/specification.md` | `1.0.0` | `1.1.0` | Updated Sprint 1 scope, `FR-06`, `FR-14`, `BR-05`, evaluation order (`INVALID_LOAN_DURATION`), and DoD (`#57`/`#58`). |
| **Sprint 1 API Spec** | `docs/sprints/sprint-1/api-spec.md` | `1.0.0` | `1.1.0` | Added `loanPolicy` to `GET /items`, `GET /items/:id`, `GET /custodian/requests`; added `loanDurationDays` and `400 INVALID_LOAN_DURATION` to `POST /custodian/checkouts`. |
| **Sprint 1 UI Spec** | `docs/sprints/sprint-1/ui-spec.md` | `1.2.1` | `1.3.0` | Updated Login policy callout, Catalog detail dialog `Loan Policy`, and Custodian checkout modal bounded duration input & live due-date preview. |
| **Sprint 1 Test Plan** | `docs/sprints/sprint-1/tests.md` | `1.1.0` | `1.2.0` | Annotated aligned Sprint 1 tests and added §5 Lab 7 Maintenance Verification Matrix (`API-07-*`, `UI-07-*`, `E2E-07-*`). |
