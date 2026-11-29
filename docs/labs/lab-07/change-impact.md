# Lab 7 Change Request, Impact Analysis & Contract Revision Register

**Document ID:** `CHG-LAB7-01`  
**Version:** `1.0.1`  
**Status:** Revised for Teammate Re-Review (Pre-Implementation)  
**Date:** 2026-11-29  
**Team:** `TH-045_P2` — Norawit Mahaprom (`67070501026`, `@NxNxmm`) & Pawarisa Thongchua (`67070501032`, `@itspxsh`)  
**Repository:** `https://github.com/NxNxmm/CPE334-Sec01-Team45`  
**Tracked Issues:** `#57` (`L7-1`), `#58` (`L7-2`), `#59` (`L7-3`), `#60` (`L7-4`), `#61` (`L7-5`)  
**Branch / PR:** `docs/lab7-contract-change` → `sprint-1-staging`

---

## Governance & Baseline Metadata

* **Course Spec Sheet Governance Note:** Per the course Lab 7 spec-sheet announcement, teams self-approve a substantial bounded change to Sprint 1 without waiting for Instructor/TA sign-off. However, **teammate review and approval of this Part A contract PR (`#58`) by `@itspxsh` is strictly enforced before any `L7-3` (`#59`) implementation commit.**
* **Original Sprint 1 Baseline Tag:** `v0.1.0-sprint1` at `e661a2090bf82c1bcef465d81a8513f0eb8be2cc` (`e661a209`)
* **Accepted Lab 6 Release (`main`) & Live Revision:** `0ecf793e1b3e849cb483dec133dd5623768874be` (`0ecf793`, Release PR `#54`), deployed to Cloud Run revision `equipflow-00010-czr` (`https://equipflow-ddqo5fpv2a-as.a.run.app`, 100% traffic, signed `Accepted` by independent UAT team `TH-017` on 28 Nov 2026)
* **Pre-Change Staging Commit (`sprint-1-staging`):** `dea51c4926650c0bdfed6c72e038cf0998a00381` (`dea51c4`, adds Lab 6 documentation to `0ecf793` with zero runtime change)

---

## 1. Bounded Change Request (`#57` — `L7-1`)

### 1.1 Reason for Change
In Department of Computer Engineering laboratory operations, high-demand bench test instruments (`Measurement`, e.g., digital oscilloscopes and logic analyzers) cannot safely be locked for a flat 7-day default without starving other lab sections, whereas microcontroller development boards (`Microcontrollers`) are routinely used for multi-week project builds and occasionally require custodian-authorized extensions up to 14 days. Replacing the hardcoded 7-day due-date calculation with a deterministic category-based policy and custodian-only bounded override improves equipment turnover while preserving strict backend authorization and transactional concurrency safety.

### 1.2 Old Rule vs. New Rule (`BR-05`, `FR-06`, `FR-14`)

| Aspect | Sprint 1 Baseline (`BR-05` v1 / `0ecf793`) | Maintained Sprint 1 (`BR-05` v2 / Lab 7 Target) |
| :--- | :--- | :--- |
| **Duration Calculation** | Hardcoded `checkedOutAt + 7 days` (`7 * 86,400,000 ms`) in `CustodianService.checkout` regardless of item category. | Deterministic policy resolved from `EquipmentItem.category` with optional custodian integer override `loanDurationDays` within `[minDays, maxDays]`. Server uses actual `checkedOutAt` at commit time. |
| **Custodian Override** | Not supported. Payload `loanDurationDays` ignored. | Optional `loanDurationDays` in `POST /api/v1/custodian/checkouts`; omitted or explicit JSON `null` defaults to category `defaultDays`; invalid JSON shape/lower-bound fails in Phase 3 (`400`) and category-max violations fail in Phase 6 (`400 INVALID_LOAN_DURATION`). |
| **API Policy Visibility** | `loanPolicy` absent on item and desk responses. | Additive `loanPolicy: { defaultDays, minDays, maxDays }` included on `GET /api/v1/items`, `GET /api/v1/items/:id`, and `requests[].item` in `GET /api/v1/custodian/requests`; `loanDurationDays` returned on `201 Created` checkout payload. |
| **Frontend UI** | Static 7-day deadline notice in `CustodianDesk` modal, `Login`, and `App` footer; no loan policy shown in `Catalog` detail modal. | `Catalog` detail modal displays category `Loan Policy`; `CustodianDesk` checkout modal pre-fills `defaultDays`, enforces `1..maxDays` input validation, and updates Scheduled Due Date estimate (`new Date()` + `loanDurationDays` days, displayed in `Asia/Bangkok` `ICT` as `DD Mon YYYY`); `Login`/`App` static copy updated. |
| **Historical Data** | Pre-existing active loans persist 7-day `dueDate`. | Historical `ACTIVE` loans remain completely immutable with their originally persisted `dueDate`. |

### 1.3 Authoritative Category Loan Duration Policy

| Equipment Category (`EquipmentItem.category`) | Representative Seeded Assets | `minDays` | `defaultDays` | `maxDays` |
| :--- | :--- | :---: | :---: | :---: |
| `Measurement` | `CPE-OSC-001`, `CPE-OSC-002`, `CPE-LOG-001` | `1` | `3` | `5` |
| `FPGA` | `CPE-FPG-001` | `1` | `5` | `7` |
| `Microcontrollers` | `CPE-RPI-001`, `CPE-RPI-002` | `1` | `7` | `14` |
| *Fallback (any other category)* | Generic/unlisted categories (e.g., `Testing`) | `1` | `7` | `14` |

### 1.4 Phased Checkout Validation Precedence (`POST /api/v1/custodian/checkouts`)

Because `EquipmentItem.category` (and therefore `policy.maxDays`) is only known after querying the database for the target request and associated item, `POST /api/v1/custodian/checkouts` enforces the following deterministic **7-phase precedence**:

| Phase | Stage | Condition Checked | HTTP Status & Error Code | Outcome on Edge Combinations |
| :---: | :--- | :--- | :--- | :--- |
| **1** | **Authentication** (`requireAuth`) | Missing, expired, malformed, or revoked Bearer token | `401 UNAUTHENTICATED` / `TOKEN_REVOKED` | Rejects before role or payload checks. |
| **2** | **Role Authorization** (`requireRole`) | Caller role is not `CUSTODIAN` (e.g., `BORROWER`) | `403 FORBIDDEN_ROLE` | Returns `403` even when payload omits `requestId` or supplies invalid `loanDurationDays` (e.g., `99`, `"3"`, `0`). |
| **3** | **Pre-Lookup Payload Shape & Lower Bound** (no DB query) | `requestId` missing/blank string (`INVALID_REQUEST_ID`); non-string non-null `checkoutNotes` (`INVALID_CHECKOUT_NOTES`); or `loanDurationDays` present (neither `undefined` nor `null`) and not a finite integer `>= 1` (e.g., `0`, `-1`, `2.5`, `"3"`, `true`) | `400 Bad Request` (`INVALID_REQUEST_ID`, `INVALID_CHECKOUT_NOTES`, `INVALID_LOAN_DURATION`) | **If request is missing OR already checked out and `loanDurationDays` fails Phase 3 (e.g., `0`, `-1`, `2.5`, `"3"`, `true`), Phase 3 rejects with `400 INVALID_LOAN_DURATION` immediately without querying the request.** |
| **4** | **Resource Lookup** (`tx.borrowRequest.findUnique`) | Request ID does not exist | `404 REQUEST_NOT_FOUND` | **If request is missing and `loanDurationDays` is a valid positive integer (e.g., `6` or `99`), Phase 4 returns `404 REQUEST_NOT_FOUND` (category max cannot be evaluated).** |
| **5** | **Request / Item State Eligibility** (`BR-01`, `BR-02`) | `request.status !== PENDING` or `item.status !== RESERVED` | `409 CONCURRENT_CHECKOUT_CONFLICT` | **If request is already checked out / non-pending and `loanDurationDays` is a valid positive integer exceeding category `maxDays` (e.g., `6` on a `Measurement` item), Phase 5 returns `409 CONCURRENT_CHECKOUT_CONFLICT`.** |
| **6** | **Category Maximum Policy** (`BR-05` v2) | On confirmed `PENDING` request / `RESERVED` item, `loanDurationDays > policy.maxDays` (`> 5` Measurement, `> 7` FPGA, `> 14` Microcontrollers/fallback) | `400 INVALID_LOAN_DURATION` | Aborts before writes with zero DB mutation (request stays `PENDING`, item stays `RESERVED`, zero `Loan` rows created). |
| **7** | **Atomic Transition & Loan Creation** (`BR-02`, `BR-05`, `BR-08`) | Conditional `updateMany` (`RESERVED -> CHECKED_OUT`, `PENDING -> APPROVED`); losing race throws `409`; winner computes server `checkedOutAt = new Date()`, `effectiveDays = loanDurationDays ?? policy.defaultDays`, `dueDate = checkedOutAt + effectiveDays * 86,400,000 ms` | `201 Created` (or `409 CONCURRENT_CHECKOUT_CONFLICT` on concurrent race) | Persists `Loan` using authoritative server `checkedOutAt` and returns `loanDurationDays: effectiveDays`. |

*(Note on JSON serialization: JSON has no `NaN` literal and standard JS/TS `JSON.stringify({ loanDurationDays: NaN })` emits `null`, which this contract treats as omitted/default; unit-level helper guards still enforce `Number.isInteger`, while API JSON cases exercise JSON-valid invalid payloads `0`, `-1`, `2.5`, `"3"`, `true`, and `> maxDays`.)*

### 1.5 Acceptance Criteria

* **AC-CHK-03A (Category Defaults — Omitted vs. Explicit JSON `null`):** Omitting `loanDurationDays` or passing explicit JSON `null` (`{ requestId, loanDurationDays: null }`) on `POST /api/v1/custodian/checkouts` persists `dueDate = checkedOutAt + defaultDays * 86,400,000 ms` (`3` days for `Measurement`, `5` days for `FPGA`, `7` days for `Microcontrollers` and unlisted fallback categories) and returns matching `loanDurationDays` and exact persisted DB interval.
* **AC-CHK-03B (Valid Bounded Override):** An authenticated `CUSTODIAN` passing integer `loanDurationDays` at exact lower (`1`), default (`defaultDays`), or upper (`maxDays`) bounds receives HTTP `201 Created` with `loanDurationDays` and persisted `dueDate - checkedOutAt === loanDurationDays * 86,400,000 ms`.
* **AC-CHK-03C (Phased Invalid Duration & Conflict Precedence):**
  * Phase 3 JSON-valid invalid payloads (`0`, `-1`, `2.5`, `"3"`, `true`) return `400 INVALID_LOAN_DURATION` before DB lookup (even if `requestId` is missing or already checked out).
  * Phase 4 returns `404 REQUEST_NOT_FOUND` when `requestId` does not exist and `loanDurationDays` is a positive integer (e.g., `6` or `99`).
  * Phase 5 returns `409 CONCURRENT_CHECKOUT_CONFLICT` when a request/item is already checked out and `loanDurationDays` is a positive integer exceeding category max (e.g., `6` on `Measurement`).
  * Phase 6 returns `400 INVALID_LOAN_DURATION` when a `PENDING`/`RESERVED` item receives `loanDurationDays > policy.maxDays` (`6` Measurement, `8` FPGA, `15` Microcontrollers), leaving zero DB mutations.
* **AC-CHK-03D (Access Control Precedence):** Unauthenticated calls return `401 UNAUTHENTICATED`; `BORROWER` calling `POST /api/v1/custodian/checkouts` (even with invalid `loanDurationDays: 99` or `"bad"`) returns `403 FORBIDDEN_ROLE` (`BR-03`) ahead of payload validation.
* **AC-CAT-02B (Catalog & Desk Policy Visibility & Preview Clock):**
  * `GET /api/v1/items`, `GET /api/v1/items/:id`, and `requests[].item` in `GET /api/v1/custodian/requests` return `loanPolicy: { defaultDays, minDays, maxDays }`; `Catalog` detail modal shows `Loan Policy`.
  * `CustodianDesk` checkout modal pre-fills `defaultDays`, validates `1..maxDays` client-side, computes the live **Scheduled Due Date** preview estimate from `new Date() + loanDurationDays * 86,400,000 ms` formatted in **`Asia/Bangkok` (`ICT`, `en-GB` `DD Mon YYYY`)**, and states clearly that the authoritative deadline is calculated from the server's checkout time upon confirmation. Under a fixed clock (`2026-11-29T05:00:00.000Z` / `29 Nov 2026 12:00 ICT`), changing a `Measurement` item from `3` to `5` days changes the concrete displayed date from `02 Dec 2026` to `04 Dec 2026`.
* **AC-REG-01 (Regression & Historical Immutability):** Preserves `BR-01`, `BR-02`, `BR-03`, `BR-04`, `BR-08`, `FR-01`–`FR-05`, `FR-09`–`FR-13`, `NFR-01`–`NFR-05`, `testing` fallback (`7d`), and leaves pre-existing `ACTIVE` loans (`CPE-RPI-001`, `CPE-RPI-002`, `CPE-OSC-001` in Cloud SQL and `seed_loan_checked_out` in `prisma/seed.ts`) untouched.

### 1.6 Explicitly Out of Scope
* Overdue warning/expiration scheduler (`BR-06`, `FR-18` — Sprint 2), equipment returns (`FR-17`), direct walk-in checkouts (`FR-15`), custom per-item database policy configuration UI, and database schema migrations.

---

## 2. Impact Analysis & Traceability Table

| Req ID & Feature | Affected Contract Docs & Sections | Affected ACs & STS Test IDs | Affected Code Modules & Callers | Validation / Roles / Persistence / Migration Impact |
| :--- | :--- | :--- | :--- | :--- |
| **`BR-05`** (`F-04`) Category Loan Policy & Bounded Override | `SRS-01` §2, §5 (`BR-05`); `FEAT-01` §1 (`F-04`, `F-06`), §2; `TRACE-01` §2, §4; `SPEC-SPRINT-01` §1–3.1, §5 (`BR-05`, Evaluation Order), §7; `SDS-SYS-01` §2.2, §3.3 | `AC-CHK-03A`, `AC-CHK-03B`, `AC-CHK-03C`, `AC-CHK-03D` · `API-07-01`..`API-07-04`, `REG-07-01`, `REG-07-02` | New `server/src/domain/loan-policy.ts`; `server/src/services/custodian.service.ts` (`CustodianService.checkout`); `server/src/routes/custodian.routes.ts` | Auth (`401`) & role guard (`403`) run in middleware; Phase 3 validates positive finite integer pre-lookup (`400 INVALID_LOAN_DURATION`); Phases 4–5 check resource/state (`404`/`409`); Phase 6 checks category `maxDays` (`400`); Phase 7 persists `dueDate` from server `checkedOutAt`. |
| **`FR-14`** (`F-04`) Checkout API & Custodian Desk Modal | `SRS-01` §4.4 (`FR-14`); `SPEC-SPRINT-01` §4, §7; `API-SPEC-SPRINT-01` §1.1, §5.1, §5.2; `UI-SPEC-SPRINT-01` §3.1, §3.2; `SDS-SYS-01` §3.4 | `AC-CHK-03A`..`D`, `AC-CAT-02B` · `API-07-06`, `UI-07-02`, `UI-07-03`, `E2E-07-01`, `UI-01-08` (update pending), `E2E-01-01` (update pending) | `server/src/services/custodian.service.ts` (`getDeskData`, `checkout`), `server/src/routes/custodian.routes.ts`, `client/src/components/CustodianDesk.tsx` | Desk queue attaches `item.loanPolicy`; modal pre-fills `defaultDays`, enforces `1..maxDays`, computes estimate in `Asia/Bangkok` from client `new Date()` while noting server `checkedOutAt` authority, and sends `loanDurationDays` in `POST /api/v1/custodian/checkouts`. `CUSTODIAN` role only. |
| **`FR-06`** (`F-02`) Catalog Policy Visibility & Detail Modal | `SRS-01` §4.2 (`FR-06`); `FEAT-01` §2 (`F-02`); `TRACE-01` §2; `SPEC-SPRINT-01` §4 (`FR-06`); `API-SPEC-SPRINT-01` §3.1, §3.2; `UI-SPEC-SPRINT-01` §2.3 | `AC-CAT-02B`, `AC-REG-01` · `API-07-05`, `UI-07-01`, `UI-01-04` (update pending) | `server/src/routes/catalog.routes.ts`, `client/src/components/Catalog.tsx` (both consume `getLoanPolicyForCategory`) | Additive read-only `loanPolicy: { defaultDays, minDays, maxDays }` appended to `GET /api/v1/items` and `GET /api/v1/items/:id`; `Catalog.tsx` displays `Loan Policy` in detail dialog; accessible to both `BORROWER` and `CUSTODIAN`. |
| **Secondary UI Copy** (`F-01`, Global Shell) | `UI-SPEC-SPRINT-01` §2.1 | `UI-01-01` (update pending) | `client/src/components/Login.tsx` (line 146), `client/src/App.tsx` (line 171) | Replaces static `"7-day"` policy footer/banner wording with `"Category-based loan durations"`. No auth/API impact. |
| **Persistence, Historical Data & Migrations** (`N/A` rationale) | `SDS-SYS-01` §2.2, §4.1; `SPEC-SPRINT-01` §6.1 | `AC-REG-01` · `REG-07-02` | `prisma/schema.prisma`, `prisma/postgres/schema.prisma`, `prisma/seed.ts` | **No DB migration (`N/A`):** `EquipmentItem.category` (`String`) and `Loan.dueDate` (`DateTime`) already exist in both SQLite and PostgreSQL schemas. Category policy is deterministic domain logic, leaving all pre-existing `ACTIVE` loans immutable and preserving zero-downtime Cloud SQL compatibility. |

---

## 3. Baseline vs. Pending Maintenance Test Classification

To keep verified historic Sprint 1 baseline passes strictly separate from unimplemented Lab 7 contract expectations during Part A (`#58`), `TEST-PLAN-SPRINT-01` classifies verification items into three explicit groups:

1. **Historic Baseline Passes (`TEST-PLAN-SPRINT-01` §2):** Retain their original Sprint 1 expectations and `Passed (Sprint 1 baseline)` status as verified at `v0.1.0-sprint1` / `63e0426` (`API-01-22` continues passing cleanly on `'Testing'` fallback after `L7-3`).
2. **Meaningful RED Maintenance Cases (`TEST-PLAN-SPRINT-01` §5.1, Pending — RED in `L7-3`):** New tests that **fail genuinely (`RED`)** on pre-change code because category defaults (`Measurement` 3d, `FPGA` 5d, `Microcontrollers` 7d), bounded overrides (`1..maxDays`), `loanPolicy` payloads, phased `INVALID_LOAN_DURATION` rejections, `Asia/Bangkok` preview date calculation, and `Catalog` Loan Policy display are not yet implemented.
3. **Revised Baseline Expectations & Preserved Regression Checks (`TEST-PLAN-SPRINT-01` §§5.2–5.3):**
   * **Revised Baseline Tests Pending Update in `L7-3` (§5.2):** Existing assertions tied to static 7-day text or `Measurement`-category items (`UI-01-01` Login copy, `UI-01-04` Catalog modal policy, `UI-01-08` CustodianDesk default `Measurement` payload `loanDurationDays: 3`, `E2E-01-01` `Measurement` 3-day checkout).
   * **Preserved Regression Evidence (§5.3, Expected `GREEN` Before & After `L7-3`):** Unchanged auth/role boundaries (`401 UNAUTHENTICATED`, `403 FORBIDDEN_ROLE` in `REG-07-01` even with invalid `loanDurationDays`), `'Testing'` fallback (`API-01-21..26`), and historical active loan immutability (`REG-07-02`).

---

## 4. Revised Contract Version Register

| Document | Path | Baseline Version | Maintained Version | Summary of Revision |
| :--- | :--- | :---: | :---: | :--- |
| **Lab 7 Change & Impact** | `docs/labs/lab-07/change-impact.md` | `1.0.0` | `1.0.1` | Separated baseline tags/releases; specified 7-phase checkout precedence, omitted vs JSON `null`, no `NaN`, `Asia/Bangkok` preview clock vs server `checkedOutAt`, and baseline vs RED vs regression test staging. |
| **SRS** | `docs/srs.md` | `1.1.0` | `1.2.1` | Updated `BR-05` with 7-phase validation precedence, omitted vs JSON `null` handling, JSON-valid invalid bounds, and server `checkedOutAt` authority. |
| **Feature Inventory** | `docs/features.md` | `1.1.0` | `1.2.0` | Updated `F-02`, `F-04`, and `F-06` summaries and verification notes to reflect category-based loan policies and bounded override. |
| **Traceability Matrix** | `docs/traceability.md` | `1.1.0` | `1.2.0` | Updated `FR-06`, `FR-14`, `BR-05` mappings and recorded Lab 7 Maintenance Change (`#57`/`#58`) in §4. |
| **System-Level SDS** | `docs/system-sds.md` | `1.1.0` | `1.2.0` | Updated `Loan.dueDate` definition (§2.2), HTTP `400` validation scope (§3.3), and `POST /api/v1/custodian/checkouts` guard note (§3.4). |
| **Sprint 1 Specification** | `docs/sprints/sprint-1/specification.md` | `1.0.0` | `1.1.1` | Aligned `BR-05` and Concurrency/Evaluation Order (§5) with explicit 7-phase precedence and edge-case outcomes. |
| **Sprint 1 API Spec** | `docs/sprints/sprint-1/api-spec.md` | `1.0.0` | `1.1.1` | Added `loanPolicy` to catalog/desk endpoints; documented 7-phase checkout precedence, omitted vs JSON `null`, `404 REQUEST_NOT_FOUND`, and phased `400`/`409` responses in §5.2. |
| **Sprint 1 UI Spec** | `docs/sprints/sprint-1/ui-spec.md` | `1.2.1` | `1.3.1` | Specified client preview clock (`new Date()`), `Asia/Bangkok` (`ICT` / `en-GB` `DD Mon YYYY`) formatting, concrete example dates, and server `checkedOutAt` authority in §3.2. |
| **Sprint 1 Test Plan** | `docs/sprints/sprint-1/tests.md` | `1.1.0` | `1.2.1` | Restored historic Sprint 1 §2 baseline status; separated §5.1 meaningful RED cases (`API-07-*`, `UI-07-*`, `E2E-07-01`), §5.2 pending baseline updates, and §5.3 regression checks (`REG-07-01..02`). |
