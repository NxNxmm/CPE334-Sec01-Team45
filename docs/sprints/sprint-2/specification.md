# Sprint 2 & Sprint 3 Software Design Specification, Contracts & Acceptance Criteria

## CPE Equipment & Hardware Inventory and Borrowing System (EquipFlow)

**Document ID:** `SPEC-S2-S3`  
**Version:** `1.1.0` (Final Delivery FR-21 Contract Revision)  
**Status:** FR-21 implemented in the staging candidate ([#73](https://github.com/NxNxmm/CPE334-Sec01-Team45/issues/73)); Deliverable 2 history retained  
**Linked Issue:** `#67` (`[D2-1] Define Sprint 2 & Sprint 3 Contracts, Baseline Revision, and Traceability Matrix`)  
**Implementation Target Issue:** `#68` (`[D2-2]`)  
**Target Deliverables:** Project Deliverable 2 (historical) and Final Delivery (FR-21, 13 December 2026)  

---

## 1. Scope & Continuity Baseline

### 1.1 Continuity Anchor & Protected Fixture Policy
- **Accepted Sprint 1 Baseline:** Git tag `v0.1.0-sprint1` (commit `e661a209`), delivering `F-01`, `F-02` (read), `F-03` (submit/history), and `F-04` (core counter checkout).
- **Maintained Sprint 1 Release (Lab 7):** Git tag `v0.2.1-lab7` (commit `45606f438183e868cb0036c45387cfaed3f3b1c9`), Cloud Run revision `equipflow-00011-s8l`, introducing category-based loan duration policy (`BR-05` v2) and custodian bounded override (`1..maxDays`).
- **Protected Retained Production Fixtures (Rollout Cutover `BR06_EFFECTIVE_AT` / `LIFECYCLE_EFFECTIVE_AT`):**
  - Pre-existing production reservations and historical active loans retained from Lab 5 / Lab 6 (`CPE-OSC-002`, `CPE-FPG-001`, and `seed_loan_checked_out`) MUST remain intact during Sprint 2 rollout and post-deployment live checks.
  - `BR-06` automatic 48-hour expiry applies strictly to **post-rollout** pending requests (`request.createdAt >= policyEffectiveAt`, where production/default `BR06_EFFECTIVE_AT = 2026-11-29T16:00:00.000Z`, configurable via env `BR06_EFFECTIVE_AT` and injectable in service unit/API tests). Any pre-existing pending reservation created before `policyEffectiveAt` (specifically retained `CPE-OSC-002` and `CPE-FPG-001` reservations) is **explicitly exempt** from automatic `BR-06` expiration.
  - Likewise, `POST /api/v1/custodian/loans/sync-overdue` explicitly **exempts** retained historical loans (`loan.id === 'seed_loan_checked_out'` OR `loan.checkedOutAt < policyEffectiveAt`) from automatic `ACTIVE -> OVERDUE` persistence so `seed_loan_checked_out` remains preserved during rollout and live verification (while read endpoints still surface dynamic `isOverdue`/`daysOverdue` flags for display). Only synthetic/post-rollout past-due `ACTIVE` loans (`checkedOutAt >= policyEffectiveAt` and `id !== 'seed_loan_checked_out'`) are transitioned to `OVERDUE`.
- **Zero-Migration Database Guarantee:** `prisma/schema.prisma` already defines all Sprint 2 and Sprint 3 enums and tables:
  - `EquipmentItem.status` (`AVAILABLE`, `RESERVED`, `CHECKED_OUT`, `MAINTENANCE`, `RETIRED`)
  - `BorrowRequest.status` (`PENDING`, `APPROVED`, `REJECTED`, `CANCELLED`, `EXPIRED`) and `rejectionReason`
  - `Loan.status` (`ACTIVE`, `RETURNED`, `OVERDUE`), `returnedAt`, `returnNotes`, `returnCondition`, and nullable `requestId` (supporting walk-in loans)
  - `AuditLog` (`id`, `entityType`, `entityId`, `action`, `details`, `performedById`, `timestamp`)
  - For system-automated transitions (`BR-06` boundary expiry or system overdue sync without a user/custodian initiator), `performedById` references a dedicated non-login system actor `seed_user_system` (`User` row with `id: 'seed_user_system'`, `email: 'system@equipflow.internal'`, `studentOrStaffId: 'SYS-AUTO-000'`, `role: CUSTODIAN`, `isActive: false`, blocked from login with `403 ACCOUNT_INACTIVE`). Thus, **no Prisma schema migrations are required** for Sprint 2 or Sprint 3.

### 1.2 Allocation across Sprints (Deliverable 2)
- **Sprint 2 Full Delivery (Part B — Required Complete):** `F-02` (Manage: `FR-07`, `FR-08`), `F-03` (Cancel: `FR-12`), `F-04` (Walk-in & Reject: `FR-15`, `FR-16`), `F-05` (Return & Condition: `FR-17`, `BR-07`), `F-06` (Overdue & 48h Expiration: `FR-18`, `BR-05`, `BR-06`), `F-07` (Catalog Search & Filter: `FR-19`, `NFR-04`, `NFR-06`).
- **Sprint 3 Contracted Scope (Part C):**
  - **Phase 1 — Implemented & Tested in Deliverable 2 (`FR-20`, `BR-08`, `NFR-05`):** Append-only `AuditLog` persistence atomically written inside every state-mutating transaction across all 10 domain transitions + `GET /api/v1/custodian/logs` + Custodian Audit History UI tab.
  - **Phase 2 — Final Delivery (`FR-21`):** Summary API and Analytics UI implemented and tested locally. Full system UAT/retest is pending on the final deployment.

---

## 2. Sprint 2 Detailed Contracts (`F-02` – `F-07`)

All protected endpoints enforce `requireAuth` (`401 UNAUTHENTICATED` / `TOKEN_REVOKED`) before role middleware (`403 FORBIDDEN_ROLE`) and return the standard JSON envelope (`{ success, data | error, meta: { timestamp } }`).

### 2.1 `F-02` (Manage): Custodian Inventory Administration (`FR-07`, `FR-08`)

#### `POST /api/v1/custodian/items`
- **Access:** `CUSTODIAN` only (Borrower receives `403 FORBIDDEN_ROLE`).
- **Request Body:**
  ```json
  {
    "assetTag": "CPE-PWR-001",
    "name": "Rigol DP832 Programmable DC Power Supply",
    "category": "Measurement",
    "serialNumber": "RIGOL-DP832-001",
    "modelNumber": "DP832",
    "description": "Triple-output programmable DC power supply.",
    "condition": "GOOD"
  }
  ```
- **Validation & Business Rules:**
  1. `assetTag`, `name`, `category`, and `serialNumber` must be non-empty trimmed strings; `modelNumber` and `description` are optional trimmed strings (`null` if omitted/blank). Missing or invalid required fields return `400 INVALID_PAYLOAD`.
  2. `condition`, if provided, must be in `NEW | GOOD | FAIR | DAMAGED` (defaults to `GOOD`); otherwise return `400 INVALID_PAYLOAD`.
  3. Checks uniqueness of `assetTag` and `serialNumber` (plus Prisma `P2002` guard): collision returns `409 DUPLICATE_ASSET` with zero DB mutation.
  4. Executes `EquipmentItem` insert + `AuditLog` insert atomically inside a single `prisma.$transaction`.
- **Success Response (`201 Created`):** Created `EquipmentItem` with default status `AVAILABLE` and additive `loanPolicy` from `getLoanPolicyForCategory(category)`.
- **Audit Side Effect (Atomic):** `entityType: "EquipmentItem"`, `entityId: item.id`, `action: "ITEM_CREATED"`, `performedById: custodianId`, `details` JSON `{ itemId: item.id, assetTag: item.assetTag, status: "AVAILABLE", actorMode: "CUSTODIAN_ACTION" }`.

#### `PATCH /api/v1/custodian/items/:id/status`
- **Access:** `CUSTODIAN` only.
- **Request Body:** `{ "status": "AVAILABLE" | "MAINTENANCE" | "RETIRED", "notes"?: string }`
- **Validation & Business Rules:**
  1. Allowed target values are strictly `AVAILABLE`, `MAINTENANCE`, and `RETIRED`. Any other value (e.g., `RESERVED`, `CHECKED_OUT`, arbitrary string) returns `400 INVALID_STATUS`.
  2. Inside `prisma.$transaction`: lookup `EquipmentItem` by `:id` (`404 ITEM_NOT_FOUND` if missing).
  3. Conditional state guard (`updateMany where: { id, status: { in: ['AVAILABLE', 'MAINTENANCE', 'RETIRED'] } }`): if current status is `RESERVED` or `CHECKED_OUT`, reject cleanly with `409 ITEM_STATUS_CONFLICT` (`"Cannot change status while item is reserved or checked out."`) and zero DB/audit mutation.
  4. Writes atomic `AuditLog` (`entityType: "EquipmentItem"`, `entityId: item.id`, `action: "ITEM_STATUS_UPDATED"`, `performedById: custodianId`, `details` JSON `{ itemId: item.id, fromStatus, toStatus, notes, actorMode: "CUSTODIAN_ACTION" }`).
- **Success Response (`200 OK`):** Updated `EquipmentItem` including `loanPolicy`.

---

### 2.2 `F-03` (Cancel): Borrower Cancel Pending Request (`FR-12`) & Expiry Boundary Rules

#### `POST /api/v1/requests/:id/cancel`
- **Access:** `BORROWER` only (`CUSTODIAN` receives `403 FORBIDDEN_ROLE`).
- **Validation, Ownership & 48h Expiry Boundary Precedence:**
  1. Executes inside `prisma.$transaction`: lookup `BorrowRequest` by `:id`; if missing, return `404 REQUEST_NOT_FOUND`.
  2. Ownership check (`FR-11`, `FR-12`): if `request.borrowerId !== authenticatedUserId`, return `403 FORBIDDEN_OWNERSHIP`.
  3. Status check: if `request.status === 'EXPIRED'`, return `409 REQUEST_EXPIRED` (lost race to sweep or already expired). If status is `APPROVED`, `REJECTED`, or `CANCELLED`, return `409 REQUEST_NOT_CANCELLABLE`.
  4. **Exact 48h Boundary Enforcement (`BR-06`):** Check eligibility (`request.createdAt >= policyEffectiveAt`) and exact age (`now.getTime() - request.createdAt.getTime() >= 48 * 60 * 60 * 1000`, inclusive at exact 48h00m00s). If expired at boundary:
     - Atomically update `BorrowRequest` (`where: { id, status: PENDING } -> EXPIRED`), restore `EquipmentItem` (`where: { id: itemId, status: RESERVED } -> AVAILABLE`), and write `AuditLog` (`action: "REQUEST_EXPIRED"`, `performedById: SYSTEM_ACTOR_ID`, `details: { requestId, itemId, fromStatus: "PENDING", toStatus: "EXPIRED", actorMode: "SYSTEM_AUTOMATED" }`).
     - Wait: if a concurrent sweep won the conditional `updateMany` (`count === 0`), return `409 REQUEST_NOT_CANCELLABLE` / `409 REQUEST_EXPIRED` cleanly without overwriting item state. Otherwise commit expiry and return `409 REQUEST_EXPIRED` (`"This request exceeded the 48-hour validity window and has expired."`).
  5. Conditional cancellation (`updateMany where: { id, status: PENDING } -> CANCELLED` and `equipmentItem.updateMany where: { id: itemId, status: RESERVED } -> AVAILABLE`): if `count !== 1` due to concurrent reject/checkout/sweep race, throw rollback `409 REQUEST_NOT_CANCELLABLE` leaving DB consistent.
  6. Writes atomic `AuditLog` (`entityType: "BorrowRequest"`, `entityId: request.itemId`, `action: "REQUEST_CANCELLED"`, `performedById: authenticatedUserId`, `details: { requestId, itemId, fromStatus: "PENDING", toStatus: "CANCELLED", actorMode: "USER_ACTION" }`).
- **Success Response (`200 OK`):** Updated request (`status: "CANCELLED"`) with updated item (`status: "AVAILABLE"`).

---

### 2.3 `F-04` (Walk-in & Reject): Walk-in Checkout, Request Rejection & Shared Quota Lock (`FR-15`, `FR-16`)

#### `GET /api/v1/custodian/borrowers`
- **Access:** `CUSTODIAN` only.
- **Behavior:** Returns active users with `role = BORROWER` (`isActive = true`) (`{ id, fullName, email, studentOrStaffId }`), ordered by `fullName asc`, used to populate the Walk-in Checkout borrower selector. (`seed_user_system` has `isActive = false` and `role = CUSTODIAN`, so it never appears in borrower lists.)

#### `POST /api/v1/custodian/requests/:id/reject`
- **Access:** `CUSTODIAN` only.
- **Request Body:** `{ "rejectionReason": string }`
- **Validation, 48h Boundary & Race Rules:**
  1. `rejectionReason` must be a non-empty trimmed string (1–500 chars); missing or blank returns `400 INVALID_REJECTION_REASON`.
  2. Executes inside `prisma.$transaction`: lookup `BorrowRequest` by `:id` (`404 REQUEST_NOT_FOUND` if missing).
  3. If `request.status === 'EXPIRED'`, return `409 REQUEST_EXPIRED`; if status !== `PENDING`, return `409 REQUEST_NOT_PENDING`.
  4. **Exact 48h Boundary Check (`request.createdAt >= policyEffectiveAt && age >= 48h`):** If expired at boundary, atomically commit `BorrowRequest -> EXPIRED`, `EquipmentItem -> AVAILABLE`, and `AuditLog` (`REQUEST_EXPIRED`, `performedById: SYSTEM_ACTOR_ID`, `actorMode: "SYSTEM_AUTOMATED"`), then reject with `409 REQUEST_EXPIRED`.
  5. Conditional updates (`BorrowRequest -> REJECTED` with `rejectionReason`, `EquipmentItem -> AVAILABLE`; if concurrent race yields `count !== 1`, throw rollback `409 REQUEST_NOT_PENDING`).
  6. Writes atomic `AuditLog` (`entityType: "BorrowRequest"`, `entityId: request.itemId`, `action: "REQUEST_REJECTED"`, `performedById: custodianId`, `details: { requestId, itemId, fromStatus: "PENDING", toStatus: "REJECTED", rejectionReason, actorMode: "CUSTODIAN_ACTION" }`).
- **Success Response (`200 OK`):** Updated request (`status: "REJECTED"`, `rejectionReason`) with item (`status: "AVAILABLE"`).

#### Normal Checkout `POST /api/v1/custodian/checkouts` — 48h Expiry Boundary Extension
- Retains Lab 7 7-phase precedence (`401 -> 403 -> Phase 3 duration shape/lower-bound -> Phase 4 lookup -> Phase 5 state eligibility -> Phase 6 category maxDays -> Phase 7 atomic allocation`) AND adds two atomic guarantees inside the checkout transaction:
  1. **Phase 5 Expiry Boundary:** If an eligible (`createdAt >= policyEffectiveAt`) `PENDING` request has `age >= 48h` before Phase 6/7 allocation, commit `BorrowRequest -> EXPIRED`, `EquipmentItem -> AVAILABLE`, and `AuditLog` (`REQUEST_EXPIRED`, `performedById: SYSTEM_ACTOR_ID`, `actorMode: "SYSTEM_AUTOMATED"`), then return `409 REQUEST_EXPIRED`. If a request is already `EXPIRED` or lost a concurrent sweep race, return `409 CONCURRENT_CHECKOUT_CONFLICT` (`"Checkout failed: the request has expired or is no longer pending."`).
  2. **Audit Write:** Committed checkout writes atomic `AuditLog` (`entityType: "Loan"`, `entityId: item.id`, `action: "CHECKOUT_RECORDED"`, `performedById: custodianId`, `details: { requestId, loanId: loan.id, itemId: item.id, borrowerId, loanDurationDays: effectiveDays, fromStatus: "RESERVED", toStatus: "CHECKED_OUT", actorMode: "CUSTODIAN_ACTION" }`).

#### `POST /api/v1/custodian/checkouts/walk-in` — Cross-Instance Database-Backed `BR-04` Quota Lock
- **Access:** `CUSTODIAN` only (`BR-03`).
- **Request Body:** `{ "borrowerId": string, "itemId": string, "checkoutNotes"?: string, "loanDurationDays"?: number | null }`
- **Cross-Instance Database Serialization & Zero-Mutation Precedence:**
  1. **Payload & Lower-Bound Check:** Validate `borrowerId` and `itemId` are non-empty strings (`400 INVALID_PAYLOAD`), `checkoutNotes` is string/null/undefined (`400 INVALID_CHECKOUT_NOTES`), and `loanDurationDays` passes `validateLoanDurationInput` (`400 INVALID_LOAN_DURATION`).
  2. **Borrower Validation:** Verify `borrowerId` exists (`404 BORROWER_NOT_FOUND`), `role === 'BORROWER'`, and `isActive === true` (`400 INVALID_BORROWER`).
  3. **Database-Backed Row Lock Shared Across Both Admission Paths (Multi-Instance Safe):** Both `POST /api/v1/requests` and `POST /api/v1/custodian/checkouts/walk-in` share an identical PostgreSQL transaction-scoped row lock as the very first statement inside `prisma.$transaction`:
     ```sql
     SELECT id FROM "User" WHERE id = $1 FOR UPDATE
     ```
     (invoked via a shared database helper `lockBorrowerInTransaction(tx, borrowerId)` using `tx.$queryRaw`). Because PostgreSQL holds the row lock until transaction commit/rollback, two concurrent requests or mixed request + walk-in calls targeting *different* equipment items serialize deterministically **across multiple Cloud Run instances, multiple Node processes, and independent Prisma clients** — with zero reliance on in-memory process queues.
  4. **No Preliminary Commit Outside Transaction:** Walk-in checkout does **NOT** run any separate pre-transaction sweep. Any rejected walk-in (`400`, `404`, `409`) rolls back cleanly with **strictly zero DB mutations**.
  5. **Atomic Single-Transaction Evaluation (`prisma.$transaction`):**
     - **Acquire Row Lock (`lockBorrowerInTransaction(tx, borrowerId)`):** Serializes concurrent admissions for `borrowerId` across all processes.
     - **Quota Check (`BR-04`):** Inside the locked transaction, count `PENDING` requests + open loans (`status IN ['ACTIVE', 'OVERDUE']`) for `borrowerId`. If `>= 3`, abort and return `400 EXCEEDS_ACTIVE_QUOTA` (zero mutations).
     - **Item Availability (`BR-01`):** Lookup `EquipmentItem` by `itemId` (`404 ITEM_NOT_FOUND` if missing). Must be strictly `AVAILABLE` (`400 ITEM_NOT_AVAILABLE` if `RESERVED`/`CHECKED_OUT`/`MAINTENANCE`/`RETIRED`).
     - **Category Max Check (`BR-05` v2):** `resolveLoanDurationDays(item.category, requestedDays)` — throws `400 INVALID_LOAN_DURATION` if `loanDurationDays > maxDays` with zero mutation.
     - **Conditional Allocation & Audit:** `equipmentItem.updateMany({ where: { id: itemId, status: AVAILABLE }, data: { status: CHECKED_OUT } })` (`409 CONCURRENT_CHECKOUT_CONFLICT` if `count !== 1`), `loan.create({ requestId: null, ... })`, and atomic `AuditLog` (`entityType: "Loan"`, `entityId: itemId`, `action: "WALKIN_CHECKOUT"`, `performedById: custodianId`, `details: { loanId: loan.id, itemId, borrowerId, loanDurationDays: effectiveDays, fromStatus: "AVAILABLE", toStatus: "CHECKED_OUT", actorMode: "CUSTODIAN_ACTION" }`).
- **Success Response (`201 Created`):** Created `Loan` record including `loanDurationDays`, `item`, `borrower`, and `custodian`.

---

### 2.4 `F-05`: Equipment Return & Condition Assessment (`FR-17`, `BR-07`)

#### `POST /api/v1/custodian/returns`
- **Access:** `CUSTODIAN` only.
- **Request Body:** `{ "loanId": string, "returnCondition": "NEW" | "GOOD" | "FAIR" | "DAMAGED", "returnNotes"?: string }`
- **Validation & Business Rules:**
  1. `loanId` must be a non-empty string (`400 INVALID_PAYLOAD`).
  2. `returnCondition` must be one of `NEW | GOOD | FAIR | DAMAGED`; missing or invalid returns `400 INVALID_RETURN_CONDITION`.
  3. `returnNotes`, if present and non-null, must be a string (trimmed max 500 chars; otherwise `400 INVALID_PAYLOAD`).
  4. Executes inside `prisma.$transaction`: lookup `Loan` by `loanId` (`404 LOAN_NOT_FOUND` if missing).
  5. **Unidirectional State Machine (`BR-07`):** Only `ACTIVE` or `OVERDUE` loans may be returned. If `loan.status === 'RETURNED'`, abort with `409 LOAN_ALREADY_RETURNED` and zero DB mutation.
  6. **Atomic Return Transition & Audit:** Conditional `loan.updateMany({ where: { id: loanId, status: { in: ['ACTIVE', 'OVERDUE'] } } })` sets `status = RETURNED`, `returnedAt = now`, `returnCondition`, `returnNotes` (`409 LOAN_ALREADY_RETURNED` if `count !== 1`). Updates `EquipmentItem.condition = returnCondition` and `EquipmentItem.status = returnCondition === 'DAMAGED' ? 'MAINTENANCE' : 'AVAILABLE'`. Writes atomic `AuditLog` (`entityType: "Loan"`, `entityId: loan.itemId`, `action: "LOAN_RETURNED"`, `performedById: custodianId`, `details: { loanId, itemId: loan.itemId, returnCondition, nextItemStatus, returnNotes, fromStatus: loan.status, toStatus: "RETURNED", actorMode: "CUSTODIAN_ACTION" }`).
- **Success Response (`200 OK`):** Updated `Loan` with updated `item` (`status`, `condition`).

---

### 2.5 `F-06`: Due Date Enforcement, Overdue Tracking & 48h Expiration (`FR-18`, `BR-05`, `BR-06`)

#### Read-Only Enforcement Guarantee
- Ordinary read endpoints (`GET /api/v1/items`, `GET /api/v1/items/:id`, `GET /api/v1/requests/my`, `GET /api/v1/custodian/requests`, `GET /api/v1/custodian/borrowers`, `GET /api/v1/custodian/logs`) are **strictly read-only**: they NEVER mutate `BorrowRequest` or `Loan` statuses or insert `AuditLog` rows.
- When returning open loans (`ACTIVE` + `OVERDUE`) in `GET /api/v1/requests/my` and `GET /api/v1/custodian/requests`, the backend computes transient display flags dynamically (`isOverdue: loan.status === 'OVERDUE' || loan.dueDate.getTime() < now.getTime()`, `daysOverdue: isOverdue ? Math.max(1, Math.ceil((now - dueDate) / DAY_MS)) : 0`) without side-effect writes.
- Active Quota (`BR-04`) counts `BorrowRequest(PENDING)` + `Loan(ACTIVE | OVERDUE)` uniformly across both `POST /api/v1/requests`, `POST /api/v1/custodian/checkouts/walk-in`, and `GET /api/v1/requests/my` (`activeQuota = pendingCount + openLoanCount`).

#### Explicit Persisted Maintenance Endpoints, Protected Loans & Accountable Actors
1. **`POST /api/v1/custodian/loans/sync-overdue`** (`CUSTODIAN` only):
   - Finds `Loan` rows where `status = ACTIVE` and `dueDate < now`.
   - Protected historical fixtures (`loan.id === 'seed_loan_checked_out'` OR `loan.checkedOutAt < policyEffectiveAt`) are **exempt** and counted in `skippedProtectedCount` without mutating DB so `seed_loan_checked_out` remains intact during rollout and live verification.
   - Each eligible past-due loan executes inside its own `prisma.$transaction` using conditional `loan.updateMany({ where: { id: loan.id, status: 'ACTIVE' }, data: { status: 'OVERDUE' } })`.
   - **Rollback & No-Duplicate-Audit Guarantee:** Only if `loan.updateMany` returns `count === 1` does the transaction write one `AuditLog` (`entityType: "Loan"`, `entityId: loan.itemId`, `action: "LOAN_MARKED_OVERDUE"`, `performedById: custodianId`, `details: { loanId: loan.id, itemId: loan.itemId, borrowerId: loan.borrowerId, fromStatus: "ACTIVE", toStatus: "OVERDUE", dueDate: loan.dueDate.toISOString(), actorMode: "CUSTODIAN_TRIGGERED" }`). If `count === 0` (lost concurrent race to return or another sync), the transaction aborts/skips cleanly with **zero** audit writes and zero duplicate audits.
   - Returns `200 OK` with `{ overdueCount, updatedLoanIds, skippedProtectedCount }`.
2. **`POST /api/v1/custodian/requests/expire-stale`** (`CUSTODIAN` only):
   - Evaluates `cutoff = new Date(now.getTime() - 48 * 60 * 60 * 1000)` and respects `policyEffectiveAt` (`createdAt >= policyEffectiveAt`).
   - Retained pre-rollout reservations (`createdAt < policyEffectiveAt`, e.g., Lab 5/Lab 6 `CPE-OSC-002` and `CPE-FPG-001`) are **never** expired by this sweep.
   - Each candidate request executes inside its own `prisma.$transaction`:
     - Conditionally updates `BorrowRequest` (`where: { id, status: PENDING } -> EXPIRED`).
     - Conditionally updates `EquipmentItem` (`where: { id: itemId, status: RESERVED } -> AVAILABLE`).
     - **Explicit Partial-Update Rollback Guarantee:** If EITHER `borrowRequestUpdate.count !== 1` OR `equipmentItemUpdate.count !== 1` (for example, lost concurrent race or state mismatch where request succeeded alone), the transaction immediately throws an internal rollback sentinel so PostgreSQL rolls back the entire per-item transaction — guaranteeing zero partial mutation and zero orphan/duplicate `AuditLog` rows.
     - Only when both `count === 1` does the transaction write one `AuditLog` (`entityType: "BorrowRequest"`, `entityId: request.itemId`, `action: "REQUEST_EXPIRED"`, `performedById: custodianId` [with `actorMode: "CUSTODIAN_TRIGGERED"` when invoked via custodian endpoint, or `SYSTEM_ACTOR_ID` `seed_user_system` with `actorMode: "SYSTEM_AUTOMATED"` when enforced by automatic boundary check — **never** attributed to the borrower], `details: { requestId: request.id, itemId: request.itemId, fromStatus: "PENDING", toStatus: "EXPIRED", expiredAfterHours: 48, actorMode }`).
   - Returns `200 OK` with `{ expiredCount, expiredRequestIds, skippedProtectedCount }`.

---

### 2.6 `F-07`: Catalog Search, Filter & Authoritative Response Contract (`FR-19`, `NFR-04`, `NFR-06`)

#### `GET /api/v1/items?search=&category=&status=`
- **Access:** Authenticated `BORROWER` or `CUSTODIAN`. Strictly read-only.
- **Query Parameters:**
  - `search` (optional trimmed string): case-insensitive substring match (`mode: 'insensitive'`) across `name`, `assetTag`, `modelNumber`, `description`.
  - `category` (optional trimmed string): case-insensitive category match when present and not `'ALL'`.
  - `status` (optional string): must be valid `ItemStatus` (`AVAILABLE`, `RESERVED`, `CHECKED_OUT`, `MAINTENANCE`, `RETIRED`); invalid values return `400 INVALID_STATUS_FILTER`.
- **Authoritative Single Response Shape:**
  - `data`: `EquipmentItem[]` — array of matching catalog items ordered by `[category asc, assetTag asc]`, each with `id`, `assetTag`, `name`, `category`, `modelNumber`, `condition`, `status`, and `loanPolicy: { defaultDays, minDays, maxDays }`. Preserves 100% Sprint 1 compatibility on both unfiltered and filtered calls.
  - `meta`: `{ total: number, categories: string[], timestamp: string }` — where `meta.total` is `data.length` and `meta.categories` is the sorted list of all distinct equipment categories present across the inventory so the UI populates the Category filter `<select>` reliably even when active filters return a subset or zero matches.
- **Performance Target (`NFR-04`):** 95th percentile local response latency `< 200 ms` across `>= 50` seeded items.

---

## 3. Sprint 3 Detailed Contract (`F-08`: `FR-20`, `FR-21`, `BR-08`, `NFR-05`)

### 3.1 Append-Only `AuditLog` Persistence & Accountable Actor Contract (`FR-20` — Delivered in Deliverable 2)
Because `prisma/schema.prisma` binds `AuditLog.entityId` via foreign key to `EquipmentItem.id`, every audit entry stores:
- `entityType`: `'EquipmentItem' | 'BorrowRequest' | 'Loan'`
- `entityId`: referenced `EquipmentItem.id`
- `action`: Complete set of all 10 domain state transitions:
  1. `ITEM_CREATED` (`EquipmentItem` registered)
  2. `ITEM_STATUS_UPDATED` (`EquipmentItem` status toggled `AVAILABLE|MAINTENANCE|RETIRED`)
  3. `REQUEST_SUBMITTED` (`BorrowRequest` created, `EquipmentItem AVAILABLE -> RESERVED`)
  4. `REQUEST_CANCELLED` (`BorrowRequest PENDING -> CANCELLED`, `EquipmentItem RESERVED -> AVAILABLE`)
  5. `REQUEST_REJECTED` (`BorrowRequest PENDING -> REJECTED`, `EquipmentItem RESERVED -> AVAILABLE`)
  6. `REQUEST_EXPIRED` (`BorrowRequest PENDING -> EXPIRED`, `EquipmentItem RESERVED -> AVAILABLE`)
  7. `CHECKOUT_RECORDED` (`BorrowRequest PENDING -> APPROVED`, `Loan ACTIVE` created, `EquipmentItem RESERVED -> CHECKED_OUT`)
  8. `WALKIN_CHECKOUT` (direct `Loan ACTIVE` created, `EquipmentItem AVAILABLE -> CHECKED_OUT`)
  9. `LOAN_MARKED_OVERDUE` (`Loan ACTIVE -> OVERDUE`)
  10. `LOAN_RETURNED` (`Loan ACTIVE|OVERDUE -> RETURNED`, `EquipmentItem -> AVAILABLE|MAINTENANCE`)
- `details`: sanitized JSON string capturing subject IDs (`itemId`, plus `requestId` and/or `loanId` when applicable), `fromStatus`, `toStatus`, `actorMode` (`USER_ACTION` | `CUSTODIAN_ACTION` | `CUSTODIAN_TRIGGERED` | `SYSTEM_AUTOMATED`), and sanitized notes/reason (zero credentials or tokens).
- `performedById`: Accountable `User.id` — authenticated user for user/custodian actions, authenticated custodian for custodian-triggered sweep actions, or `seed_user_system` (`isActive: false`, login-blocked system actor) for automated system/boundary transitions.
- **Atomicity & Distinction of `4xx` Outcomes:**
  1. **Rejected No-Op Operations (`400`/`401`/`403`/`404`, or `409` with no committed transition such as duplicate checkout/return/status conflict):** Entire transaction rolls back (or aborts pre-write) with **strictly zero DB mutations and zero `AuditLog` rows written**.
  2. **Committed Boundary Expiry (`409 REQUEST_EXPIRED` on Cancel/Reject/Checkout at `>= 48h`):** The system commits the boundary expiry transition (`PENDING -> EXPIRED`, `RESERVED -> AVAILABLE`) inside its transaction along with **exactly one `REQUEST_EXPIRED` `AuditLog` row** (attributed to `seed_user_system`), then rejects the caller's requested action with `409 REQUEST_EXPIRED` and writes **zero** `REQUEST_CANCELLED` / `REQUEST_REJECTED` / `CHECKOUT_RECORDED` rows.

### 3.2 `GET /api/v1/custodian/logs` (`FR-20` — Delivered in Deliverable 2)
- **Access:** `CUSTODIAN` only (`401` unauthenticated, `403 FORBIDDEN_ROLE` for Borrower). Strictly read-only.
- **Query Parameters:**
  - `action` (optional string): exact filter by audit action name.
  - `itemId` (optional string): exact filter by `EquipmentItem.id`.
  - `limit` (optional integer, default `50`, validated integer `1..200`; non-integer or out-of-range returns `400 INVALID_QUERY`).
- **Response (`200 OK`):** Array of `AuditLog` rows ordered by `timestamp desc`, including `performedBy: { id, fullName, email, role }` and `item: { id, assetTag, name, category }`.

### 3.3 `GET /api/v1/custodian/reports/summary` (`FR-21` — Final Delivery contract)

- **Access:** Existing authentication and `CUSTODIAN` role middleware. Missing credentials return `401 UNAUTHENTICATED`, invalid or expired credentials return `401 INVALID_TOKEN`, revoked credentials return `401 TOKEN_REVOKED`, and a signed-in Borrower receives `403 FORBIDDEN_ROLE`. Authentication and role failures use the existing middleware error shape and disclose no report data.
- **Request:** Bodyless GET with no query parameters. After the access checks, supplied query parameters return `400 INVALID_QUERY`. A report read failure returns `500 INTERNAL_ERROR` with a generic message and no report data.
- **Read model:** Compute the metrics from one consistent snapshot of `EquipmentItem` and `Loan` records. Use one UTC timestamp per request for time-based comparisons and the response timestamp. The endpoint performs no writes, creates no audit events, and does not run request expiry or overdue sync. Historical protected fixtures follow the same read rules and stay intact.
- **Inventory:** `inventory.totalItems` counts all items. `inventory.byStatus` always includes all five status keys with zeroes for absent statuses. `inventory.byCategory` contains one `{ category, count }` row per stored category, sorted by category ascending, counting items of every status including maintenance and retired.
- **Utilization:** `utilization.checkedOutItems` counts items with status `CHECKED_OUT`. `utilization.deployableItems` includes `AVAILABLE`, `RESERVED`, and `CHECKED_OUT` only. `utilization.ratio` is the numeric fraction `checkedOutItems / deployableItems` in `[0, 1]`, with `0` for a zero denominator. The dashboard converts the fraction to a percentage for display.
- **Overdue loans:** `overdueLoanCount` counts every `OVERDUE` loan plus each `ACTIVE` loan with `dueDate < timestamp`. Exclude `RETURNED` loans. An active loan due exactly at the timestamp is not overdue. A protected historical active loan can count in this read without a persisted state change.
- **Ranking:** `topBorrowedItems` contains up to five items with at least one historical `Loan`, ordered by `loanCount` descending and `assetTag` ascending on ties. Each persisted loan counts once, including walk-ins and loans that have been returned. Retired items can appear with historical loans. Pending or rejected requests contribute no count. Fields are `assetTag`, `name`, `category`, and `loanCount`. Borrower identities, individual loan records, and notes are excluded.

**Response (`200 OK` with empty inventory and no loan history):**

```json
{
  "success": true,
  "data": {
    "inventory": {
      "totalItems": 0,
      "byStatus": {
        "AVAILABLE": 0,
        "RESERVED": 0,
        "CHECKED_OUT": 0,
        "MAINTENANCE": 0,
        "RETIRED": 0
      },
      "byCategory": []
    },
    "utilization": { "checkedOutItems": 0, "deployableItems": 0, "ratio": 0 },
    "overdueLoanCount": 0,
    "topBorrowedItems": []
  },
  "meta": { "timestamp": "2026-12-08T12:00:00.000Z" }
}
```

---

## 4. UI Specification Additions (Sprint 2 & Sprint 3)

1. **`Catalog.tsx` (`F-07`):**
   - Adds a responsive filter toolbar above the catalog grid: search input (`placeholder="Search name, asset tag, model..."`), Category `<select>` (populated from `meta.categories`), and Availability Status `<select>` plus Reset button.
   - Displays `"No matching equipment found"` empty state when filters return 0 items while keeping Category dropdown options intact from `meta.categories`.
2. **`MyRequests.tsx` (`F-03` Cancel & `F-06` Overdue):**
   - Adds **"Cancel Request"** button on rows where `status === 'PENDING'` with optimistic lock/disabled state and feedback alert.
   - Displays status badges for `PENDING`, `APPROVED`, `REJECTED` (showing `rejectionReason`), `CANCELLED`, `EXPIRED`.
   - Displays high-contrast **"OVERDUE (N days)"** warning badge on overdue loans.
3. **`CustodianDesk.tsx` (`F-04`, `F-05`, `F-06`, `F-02` Manage, `F-08` Logs):**
   - Sub-navigation tabs inside Custodian workspace: **Operations Desk**, **Inventory Manager**, and **Audit History** (responsive wrap on 375px viewports).
   - **Operations Desk:**
     - **"+ Walk-in Checkout"** modal: borrower selector (`GET /api/v1/custodian/borrowers`), available item selector (showing category `loanPolicy` bounds), bounded `loanDurationDays` input with `Asia/Bangkok` preview guard (`Lab 7`), and optional notes.
     - Pending requests table: **"Approve & Checkout"** button + **"Reject"** button opening reason modal (`POST /api/v1/custodian/requests/:id/reject`) + **"Run 48h Expiration Check"** (`POST /api/v1/custodian/requests/expire-stale`) & **"Sync Overdue Status"** (`POST /api/v1/custodian/loans/sync-overdue`) maintenance triggers.
     - Active & Overdue Loans table: shows `OVERDUE` badge + **"Process Return"** button opening modal (`returnCondition` select `NEW|GOOD|FAIR|DAMAGED`, `returnNotes`).
   - **Inventory Manager (`F-02`):**
     - **"Add Equipment"** form (`assetTag`, `name`, `category`, `serialNumber`, `modelNumber`, `condition`, `description`) calling `POST /api/v1/custodian/items`.
     - Inventory status table allowing `AVAILABLE` / `MAINTENANCE` / `RETIRED` toggles (`PATCH /api/v1/custodian/items/:id/status`), disabling status change controls on `RESERVED` or `CHECKED_OUT` items (with backend `409` enforcement).
   - **Audit History (`F-08` — Sprint 3 Phase 1):**
     - Filterable timeline table (`action` filter covering all 10 actions + refresh) backed by `GET /api/v1/custodian/logs` showing timestamp, action badge, asset tag, actor (`performedBy`, showing `System Automation` cleanly for `seed_user_system`), and summary details.
   - **Analytics (`F-08` Phase 2):** Add a Custodian-only workspace tab. On entry it loads the report and displays the status and category breakdowns, utilization percentage, overdue count, and ranked hardware. Provide a loading indicator, explicit empty category/ranking messages, and an error message with a retry control. Failed requests must not be presented as zero-valued results. The panel and its controls remain usable without page-level horizontal overflow at 375, 768, and 1280 px.

---

## 5. Numbered Acceptance Criteria & Definition of Done

### Sprint 2 Acceptance Criteria (`AC-S2-01` – `AC-S2-22`)
- **AC-S2-01 (`FR-07`):** Custodian creates new item via `POST /api/v1/custodian/items` -> `201`, item appears in catalog with `loanPolicy`, and atomic `ITEM_CREATED` audit log saved.
- **AC-S2-02 (`FR-07`):** Duplicate `assetTag` or `serialNumber` returns `409 DUPLICATE_ASSET` with zero mutation; Borrower returns `403`.
- **AC-S2-03 (`FR-08`):** Custodian switches `AVAILABLE` item to `MAINTENANCE` or `RETIRED` via `PATCH /api/v1/custodian/items/:id/status` -> `200`, preventing new borrow requests (`400 ITEM_NOT_AVAILABLE`), and writes `ITEM_STATUS_UPDATED`.
- **AC-S2-04 (`FR-08`):** Changing status of a `RESERVED` or `CHECKED_OUT` item returns `409 ITEM_STATUS_CONFLICT` with zero mutation.
- **AC-S2-05 (`FR-12`):** Borrower cancels own eligible `PENDING` request via `POST /api/v1/requests/:id/cancel` -> request `CANCELLED`, item restored to `AVAILABLE`, quota freed, `REQUEST_CANCELLED` audited.
- **AC-S2-06 (`FR-12`, `FR-11`, `BR-06`):** Cancelling another borrower's request returns `403 FORBIDDEN_OWNERSHIP`; cancelling non-pending returns `409 REQUEST_NOT_CANCELLABLE`; cancelling a post-rollout request at `>= 48h` commits atomic `EXPIRED` + `AVAILABLE` + `seed_user_system` audit and returns `409 REQUEST_EXPIRED`.
- **AC-S2-07 (`FR-16`):** Custodian rejects eligible `PENDING` request with `rejectionReason` -> request `REJECTED`, item restored to `AVAILABLE`, `rejectionReason` visible in borrower history, `REQUEST_REJECTED` audited.
- **AC-S2-08 (`FR-16`, `BR-06`):** Missing/blank `rejectionReason` returns `400 INVALID_REJECTION_REASON`; rejecting non-pending returns `409`; rejecting an eligible request at `>= 48h` expires atomically and returns `409 REQUEST_EXPIRED`.
- **AC-S2-09 (`FR-15`, `BR-01`, `BR-05`):** Custodian executes walk-in checkout of `AVAILABLE` item for active borrower with optional `loanDurationDays` -> `201`, `Loan` created (`requestId: null`, `custodianId` recorded), item becomes `CHECKED_OUT`, `WALKIN_CHECKOUT` audited.
- **AC-S2-10 (`FR-15`, `BR-04`, `BR-05`):** Both `POST /api/v1/requests` and `POST /api/v1/custodian/checkouts/walk-in` serialize per borrower via PostgreSQL `SELECT ... FOR UPDATE` row locking inside `prisma.$transaction` (holding across multiple Cloud Run instances/DB clients), enforce `PENDING + ACTIVE + OVERDUE < 3` (`400 EXCEEDS_ACTIVE_QUOTA`), and reject unavailable items (`400/409`) or over-max durations (`400 INVALID_LOAN_DURATION`) with **strictly zero DB/audit mutations**.
- **AC-S2-11 (`FR-17`):** Custodian returns `ACTIVE` or `OVERDUE` loan with `NEW`/`GOOD`/`FAIR` -> loan `RETURNED`, `returnedAt` saved, item becomes `AVAILABLE` with updated `condition`, `LOAN_RETURNED` audited.
- **AC-S2-12 (`FR-17`):** Custodian returns loan with `DAMAGED` -> loan `RETURNED`, item becomes `MAINTENANCE` (`condition: DAMAGED`), `LOAN_RETURNED` audited.
- **AC-S2-13 (`FR-17`, `BR-07`):** Duplicate return on already `RETURNED` loan returns `409 LOAN_ALREADY_RETURNED` with zero DB/audit mutation.
- **AC-S2-14 (`FR-18`, `BR-05`):** Read endpoints dynamically surface `isOverdue`/`daysOverdue` without mutating DB; `POST /api/v1/custodian/loans/sync-overdue` preserves retained historical `seed_loan_checked_out` while persisting eligible past-due `ACTIVE -> OVERDUE` transitions once per loan with atomic `LOAN_MARKED_OVERDUE` audit logs (no duplicate audits); overdue loans count toward `BR-04` quota across both admission paths.
- **AC-S2-15 (`BR-06`):** Ordinary reads remain strictly read-only. Post-rollout `PENDING` requests at `< 48h` (`47h59m59s`) remain `PENDING`; requests at `>= 48h` (exact `48h00m00s` inclusive and later) expire atomically (`EXPIRED` + `AVAILABLE` + `REQUEST_EXPIRED` audit without misattributing to the borrower). Pre-rollout retained reservations (`createdAt < BR06_EFFECTIVE_AT`, protecting `CPE-OSC-002` and `CPE-FPG-001`) are preserved intact.
- **AC-S2-16 (`FR-19`):** `GET /api/v1/items?search=...&category=...&status=...` returns `data: EquipmentItem[]` with `loanPolicy` and `meta: { total, categories, timestamp }` while preserving Sprint 1 unfiltered contract.
- **AC-S2-17 (`NFR-04`):** `GET /api/v1/items` achieves p95 local latency `< 200 ms` across a dataset of `>= 50` items.
- **AC-S2-18 (`NFR-02`):** 100% of Sprint 2 & Sprint 3 endpoints reject unauthenticated callers (`401`) and unauthorized roles (`403`).
- **AC-S2-19 (`NFR-06`):** Catalog filter bar and Custodian Operations Desk render without horizontal overflow (`scrollWidth <= clientWidth`) at `375px`, `768px`, and `1280px`.
- **AC-S2-20..22 (Regression & E2E Continuity):** Sprint 1 authentication, `jti` revocation, request quota, and `BR-05` checkout continue passing alongside Sprint 2 workflows.

### Sprint 3 Acceptance Criteria (`AC-S3-01` – `AC-S3-06`)
- **AC-S3-01 (`FR-20`, `BR-08`):** Every committed domain transition across all 10 actions writes an atomic `AuditLog` row inside its transaction with subject IDs, `entityId`, and accountable `performedById` (`seed_user_system` for automated transitions, never the borrower on automated expiry). Purely rejected no-op requests write **0** `AuditLog` rows, whereas a committed `>= 48h` boundary expiry commits **1** `REQUEST_EXPIRED` (`seed_user_system`) row while returning `409 REQUEST_EXPIRED` with **0** cancel/reject/checkout audit rows.
- **AC-S3-02 (`FR-20`, `NFR-02`):** `GET /api/v1/custodian/logs` returns newest-first audit entries with actor & item metadata, supports `action`/`itemId`/`limit` filtering, and enforces `401` / `403` (`BORROWER` denied).
- **AC-S3-03 (`FR-20`, UI):** Custodian Audit History tab renders persisted audit events and updates live after operations.
- **AC-S3-04 (`NFR-05`):** Audit logs, returned loans, and inventory updates persist across fresh DB client reconnection / server restart and live Cloud Run verification.
- **AC-S3-05 (`FR-21` — Final Delivery):** The Custodian-only summary route returns the exact read-only report in §3.3, including consistent counts, time boundary, stable ranking, and empty results. Access and request failures return the specified status and disclose no report data. Verification: `API-S3-05`.
- **AC-S3-06 (`FR-21` — Final Delivery):** The Custodian Analytics panel presents the returned metrics and handles loading, empty data, errors and retry at the viewports in §4. The deployed workflow is independently verified on the assessed version. Verification: `UI-S3-02` and the Analytics case in `UAT-FINAL-01`.

### Definition of Done (Deliverable 2)
1. Contracts (`SPEC-S2-S3`, `STS-S2-S3`, `SRS-01`, `FEAT-01`, `SDS-SYS-01`, `TRACE-01`) merged on staging before implementation PR merges.
2. TDD RED -> GREEN evidence captured for Sprint 2 + Sprint 3 Phase 1 (`#68`).
3. `npm run build`, server Vitest/Supertest suite, client Vitest/RTL suite, `NFR-04` performance check, and Playwright Chromium E2E (including `375px`/`768px`/`1280px` responsiveness) pass 100% with zero skipped tests.
4. Reviewed PR merged to `main`, Docker CI green, GCP Cloud Run updated, and post-deployment live checks verify persistence while preserving protected Lab 5/6 fixtures (`CPE-OSC-002`, `CPE-FPG-001`, and `seed_loan_checked_out`) and storing zero secrets.
