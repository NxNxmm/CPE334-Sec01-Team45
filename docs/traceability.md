# Requirements Traceability Matrix

## CPE Equipment & Hardware Inventory and Borrowing System (EquipFlow)

**Document ID:** `TRACE-01`  
**Version:** `1.5.0` (Final Delivery FR-21 Contract Revision)  
**Status:** Local final-candidate verification recorded (`#73`); Deliverable 2 results retained (`#68`)  
**Deliverable:** Final Delivery — Requirements and Verification Traceability  

---

## 1. Traceability Matrix Overview

This complete project traceability matrix maps all Functional Requirements (`FR-01`–`FR-21`), Business Rules (`BR-01`–`BR-08`), and Non-Functional Requirements (`NFR-01`–`NFR-06`) from the [Software Requirements Specification](./srs.md) through their Features ([Feature Inventory](./features.md)), Acceptance Criteria, Planned Verification Cases, Exact Repository Test Files & Test IDs, and Honest Execution Status.

* **Disclosure Convention:** Sprint 1 & Lab 7 maintained checks carry observed `PASS` status (`v0.2.1-lab7` & regression on `#68`). Sprint 2 and Sprint 3 Phase 1 (`FR-20`) tests carry `PASS (#68)` with exact observed files and suite outputs ([tdd-green.log](./sprints/sprint-2/evidence/tdd-green.log)). FR-21 local results are linked to the tested implementation commit. Final release UAT remains pending.

---

## 2. Complete System Traceability Matrix

| Req ID | Req Type | Feature | Target Sprint | AC / NFR Reference | Planned Test ID | Actual File / Test / Measurement | Result & Version |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **FR-01** | Functional | `F-01` | Sprint 1 | `AC-01` (`SRS §4.1`) | `TEST-AUTH-01` | `server/tests/sprint-1/auth.api.test.ts` (`API-01-01..03`), `client/tests/sprint-1/Login.test.tsx` (`UI-01-01..02`) | `PASS (v0.2.1-lab7 & #68)` |
| **FR-02** | Functional | `F-01` | Sprint 1 | `AC-02` (`SRS §4.1`) | `TEST-AUTH-02` | `server/tests/sprint-1/auth.api.test.ts` (`API-01-04`) | `PASS (v0.2.1-lab7 & #68)` |
| **FR-03** | Functional | `F-01` | Sprint 1 | `AC-03` (`SRS §4.1`) | `TEST-AUTH-03` | `server/tests/sprint-1/auth.api.test.ts` (`API-01-05..07`) | `PASS (v0.2.1-lab7 & #68)` |
| **FR-04** | Functional | `F-01` | Sprint 1 | `AC-04`, `NFR-02` | `TEST-AUTH-04` | `server/tests/sprint-1/auth.api.test.ts` (`API-01-08..09`), `client/tests/sprint-1/AppAccessControl.test.tsx`, `e2e/sprint-1/access-control.spec.ts` | `PASS (v0.2.1-lab7 & #68)` |
| **FR-05** | Functional | `F-02` | Sprint 1 | `AC-05` (`SRS §4.2`) | `TEST-CAT-01` | `server/tests/sprint-1/catalog.api.test.ts` (`API-01-11`), `client/tests/sprint-1/Catalog.test.tsx` (`UI-01-03`), `e2e/sprint-1/domain-journey.spec.ts` | `PASS (v0.2.1-lab7 & #68)` |
| **FR-06** | Functional | `F-02` | Sprint 1 (Lab 7) | `AC-06` (`CHG-LAB7-01`) | `TEST-CAT-02`, `API-07-05`, `UI-07-01` | `server/tests/sprint-1/catalog.api.test.ts` (`API-01-12..13`, `API-07-05`, `API-07-05B`), `client/tests/sprint-1/Catalog.test.tsx` (`UI-01-04`, `UI-07-01`, `UI-07-01B`) | `PASS (v0.2.1-lab7 & #68)` |
| **FR-07** | Functional | `F-02` (Manage) | Sprint 2 | `AC-S2-01`, `AC-S2-02` | `API-S2-01..02`, `UI-S2-04` | `server/tests/sprint-2/sprint2-3.api.test.ts` (`API-S2-01..02`), `client/tests/sprint-2/sprint2-3.ui.test.tsx` (`UI-S2-04`), `e2e/sprint-2/sprint2-3.spec.ts` | `PASS (#68)` |
| **FR-08** | Functional | `F-02` (Manage) | Sprint 2 | `AC-S2-03`, `AC-S2-04` | `API-S2-03..04`, `UI-S2-04` | `server/tests/sprint-2/sprint2-3.api.test.ts` (`API-S2-03..04`), `client/tests/sprint-2/sprint2-3.ui.test.tsx` (`UI-S2-04`) | `PASS (#68)` |
| **FR-09** | Functional | `F-03` | Sprint 1 | `AC-09` (`SRS §4.3`) | `TEST-REQ-01` | `server/tests/sprint-1/requests.api.test.ts` (`API-01-14..17`), `e2e/sprint-1/domain-journey.spec.ts` (`E2E-01-01`) | `PASS (v0.2.1-lab7 & #68)` |
| **FR-10** | Functional | `F-03` | Sprint 1 | `AC-10` (`SRS §4.3`) | `TEST-REQ-02` | `server/tests/sprint-1/requests.api.test.ts` (`API-01-18`), `client/tests/sprint-1/MyRequests.test.tsx` (`UI-01-07`) | `PASS (v0.2.1-lab7 & #68)` |
| **FR-11** | Functional | `F-03` | Sprint 1 / 2 | `AC-11`, `AC-S2-06` | `TEST-REQ-03`, `API-S2-06` | `server/tests/sprint-1/requests.api.test.ts` (`API-01-19`) + `server/tests/sprint-2/sprint2-3.api.test.ts` (`API-S2-06`) | `PASS (#68)` |
| **FR-12** | Functional | `F-03` (Cancel) | Sprint 2 | `AC-S2-05`, `AC-S2-06` | `API-S2-05..06`, `UI-S2-02`, `E2E-S2-01` | `server/tests/sprint-2/sprint2-3.api.test.ts` (`API-S2-05..06`), `client/tests/sprint-2/sprint2-3.ui.test.tsx` (`UI-S2-02`), `e2e/sprint-2/sprint2-3.spec.ts` (`E2E-S2-01`) | `PASS (#68)` |
| **FR-13** | Functional | `F-04` | Sprint 1 (Lab 7) | `AC-13` (`SRS §4.4`) | `TEST-CHK-01` | `server/tests/sprint-1/checkout.api.test.ts` (`API-01-20`), `client/tests/sprint-1/CustodianDesk.test.tsx` (`UI-01-08`) | `PASS (v0.2.1-lab7 & #68)` |
| **FR-14** | Functional | `F-04` | Sprint 1 (Lab 7) | `AC-14` (`BR-05` v2) | `TEST-CHK-02`, `API-07-01..06`, `E2E-07-01` | `server/tests/sprint-1/checkout.api.test.ts` (`API-01-21..23`, `API-07-01..06`), `client/tests/sprint-1/CustodianDesk.test.tsx` (`UI-07-02..03`), `e2e/sprint-1/domain-journey.spec.ts` (`E2E-07-01`) | `PASS (v0.2.1-lab7 & #68)` |
| **FR-15** | Functional | `F-04` (Walk-in) | Sprint 2 | `AC-S2-09`, `AC-S2-10` | `API-S2-09..10C`, `UI-S2-03`, `E2E-S2-02` | `server/tests/sprint-2/sprint2-3.api.test.ts` (`API-S2-09..10C`), `client/tests/sprint-2/sprint2-3.ui.test.tsx` (`UI-S2-03`), `e2e/sprint-2/sprint2-3.spec.ts` (`E2E-S2-02`) | `PASS (#68)` |
| **FR-16** | Functional | `F-04` (Reject) | Sprint 2 | `AC-S2-07`, `AC-S2-08` | `API-S2-07..08`, `UI-S2-03`, `E2E-S2-02` | `server/tests/sprint-2/sprint2-3.api.test.ts` (`API-S2-07..08`), `client/tests/sprint-2/sprint2-3.ui.test.tsx` (`UI-S2-03`) | `PASS (#68)` |
| **FR-17** | Functional | `F-05` | Sprint 2 | `AC-S2-11..13` | `API-S2-11..13`, `UI-S2-03`, `E2E-S2-02` | `server/tests/sprint-2/sprint2-3.api.test.ts` (`API-S2-11..13`), `client/tests/sprint-2/sprint2-3.ui.test.tsx` (`UI-S2-03`), `e2e/sprint-2/sprint2-3.spec.ts` (`E2E-S2-02`) | `PASS (#68)` |
| **FR-18** | Functional | `F-06` | Sprint 2 | `AC-S2-14` | `API-S2-14`, `UI-S2-02`, `UI-S2-03` | `server/tests/sprint-2/sprint2-3.api.test.ts` (`API-S2-14`), `client/tests/sprint-2/sprint2-3.ui.test.tsx` (`UI-S2-02`), `e2e/sprint-2/sprint2-3.spec.ts` (`E2E-S2-01`) | `PASS (#68)` |
| **FR-19** | Functional | `F-07` | Sprint 2 | `AC-S2-16` | `API-S2-16`, `UI-S2-01`, `E2E-S2-01` | `server/tests/sprint-2/sprint2-3.api.test.ts` (`API-S2-16`), `client/tests/sprint-2/sprint2-3.ui.test.tsx` (`UI-S2-01`), `e2e/sprint-2/sprint2-3.spec.ts` (`E2E-S2-01`) | `PASS (#68)` |
| **FR-20** | Functional | `F-08` (Phase 1) | Sprint 3 (D2) | `AC-S3-01..03` | `API-S3-01..02`, `UI-S3-01`, `E2E-S2-02` | `server/tests/sprint-2/sprint2-3.api.test.ts` (`API-S3-01..02`), `client/tests/sprint-2/sprint2-3.ui.test.tsx` (`UI-S3-01`), `e2e/sprint-2/sprint2-3.spec.ts` (`E2E-S2-02`) | `PASS (#68)` |
| **FR-21** | Functional | `F-08` (Phase 2) | Sprint 3 (Final) | `AC-S3-05`, `AC-S3-06` | `API-S3-05`, `UI-S3-02`, `UAT-FINAL-01` | `server/tests/sprint-2/fr21.analytics.api.test.ts`, `client/tests/sprint-2/fr21.analytics.ui.test.tsx`, and `e2e/sprint-2/sprint2-3.spec.ts` ([execution record](./sprints/sprint-2/tests.md#5-fr-21-implementation-verification-73)) | `Local PASS (1756fc0); UAT-FINAL-01 pending` |
| **BR-01** | Business Rule | `F-03, F-04, F-05` | Sprint 1 / 2 | `AC-S2-03`, `AC-S2-09` | `TEST-RULE-01`, `API-S2-03`, `API-S2-10` | `server/tests/sprint-1/requests.api.test.ts` (`API-01-14..15`), `server/tests/sprint-2/sprint2-3.api.test.ts` (`API-S2-03`, `API-S2-10`) | `PASS (#68)` |
| **BR-02** | Business Rule | `F-03, F-04` | Sprint 1 / 2 | `AC-S2-10` | `TEST-RULE-02`, `API-S2-10` | `server/tests/sprint-1/checkout.api.test.ts` (`API-01-24..25`), `e2e/sprint-1/rejection-rules.spec.ts` (`E2E-01-02`), `sprint2-3.api.test.ts` (`API-S2-10`) | `PASS (#68)` |
| **BR-03** | Business Rule | `F-04` | Sprint 1 / 2 | `AC-S2-10`, `AC-S2-18` | `TEST-RULE-03`, `API-S2-10`, `API-S2-17` | `server/tests/sprint-1/checkout.api.test.ts` (`API-01-26`), `e2e/sprint-1/access-control.spec.ts`, `sprint2-3.api.test.ts` (`API-S2-17`) | `PASS (#68)` |
| **BR-04** | Business Rule | `F-03, F-04` | Sprint 1 / 2 | `AC-S2-10`, `AC-S2-14` | `TEST-RULE-04`, `API-S2-10..10C`, `API-S2-14` | `server/tests/sprint-1/requests.api.test.ts` (`API-01-16`, `API-01-27`), `sprint2-3.api.test.ts` (`API-S2-10B` PostgreSQL `FOR UPDATE`, `API-S2-10C` checkout+admission snapshot, `API-S2-14`) | `PASS (#68)` |
| **BR-05** | Business Rule | `F-04, F-06` | Sprint 1 (Lab 7) / 2 | `CHG-LAB7-01`, `AC-S2-09..14` | `TEST-CHK-02`, `API-07-01..04`, `API-S2-09`, `API-S2-14` | `server/tests/sprint-1/checkout.api.test.ts` (`API-07-01..03`, `REG-07-02..03`), `sprint2-3.api.test.ts` (`API-S2-09`, `API-S2-14`) | `PASS (#68)` |
| **BR-06** | Business Rule | `F-06` | Sprint 2 | `AC-S2-15` | `API-S2-15` | `server/tests/sprint-2/sprint2-3.api.test.ts` (`API-S2-15`: fixed-clock 48h boundaries, protected fixtures `CPE-OSC-002`/`CPE-FPG-001`, atomic races & deterministic 2nd-write sync-hook rollback) | `PASS (#68)` |
| **BR-07** | Business Rule | `F-05` | Sprint 2 | `AC-S2-13` | `API-S2-13` | `server/tests/sprint-2/sprint2-3.api.test.ts` (`API-S2-13` `LOAN_ALREADY_RETURNED` guard) | `PASS (#68)` |
| **BR-08** | Business Rule | `F-04, F-08` | Sprint 1 / 3 | `AC-S3-01` | `TEST-CHK-02`, `API-S3-01` | `server/tests/sprint-1/checkout.api.test.ts` (`API-01-21..23`), `sprint2-3.api.test.ts` (`API-S3-01` + `seed_user_system`) | `PASS (#68)` |
| **NFR-01** | Non-Funct. | `F-01` | Sprint 1 | `SRS §6` (`bcrypt >= 10`) | `TEST-NFR-01` | `server/tests/sprint-1/auth.api.test.ts` (`API-01-10`), `server/tests/sprint-1/health.api.test.ts` | `PASS (v0.2.1-lab7 & #68)` |
| **NFR-02** | Non-Funct. | `F-01`–`F-08` | Sprint 1 / 2 / 3 | `AC-S2-18`, `AC-S3-02`, `AC-S3-05` (FR-21) | `TEST-NFR-02`, `API-S2-17`, `API-S3-02`, `API-S3-05` | `server/tests/sprint-1/auth.api.test.ts` (`API-01-08..09`), `server/tests/sprint-2/sprint2-3.api.test.ts` (`API-S2-17`, `API-S3-02`), `server/tests/sprint-2/fr21.analytics.api.test.ts` (`API-S3-05`: Analytics `401` and `403` with no report data) | `Local PASS (b3a5426)` |
| **NFR-03** | Non-Funct. | `F-04` | Sprint 1 / 2 | `SRS §6` (`409` concurrency) | `TEST-RULE-02`, `API-S2-10`, `API-S2-10B` | `server/tests/sprint-1/checkout.api.test.ts` (`API-01-25`), `sprint2-3.api.test.ts` (`API-S2-10B`) | `PASS (#68)` |
| **NFR-04** | Non-Funct. | `F-04, F-07` | Sprint 2 | SRS §6 / `AC-S2-17` (`p95 < 200 ms`, `>= 50` items) | `PERF-S2-01/02` | `server/tests/sprint-2/sprint2-3.api.test.ts` ([20 samples per operation on 55 synthetic items](./sprints/sprint-2/tests.md#6-local-final-candidate-regression-73)) | `Local PASS (b3a5426): catalog 1.47 ms; checkout 2.79 ms` |
| **NFR-05** | Non-Funct. | `F-02..F-08` | Sprint 1 / 2 / 3 | `AC-S3-04` | `TEST-NFR-05`, `API-S3-03`, `UAT-FINAL-01I` | `server/tests/sprint-1/health.api.test.ts`, `server/tests/sprint-2/sprint2-3.api.test.ts` (item, returned loan and audit read-back across a new client and actual server restart; [local run](./sprints/sprint-2/tests.md#6-local-final-candidate-regression-73)) | `Local PASS (b3a5426); final Cloud Run persistence pending` |
| **NFR-06** | Non-Funct. | All UI | Sprint 2 / 3 | `AC-S2-19`, `AC-S3-06` (FR-21 layout at 375/768/1280 px) | `E2E-01-04`, `E2E-S2-03`, `UI-S3-02` | `e2e/sprint-1/layout-a11y.spec.ts` (`E2E-01-04`), `e2e/sprint-2/sprint2-3.spec.ts` (`E2E-S2-03`, `UI-S3-02`: Analytics controls visible and `scrollWidth <= innerWidth` at all three widths) | `Local PASS (b3a5426)` |

---

## 3. Sprint Coverage Summary

| Sprint | Included Feature IDs | Covered Functional Requirements | Covered Business Rules | Covered Non-Functional Requirements | Current Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Sprint 1 (incl. Lab 7)** | `F-01`, `F-02` (read), `F-03` (req), `F-04` (core) | `FR-01`–`FR-06`, `FR-09`–`FR-11`, `FR-13`, `FR-14` | `BR-01`–`BR-05` (calc/save), `BR-08` | `NFR-01`, `NFR-02`, `NFR-03`, `NFR-05` | **Completed, Deployed & Regression Passed (`#68`)** |
| **Sprint 2** | `F-02` (manage), `F-03` (cancel), `F-04` (walk-in/reject), `F-05`, `F-06`, `F-07` | `FR-07`, `FR-08`, `FR-12`, `FR-15`–`FR-19` | `BR-04` (open loans & lock), `BR-05` (overdue), `BR-06`, `BR-07` | `NFR-02`, `NFR-03`, `NFR-04`, `NFR-06` | **Implemented & Verified (`68/68` API, `30/30` UI, `8/8` E2E)** |
| **Sprint 3 (Phase 1 — D2)** | `F-08` (`AuditLog` persistence + Log Viewer) | `FR-20` | `BR-08` | `NFR-02`, `NFR-05` | **Deliverable 2 results (`#68`): FR-20 / NFR-02 verified; NFR-05 covered the created item and its `ITEM_CREATED` audit in a fresh client. See §4 for the final-candidate persistence result.** |
| **Sprint 3 (Phase 2 — Final)** | `F-08` (Summary Reporting) + Full Regression & UAT | `FR-21`, Full Compliance | Full Compliance | Full Regression, `TD-01`–`TD-04` | **Local integrated regression PASS (`b3a5426`); final release and independent UAT pending** |

---

## 4. Coverage Gap Analysis & Approved Baseline Changes

1. **Zero Orphan Requirements:** Every SRS requirement (`FR-01`–`FR-21`, `BR-01`–`BR-08`, `NFR-01`–`NFR-06`) maps directly to at least one feature, AC, and real repository test ID.
2. **Sprint 1 Baseline Integrity (`v0.1.0-sprint1` / `v0.2.1-lab7`):** Lab 7 (`#57`/`#58`) revised `BR-05`, `FR-06`, and `FR-14` for deterministic category loan policy (`Measurement`: 3/5d, `FPGA`: 5/7d, `Microcontrollers`/Fallback: 7/14d), preserved cleanly across Sprint 2 walk-in and counter checkouts.
3. **Deliverable 2 evidence (historical):** The Sprint 2 features and Sprint 3 `FR-20` were verified in the 68-server, 30-client, 8-E2E run. Local `API-S3-03` covered created-item and `ITEM_CREATED` audit read-back through a fresh Prisma client. Cloud Run revision `equipflow-00012-wrs` passed 20/20 non-destructive smoke and retained-fixture checks. Returned-loan reconnection, server restart, and live persistence remained outstanding at that checkpoint.
4. **Final-candidate persistence:** Expanded `API-S3-03` passed locally at `b3a5426`. It verified the item, returned loan, and audit trail through a fresh client and a separate HTTP server process on the same database without reseeding. Final Cloud Run persistence is pending under `UAT-FINAL-01I`. [Local regression evidence](./sprints/sprint-2/tests.md#6-local-final-candidate-regression-73)
