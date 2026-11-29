# Lab 7 Release Lineage & Post-Deployment Verification

**Document ID:** `DEPLOY-LAB7-01`  
**Version:** `1.0.1`  
**Date:** 2026-11-29  
**Team:** `TH-045_P2` — Norawit Mahaprom (`67070501026`, `@NxNxmm`) & Pawarisa Thongchua (`67070501032`, `@itspxsh`)  
**Tracking Issues:** `#57` (`L7-1`), `#58` (`L7-2`), `#59` (`L7-3`)  
**Live Service URL:** `https://equipflow-ddqo5fpv2a-as.a.run.app` (`gcp-project: cpe334-team45`, `asia-southeast1`)  
**Active Cloud Run Revision:** `equipflow-00011-s8l` (`100%` traffic, Deploy Run `#46259921877`)  
**Maintained Release Commit (`main`) & Tag:** `45606f438183e868cb0036c45387cfaed3f3b1c9` (`45606f4`, Release PR `#64`, tag `v0.2.1-lab7`)  
**Raw Sanitized Probe Log:** [`docs/labs/lab-07/evidence/post-deploy-live-check.txt`](./evidence/post-deploy-live-check.txt)

---

## 1. Short Version & Release Lineage Table

| Stage | Git / Release Milestone | Commit SHA / Digest | PR / Workflow Evidence | Notes & Merge-Commit Explanation |
| :--- | :--- | :--- | :--- | :--- |
| **Original Sprint 1 Baseline Tag** | `v0.1.0-sprint1` (`PR #17`) | `e661a2090bf82c1bcef465d81a8513f0eb8be2cc` | Released Sprint 1 slice | Historic Sprint 1 vertical slice baseline (`FR-01`–`FR-06`, `FR-09`–`FR-11`, `FR-13`, `FR-14`, fixed `7`-day `BR-05`). |
| **Accepted Lab 6 Release (`main`)** | Deployed UAT-accepted Sprint 1 (`PR #54`) | `0ecf793e1b3e849cb483dec133dd5623768874be` | Cloud Run `equipflow-00010-czr` (`Run #46036724180`) | Resolved Minor defects `DEF-EF-01`/`02`; signed `Accepted` by Team `TH-017` on `2026-11-28`. |
| **Pre-Change Staging Baseline** | Lab 6 documentation merged to `sprint-1-staging` | `dea51c4926650c0bdfed6c72e038cf0998a00381` | Merge of `PR #55`, `PR #56` | Documentation-only delta on `0ecf793` with zero runtime code or DB change. |
| **Part A Contract Revision (`L7-2`)** | `docs/lab7-contract-change` → `sprint-1-staging` | `5398a37` → `6243d56` (merged at `954b1eb`) | `PR #62` (CI `46250927732` `success`; reviewed by `@itspxsh`) | Versioned `CHG-LAB7-01 v1.0.1` + 8 engineering contract docs **before** implementation commits (`PR #62` merge commit `954b1eb`). |
| **Part B Commit 1 — `RED` Tests** | Pre-change failing specs (`feat/lab7-br05-category-loan-policy`) | `ba7e97361ac751fefcf120fab6900d4895e1a9fa` | Branch off `954b1eb` (`red-test-output.txt`) | Added failing `API-07-*`, `UI-07-*`, `E2E-07-01` and aligned Sprint 1 assertions on pre-change runtime (`5` backend + `5` client contract failures + `1` `UI-07-01` selector stop). |
| **Part B Commits 2–3 — `GREEN` + Fixes** | Implementation + overflow guard + `Map` fallback + bound logs | `db7f105` → `6ed5d12` (merged to staging at `0599ecd`) | `PR #63` (CI `46256820575` `success`; reviewed by `@itspxsh`) | Implemented `BR-05` v2, fixed modal preview overflow & prototype-safe `Map` lookup; verified `49/49` server, `25/25` client, `5/5` E2E (`79/79` `GREEN`). PR `#63` merge commit on `sprint-1-staging` is `0599ecd`. |
| **Maintained Main Release & Cloud Run Deploy** | Release PR `sprint-1-staging` → `main` (`PR #64`, tag `v0.2.1-lab7`) | `45606f438183e868cb0036c45387cfaed3f3b1c9` | `PR #64` (`#46259921877` `success` at `2026-11-29T12:04:41Z`), Revision `equipflow-00011-s8l` | `Deploy EquipFlow to Cloud Run` built `sha256:5db3e64d...` (runtime) and `sha256:c650d8ea...` (db-tools), rolled out **`equipflow-00011-s8l`** (`100%` traffic) on `https://equipflow-ddqo5fpv2a-as.a.run.app`, and passed `deploy/smoke_test.py`. |

---

## 2. Automated CI & Cloud Run Release Pipeline (`Run #46259921877`)

* **Trigger:** `push` to `main` (`45606f438183e868cb0036c45387cfaed3f3b1c9`, tag `v0.2.1-lab7`, via Release `PR #64` merging `0599ecd` from `sprint-1-staging`, approved by `@itspxsh` at `2026-11-29T11:43:10Z`)
* **Job 1 — `test / test-and-docker`:** `success` (`2026-11-29T12:01:05Z`)
  * Backend (`npm test`): **49 / 49 passed** (`5` files, `0` failed, `0` skipped)
  * Frontend (`npm run test:client`): **25 / 25 passed** (`5` files, `0` failed, `0` skipped)
  * Runtime container verification: `npm run build`, `docker build`, non-root UID check, `/api/health`, `/api/ready`, and seeded borrower sign-in all passed.
* **Job 2 — `deploy`:** `success` (`2026-11-29T12:04:41Z`)
  * Target Revision: **`equipflow-00011-s8l`** (`100%` traffic)
  * Runtime image: `asia-southeast1-docker.pkg.dev/cpe334-team45/equipflow/app@sha256:5db3e64d83b4d098a6c308e1f561a7cf069593c3e3c57431e46c6415762810c1`
  * Migration image: `asia-southeast1-docker.pkg.dev/cpe334-team45/equipflow/app@sha256:c650d8ea9a15cb8f9d1131d4269ad4dd86a1038456f04ee654f70e2201926422`
  * Rollback: `false`; pre-rollout migration check succeeded cleanly (zero new schema migrations in `BR-05` v2); `python3 deploy/smoke_test.py https://equipflow-ddqo5fpv2a-as.a.run.app` passed (`/api/health`, `/api/ready`, `/`).

---

## 3. Non-Destructive Live Cloud Run Post-Deployment Verification (`equipflow-00011-s8l` at `2026-11-29T12:23:05Z`)

Executed directly against `https://equipflow-ddqo5fpv2a-as.a.run.app` (revision **`equipflow-00011-s8l`**, `100%` traffic) at **`2026-11-29T12:23:05Z` (`19:23:05 ICT`)**, preserving all live Cloud SQL records (`pending=2`, `activeLoans=3`) and revoking both probe JWT sessions via `POST /api/v1/auth/logout` (`docs/labs/lab-07/evidence/post-deploy-live-check.txt`):

| Evidence ID | Verification Category | Live Probe / Request | Observed Production Result (`equipflow-00011-s8l`) | Status |
| :---: | :--- | :--- | :--- | :---: |
| **`EV-PD-01`** | Health & DB Readiness | `GET /api/health`, `GET /api/ready` | `HTTP 200 {'status': 'ok', 'service': 'equipflow-api'}` and `HTTP 200 {'status': 'ready', 'service': 'equipflow-api', 'db': 'connected'}` (`deploy/smoke_test.py` also `PASS` on `/`) | **Passed (Live)** |
| **`EV-PD-02`** | Deployed UI Bundle Parity | Inspect production `/` HTML & `/assets/index-Y87D9-kP.js` | Production SPA bundle confirmed containing `"Category-based loan durations"` (`Login`/`App`) and `"Asia/Bangkok"` (`CustodianDesk` preview clock) | **Passed (Live)** |
| **`EV-PD-03`** | Changed `FR-06` Catalog Policy (`GET /items` & `/:id`) | Authenticated `GET /api/v1/items` (all `6` items) & `GET /api/v1/items/seed_item_cpe_fpg_001` | All `6` live assets returned `HTTP 200` with exact `loanPolicy`: `CPE-FPG-001` (`FPGA`: `5/1–7`), `CPE-LOG-001`, `CPE-OSC-001`, `CPE-OSC-002` (`Measurement`: `3/1–5`), `CPE-RPI-001`, `CPE-RPI-002` (`Microcontrollers`: `7/1–14`) | **Passed (Live)** |
| **`EV-PD-04`** | Changed `BR-05` Phase 3 Invalid Shape & Lower Bound | Custodian `POST /api/v1/custodian/checkouts` with `loanDurationDays: 0` and `"3"` | Both rejected with `HTTP 400`, `code=INVALID_LOAN_DURATION`, message `"Loan duration must be a whole number of at least 1 day."` before DB lookup | **Passed (Live)** |
| **`EV-PD-05`** | Changed `BR-05` Phase 4 Missing Resource Lookup | Custodian `POST /api/v1/custodian/checkouts` (`requestId: "non-existent-probe"`, `loanDurationDays: 6`) | Returned `HTTP 404`, `code=REQUEST_NOT_FOUND` (confirming positive integer passes Phase 3) | **Passed (Live)** |
| **`EV-PD-06`** | Changed `BR-05` Phase 5 State Conflict Precedence | Custodian `POST /api/v1/custodian/checkouts` (`requestId: "seed_request_checked_out"`, `loanDurationDays: 6`) | Returned `HTTP 409`, `code=CONCURRENT_CHECKOUT_CONFLICT` cleanly without altering historical active loan | **Passed (Live)** |
| **`EV-PD-07`** | Preserved Sprint 1 Auth (`401`) & RBAC (`403`) | Unauth `GET /items`, Unauth `POST /checkouts`, Borrower `POST /checkouts` (`loanDurationDays: 99`) | Unauth endpoints returned `HTTP 401 UNAUTHENTICATED`; Borrower returned `HTTP 403 FORBIDDEN_ROLE` ahead of payload validation | **Passed (Live)** |
| **`EV-PD-08`** | Preserved Historical `ACTIVE` Loans & Logout | Custodian `GET /api/v1/custodian/requests` + `POST /api/v1/auth/logout` | Returned `HTTP 200` (`pending=2`, `activeLoans=3`) matching pre-deploy timestamps identically (**see Table 3.1 below**); both probe sessions revoked via `/logout` | **Passed (Live Before/After Verified)** |

### 3.1 Pre-Deploy vs. Post-Deploy Historical Loan Preservation Comparison (`EV-PD-08`)

| Asset Tag & Loan / Pre-Deploy Reference | Pre-Deploy Persisted Timestamps (Prior Artifacts) | Post-Deploy Live Snapshot (`equipflow-00011-s8l`, `2026-11-29T12:23:05Z`) | Match |
| :--- | :--- | :--- | :---: |
| **`CPE-RPI-002`** (`seed_loan_checked_out`, Lab 6 preflight `01-preflight-equipflow-00009-kns.json` & `uat-plan.md` §3.2.1 on `2026-11-23`) | `checkedOutAt: 2026-11-12T00:00:00.000Z`<br>`dueDate: 2026-11-19T00:00:00.000Z` | `checkedOutAt=2026-11-12T00:00:00.000Z`<br>`dueDate=2026-11-19T00:00:00.000Z` | **Exact Match** |
| **`CPE-OSC-001`** (`cmwns3i0h0003s601a249sjb7`, Lab 6 preflight `01-preflight-equipflow-00009-kns.json` & `uat-plan.md` §3.2.1 on `2026-11-23`) | `checkedOutAt: 2026-11-19T16:42:39.472Z`<br>`dueDate: 2026-11-26T16:42:39.472Z` | `checkedOutAt=2026-11-19T16:42:39.472Z`<br>`dueDate=2026-11-26T16:42:39.472Z` | **Exact Match** |
| **`CPE-RPI-001`** (`cmwuqbdqb0003s601jm1zifq0`, Lab 6 UAT `R01` `defect-triage.md` §2.1 & `MyRequests.test.tsx:158` on `2026-11-24`) | `checkedOutAt: 2026-11-24T13:27:11.170Z`<br>`dueDate: 2026-12-01T13:27:11.170Z` (`+7d`) | `checkedOutAt=2026-11-24T13:27:11.170Z`<br>`dueDate=2026-12-01T13:27:11.170Z` | **Exact Match** |

### 3.2 Explicit Scope Boundary — Unrun Live Cloud Run Checks vs. Separate CI/E2E Evidence

To protect the two existing live `PENDING` reservations (`CPE-OSC-002` protected Lab 5 `C-05` record and `CPE-FPG-001` supporting `BORROWER_FULL` `3/3` quota) and keep live Cloud SQL unmutated, the following `BR-05` v2 checks were **explicitly NOT run on live Cloud Run `equipflow-00011-s8l`** and are verified separately in automated CI/E2E suites:

| Check Description | Live Cloud Run Status (`equipflow-00011-s8l`) | Separate Automated Evidence (`45606f4` / `6ed5d12`) |
| :--- | :--- | :--- |
| **Successful production checkout (`201`)** with category default (`3d`/`5d`/`7d`) or bounded override (`1..maxDays`) | **Unrun on Cloud Run** *(intentionally skipped to avoid mutating live Cloud SQL or touching protected reservations `CPE-OSC-002` / `CPE-FPG-001`)* | Verified in `CI - Test & Docker` PostgreSQL 16 (`Run #46259921877` on `45606f4`, `API-07-01`–`02`, `49/49` server passed) and Playwright Chromium E2E (`E2E-01-01`, `E2E-07-01`, `5/5` passed on `6ed5d12`). |
| **Phase 6 category maximum rejection** (`loanDurationDays > policy.maxDays`) on an eligible `PENDING`/`RESERVED` request | **Unrun on Cloud Run** *(live queue held only protected reservations `CPE-OSC-002` and `CPE-FPG-001`)* | Verified in `CI - Test & Docker` PostgreSQL 16 (`Run #46259921877` on `45606f4`, `API-07-03` Phase 6 cases `6` Measurement / `8` FPGA / `15` Microcontrollers -> `400 INVALID_LOAN_DURATION`, `49/49` server passed). |
| **Nested `requests[].item.loanPolicy` inspection** on `GET /api/v1/custodian/requests` | **Unrun in `post-deploy-live-check.txt`** *(`EV-PD-08` verified `HTTP 200`, `pending=2`, `activeLoans=3` without printing nested queue `item.loanPolicy`; catalog `loanPolicy` across all `6` items was verified live in `EV-PD-03`)* | Verified in `CI - Test & Docker` PostgreSQL 16 (`Run #46259921877` on `45606f4`, `API-07-06`, `49/49` server passed). |
