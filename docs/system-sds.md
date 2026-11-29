# System-Level Software Design Specification (SDS)

## CPE Equipment & Hardware Inventory and Borrowing System (EquipFlow)

**Document ID:** `SDS-SYS-01`  
**Version:** `1.3.2` (PR `#69` Review Revision)  
**Status:** Updated for Review (`#67`)  
**Deliverable:** Project Deliverable 2 — Updated System-Level SDS  
**Due Date:** 29 November 2026 at 23:59 (Aligned with LEB2)  

---

## 1. System Architecture & Tech Stack

### 1.1 Architectural Overview

EquipFlow is structured as a **modular full-stack application** composed of three logical tiers:

1. **Client Tier (Presentation):** Single Page Application (SPA) built with React 18, Vite, and TypeScript.
2. **Application / API Tier (Business Logic):** RESTful service built with Node.js, Express, and TypeScript, structured into Controllers, Services, and Domain Validators.
3. **Persistence Tier (Data):** Relational database managed through Prisma ORM (`PostgreSQL 16` via Docker Compose locally, `postgres:16-alpine` in GitHub Actions CI, and managed GCP Cloud SQL PostgreSQL in production; historical `v0.1.0-sprint1` initially targeted SQLite before Lab 5 database unification).

```mermaid
graph TD
    subgraph Client Tier ["Client Tier (Browser)"]
        UI[React 18 + Vite SPA]
        Router[React Router DOM]
        State[Auth & UI Context Store]
    end

    subgraph API Tier ["Application / API Tier (Express + TS)"]
        AuthMW[Auth Middleware (JWT Bearer)]
        RoleMW[Role Guard Middleware]
        Controllers[API Route Controllers (/api/v1/)]
        Services[Domain Service Layer]
        Validators[Zod / Schema Validation]
    end

    subgraph Data Tier ["Persistence Tier (Prisma ORM)"]
        Prisma[Prisma Client]
        DB[(Local Docker PostgreSQL 16 / GCP Cloud SQL)]
    end

    UI -->|HTTP / JSON REST API with Bearer Token| AuthMW
    AuthMW --> RoleMW
    RoleMW --> Controllers
    Controllers --> Validators
    Validators --> Services
    Services -->|Business Rules Enforced Inside Transactions| Prisma
    Prisma --> DB
```

### 1.2 Technology Stack Rationale

| Layer | Selected Technology | Version | Rationale & Justification |
| :--- | :--- | :--- | :--- |
| **Frontend Framework** | **React** with **Vite** | `18.3.x` / `6.x` | High responsiveness, fast HMR during development, strong component reusability, and continuity with TokTickIT labs 1–4. |
| **Language** | **TypeScript** | `5.7.x` | End-to-end type safety between client API calls, backend routes, and database models, eliminating common runtime type errors. |
| **Styling & UI** | **Bootstrap 5** | `5.3.x` | Clean, standardized utility classes, responsive grid system (mobile/tablet/desktop), and zero styling overhead. |
| **Backend Runtime** | **Node.js + Express** | `22.x` / `4.21.x` | Lightweight, fast event-driven HTTP request handling with robust middleware support for auth and role checks. |
| **ORM / Data Access** | **Prisma ORM** | `5.22.x` | Type-safe queries, automated database migrations, declarative schema definition, and seamless seed scripting. |
| **Database Engine** | **PostgreSQL 16 (Local Docker, CI & GCP)** | PostgreSQL 16 | Unified relational engine across local development (`docker-compose`), GitHub Actions CI, and GCP Cloud SQL for parity and concurrency locking. |
| **Testing Tools** | **Vitest**, **Supertest**, **Playwright** | Vitest 2.x<br>Supertest 7.x<br>Playwright 1.63.x | Vitest for lightning-fast unit and domain rule testing; Supertest for API and auth integration; Playwright for browser E2E journeys. |

### 1.3 Communication & Business Rule Enforcement Boundary

* **Strict Backend Enforcement:** All domain invariants and business rules (`BR-01` to `BR-08`) are enforced exclusively within the **Backend Service Layer** (`src/services/`).
* The client UI disables buttons and provides client-side validation solely for user convenience. A hidden button or disabled input is never treated as authorization.
* **Transactional Concurrency Protection:** Every state-mutating operation (request creation, checkout, return) executes inside a database transaction (`prisma.$transaction`) to guarantee atomicity and prevent race conditions.

---

## 2. Domain Data Model & Entity Specifications

### 2.1 Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    User ||--o{ BorrowRequest : "submits"
    User ||--o{ Loan : "borrower"
    User ||--o{ Loan : "custodian_checkout"
    User ||--o{ AuditLog : "performed_by"
    
    EquipmentItem ||--o{ BorrowRequest : "requested_for"
    EquipmentItem ||--o{ Loan : "loaned_as"
    EquipmentItem ||--o{ AuditLog : "asset"

    User {
        string id PK
        string email UK
        string passwordHash
        string fullName
        string studentOrStaffId UK
        enum role "BORROWER | CUSTODIAN"
        boolean isActive
        datetime createdAt
        datetime updatedAt
    }

    RevokedToken {
        string jti PK
        datetime expiresAt
        datetime createdAt
    }

    EquipmentItem {
        string id PK
        string assetTag UK
        string name
        string category
        string modelNumber
        string serialNumber UK
        string description
        enum condition "NEW | GOOD | FAIR | DAMAGED"
        enum status "AVAILABLE | RESERVED | CHECKED_OUT | MAINTENANCE | RETIRED"
        datetime createdAt
        datetime updatedAt
    }

    BorrowRequest {
        string id PK
        string borrowerId FK
        string itemId FK
        enum status "PENDING | APPROVED | REJECTED | CANCELLED | EXPIRED"
        string requestNote
        string rejectionReason
        datetime createdAt
        datetime updatedAt
    }

    Loan {
        string id PK
        string requestId FK
        string itemId FK
        string borrowerId FK
        string custodianId FK
        enum status "ACTIVE | RETURNED | OVERDUE"
        datetime checkedOutAt
        datetime dueDate
        datetime returnedAt
        string checkoutNotes
        string returnNotes
        enum returnCondition "NEW | GOOD | FAIR | DAMAGED"
        datetime createdAt
        datetime updatedAt
    }

    AuditLog {
        string id PK
        string entityType
        string entityId
        string action
        string details
        string performedById FK
        datetime timestamp
    }
```

### 2.2 Entity Field Dictionary & Integrity Constraints

#### 1. `User` Entity

* `id` (String, UUID/CUID, Primary Key)
* `email` (String, Unique, Not Null) — Institutional email address used for login.
* `passwordHash` (String, Not Null) — bcrypt hash (salt rounds $\ge 10$). Plaintext never stored.
* `fullName` (String, Not Null) — User display name.
* `studentOrStaffId` (String, Unique, Not Null) — Academic identifier (e.g., student ID `67070501026`).
* `role` (Enum: `BORROWER`, `CUSTODIAN`, Not Null) — User role for access control.
* `isActive` (Boolean, Default `true`) — Disabled users cannot log in.

#### 1.1 `RevokedToken` Entity

* `jti` (String, Primary Key) — Unique JWT identifier string.
* `expiresAt` (DateTime, Not Null) — Token expiry date/time. Records past this timestamp can be purged.
* `createdAt` (DateTime, Default `now()`) — Audit timestamp of when logout occurred.

#### 2. `EquipmentItem` Entity

* `id` (String, UUID/CUID, Primary Key)
* `assetTag` (String, Unique, Not Null) — Scannable department inventory barcode/tag (e.g., `CPE-OSC-001`).
* `name` (String, Not Null) — Equipment title (e.g., "Rigol DS1054Z Digital Oscilloscope").
* `category` (String, Not Null) — Classification (e.g., "Measurement", "Microcontrollers", "FPGA").
* `modelNumber` (String, Nullable) — Manufacturer part number.
* `serialNumber` (String, Unique, Not Null) — Manufacturer hardware serial number.
* `condition` (Enum: `NEW`, `GOOD`, `FAIR`, `DAMAGED`, Default `GOOD`).
* `status` (Enum: `AVAILABLE`, `RESERVED`, `CHECKED_OUT`, `MAINTENANCE`, `RETIRED`, Default `AVAILABLE`).

#### 3. `BorrowRequest` Entity

* `id` (String, UUID/CUID, Primary Key)
* `borrowerId` (String, Foreign Key $\rightarrow$ `User.id`, Not Null)
* `itemId` (String, Foreign Key $\rightarrow$ `EquipmentItem.id`, Not Null)
* `status` (Enum: `PENDING`, `APPROVED`, `REJECTED`, `CANCELLED`, `EXPIRED`, Default `PENDING`).
* `requestNote` (String, Nullable) — Stated academic purpose of request.
* `rejectionReason` (String, Nullable) — Recorded when rejected by custodian.

#### 4. `Loan` Entity

* `id` (String, UUID/CUID, Primary Key)
* `requestId` (String, Foreign Key $\rightarrow$ `BorrowRequest.id`, Unique, Nullable)
* `itemId` (String, Foreign Key $\rightarrow$ `EquipmentItem.id`, Not Null)
* `borrowerId` (String, Foreign Key $\rightarrow$ `User.id`, Not Null)
* `custodianId` (String, Foreign Key $\rightarrow$ `User.id`, Not Null) — Accountable staff recording checkout (`BR-08`).
* `status` (Enum: `ACTIVE`, `RETURNED`, `OVERDUE`, Default `ACTIVE`).
* `checkedOutAt` (DateTime, Default `now()`).
* `dueDate` (DateTime, Not Null) — Authoritative deadline calculated under `BR-05` (`checkedOutAt + loanDurationDays days`, defaulting to category policy: `Measurement=3`, `FPGA=5`, `Microcontrollers/Fallback=7`; historical active loans immutable).
* `returnedAt` (DateTime, Nullable).
* `returnNotes` (String, Nullable).
* `returnCondition` (Enum, Nullable).

#### 5. `AuditLog` Entity (`FR-20`, `BR-08`)

* `id` (String, UUID/CUID, Primary Key)
* `entityType` (String, Not Null) — Logical event target type (`EquipmentItem`, `BorrowRequest`, `Loan`).
* `entityId` (String, Foreign Key $\rightarrow$ `EquipmentItem.id`, Not Null) — Links every transition event to its hardware asset for schema-enforced relational integrity.
* `action` (String, Not Null) — Immutable event code (`ITEM_CREATED`, `ITEM_STATUS_UPDATED`, `REQUEST_SUBMITTED`, `REQUEST_CANCELLED`, `REQUEST_REJECTED`, `REQUEST_EXPIRED`, `CHECKOUT_RECORDED`, `WALKIN_CHECKOUT`, `LOAN_MARKED_OVERDUE`, `LOAN_RETURNED`).
* `details` (String, Nullable) — Sanitized JSON metadata capturing distinct subject IDs (`itemId`, plus `requestId` / `loanId`), `fromStatus`, `toStatus`, `actorMode`, condition, and notes.
* `performedById` (String, Foreign Key $\rightarrow$ `User.id`, Not Null) — Accountable actor (`BR-08`); automated system transitions attribute `seed_user_system` (`isActive: false`, login-blocked system actor) rather than misattributing borrowers.
* `timestamp` (DateTime, Default `now()`).

---

## 3. UI, API & Access Conventions

### 3.1 Screen Hierarchy & Navigation

The UI provides distinct views based on authenticated role identity:

```
[ Public / Unauthenticated ]
    ├── Login View (/login)
    
[ Authenticated: Borrower ]
    ├── Catalog Browser View (/catalog) [Sprint 1 + Sprint 2 Search & Filter]
    │     └── Item Detail Modal (Specs, Status, Loan Policy, "Request Item" button)
    └── My Requests & Loans View (/my-requests)
          ├── Active & Overdue Loans List (Overdue warning badge, Checked out date, Due date)
          └── Requests History List (PENDING + "Cancel Request", APPROVED, REJECTED reason, CANCELLED, EXPIRED)

[ Authenticated: Custodian ]
    ├── Custodian Operations Desk (/custodian/desk)
    │     ├── Toolbar ("+ Walk-in Checkout" modal, "Run 48h Expiration Check")
    │     ├── Pending Requests Queue ("Approve & Checkout" with policy override, "Reject" reason modal)
    │     └── Active & Overdue Loans Queue ("OVERDUE" badges, "Process Return" & condition modal)
    ├── Inventory Catalog Manager (/custodian/inventory) [Sprint 2]
    │     └── Add Equipment Form & Status Manager (AVAILABLE | MAINTENANCE | RETIRED)
    ├── Audit History View (/custodian/logs) [Sprint 3 Phase 1]
    └── Custodial Analytics Summary [Sprint 3 Phase 2 — Planned for Final Delivery]
```

### 3.2 Shared UI Behaviors

* **Loading States:** All asynchronous fetch actions render a standardized loading spinner or skeleton card.
* **Empty States:** When a list is empty (e.g., zero pending requests), a contextual empty state card is rendered (`"No pending requests found."`).
* **Validation Feedback:** Forms display red inline helper text upon field validation failure and disable submit buttons while the request is in flight to prevent double submissions.
* **Alerts & Toasts:** Action confirmations (e.g., `"Checkout recorded successfully"`) appear as floating dismissible alerts.

### 3.3 Authoritative API Conventions & Error Structure

All API endpoints follow RESTful URI conventions under `/api/v1/` and return a standard JSON envelope:

#### Successful Response Format

```json
{
  "success": true,
  "data": { ... },
  "meta": {
    "timestamp": "2026-11-12T18:00:00.000Z"
  }
}
```

#### Error Response Format

```json
{
  "success": false,
  "error": {
    "code": "ITEM_NOT_AVAILABLE",
    "message": "Equipment item CPE-OSC-001 is currently reserved or checked out.",
    "details": null
  },
  "meta": {
    "timestamp": "2026-11-12T18:00:00.000Z"
  }
}
```

#### HTTP Status Codes

* `200 OK`: Request succeeded.
* `201 Created`: Resource successfully created.
* `400 Bad Request`: Validation failure or business rule violation (`BR-01`, `BR-04`, `BR-05` `INVALID_LOAN_DURATION`).
* `401 Unauthorized`: Missing, invalid, or revoked authentication token.
* `403 Forbidden`: Authenticated user lacks required role or is attempting cross-user access (`BR-03`, `FR-11`).
* `404 Not Found`: Target resource does not exist.
* `409 Conflict`: Concurrency conflict (e.g., duplicate checkout attempt `BR-02`, concurrent quota overflow).
* `500 Internal Server Error`: Unhandled server exception (sanitized in production).

### 3.4 Role & Permission Matrix

All endpoints strictly use the `/api/v1/` prefix:

| Operation / Endpoint | Anonymous | Borrower | Custodian | Ownership & Business Rule Guard | Sprint |
| :--- | :---: | :---: | :---: | :--- | :---: |
| `POST /api/v1/auth/login` | **Allowed** | Allowed | Allowed | Public authentication | Sprint 1 |
| `POST /api/v1/auth/logout` | Denied (401) | **Allowed** | **Allowed** | Server records revocation; token rendered invalid | Sprint 1 |
| `GET /api/v1/auth/me` | Denied (401) | **Allowed** | **Allowed** | Returns authenticated profile and role | Sprint 1 |
| `GET /api/v1/items` | Denied (401) | **Allowed** | **Allowed** | Strictly read-only catalog query returning `data: EquipmentItem[]` with `loanPolicy` and `meta: { total, categories, timestamp }`; supports optional `search`, `category`, `status` | Sprint 1 & 2 |
| `GET /api/v1/items/:id` | Denied (401) | **Allowed** | **Allowed** | Strictly read-only single item details and specifications | Sprint 1 |
| `POST /api/v1/requests` | Denied (401) | **Allowed** | Denied (403) | Item must be `AVAILABLE` (`BR-01`); PostgreSQL `SELECT ... FOR UPDATE` row lock enforcing Active Quota (`PENDING + ACTIVE + OVERDUE`) $\le 3$ (`BR-04`) | Sprint 1 & 2 |
| `GET /api/v1/requests/my` | Denied (401) | **Allowed** | Denied (403) | Read-only scoped to authenticated `userId` (`FR-11`), dynamically surfaces overdue flags | Sprint 1 & 2 |
| `POST /api/v1/requests/:id/cancel` | Denied (401) | **Allowed** | Denied (403) | Ownership check (`403 FORBIDDEN_OWNERSHIP`); enforces 48h `BR-06` boundary atomically | Sprint 2 |
| `GET /api/v1/custodian/requests` | Denied (401) | Denied (403) | **Allowed** | Read-only pending requests + active/overdue loans with `loanPolicy` & dynamic overdue flags | Sprint 1 & 2 |
| `GET /api/v1/custodian/borrowers` | Denied (401) | Denied (403) | **Allowed** | Lists active borrowers (`isActive: true`) for Walk-in Checkout selection | Sprint 2 |
| `POST /api/v1/custodian/checkouts` | Denied (401) | Denied (403) | **Allowed** | Item must be `RESERVED` for matching request (`BR-01`, `BR-02`); optional `loanDurationDays` within category bounds (`BR-05`); atomic 48h boundary guard | Sprint 1 & 2 |
| `POST /api/v1/custodian/checkouts/walk-in` | Denied (401) | Denied (403) | **Allowed** | PostgreSQL `SELECT ... FOR UPDATE` row lock & single transaction (`AVAILABLE -> CHECKED_OUT`), `BR-04` quota + `BR-05` bounds; zero mutation on rejection | Sprint 2 |
| `POST /api/v1/custodian/requests/:id/reject` | Denied (401) | Denied (403) | **Allowed** | Requires non-blank `rejectionReason`; enforces 48h boundary atomically; item $\rightarrow$ `AVAILABLE` | Sprint 2 |
| `POST /api/v1/custodian/requests/expire-stale` | Denied (401) | Denied (403) | **Allowed** | Expires post-rollout (`createdAt >= BR06_EFFECTIVE_AT`) `PENDING` requests at `>= 48h` per-item atomically (`BR-06`), preserving protected fixtures | Sprint 2 |
| `POST /api/v1/custodian/loans/sync-overdue` | Denied (401) | Denied (403) | **Allowed** | Persists eligible `ACTIVE -> OVERDUE` transitions once per loan (`LOAN_MARKED_OVERDUE`) while preserving `seed_loan_checked_out` | Sprint 2 |
| `POST /api/v1/custodian/returns` | Denied (401) | Denied (403) | **Allowed** | Enforces unidirectional `BR-07`; sets condition; item $\rightarrow$ `AVAILABLE` (or `MAINTENANCE` if `DAMAGED`) | Sprint 2 |
| `POST /api/v1/custodian/items` | Denied (401) | Denied (403) | **Allowed** | Custodian registers new equipment asset (`409` on duplicate tag/serial) | Sprint 2 |
| `PATCH /api/v1/custodian/items/:id/status` | Denied (401) | Denied (403) | **Allowed** | Custodian marks item `AVAILABLE`, `MAINTENANCE`, or `RETIRED` (`409` if reserved/checked out) | Sprint 2 |
| `GET /api/v1/custodian/logs` | Denied (401) | Denied (403) | **Allowed** | Filterable append-only `AuditLog` history (`FR-20`) | Sprint 3 (Phase 1) |
| `GET /api/v1/custodian/reports/summary` | Denied (401) | Denied (403) | **Allowed** | Utilization & overdue summary metrics (`FR-21`, Planned for Final Delivery) | Sprint 3 (Phase 2) |

### 3.5 Single JWT Transport & Per-Token Revocation Contract

* **Single Transport:** All authenticated requests must pass the JWT token in the HTTP Authorization header:

  ```http
  Authorization: Bearer <jwt-token>
  ```

* **Payload Structure:**

  ```json
  {
    "userId": "usr_cuid123",
    "role": "BORROWER",
    "email": "borrower@cpe.kmutt.ac.th",
    "jti": "550e8400-e29b-41d4-a716-446655440000",
    "iat": 1731448800,
    "exp": 1731535200
  }
  ```

* **Authoritative Logout Contract & Enforcement across Instances (`FR-03`):**
  1. **Logout Action:** When a user logs out, the client issues `POST /api/v1/auth/logout` presenting its Bearer token.
  2. **Database Persistence:** The backend decodes the token, extracts `jti` and `exp`, and creates a record in the database:

     ```typescript
     await prisma.revokedToken.create({
       data: {
         jti: decoded.jti,
         expiresAt: new Date(decoded.exp * 1000)
       }
     });
     ```

  3. **Multi-Instance Enforcement:** Because `RevokedToken` is stored in the shared relational database (SQLite locally, Cloud SQL in production), every backend instance or container synchronously observes the revocation. The authentication middleware (`requireAuth`) queries:

     ```typescript
     const isRevoked = await prisma.revokedToken.findUnique({ where: { jti: decoded.jti } });
     if (isRevoked) {
       return res.status(401).json({
         success: false,
         error: { code: "TOKEN_REVOKED", message: "This session has been logged out." }
       });
     }
     ```

  4. **Multi-Session Independence:** Because revocation is keyed strictly by the unique `jti` of that specific token, logging out on Device A does not invalidate concurrent active sessions on Device B.
  5. **Verification Specification (`TEST-AUTH-03`):**
     * Step 1: Login user as Session 1 $\rightarrow$ obtain `token1` (with `jti_1`).
     * Step 2: Login same user as Session 2 $\rightarrow$ obtain `token2` (with `jti_2`).
     * Step 3: Call `GET /api/v1/auth/me` with `token1` $\rightarrow$ assert HTTP 200.
     * Step 4: Call `GET /api/v1/auth/me` with `token2` $\rightarrow$ assert HTTP 200.
     * Step 5: Call `POST /api/v1/auth/logout` with `token1` $\rightarrow$ assert HTTP 200.
     * Step 6: Call `GET /api/v1/auth/me` with `token1` $\rightarrow$ assert HTTP 401 (`TOKEN_REVOKED`).
     * Step 7: Call `GET /api/v1/auth/me` with `token2` $\rightarrow$ assert HTTP 200 (proving concurrent session remains valid).

---

## 4. Database Setup, Migrations & Deployment Path

### 4.1 Reproducible Database Strategy across Environments

Prisma migration files are SQL-dialect specific. To ensure 100% reproducibility across Local Development, CI, and Cloud deployment without provider incompatibility:

#### A. Local Development & Automated Testing (Sprint 1 Baseline)

* **Provider:** SQLite (`datasource db { provider = "sqlite" }` in `prisma/schema.prisma`).
* **Environment Variable:** `DATABASE_URL="file:./dev.db"` (for dev) and `DATABASE_URL="file:./test.db"` (for isolated automated testing).
* **Migration Directory:** `prisma/migrations/` (committed to Git).
* **Migration Generation & Application:**

  ```bash
  # Generate and apply local migration
  npx prisma migrate dev --name init
  ```

* **Deterministic Seed Command:**

  ```bash
  # Execute reproducible seed data
  npx prisma db seed
  ```

  *Seed Data Details:* Creates local test accounts `borrower@cpe.kmutt.ac.th` and `custodian@cpe.kmutt.ac.th` with password `Password123!` (strictly restricted to local dev), plus 6 seeded equipment items across statuses.

#### B. Continuous Integration (CI Pipeline in Sprint 1)

* Runs inside GitHub Actions on PRs into `sprint-1-staging` and `main`.
* **Migration Validation:** CI explicitly validates committed migrations against a fresh SQLite database rather than using `db push`:

  ```bash
  # Drops DB and applies all committed migrations from scratch to guarantee reproducibility
  npx prisma migrate reset --force --skip-seed
  npx prisma db seed
  npm test
  ```

* Ensures that committed migrations execute cleanly from scratch with zero drift before PR approval.

#### C. Cloud Deployment & GCP Cloud Run (Lab 5 Release)

* **Provider & Dedicated Schema Directory:** PostgreSQL (`datasource db { provider = "postgresql" }`). To prevent Prisma migration collision with the SQLite baseline, PostgreSQL configuration resides in its own isolated schema directory:
  * Schema path: `prisma/postgres/schema.prisma`
  * Migration directory: `prisma/postgres/migrations/` (located alongside `schema.prisma` as required by Prisma engine)
* **CI & Pre-Deployment PostgreSQL Verification:**
  * Prior to GCP deployment, the CI pipeline boots an ephemeral PostgreSQL service container (`services: postgres:16`).
  * Runs client generation and pre-deploy migration check against a clean database:

    ```bash
    # Generate Prisma Client from PostgreSQL schema
    npx prisma generate --schema=prisma/postgres/schema.prisma

    # Apply PostgreSQL migrations to clean test database
    npx prisma migrate deploy --schema=prisma/postgres/schema.prisma

    # Seed PostgreSQL test database
    npm run seed:pg

    # Execute test suite against PostgreSQL
    npm test
    ```

  * Proves that the PostgreSQL migrations and seed scripts succeed on a clean, empty database before deployment.
* **GCP Cloud Run Deployment Command:**
  * Uses Cloud SQL Auth Proxy connecting to GCP Cloud SQL (PostgreSQL 16):

    ```bash
    DATABASE_URL="postgresql://equipflow_user:${DB_PASSWORD}@127.0.0.1:5432/equipflow?sslmode=disable" \
    npx prisma migrate deploy --schema=prisma/postgres/schema.prisma
    ```

* **Credential Segregation:**
  * No sample accounts or local passwords are used in production.
  * Production credentials (`DATABASE_URL`, `JWT_SECRET`) are provisioned via **GCP Secret Manager** and injected into the Cloud Run container at runtime.
  * Initial administrative cloud account is provisioned via a dedicated onboarding script, not via development seeds.

### 4.2 Multi-Stage Docker Packaging Readiness & Release Boundary

#### Distinction between Sprint 1 Release and Lab 5 Deployment

1. **Sprint 1 Accepted Release (`v0.1.0-sprint1`):**
   * **Scope:** Complete, locally runnable vertical slice on SQLite with passing Vitest, Supertest, and Playwright tests, comprehensive setup documentation in `README.md`, and seed scripts.
   * **Staging & Release Flow:** Features merge into `sprint-1-staging`, followed by a reviewed release PR merged into `main` and tagged as `v0.1.0-sprint1`.
   * **Exclusions:** Does *not* require Docker containers, live GCP URLs, or active cloud pipelines (strictly per Deliverable 1 handout).
2. **Lab 5 Deployment Release (`v0.2.0-lab5`):**
   * **Branch & Staging Flow:** Branches off `sprint-1-staging` (incorporating `v0.1.0-sprint1`) onto feature branch `feat/lab5-cloud-deployment`.
   * Adds the multi-stage `Dockerfile`, `.github/workflows/ci-cd.yml`, `prisma/postgres/schema.prisma`, and Cloud Run deployment pipeline.
   * **PR 1 (Feature into Staging):** `feat/lab5-cloud-deployment` $\rightarrow$ `sprint-1-staging`, reviewed and approved by teammate.
   * **PR 2 (Release into Main):** Reviewed release PR from `sprint-1-staging` $\rightarrow$ `main`.
   * **Deployment & Tag:** The merge commit on `main` is tagged as `v0.2.0-lab5` and deployed directly to GCP Cloud Run.

#### Docker Multi-Stage Build Architecture (for Lab 5)

* **Stage 1 (Build Client):** Vite builds optimized static assets into `client/dist/`.
* **Stage 2 (Build Server):** TypeScript compiler compiles backend into `server/dist/`.
* **Stage 3 (Runtime):** Lightweight Node.js 22 Alpine runtime containing compiled backend, serving static client files, listening on `PORT` (default 8080 for Cloud Run).
