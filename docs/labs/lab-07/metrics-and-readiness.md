# Lab 7 Project Metrics, Release Readiness & Retrospective

**Document ID:** `METRICS-READY-LAB7-01`  
**Version:** `1.0.1`  
**Date:** 2026-11-29  
**Team:** `TH-045_P2` — Norawit Mahaprom (`67070501026`, `@NxNxmm`) & Pawarisa Thongchua (`67070501032`, `@itspxsh`)  
**Repository:** `https://github.com/NxNxmm/CPE334-Sec01-Team45`  
**Tracking Issue:** `#60` (`L7-4`)  
**Metrics Snapshot Timestamp:** `2026-11-29T12:24:45Z` (`2026-11-29 19:24:45 ICT`)  
**Observation Window:** `2026-11-12` (Sprint 1 creation) through `2026-11-29T12:24:45Z` (post-deploy on `main` `45606f4`)  
**Maintained Release Target:** `main` commit `45606f438183e868cb0036c45387cfaed3f3b1c9` (tag `v0.2.1-lab7`) · Revision `equipflow-00011-s8l` (`100%` traffic) · URL `https://equipflow-ddqo5fpv2a-as.a.run.app` · Deploy Run `#46259921877`

---

## 1. Part C — Five Dated, Verifiable Project Metrics

### 1.1 Summary Metric Register (`M-01`–`M-05`)

| Metric ID | Metric Name & Definition | Repository Scope & Window | Snapshot Time (`UTC` / `ICT`) | Exact Value (Count / Ratio) | Source & Embedded Reconciliation |
| :---: | :--- | :--- | :---: | :--- | :--- |
| **`M-01`** | **Completed Issues:** GitHub Issues in state `closed` over total tracked project Issues created in `NxNxmm/CPE334-Sec01-Team45` | Full project lifecycle (`2026-11-12`–`2026-11-29`); excludes PRs | `2026-11-29T12:24:45Z` (`19:24:45 ICT`) | **`25 / 30` closed (`83.3%`)**; `5` open (`#57`–`#61`, where `#57`/`#58` are delivered on `main` awaiting closure) | GitHub Issues API (`GET /issues`); **Table 1.2** |
| **`M-02`** | **Merged PRs:** Pull Requests merged into `sprint-1-staging` or `main` over total opened PRs | Full repository PR history (`2026-11-12`–`2026-11-29`) | `2026-11-29T12:24:45Z` (`19:24:45 ICT`) | **`32 / 34` merged (`94.1%`)**; `2` closed unmerged (`#34` intentional gate proof, `#39` superseded); `0` open | GitHub Pulls API (`GET /pulls`); **Table 1.3** |
| **`M-03`** | **Automated Test Results:** Total passing assertions across Backend Vitest+Supertest (PostgreSQL 16), Frontend Vitest+RTL, and Playwright Chromium E2E on maintained Sprint 1 code | Maintained Sprint 1 (`6ed5d12` / `main` `45606f4`, identical code tree) | `2026-11-29T11:19:47Z` (local E2E+Vitest) & `12:01:05Z` (CI Run `#46259921877`) | **`79 / 79` passed (`100.0%`)**, **`0` failed, `0` skipped** (`49/49` server in `9.14s`, `25/25` client in `6.72s`, `5/5` E2E in `15.8s`; CI confirmed `49/49` server + `25/25` client on `45606f4`) | `docs/labs/lab-07/evidence/green-test-output.txt` & GitHub Actions Run `#46259921877` |
| **`M-04`** | **UAT & Maintenance Defect Status (EquipFlow):** Resolved & accepted EquipFlow defects by severity over total confirmed incoming/maintenance defects | Lab 6 UAT (`v0.1.0-sprint1` / `0ecf793`) through Lab 7 post-deploy (`45606f4`) | `2026-11-29T12:24:45Z` (`19:24:45 ICT`) | **`2 / 2` resolved (`100.0%`)**; **`0` Critical / `0` Major / `0` Minor open** (`DEF-EF-01` `#52` & `DEF-EF-02` `#53` closed `2026-11-28`, `0` new defects in Lab 7; partner Appointly outgoing findings: `2` Major resolved/retested + `1` Minor accepted limitation) | `docs/labs/lab-06/defect-triage.md`, `acceptance-record.md`, & `deployment-verification.md` |
| **`M-05`** | **CI & Deployment Run Outcomes:** Workflow runs concluding `success` over total completed GitHub Actions runs (`CI - Test & Docker` & `Deploy EquipFlow to Cloud Run`) | Full CI/CD history (`2026-11-16T19:36:10Z` starting with Run `43941048983` through `2026-11-29T12:24:45Z`); recent subtotal Labs 6–7 (`2026-11-26` onward) | `2026-11-29T12:24:45Z` (`19:24:45 ICT`) | **`67 / 71` passed (`94.4%`)**, `4` failed overall (`CI - Test & Docker`: `58/61` = `95.1%`; `Deploy`: `9/10` = `90.0%`); **Labs 6–7 window (`>= 2026-11-26`): `26 / 26` passed (`100.0%`)** | GitHub Actions Runs API (`total_count=71`, earliest Run `#43941048983`); **Table 1.4** |

---

### 1.2 Metrics Interpretation

Although CI passed 26 consecutive runs (100.0%, 26/26) since 2026-11-26 and automated verification reached 79/79 passes, two concrete gaps surfaced: (1) Playwright E2E runs (`5/5`) execute only locally rather than inside `ci-docker.yml`, creating manual verification drift risk; (2) 5 Lab 7 issues (`#57`–`#61`) remained open after staging/release merges because PRs used `Refs` without follow-up closure. Before the Sprint 2 release PR, `@NxNxmm` will add a headless Playwright E2E job to `ci-docker.yml` and close delivered issues `#57`–`#60`, with `@itspxsh` reviewing the CI workflow update.

---

### 1.3 Embedded Reconciliation Tables (Self-Contained Verification Data)

#### Table 1.2 — Complete GitHub Issue Register (`30` Issues: `25` Closed, `5` Open at `2026-11-29T12:24:45Z`)

| Issue | State | Created (`UTC`) | Closed (`UTC`) | Title |
| :---: | :---: | :---: | :---: | :--- |
| `#2` | `closed` | `2026-11-12` | `2026-11-13` | `[Sprint 1] Issue 1: Engineering Contracts & Test Specifications (Part E)` |
| `#3` | `closed` | `2026-11-12` | `2026-11-13` | `[Sprint 1] Issue 2: Project Scaffold & Database Setup` |
| `#4` | `closed` | `2026-11-12` | `2026-11-13` | `[Sprint 1] Issue 3: Feature F-01 — Authentication & Role Identity` |
| `#5` | `closed` | `2026-11-12` | `2026-11-13` | `[Sprint 1] Issue 4: Feature F-02 — Serialized Equipment Catalog` |
| `#6` | `closed` | `2026-11-12` | `2026-11-13` | `[Sprint 1] Issue 5: Feature F-03 — Borrower Requests & Data Isolation` |
| `#7` | `closed` | `2026-11-12` | `2026-11-14` | `[Sprint 1] Issue 6: Feature F-04 — Custodian Counter Checkout` |
| `#8` | `closed` | `2026-11-12` | `2026-11-14` | `[Sprint 1] Issue 7: Sprint 1 Integration Testing & Verification (Part F)` |
| `#9` | `closed` | `2026-11-12` | `2026-11-14` | `[Sprint 1] Issue 8: Deliverable 1 Final PDF Report & Submission` |
| `#20` | `closed` | `2026-11-15` | `2026-11-15` | `[Lab 5] L5-0: Record team GCP project setup and access` |
| `#21` | `closed` | `2026-11-15` | `2026-11-15` | `[Lab 5] L5-1: Cloud-readiness refactor and PostgreSQL 16 migration` |
| `#22` | `closed` | `2026-11-15` | `2026-11-19` | `[Lab 5] L5-2: Containerize EquipFlow` |
| `#23` | `closed` | `2026-11-15` | `2026-11-18` | `[Lab 5] L5-3: Add PR build, tests and container CI` |
| `#24` | `closed` | `2026-11-15` | `2026-11-19` | `[Lab 5] L5-4: Deploy EquipFlow to GCP for the first time` |
| `#25` | `closed` | `2026-11-15` | `2026-11-21` | `[Lab 5] L5-5: Connect GitHub to GCP and enforce the merge gate` |
| `#26` | `closed` | `2026-11-15` | `2026-11-21` | `[Lab 5] L5-6: Automate deployment from main and verify the release` |
| `#27` | `closed` | `2026-11-15` | `2026-11-22` | `[Lab 5] L5-7: Verify data persistence across restart and redeploy` |
| `#28` | `closed` | `2026-11-15` | `2026-11-22` | `[Lab 5] L5-8: Finalize deployment documentation and submission PDF` |
| `#42` | `closed` | `2026-11-22` | `2026-11-26` | `[Lab 6] L6-1: Sprint 1 UAT plan and safe handoff (Part A)` |
| `#43` | `closed` | `2026-11-22` | `2026-11-28` | `[Lab 6] L6-2: Independent UAT execution on partner team's Sprint 1 release (Part B)` |
| `#44` | `closed` | `2026-11-22` | `2026-11-28` | `[Lab 6] L6-3: Outgoing defect reports and incoming finding triage (Part C)` |
| `#45` | `closed` | `2026-11-22` | `2026-11-28` | `[Lab 6] L6-4: Fix release-blocking defects (RED/GREEN TDD) and redeploy — or run TA controlled exercise (Part D)` |
| `#46` | `closed` | `2026-11-22` | `2026-11-28` | `[Lab 6] L6-5: Independent retest and final Sprint 1 UAT acceptance decisions (Part D)` |
| `#47` | `closed` | `2026-11-22` | `2026-11-28` | `[Lab 6] L6-6: Assemble self-contained Lab 6 PDF and submit on LEB2 (Section 4)` |
| `#52` | `closed` | `2026-11-27` | `2026-11-28` | `[Lab 6][Defect] DEF-EF-01: Missing redirect and unauthorized notice when Borrower visits /custodian/desk` |
| `#53` | `closed` | `2026-11-27` | `2026-11-28` | `[Lab 6][Defect] DEF-EF-02: Approved requests displayed under Pending Requests table with static Pending Approval badge` |
| `#57` | `open` | `2026-11-28` | `—` | `[Lab 7] L7-1: Change Request — Category-Based Loan Duration Policy & Custodian Bounded Override (BR-05, FR-06, FR-14)` |
| `#58` | `open` | `2026-11-28` | `—` | `[Lab 7] L7-2: Part A — Impact Analysis & Revised Engineering Contracts (PR before implementation)` |
| `#59` | `open` | `2026-11-28` | `—` | `[Lab 7] L7-3: Part B — RED→GREEN Implementation, Regression Verification & Maintained Cloud Run Release` |
| `#60` | `open` | `2026-11-28` | `—` | `[Lab 7] L7-4: Parts C & D — Dated Project Metrics, Release Readiness Assessment & Retrospective` |
| `#61` | `open` | `2026-11-28` | `—` | `[Lab 7] L7-5: Assemble Self-Contained Lab 7 PDF and Submit on LEB2` |

#### Table 1.3 — Complete Pull Request Register (`34` PRs: `32` Merged, `2` Closed Unmerged, `0` Open at `2026-11-29T12:24:45Z`)

| PR | Branches (`head` → `base`) | Outcome & Date (`UTC`) | Title |
| :---: | :--- | :--- | :--- |
| `#1` | `docs/product-baseline` → `sprint-1-staging` | Merged (`2026-11-12`) | `[Sprint 1] docs: Engineering baseline and system architecture (Parts A-D)` |
| `#10` | `docs/sprint-1-contracts` → `sprint-1-staging` | Merged (`2026-11-12`) | `[Sprint 1] Issue 1: Engineering Contracts & Test Specifications (Part E)` |
| `#11` | `chore/project-scaffold` → `sprint-1-staging` | Merged (`2026-11-13`) | `[Sprint 1] Issue 2: Project Scaffold & Database Setup` |
| `#12` | `feat/f01-auth-system` → `sprint-1-staging` | Merged (`2026-11-13`) | `[Sprint 1] Issue 3: Feature F-01 — Authentication & Role Identity` |
| `#13` | `feat/f02-catalog-browse` → `sprint-1-staging` | Merged (`2026-11-13`) | `[Sprint 1] Issue 4: Feature F-02 — Serialized Equipment Catalog` |
| `#14` | `feat/f03-borrower-requests` → `sprint-1-staging` | Merged (`2026-11-13`) | `[Sprint 1] Issue 5: Feature F-03 — Borrower Requests & Data Isolation` |
| `#15` | `feat/f04-custodian-checkout` → `sprint-1-staging` | Merged (`2026-11-13`) | `[Sprint 1] Issue 6: Feature F-04 — Custodian Counter Checkout` |
| `#16` | `test/sprint1-verification` → `sprint-1-staging` | Merged (`2026-11-14`) | `[Sprint 1] Issue 7: Sprint 1 Integration Testing & Verification (Part F)` |
| `#17` | `sprint-1-staging` → `main` | Merged (`2026-11-14`) | `release(sprint-1): EquipFlow v0.1.0-sprint1 working domain slice` |
| `#18` | `itspxsh-patch-1` → `sprint-1-staging` | Merged (`2026-11-14`) | `[Sprint 1] Issue 8: Deliverable 1 PDF (Parts A–F)` |
| `#19` | `sprint-1-staging` → `main` | Merged (`2026-11-15`) | `[Sprint 1] Lastest doccument update to main` |
| `#29` | `feat/lab5-cloud-readiness` → `sprint-1-staging` | Merged (`2026-11-15`) | `[Lab 5] L5-1: Cloud-readiness refactor and PostgreSQL 16 migration (#21)` |
| `#30` | `feat/lab5-containerize` → `sprint-1-staging` | Merged (`2026-11-16`) | `[Lab 5] L5-2: Containerize EquipFlow` |
| `#31` | `feat/lab5-ci` → `sprint-1-staging` | Merged (`2026-11-18`) | `[Lab 5] L5-3: Add PR build, tests and container CI (#23)` |
| `#32` | `feat/lab5-auto-deploy` → `sprint-1-staging` | Merged (`2026-11-19`) | `[Lab 5] L5-6: Automate deployment from main and verify the release` |
| `#33` | `feat/lab5-first-deploy` → `sprint-1-staging` | Merged (`2026-11-19`) | `[Lab 5] L5-4: Add GCP first-deploy provisioning scripts and runbook (#24)` |
| `#34` | `test/prove-gate` → `main` | Closed Unmerged (`2026-11-19`) | `[Lab 5] Prove C-02 merge gate (DO NOT MERGE)` |
| `#35` | `feat/lab5-wif-merge-gate` → `sprint-1-staging` | Merged (`2026-11-21`) | `[Lab 5] L5-5: Connect GitHub to GCP (WIF) and enforce protect-main merge gate (#25)` |
| `#36` | `sprint-1-staging` → `main` | Merged (`2026-11-21`) | `[Lab 5] L5-6: Release automated deployment to main` |
| `#37` | `feat/lab5-visible-release` → `sprint-1-staging` | Merged (`2026-11-21`) | `[Lab 5] L5-6: Add visible KMUTT lending policy UI update and Release 1 evidence (#26)` |
| `#38` | `sprint-1-staging` → `main` | Merged (`2026-11-21`) | `[Lab 5] L5-6: Release visible KMUTT lending policy update to main` |
| `#39` | `docs/lab5-7-8-evidence` → `sprint-1-staging` | Closed Unmerged (`2026-11-22`) | `[Lab 5] Verify persistence and finalize deployment evidence (#27, #28)` |
| `#40` | `docs/lab5-7-persistence` → `sprint-1-staging` | Merged (`2026-11-22`) | `[Lab 5] L5-7: Verify data persistence across restart and redeploy (#27)` |
| `#41` | `docs/lab5-8-runbook-pdf` → `sprint-1-staging` | Merged (`2026-11-22`) | `[Lab 5] L5-8: Finalize deployment documentation and submission PDF (#28)` |
| `#48` | `docs/lab6-uat-plan` → `sprint-1-staging` | Merged (`2026-11-23`) | `[Lab 6] L6-1: Add Sprint 1 UAT plan and safe handoff package (Part A)` |
| `#49` | `docs/lab6-partner-uat-execution` → `sprint-1-staging` | Merged (`2026-11-26`) | `[Lab 6] L6-2: Record independent manual and exploratory UAT execution on Appointly (Part B)` |
| `#50` | `docs/lab6-defect-triage` → `sprint-1-staging` | Merged (`2026-11-27`) | `docs(lab6): complete outgoing defect reports and incoming triage (L6-3)` |
| `#51` | `fix/lab6-def-ef-01-02` → `sprint-1-staging` | Merged (`2026-11-27`) | `fix(lab6): resolve DEF-EF-01 and DEF-EF-02 UI defects (L6-4)` |
| `#54` | `sprint-1-staging` → `main` | Merged (`2026-11-27`) | `release(lab6): deploy Sprint 1 defect fixes DEF-EF-01 and DEF-EF-02 to main (L6-5)` |
| `#55` | `docs/lab6-acceptance-retest` → `sprint-1-staging` | Merged (`2026-11-28`) | `docs(lab6): record independent retest and bidirectional Sprint 1 UAT acceptance (L6-5)` |
| `#56` | `docs/lab6-submission-pdf` → `sprint-1-staging` | Merged (`2026-11-28`) | `docs(lab6): add self-contained Lab 6 final submission PDF (L6-6)` |
| `#62` | `docs/lab7-contract-change` → `sprint-1-staging` | Merged (`2026-11-29`) | `docs(lab7): Part A impact analysis and revised contracts for BR-05 category loan policy (L7-2)` |
| `#63` | `feat/lab7-br05-category-loan-policy` → `sprint-1-staging` | Merged (`2026-11-29`) | `feat(lab7): implement BR-05 category loan policy, bounded override & preview (L7-3)` |
| `#64` | `sprint-1-staging` → `main` | Merged (`2026-11-29`) | `release(lab7): promote maintained Sprint 1 (BR-05 category loan policy) to main` |

#### Table 1.4 — CI & Deployment Run Reconciliation (`71` Total Runs from `2026-11-16T19:36:10Z`: `67` Passed, `4` Failed)

| Breakdown Group | Run ID(s) / Counts | Branch / Event | Conclusion & Notes |
| :--- | :--- | :--- | :--- |
| **Workflow Totals (`2026-11-16`–`2026-11-29`)** | `CI - Test & Docker`: `58` success / `3` failure (`61`, starting with Run `#43941048983` at `2026-11-16T19:36:10Z` on `pull_request` `feat/lab5-ci`)<br>`Deploy EquipFlow to Cloud Run`: `9` success / `1` failure (`10`) | All branches (`PR` & `push`) | **`67 / 71` passed (`94.4%`)** *(including Nov 16 CI Run `#43941048983` `success`)* |
| **Historical Failed Runs (`4`)** | `44601332891` (`2026-11-19`), `44737392970` (`2026-11-20`), `44739102717` (`2026-11-20`), `44904404600` (`2026-11-21`) | `test/prove-gate` (`PR #34`), `feat/lab5-wif-merge-gate` (`PR #35`), `workflow_dispatch` on `main` | Deliberate Lab 5 merge-gate failure proof (`44601332891`) + early WIF/rollback setup runs resolved in Lab 5. |
| **Lab 7 Runs (`8` of `26` consecutive `success` since `2026-11-26`)** | `46185811277`, `46250927732` (`PR #62`)<br>`46253002433` (`push` staging)<br>`46255777099`, `46256820575` (`PR #63`)<br>`46257925224` (`push` staging)<br>`46258398859` (`PR #64`)<br>`46259921877` (`Deploy` `push main`) | `docs/lab7-contract-change`, `feat/lab7-br05-category-loan-policy`, `sprint-1-staging`, `main` | **`8 / 8` (`100.0%`) passed** — culminating in Run `#46259921877` (`main` `45606f4`, tag `v0.2.1-lab7`) rolling out **`equipflow-00011-s8l`** to Cloud Run at `2026-11-29T12:04:41Z`. |

---

## 2. Part D — Release Readiness Assessment (Maintained Sprint 1 Scope)

### Release Readiness Decision: **`READY`** *(for Maintained Sprint 1 Scope on Verified CI + Non-Destructive Live Probes)*

> **Scope Qualification:** This decision assesses **Maintained Sprint 1** implementing **`FR-01`–`FR-06`, `FR-09`–`FR-11`, `FR-13`, `FR-14`, `BR-01`–`BR-05`, `BR-08`, and `NFR-01`–`NFR-03`, `NFR-05`** (`BR-05`, `FR-06`, and `FR-14` maintained in Lab 7; deployed at `45606f438183e868cb0036c45387cfaed3f3b1c9`, tag `v0.2.1-lab7`, Cloud Run revision **`equipflow-00011-s8l`**). Deferred Sprint 2 (`FR-07`, `FR-08`, `FR-12`, `FR-15`–`FR-18`, `BR-06`, `BR-07`, `NFR-04`, `NFR-06`) and Sprint 3 (`F-08`) backlog capabilities remain explicitly out of scope. Within maintained Sprint 1, mutating `BR-05` v2 checkouts (`201`), Phase 6 category-max rejection (`400`), and nested desk queue `loanPolicy` were verified in CI PostgreSQL 16 (`49/49`) and local E2E (`5/5`) rather than mutating live Cloud SQL (`Unrun on Cloud Run` per `DEPLOY-LAB7-01` §3.2).

### 2.1 Release Readiness Checklist

| Area | Readiness Criterion | Observed Status & Evidence | Check |
| :--- | :--- | :--- | :---: |
| **1. Version & Deployed Artifact** | Release SHA, tag, revision, container digest, and live URL identified | `main` `45606f438183e868cb0036c45387cfaed3f3b1c9` (Release `PR #64`, tag **`v0.2.1-lab7`**); Cloud Run revision **`equipflow-00011-s8l`** (`100%` traffic); runtime image `sha256:5db3e64d...`; URL `https://equipflow-ddqo5fpv2a-as.a.run.app` | **PASS** |
| **2. Defects by Severity & Status** | Zero open Critical/Major/Minor defects in maintained Sprint 1 scope | `0` Critical, `0` Major, `0` Minor open (`DEF-EF-01` & `DEF-EF-02` closed & independently retested at `0ecf793`; `0` defects surfaced in Lab 7 probes) | **PASS** |
| **3. Automated & User / Live Tests** | Full automated test counts (`failed`/`skipped` stated), UAT acceptance, and honest live probe scope | Automated: `49/49` server + `25/25` client (`CI Run #46259921877` on `45606f4`) + `5/5` E2E Chromium (`6ed5d12`) = **`79/79` passed (`0` failed, `0` skipped)**; Lab 6 UAT `Accepted` (`TH-017`, `0ecf793`). Live `equipflow-00011-s8l`: `/api/health`, `/api/ready`, SPA bundle, all `6` catalog `loanPolicy` rows, Phase 3/4/5 rejections, `401`/`403` RBAC, and before/after preserved active loans (`EV-PD-01`..`08`) passed; mutating `201` checkout, Phase 6 pending-request max check, and nested desk `loanPolicy` intentionally **unrun on Cloud Run** (`DEPLOY-LAB7-01` §3.2, covered in `49/49` CI + `5/5` E2E) | **PASS** |
| **4. Technical Debt Tracked** | Known technical debt separated clearly from defects with owners & targets | `4` tracked non-defect items (`TD-01`–`TD-04`) logged in **Table 2.2** below | **PASS** |
| **5. Config, Secrets & Migrations** | Zero secrets committed; Cloud Run runtime env/secrets isolated; zero migration drift | Runtime `DATABASE_URL` & `JWT_SECRET` stored in GCP Secret Manager; pre-rollout migration check succeeded cleanly (zero new schema migrations; `0` secret hits in Git) | **PASS** |
| **6. Docs & Run Instructions** | Contracts (`CHG-LAB7-01` + 8 specs) match deployed behavior; `TD-02` logged for root `README` | All 8 contracts & `TEST-PLAN-SPRINT-01 v1.2.2` reviewed & merged in `#62`/`#63`; `README.md` local PostgreSQL/Cloud Run sync tracked as `TD-02` | **PASS** |
| **7. Deploy & Smoke Status** | Health, readiness, SPA bundle, changed catalog/rejection paths & preserved Sprint 1 paths verified on live revision | `deploy/smoke_test.py` `PASS` on **`equipflow-00011-s8l`** in CI (`#46259921877`) + locally (`19:13 ICT`); `EV-PD-01`..`08` verified live (`19:23 ICT`) with all `3` pre-deploy active loans retaining exact pre-deploy `dueDate` (`DEPLOY-LAB7-01` §3.1) | **PASS** |

### 2.2 Technical Debt Register (Explicitly Distinct from Defects)

| Debt ID | Item & Category | Why It Is Technical Debt (Not a Defect) | Impact / Risk if Deferred | Owner | Target Milestone |
| :---: | :--- | :--- | :--- | :--- | :--- |
| **`TD-01`** | **Playwright E2E not yet automated in `ci-docker.yml`** *(Test Infrastructure)* | All `5/5` E2E specs pass locally on Chromium, so runtime behavior is correct, but CI runs Vitest/Supertest + container smoke only. | UI/routing regressions caught locally might be missed in PR checks if a future PR skips local E2E execution. | `@NxNxmm` (review: `@itspxsh`) | Before Sprint 2 Release PR |
| **`TD-02`** | **Root `README.md` still references Sprint 1 SQLite dev instructions** *(Documentation Hygiene)* | Docker, CI, and Lab 5 runbooks reflect PostgreSQL 16 + Cloud Run accurately, leaving only top-level onboarding instructions outdated. | New contributors following root `README.md` directly hit dialect mismatch unless using `.env` / PostgreSQL on port `5433`. | `@itspxsh` | Sprint 2 Setup / PR |
| **`TD-03`** | **Category policy map mirrored in backend and client fallback helper** *(Maintainability / DRY)* | API payloads supply authoritative `loanPolicy`, so runtime behavior is single-source, while `client/src/utils/loanPolicy.ts` keeps a fallback map for unit test fixtures. | Adding Sprint 2 categories requires updating two `Map` constants unless extracted to a shared workspace module. | `@NxNxmm` | Sprint 2 (`F-02` / `F-06`) |
| **`TD-04`** | **Manual GitHub issue closure after staging merges** *(Workflow / Traceability)* | Staging PRs intentionally used `Refs #...` to hold closure until `main` release + post-deploy verification, leaving `#57`/`#58` temporarily open after `#64`. | Inflates open-issue counts in automated metrics snapshots until manually reconciled. | `@NxNxmm` & `@itspxsh` | Lab 7 Wrap-Up & Sprint 2 |

---

## 3. Part D — Brief Team Retrospective

1. **What helped the team most?**  
   Enforcing the reviewed Part A contract PR (`#62`) and keeping `PR #63` review fixes (`db7f105` → `6ed5d12`) before promoting to `main` surfaced subtle edge cases—phased validation precedence, modal date-overflow safety, and prototype-safe `Map` lookups—before a single line reached Cloud Run.
2. **What hurt or slowed the team down?**  
   Waiting to run `npm test` revealed host PostgreSQL port/container setup friction (`localhost:5433` vs running services), while leaving Playwright E2E out of `ci-docker.yml` and keeping `UI-07-01` coupled to a pre-existing `View Details<span>` selector forced an extra local re-verification cycle.
3. **What concrete workflow change will the team apply before the final release?**  
   Add a headless Playwright E2E job (with seeded PostgreSQL 16 service) directly into `.github/workflows/ci-docker.yml` alongside Vitest, and enforce an issue-closure checklist immediately after every `main` release verification.
