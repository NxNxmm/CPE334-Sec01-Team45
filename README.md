# EquipFlow — Equipment Inventory and Borrowing System

EquipFlow is the CPE334 Department of Computer Engineering hardware inventory and borrowing platform built with React 18 + Vite + TypeScript, Node.js + Express + TypeScript, Prisma ORM, and PostgreSQL 16.

## Requirements

- Node.js 22.12+ on Node 22 LTS (CI) or Node 24 LTS
- npm 10+
- Docker Desktop (for local PostgreSQL 16 and isolated `equipflow_test` database)

## Local Setup & Quick Start

```bash
npm ci
cp .env.example .env
# On a fresh setup, create the separate test database on the same local PostgreSQL server.
docker compose up -d --wait db
docker compose exec -T db createdb -U appuser equipflow_test
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

- **Frontend SPA:** <http://localhost:5173>
- **Backend API & Health Checks:** <http://localhost:3000/api/health> and <http://localhost:3000/api/ready> (Vite proxies `/api` requests automatically)
- **Database Strategy:** Uses `prisma/schema.prisma` (`postgresql`) consistently across local Docker Compose, GitHub Actions CI (`postgres:16-alpine`), and GCP Cloud SQL PostgreSQL. Tests enforce fail-closed isolation requiring `TEST_DATABASE_URL` pointing to a separate `*_test` database (`equipflow_test`).

## Seed Accounts (Local Development Only)

The idempotent seed (`npm run db:seed`) provisions sample accounts for local/CI evaluation (password: `Password123!`, stored with bcrypt 12 rounds; never used in production):

| Role | Email | Student / Staff ID |
| :--- | :--- | :--- |
| Borrower | `borrower@cpe.kmutt.ac.th` | `67070501001` |
| Borrower | `borrower2@cpe.kmutt.ac.th` | `67070501002` |
| Custodian | `custodian@cpe.kmutt.ac.th` | `STAFF-001` |

Automated system transitions (`BR-06` boundary expiry) attribute `AuditLog` entries to the non-login system actor `seed_user_system` (`isActive: false`, sign-in rejected by auth guard).

## Implemented API Capabilities (Sprints 1–3)

- **Authentication (`F-01`):** `POST /api/v1/auth/login`, `GET /api/v1/auth/me`, `POST /api/v1/auth/logout` (per-token `jti` DB revocation).
- **Catalog & Admin (`F-02`, `F-07`):** `GET /api/v1/items?search=&category=&status=`, `GET /api/v1/items/:id`, `POST /api/v1/custodian/items`, `PATCH /api/v1/custodian/items/:id/status`.
- **Borrow Requests (`F-03`):** `POST /api/v1/requests` (`BR-04` quota serialized via PostgreSQL `SELECT ... FOR UPDATE`), `GET /api/v1/requests/my`, `POST /api/v1/requests/:id/cancel`.
- **Custodian Desk, Returns & Lifecycle (`F-04`, `F-05`, `F-06`):** `GET /api/v1/custodian/requests`, `GET /api/v1/custodian/borrowers`, `POST /api/v1/custodian/checkouts` (`BR-05` v2 category policy & bounded override), `POST /api/v1/custodian/checkouts/walk-in`, `POST /api/v1/custodian/requests/:id/reject`, `POST /api/v1/custodian/returns`, `POST /api/v1/custodian/loans/sync-overdue`, `POST /api/v1/custodian/requests/expire-stale`.
- **Audit History (`F-08` Sprint 3 Phase 1):** Append-only transactional `AuditLog` across all 10 domain transitions + `GET /api/v1/custodian/logs`.
- **Custodian Analytics (`F-08` Sprint 3 Phase 2):** `GET /api/v1/custodian/reports/summary` returns a read-only inventory and lending summary for Custodians.

## Verification Commands

- `npm run build` — Generate Prisma Client, type-check & build both `client` and `server` workspaces
- `npm test` — Run backend Vitest + Supertest suite against the separate `equipflow_test` database, including the server-restart persistence check
- `npm run test:client` — Run frontend Vitest + React Testing Library suite
- `npx playwright install chromium` — Install Chromium for local E2E verification
- `npm run test:e2e` — Run Playwright Chromium end-to-end journeys & `375px`/`768px`/`1280px` layout audits

## Environment Variables (`.env.example`)

| Variable | Example / Default | Purpose |
| :--- | :--- | :--- |
| `DATABASE_URL` | `postgresql://appuser:localdevpassword@localhost:5432/equipflow?schema=public` | Primary PostgreSQL 16 runtime database |
| `TEST_DATABASE_URL` | `postgresql://appuser:localdevpassword@localhost:5432/equipflow_test?schema=public` | Isolated test database required by automated suites (`npm test`, `test:e2e`) |
| `JWT_SECRET` | `replace-with-a-local-development-secret` | HS256 JWT signing key (GCP Secret Manager in production) |
| `HOST` / `PORT` / `NODE_ENV` | `0.0.0.0` / `3000` (`8080` on Cloud Run) / `development` | Express server binding and environment mode |
| `CLIENT_ORIGIN` | `http://localhost:5173` | Allowed frontend origin for local CORS |
| `DEMO_USER_PASSWORD` | `""` (empty locally; Secret Manager in production seed/onboarding) | Optional override when `NODE_ENV=production` |
| `BR06_EFFECTIVE_AT` | `2026-11-29T16:00:00.000Z` | Rollout cutover preserving pre-rollout fixtures (`CPE-OSC-002`, `CPE-FPG-001`, `seed_loan_checked_out`) |

## Docker & Cloud Run Deployment Procedure

- **CI Verification (`.github/workflows/ci-docker.yml`):** Builds production Docker image (`Dockerfile`), runs `db:validate`, `db:migrate`, `db:seed`, `npm run build`, `npm test`, `npm run test:client` and Chromium E2E, verifies non-root container UID, `/api/health`, `/api/ready`, and SPA routing.
- **GCP Cloud Run Delivery (`.github/workflows/deploy.yml` & `deploy/release.sh`):** On merge to `main`, builds commit-tagged runtime & `db-tools` images in Artifact Registry, executes Cloud Run migration job (`prisma migrate deploy`) against Cloud SQL before updating the Cloud Run service, and runs `python3 deploy/smoke_test.py "$SERVICE_URL"`.

## Documentation Index

- [Software Requirements Specification (SRS)](docs/srs.md)
- [Feature Inventory](docs/features.md)
- [System-Level Software Design Specification (SDS)](docs/system-sds.md)
- [Requirements Traceability Matrix](docs/traceability.md)
- [Sprint 2 & Sprint 3 Specification & AC](docs/sprints/sprint-2/specification.md)
- [Sprint 2 & Sprint 3 Test Plan & TDD Evidence](docs/sprints/sprint-2/tests.md)
- [Final Delivery Independent UAT Plan](docs/final-delivery/uat-plan.md)
