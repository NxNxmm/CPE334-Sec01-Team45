# Lab 7 Release Lineage & Post-Deployment Verification

**Document ID:** `DEPLOY-LAB7-01`  
**Version:** `1.0.0`  
**Date:** 2026-11-29  
**Team:** `TH-045_P2` — Norawit Mahaprom (`67070501026`, `@NxNxmm`) & Pawarisa Thongchua (`67070501032`, `@itspxsh`)  
**Tracking Issues:** `#57` (`L7-1`), `#58` (`L7-2`), `#59` (`L7-3`)  
**Live Service URL:** `https://equipflow-ddqo5fpv2a-as.a.run.app` (`gcp-project: cpe334-team45`, `asia-southeast1`)  
**Maintained Release Commit (`main`):** `45606f438183e868cb0036c45387cfaed3f3b1c9` (`45606f4`, Release PR `#64`)  
**Raw Sanitized Probe Log:** [`docs/labs/lab-07/evidence/post-deploy-live-check.txt`](./evidence/post-deploy-live-check.txt)

---

## 1. Short Version & Release Lineage Table

| Stage | Git / Release Milestone | Commit SHA / Digest | PR / Workflow Evidence | Notes & Merge-Commit Explanation |
| :--- | :--- | :--- | :--- | :--- |
| **Original Sprint 1 Baseline Tag** | `v0.1.0-sprint1` (`PR #17`) | `e661a2090bf82c1bcef465d81a8513f0eb8be2cc` | Released Sprint 1 slice | Historic Sprint 1 vertical slice baseline (`FR-01`–`FR-14`, fixed `7`-day `BR-05`). |
| **Accepted Lab 6 Release (`main`)** | Deployed UAT-accepted Sprint 1 (`PR #54`) | `0ecf793e1b3e849cb483dec133dd5623768874be` | Cloud Run `equipflow-00010-czr` (`Run #46036724180`) | Resolved Minor defects `DEF-EF-01`/`02`; signed `Accepted` by Team `TH-017` on `2026-11-28`. |
| **Pre-Change Staging Baseline** | Lab 6 documentation merged to `sprint-1-staging` | `dea51c4926650c0bdfed6c72e038cf0998a00381` | Merge of `PR #55`, `PR #56` | Documentation-only delta on `0ecf793` with zero runtime code or DB change. |
| **Part A Contract Revision (`L7-2`)** | `docs/lab7-contract-change` → `sprint-1-staging` | `5398a37` → `6243d56` (merged at `954b1eb`) | `PR #62` (CI `46250927732` `success`; reviewed by `@itspxsh`) | Versioned `CHG-LAB7-01 v1.0.1` + 8 engineering contract docs **before** implementation commits (`PR #62` merge commit `954b1eb`). |
| **Part B Commit 1 — `RED` Tests** | Pre-change failing specs (`feat/lab7-br05-category-loan-policy`) | `ba7e97361ac751fefcf120fab6900d4895e1a9fa` | Branch off `954b1eb` (`red-test-output.txt`) | Added failing `API-07-*`, `UI-07-*`, `E2E-07-01` and aligned Sprint 1 assertions on pre-change runtime (`5` backend + `5` client contract failures + `1` `UI-07-01` selector stop). |
| **Part B Commits 2–3 — `GREEN` + Fixes** | Implementation + overflow guard + `Map` fallback + bound logs | `db7f105` → `6ed5d12` (merged to staging at `0599ecd`) | `PR #63` (CI `46256820575` `success`; reviewed by `@itspxsh`) | Implemented `BR-05` v2, fixed modal preview overflow & prototype-safe `Map` lookup; verified `49/49` server, `25/25` client, `5/5` E2E (`79/79` `GREEN`). PR `#63` merge commit on `sprint-1-staging` is `0599ecd`. |
| **Maintained Main Release & Cloud Run Deploy** | Release PR `sprint-1-staging` → `main` (`PR #64`) | `45606f438183e868cb0036c45387cfaed3f3b1c9` | `PR #64` (`#46259921877` `success` at `2026-11-29T12:04:41Z`) | `Deploy EquipFlow to Cloud Run` built `sha256:5db3e64d...` (runtime) and `sha256:c650d8ea...` (db-tools), rolled out 100% traffic to `https://equipflow-ddqo5fpv2a-as.a.run.app`, and passed `deploy/smoke_test.py`. |

---

## 2. Automated CI & Cloud Run Release Pipeline (`Run #46259921877`)

* **Trigger:** `push` to `main` (`45606f438183e868cb0036c45387cfaed3f3b1c9`, via Release `PR #64` merging `0599ecd` from `sprint-1-staging`, approved by `@itspxsh` at `2026-11-29T11:43:10Z`)
* **Job 1 — `test / test-and-docker`:** `success` (`2026-11-29T12:01:05Z`)
  * Backend (`npm test`): **49 / 49 passed** (`5` files, `0` failed, `0` skipped)
  * Frontend (`npm run test:client`): **25 / 25 passed** (`5` files, `0` failed, `0` skipped)
  * Runtime container verification: `npm run build`, `docker build`, non-root UID check, `/api/health`, `/api/ready`, and seeded borrower sign-in all passed.
* **Job 2 — `deploy`:** `success` (`2026-11-29T12:04:41Z`)
  * Runtime image: `asia-southeast1-docker.pkg.dev/cpe334-team45/equipflow/app@sha256:5db3e64d83b4d098a6c308e1f561a7cf069593c3e3c57431e46c6415762810c1`
  * Migration image: `asia-southeast1-docker.pkg.dev/cpe334-team45/equipflow/app@sha256:c650d8ea9a15cb8f9d1131d4269ad4dd86a1038456f04ee654f70e2201926422`
  * Rollback: `false`; pre-rollout migration check succeeded cleanly (zero new schema migrations in `BR-05` v2); `python3 deploy/smoke_test.py https://equipflow-ddqo5fpv2a-as.a.run.app` passed (`/api/health`, `/api/ready`, `/`).

---

## 3. Non-Destructive Live Cloud Run Post-Deployment Verification (`2026-11-29T12:23:05Z`)

Executed directly against `https://equipflow-ddqo5fpv2a-as.a.run.app` at **`2026-11-29T12:23:05Z` (`19:23:05 ICT`)** immediately after Run `#46259921877` rolled out, without mutating any live Cloud SQL records and with probe JWT sessions revoked via `POST /api/v1/auth/logout` (`docs/labs/lab-07/evidence/post-deploy-live-check.txt`):

| Evidence ID | Verification Category | Live Probe / Request | Observed Production Result | Status |
| :---: | :--- | :--- | :--- | :---: |
| **`EV-PD-01`** | Health & DB Readiness | `GET /api/health`, `GET /api/ready` | `HTTP 200 {'status': 'ok', 'service': 'equipflow-api'}` and `HTTP 200 {'status': 'ready', 'service': 'equipflow-api', 'db': 'connected'}` (`deploy/smoke_test.py` also `PASS` on `/`) | **Passed** |
| **`EV-PD-02`** | Deployed UI Bundle Parity | Inspect production `/` HTML & `/assets/index-Y87D9-kP.js` | Production SPA bundle confirmed containing `"Category-based loan durations"` (`Login`/`App`) and `"Asia/Bangkok"` (`CustodianDesk` preview clock) | **Passed** |
| **`EV-PD-03`** | Changed `FR-06` Catalog Policy (`GET /items` & `/:id`) | Authenticated `GET /api/v1/items` (all `6` items) & `GET /api/v1/items/seed_item_cpe_fpg_001` | All `6` live assets returned `HTTP 200` with exact `loanPolicy`: `CPE-FPG-001` (`FPGA`: `5/1–7`), `CPE-LOG-001`, `CPE-OSC-001`, `CPE-OSC-002` (`Measurement`: `3/1–5`), `CPE-RPI-001`, `CPE-RPI-002` (`Microcontrollers`: `7/1–14`) | **Passed** |
| **`EV-PD-04`** | Changed `BR-05` Phase 3 Invalid Shape & Lower Bound | Custodian `POST /api/v1/custodian/checkouts` with `loanDurationDays: 0` and `"3"` | Both rejected with `HTTP 400`, `code=INVALID_LOAN_DURATION`, message `"Loan duration must be a whole number of at least 1 day."` before DB lookup | **Passed** |
| **`EV-PD-05`** | Changed `BR-05` Phase 4 Missing Resource Lookup | Custodian `POST /api/v1/custodian/checkouts` (`requestId: "non-existent-probe"`, `loanDurationDays: 6`) | Returned `HTTP 404`, `code=REQUEST_NOT_FOUND` (confirming positive int skips Phase 3) | **Passed** |
| **`EV-PD-06`** | Changed `BR-05` Phase 5 State Conflict Precedence | Custodian `POST /api/v1/custodian/checkouts` (`requestId: "seed_request_checked_out"`, `loanDurationDays: 6`) | Returned `HTTP 409`, `code=CONCURRENT_CHECKOUT_CONFLICT` cleanly without altering historical active loan | **Passed** |
| **`EV-PD-07`** | Preserved Sprint 1 Auth (`401`) & RBAC (`403`) | Unauth `GET /items`, Unauth `POST /checkouts`, Borrower `POST /checkouts` (`loanDurationDays: 99`) | Unauth endpoints returned `HTTP 401 UNAUTHENTICATED`; Borrower returned `HTTP 403 FORBIDDEN_ROLE` ahead of payload validation | **Passed** |
| **`EV-PD-08`** | Preserved Historical `ACTIVE` Loans & Logout | Custodian `GET /api/v1/custodian/requests` + `POST /api/v1/auth/logout` | Returned `HTTP 200` (`pending=2`, `activeLoans=3`): `CPE-RPI-002` (`due 2026-11-19T00:00:00.000Z`), `CPE-OSC-001` (`due 2026-11-26T16:42:39.472Z`), `CPE-RPI-001` (`due 2026-12-01T13:27:11.170Z`) all preserved intact; both probe sessions revoked via `/logout` | **Passed** |

> **Scope Note on Live Cloud SQL Non-Mutation:** To avoid creating synthetic test loans in the live demonstration PostgreSQL instance (`pending=2`, `activeLoans=3`), live Cloud Run checks exercised read-only `loanPolicy` payloads (`EV-PD-03`), SPA bundle verification (`EV-PD-02`), phased validation/conflict rejections (`EV-PD-04..06`), RBAC/auth boundaries (`EV-PD-07`), and historical active-loan immutability (`EV-PD-08`). Persisted write-path intervals (`Measurement` `3d` default / `1–5d` bounds, `FPGA` `5d`/`1–7d`, `Microcontrollers` `7d`/`1–14d`, omitted vs. explicit `null`, Phase 6 `> maxDays` rejection) are verified identically against PostgreSQL 16 in `CI - Test & Docker` (`49/49` server + `25/25` client on `45606f4`) and Playwright Chromium E2E (`5/5` on `6ed5d12`).
