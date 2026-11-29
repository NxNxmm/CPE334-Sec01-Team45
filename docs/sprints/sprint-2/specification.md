# Sprint 2 & Sprint 3 Software Design Specification, Contracts & Acceptance Criteria

## CPE Equipment & Hardware Inventory and Borrowing System (EquipFlow)

**Document ID:** `SPEC-S2-S3`  
**Version:** `1.0.0`  
**Status:** Proposed for Review (Contract-First — Issue `#67`)  
**Linked Issue:** `#67` (`[D2-1] Define Sprint 2 & Sprint 3 Contracts, Baseline Revision, and Traceability Matrix`)  
**Implementation Target Issue:** `#68` (`[D2-2]`)  
**Target Deliverable:** Project Deliverable 2 (Parts B & C — Due 29 November 2026)  

---

## 1. Scope & Continuity Baseline

### 1.1 Continuity Anchor
- **Accepted Sprint 1 Baseline:** Git tag `v0.1.0-sprint1` (commit `e661a209`), delivering `F-01`, `F-02` (read), `F-03` (submit/history), and `F-04` (core counter checkout).
- **Maintained Sprint 1 Release (Lab 7):** Git tag `v0.2.1-lab7` (commit `45606f438183e868cb0036c45387cfaed3f3b1c9`), Cloud Run revision `equipflow-00011-s8l`, introducing category-based loan duration policy (`BR-05` v2) and custodian bounded override (`1..maxDays`).
- **Zero-Migration Database Guarantee:** `prisma/schema.prisma` already defines all Sprint 2 and Sprint 3 enums and tables:
  - `EquipmentItem.status` (`AVAILABLE`, `RESERVED`, `CHECKED_OUT`, `MAINTENANCE`, `RETIRED`)
  - `BorrowRequest.status` (`PENDING`, `APPROVED`, `REJECTED`, `CANCELLED`, `EXPIRED`) and `rejectionReason`
  - `Loan.status` (`ACTIVE`, `RETURNED`, `OVERDUE`), `returnedAt`, `returnNotes`, `returnCondition`, and nullable `requestId` (supporting walk-in loans)
  - `AuditLog` (`id`, `entityType`, `entityId`, `action`, `details`, `performedById`, `timestamp`)
  - Therefore, **no new Prisma migrations are required** for Sprint 2 or Sprint 3.

### 1.2 Allocation across Sprints (Deliverable 2)
- **Sprint 2 Full Delivery (Part B — Required Complete):** `F-02` (Manage: `FR-07`, `FR-08`), `F-03` (Cancel: `FR-12`), `F-04` (Walk-in & Reject: `FR-15`, `FR-16`), `F-05` (Return & Condition: `FR-17`, `BR-07`), `F-06` (Overdue & 48h Expiration: `FR-18`, `BR-05`, `BR-06`), `F-07` (Catalog Search & Filter: `FR-19`, `NFR-04`, `NFR-06`).
- **Sprint 3 Contracted Scope (Part C):**
  - **Phase 1 — Implemented & Tested in Deliverable 2 (`FR-20`, `BR-08`, `NFR-05`):** Append-only `AuditLog` persistence across all item/request/loan transitions + `GET /api/v1/custodian/logs` + Custodian Audit History UI tab.
  - **Phase 2 — Planned for Final Delivery before 13 Dec 2026 (`FR-21`):** `GET /api/v1/custodian/reports/summary` utilization dashboard & analytics UI + full system UAT/retest.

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
  3. Checks uniqueness of `assetTag` and `serialNumber` (plus Prisma `P2002` guard): collision returns `409 DUPLICATE_ASSET`.
- **Success Response (`201 Created`):** Created `EquipmentItem` with default status `AVAILABLE` and additive `loanPolicy` from `getLoanPolicyForCategory(category)`.
- **Audit Side Effect:** Writes `AuditLog` (`entityType: "EquipmentItem"`, `entityId: item.id`, `action: "ITEM_CREATED"`, `performedById: custodianId`).

#### `PATCH /api/v1/custodian/items/:id/status`
- **Access:** `CUSTODIAN` only.
- **Request Body:** `{ "status": "AVAILABLE" | "MAINTENANCE" | "RETIRED", "notes"?: string }`
- **Validation & Business Rules:**
  1. Allowed target values are strictly `AVAILABLE`, `MAINTENANCE`, and `RETIRED`. Any other value (e.g., `RESERVED`, `CHECKED_OUT`, arbitrary string) returns `400 INVALID_STATUS`.
  2. Item lookup by `:id`: missing item returns `404 ITEM_NOT_FOUND`.
  3. State conflict guard: if the item's current status is `RESERVED` or `CHECKED_OUT`, reject with `409 ITEM_STATUS_CONFLICT` (`"Cannot change status while item is reserved or checked out."`).
  4. Executes update inside `prisma.$transaction`, setting the new `status` and writing `AuditLog` (`entityType: "EquipmentItem"`, `entityId: item.id`, `action: "ITEM_STATUS_UPDATED"`, details `{ fromStatus, toStatus, notes }`).
- **Success Response (`200 OK`):** Updated `EquipmentItem` including `loanPolicy`.

---

### 2.2 `F-03` (Cancel): Borrower Cancel Pending Request (`FR-12`)

#### `POST /api/v1/requests/:id/cancel`
- **Access:** `BORROWER` only (`CUSTODIAN` receives `403 FORBIDDEN_ROLE`).
- **Validation & Ownership Precedence:**
  1. Lookup `BorrowRequest` by `:id`: if not found, return `404 REQUEST_NOT_FOUND`.
  2. Ownership check (`FR-11`, `FR-12`): if `request.borrowerId !== authenticatedUserId`, return `403 FORBIDDEN_OWNERSHIP`.
  3. State guard: request must be strictly `PENDING` (and not yet expired). If status is `APPROVED`, `REJECTED`, `CANCELLED`, or `EXPIRED`, return `409 REQUEST_NOT_CANCELLABLE`.
  4. Atomic `prisma.$transaction` updates `BorrowRequest.status = CANCELLED` (`where: { id, status: PENDING }`), reverts `EquipmentItem.status = AVAILABLE` (`where: { id: itemId, status: RESERVED }`), and appends `AuditLog` (`entityType: "BorrowRequest"`, `entityId: request.itemId`, `action: "REQUEST_CANCELLED"`, details `{ requestId }`).
- **Success Response (`200 OK`):** Updated request (`status: "CANCELLED"`) with updated item (`status: "AVAILABLE"`).

---

### 2.3 `F-04` (Walk-in & Reject): Walk-in Checkout & Request Rejection (`FR-15`, `FR-16`)

#### `GET /api/v1/custodian/borrowers`
- **Access:** `CUSTODIAN` only.
- **Behavior:** Returns active users with `role = BORROWER` (`{ id, fullName, email, studentOrStaffId }`), ordered by `fullName asc`, used to populate the Walk-in Checkout borrower selector.

#### `POST /api/v1/custodian/requests/:id/reject`
- **Access:** `CUSTODIAN` only.
- **Request Body:** `{ "rejectionReason": string }`
- **Validation & Business Rules:**
  1. `rejectionReason` must be a non-empty trimmed string (1–500 chars); missing or blank returns `400 INVALID_REJECTION_REASON`.
  2. Lookup `BorrowRequest` by `:id`: missing returns `404 REQUEST_NOT_FOUND`.
  3. State guard: must be strictly `PENDING`; otherwise return `409 REQUEST_NOT_PENDING`.
  4. Atomic `prisma.$transaction`: sets `BorrowRequest.status = REJECTED` and `rejectionReason`, reverts `EquipmentItem.status = AVAILABLE` (`where: { id: itemId, status: RESERVED }`), and appends `AuditLog` (`entityType: "BorrowRequest"`, `entityId: request.itemId`, `action: "REQUEST_REJECTED"`, details `{ requestId, rejectionReason }`).
- **Success Response (`200 OK`):** Updated request (`status: "REJECTED"`, `rejectionReason`) with item (`status: "AVAILABLE"`).

#### `POST /api/v1/custodian/checkouts/walk-in`
- **Access:** `CUSTODIAN` only (`BR-03`).
- **Request Body:** `{ "borrowerId": string, "itemId": string, "checkoutNotes"?: string, "loanDurationDays"?: number | null }`
- **Validation Precedence:**
  1. **Payload & Lower-Bound Check:** Validate `borrowerId` and `itemId` are non-empty strings (`400 INVALID_PAYLOAD`), `checkoutNotes` is string/null/undefined (`400 INVALID_CHECKOUT_NOTES`), and `loanDurationDays` passes `validateLoanDurationInput` (`400 INVALID_LOAN_DURATION` for `0`, negative, float, string, boolean).
  2. **Sweep:** Execute `expireStaleRequests` and `evaluateOverdueLoans` prior to quota/availability checks so expired reservations and overdue counts are authoritative.
  3. **Borrower Check:** Lookup `User` by `borrowerId`; missing returns `404 BORROWER_NOT_FOUND`. User must be `role === 'BORROWER'` and `isActive === true`, otherwise `400 INVALID_BORROWER`.
  4. **Quota Check (`BR-04`):** Count `PENDING` requests + open loans (`ACTIVE` or `OVERDUE`) for `borrowerId`. If `>= 3`, reject with `400 EXCEEDS_ACTIVE_QUOTA`.
  5. **Item Lookup & Availability (`BR-01`):** Lookup `EquipmentItem` by `itemId`; missing returns `404 ITEM_NOT_FOUND`. Item must be strictly `AVAILABLE`; otherwise reject (`400 ITEM_NOT_AVAILABLE` / `409 CONCURRENT_CHECKOUT_CONFLICT`).
  6. **Category Max Check (`BR-05` v2):** `resolveLoanDurationDays(item.category, requestedDays)` — throws `400 INVALID_LOAN_DURATION` if `loanDurationDays > maxDays` with zero state mutation.
  7. **Atomic Allocation:** Inside `prisma.$transaction`, conditionally update `EquipmentItem` (`where: { id: itemId, status: AVAILABLE } -> CHECKED_OUT`, `409 CONCURRENT_CHECKOUT_CONFLICT` if count !== 1), create `Loan` (`requestId: null`, `itemId`, `borrowerId`, `custodianId`, `status: ACTIVE`, `checkedOutAt = now`, `dueDate = checkedOutAt + effectiveDays * DAY_MS`, `checkoutNotes`), and append `AuditLog` (`entityType: "Loan"`, `entityId: itemId`, `action: "WALKIN_CHECKOUT"`, details `{ loanId, borrowerId, loanDurationDays: effectiveDays, dueDate }`).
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
  4. Lookup `Loan` by `loanId`: missing returns `404 LOAN_NOT_FOUND`.
  5. **Unidirectional State Machine (`BR-07`):** Only loans in `ACTIVE` or `OVERDUE` state may be returned. If `loan.status === 'RETURNED'`, reject with `409 LOAN_ALREADY_RETURNED` (`"Loan has already been returned and cannot be modified."`).
  6. **Atomic Return Transition:**
     - Conditional update `Loan` (`where: { id: loanId, status: { in: ['ACTIVE', 'OVERDUE'] } }`): sets `status = RETURNED`, `returnedAt = now`, `returnCondition`, `returnNotes`. If `count !== 1`, throw `409 LOAN_ALREADY_RETURNED`.
     - Computes next item status: `returnCondition === 'DAMAGED' ? 'MAINTENANCE' : 'AVAILABLE'`.
     - Updates `EquipmentItem`: sets `condition = returnCondition` and `status = nextItemStatus`.
     - Appends `AuditLog` (`entityType: "Loan"`, `entityId: loan.itemId`, `action: "LOAN_RETURNED"`, details `{ loanId, returnCondition, nextItemStatus, returnNotes }`).
- **Success Response (`200 OK`):** Updated `Loan` with updated `item` (`status`, `condition`).

---

### 2.5 `F-06`: Due Date Enforcement, Overdue Tracking & 48h Expiration (`FR-18`, `BR-05`, `BR-06`)

#### Overdue Evaluation (`evaluateOverdueLoans(now = new Date())`)
- Transitions every `Loan` where `status = ACTIVE` AND `dueDate < now` to `status = OVERDUE` inside a deterministic update call.
- Invoked automatically on `GET /api/v1/requests/my`, `GET /api/v1/custodian/requests`, `POST /api/v1/requests`, and `POST /api/v1/custodian/checkouts/walk-in`.
- Open-loan DTOs (`ACTIVE` + `OVERDUE`) returned by `GET /api/v1/requests/my` and `GET /api/v1/custodian/requests` include computed helper fields:
  - `isOverdue: boolean` (`loan.status === 'OVERDUE' || loan.dueDate.getTime() < now.getTime()`)
  - `daysOverdue: number` (`isOverdue ? Math.max(1, Math.ceil((now - dueDate) / DAY_MS)) : 0`)
- Active Quota (`BR-04`) counts `BorrowRequest(PENDING)` + `Loan(ACTIVE | OVERDUE)` so an overdue borrower cannot borrow extra hardware until overdue items are returned.

#### 48-Hour Pending Request Expiration (`BR-06`, `expireStaleRequests(now = new Date())`)
- Cutoff timestamp: `cutoff = new Date(now.getTime() - 48 * 60 * 60 * 1000)`.
- Finds all `BorrowRequest` rows where `status = PENDING` AND `createdAt <= cutoff`.
- For each stale request inside `prisma.$transaction`:
  - Conditionally updates `BorrowRequest` (`where: { id, status: PENDING }`) to `status = EXPIRED`.
  - Conditionally restores `EquipmentItem` (`where: { id: itemId, status: RESERVED }`) to `status = AVAILABLE`.
  - Appends `AuditLog` (`entityType: "BorrowRequest"`, `entityId: itemId`, `action: "REQUEST_EXPIRED"`, `performedById: request.borrowerId`, details `{ requestId, expiredAfterHours: 48 }`).
- Invoked automatically before catalog reads (`GET /api/v1/items`, `GET /api/v1/items/:id`), request submissions/reads, desk triage reads, and via explicit endpoint:
  - `POST /api/v1/custodian/requests/expire-stale` (`CUSTODIAN` only) → returns `200 OK` with `{ expiredCount, expiredRequestIds }`.

---

### 2.6 `F-07`: Catalog Search, Filter & Performance (`FR-19`, `NFR-04`, `NFR-06`)

#### `GET /api/v1/items?search=&category=&status=`
- **Access:** Authenticated `BORROWER` or `CUSTODIAN`.
- **Query Parameters:**
  - `search` (optional trimmed string): case-insensitive substring match (`mode: 'insensitive'`) across `name`, `assetTag`, `modelNumber`, `description`.
  - `category` (optional trimmed string): exact case-insensitive match when not `ALL` (or exact category string).
  - `status` (optional string): must be valid `ItemStatus` (`AVAILABLE`, `RESERVED`, `CHECKED_OUT`, `MAINTENANCE`, `RETIRED`); invalid values return `400 INVALID_STATUS_FILTER`.
- **Response:** Returns `{ items, categories }` (and/or existing `{ items }` array envelope preserving full Sprint 1/Lab 7 compatibility with `loanPolicy` attached to every item). Let's preserve exact response shape `data: items` or check `catalog.routes.ts`? To preserve 100% Sprint 1 compatibility, `GET /api/v1/items` keeps `data` as the filtered array of items (plus optional response metadata or keeping `data` as `EquipmentItem[]` — exact same contract as Sprint 1/Lab 7!).
- **Performance Target (`NFR-04`):** 95th percentile local response latency `< 200 ms` across `>= 50` seeded items.

---

## 3. Sprint 3 Detailed Contract (`F-08`: `FR-20`, `FR-21`, `BR-08`, `NFR-05`)

### 3.1 Append-Only `AuditLog` Persistence Contract (`FR-20` — Delivered in Deliverable 2)
Because `prisma/schema.prisma` binds `AuditLog.entityId` via foreign key to `EquipmentItem.id`, every audit entry stores:
- `entityType`: `'EquipmentItem' | 'BorrowRequest' | 'Loan'`
- `entityId`: referenced `EquipmentItem.id`
- `action`: `'REQUEST_SUBMITTED' | 'REQUEST_CANCELLED' | 'REQUEST_REJECTED' | 'REQUEST_EXPIRED' | 'CHECKOUT_RECORDED' | 'WALKIN_CHECKOUT' | 'LOAN_RETURNED' | 'ITEM_CREATED' | 'ITEM_STATUS_UPDATED'`
- `details`: sanitized JSON string (with target `requestId` / `loanId`, status transition, condition, or notes; zero passwords or tokens)
- `performedById`: authenticated `User.id`
- `timestamp`: server `now()`

### 3.2 `GET /api/v1/custodian/logs` (`FR-20` — Delivered in Deliverable 2)
- **Access:** `CUSTODIAN` only (`401` unauthenticated, `403 FORBIDDEN_ROLE` for Borrower).
- **Query Parameters:**
  - `action` (optional string): exact filter by audit action name.
  - `itemId` (optional string): exact filter by `EquipmentItem.id`.
  - `limit` (optional integer, default `50`, clamped/validated `1..200`; non-integer returns `400 INVALID_QUERY`).
- **Response (`200 OK`):** Array of `AuditLog` rows ordered by `timestamp desc`, including `performedBy: { id, fullName, email, role }` and `item: { id, assetTag, name, category }`.

### 3.3 `GET /api/v1/custodian/reports/summary` (`FR-21` — Planned for Final Delivery before 13 Dec 2026)
- **Access:** `CUSTODIAN` only.
- **Planned Scope:** Aggregated inventory counts by `ItemStatus`, utilization ratio (`CHECKED_OUT / deployable assets`), overdue loan count, and top borrowed items for the Final Delivery Custodial Analytics dashboard. Marked explicitly as remaining Sprint 3 scope for 13 December 2026.

---

## 4. UI Specification Additions (Sprint 2 & Sprint 3)

1. **`Catalog.tsx` (`F-07`):**
   - Adds a responsive filter toolbar above the catalog grid/table: text search input (`placeholder="Search name, asset tag, model..."`), Category `<select>`, and Availability Status `<select>` plus Clear Filters button.
   - Displays `"No matching equipment found"` empty state when filters return 0 items.
2. **`MyRequests.tsx` (`F-03` Cancel & `F-06` Overdue):**
   - Adds **"Cancel Request"** button on rows where `status === 'PENDING'` with optimistic lock/disabled state and success/error toast.
   - Displays status badges for `PENDING`, `APPROVED`, `REJECTED` (showing `rejectionReason`), `CANCELLED`, `EXPIRED`.
   - Displays high-contrast **"OVERDUE (N days)"** warning badge on overdue loans.
3. **`CustodianDesk.tsx` (`F-04`, `F-05`, `F-06`, `F-02` Manage, `F-08` Logs):**
   - Sub-navigation tabs inside Custodian workspace: **Operations Desk**, **Inventory Manager**, and **Audit History** (responsive wrap on 375px viewports).
   - **Operations Desk:**
     - **"+ Walk-in Checkout"** modal: borrower selector (`GET /api/v1/custodian/borrowers`), available item selector (showing category `loanPolicy` bounds), bounded `loanDurationDays` input with same `Asia/Bangkok` preview guard (`Lab 7`), and optional notes.
     - Pending requests table: **"Approve & Checkout"** button (existing Lab 7 modal) + **"Reject"** button opening reason modal (`POST /api/v1/custodian/requests/:id/reject`) + **"Run 48h Expiration Check"** button (`POST /api/v1/custodian/requests/expire-stale`).
     - Active & Overdue Loans table: shows `OVERDUE` badge + **"Process Return"** button opening modal (`returnCondition` select `NEW|GOOD|FAIR|DAMAGED`, `returnNotes`).
   - **Inventory Manager (`F-02`):**
     - **"Add Equipment"** form (`assetTag`, `name`, `category`, `serialNumber`, `modelNumber`, `condition`, `description`) calling `POST /api/v1/custodian/items`.
     - Inventory status table allowing `AVAILABLE` / `MAINTENANCE` / `RETIRED` toggles (`PATCH /api/v1/custodian/items/:id/status`), disabling status change controls on `RESERVED` or `CHECKED_OUT` items (with backend `409` enforcement).
   - **Audit History (`F-08` — Sprint 3 Phase 1):**
     - Filterable timeline table (`action` filter + refresh) backed by `GET /api/v1/custodian/logs` showing timestamp, action badge, asset tag, operator (`performedBy`), and summary details.

---

## 5. Numbered Acceptance Criteria & Definition of Done

### Sprint 2 Acceptance Criteria (`AC-S2-01` – `AC-S2-22`)
- **AC-S2-01 (`FR-07`):** Custodian creates new item via `POST /api/v1/custodian/items` -> `201`, item appears in catalog with `loanPolicy`.
- **AC-S2-02 (`FR-07`):** Duplicate `assetTag` or `serialNumber` returns `409 DUPLICATE_ASSET`; Borrower returns `403`.
- **AC-S2-03 (`FR-08`):** Custodian switches `AVAILABLE` item to `MAINTENANCE` or `RETIRED` via `PATCH /api/v1/custodian/items/:id/status` -> `200`, preventing new borrow requests (`400 ITEM_NOT_AVAILABLE`).
- **AC-S2-04 (`FR-08`):** Changing status of a `RESERVED` or `CHECKED_OUT` item returns `409 ITEM_STATUS_CONFLICT`.
- **AC-S2-05 (`FR-12`):** Borrower cancels own `PENDING` request via `POST /api/v1/requests/:id/cancel` -> request `CANCELLED`, item restored to `AVAILABLE`, borrower quota freed.
- **AC-S2-06 (`FR-12`, `FR-11`):** Borrower attempting to cancel another borrower's request receives `403 FORBIDDEN_OWNERSHIP`; cancelling non-pending request receives `409 REQUEST_NOT_CANCELLABLE`.
- **AC-S2-07 (`FR-16`):** Custodian rejects `PENDING` request with `rejectionReason` -> request `REJECTED`, item restored to `AVAILABLE`, `rejectionReason` visible in borrower history.
- **AC-S2-08 (`FR-16`):** Rejection with missing/blank reason returns `400 INVALID_REJECTION_REASON`; rejecting non-pending request returns `409`.
- **AC-S2-09 (`FR-15`, `BR-01`, `BR-05`):** Custodian executes walk-in checkout of `AVAILABLE` item for valid borrower with optional `loanDurationDays` -> `201`, `Loan` created (`requestId: null`, `custodianId` recorded), item becomes `CHECKED_OUT`.
- **AC-S2-10 (`FR-15`, `BR-04`, `BR-05`):** Walk-in checkout enforces borrower quota `< 3` (`400 EXCEEDS_ACTIVE_QUOTA`), unavailable item rejection (`400/409`), category `maxDays` bound (`400 INVALID_LOAN_DURATION`), and Custodian-only RBAC (`403` for Borrower).
- **AC-S2-11 (`FR-17`):** Custodian returns loan with condition `GOOD` (or `NEW`/`FAIR`) -> loan `RETURNED`, `returnedAt` saved, item becomes `AVAILABLE` with updated `condition`.
- **AC-S2-12 (`FR-17`):** Custodian returns loan with condition `DAMAGED` -> loan `RETURNED`, item becomes `MAINTENANCE` (`condition: DAMAGED`).
- **AC-S2-13 (`FR-17`, `BR-07`):** Attempting to return an already `RETURNED` loan returns `409 LOAN_ALREADY_RETURNED` with zero mutation.
- **AC-S2-14 (`FR-18`, `BR-05`):** Active loans with `dueDate < now` transition to `OVERDUE` (`isOverdue: true`, `daysOverdue >= 1`), display warning badges in UI, and still count toward borrower active quota (`BR-04`).
- **AC-S2-15 (`BR-06`):** `PENDING` requests created `>= 48 hours` ago transition to `EXPIRED` and restore their items to `AVAILABLE` both automatically and via `POST /api/v1/custodian/requests/expire-stale`.
- **AC-S2-16 (`FR-19`):** `GET /api/v1/items?search=...&category=...&status=...` returns accurately filtered equipment with `loanPolicy` preserved.
- **AC-S2-17 (`NFR-04`):** `GET /api/v1/items` achieves p95 local latency `< 200 ms` across a dataset of `>= 50` items.
- **AC-S2-18 (`NFR-02`):** 100% of Sprint 2 endpoints reject unauthenticated callers (`401`) and wrong roles (`403`).
- **AC-S2-19 (`NFR-06`):** Catalog filter bar and Custodian Operations Desk render without horizontal overflow (`scrollWidth <= clientWidth`) at `375px`, `768px`, and `1280px`.
- **AC-S2-20..22 (Regression & E2E Continuity):** Sprint 1 authentication, `jti` revocation, request quota, and `BR-05` checkout continue passing alongside Sprint 2 workflows.

### Sprint 3 Acceptance Criteria (`AC-S3-01` – `AC-S3-06`)
- **AC-S3-01 (`FR-20`, `BR-08`):** Every Sprint 2 & Sprint 1 state-changing action (`REQUEST_SUBMITTED`, `REQUEST_CANCELLED`, `REQUEST_REJECTED`, `REQUEST_EXPIRED`, `CHECKOUT_RECORDED`, `WALKIN_CHECKOUT`, `LOAN_RETURNED`, `ITEM_CREATED`, `ITEM_STATUS_UPDATED`) persists an append-only `AuditLog` record with `entityId`, `performedById`, and `timestamp`.
- **AC-S3-02 (`FR-20`, `NFR-02`):** `GET /api/v1/custodian/logs` returns newest-first audit entries with actor & item metadata, supports `action`/`itemId`/`limit` filtering, and enforces `401` / `403` (`BORROWER` denied).
- **AC-S3-03 (`FR-20`, UI):** Custodian Audit History tab renders persisted audit events and updates live after operations.
- **AC-S3-04 (`NFR-05`):** Audit logs, returned loans, and inventory updates persist across application restarts and live Cloud Run requests.
- **AC-S3-05 (`FR-21` — Final Delivery):** `GET /api/v1/custodian/reports/summary` returns utilization metrics *(Contracted for Final Delivery before 13 Dec 2026)*.
- **AC-S3-06 (`FR-21` — Final Delivery):** Custodial Analytics UI & independent Final UAT sign-off completed *(Planned before 13 Dec 2026)*.

### Definition of Done (Deliverable 2)
1. Contracts (`SPEC-S2-S3`, `STS-S2-S3`, `SRS-01`, `FEAT-01`, `SDS-SYS-01`, `TRACE-01`) merged on staging before implementation PR merges.
2. TDD RED -> GREEN evidence captured for Sprint 2 + Sprint 3 Phase 1 (`#68`).
3. `npm run build`, server Vitest/Supertest suite, client Vitest/RTL suite, `NFR-04` performance check, and Playwright Chromium E2E (including `375px`/`768px`/`1280px` responsiveness) pass 100% with zero skipped tests.
4. Reviewed PR merged to `main`, Docker CI green, GCP Cloud Run updated, and post-deployment live checks verified cleanly without mutating protected fixtures or storing secrets.
