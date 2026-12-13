# Independent UAT evidence — TH017-R01

[Final Delivery PDF](../../../submissions/final_delivery_sec1_TH-045_P2.pdf) · [Independent UAT plan](../../../final-delivery/uat-plan.md) · [Tracking issue #73](https://github.com/NxNxmm/CPE334-Sec01-Team45/issues/73)

- Assessed commit: `ebe0f899222a55ebd23fb52ff19ef04104e01e53`
- Tested service: [EquipFlow on Cloud Run](https://equipflow-ddqo5fpv2a-as.a.run.app)
- Revision: `equipflow-00013-9wt` for 01A–01H. 01I spans `equipflow-00013-9wt` and `equipflow-00014-xbq` on the same image and Cloud SQL database.
- Execution: 11–12 December 2026 (ICT). Tester T1 ran 01A–01E. Tester T2 ran 01F–01I. The course report records both testers and their student IDs.
- Tester-recorded outcome: **8 PASS, 0 FAIL, 1 BLOCKED**. Acceptance remains open for 01H.

## Execution record

Source: TH-017's completed execution sheet (Results rows 10–18) and accompanying run summary. Test account emails were removed from the input descriptions. Evidence IDs are the testers' original references.

### UAT-FINAL-01A · PASS

T1 · 2026-12-11 21:07–21:08 ICT · `equipflow-00013-9wt`

- **Inputs** Anonymous session; Borrower A; GET /api/v1/custodian/reports/summary; /custodian/desk
- **Expected** Anonymous summary returns 401 UNAUTHENTICATED. Borrower summary returns 403 FORBIDDEN_ROLE. Both omit report data. Desk access returns the borrower to the catalog with feedback, and Analytics is absent.
- **Observed** Anonymous GET /api/v1/custodian/reports/summary returned 401 UNAUTHENTICATED without report data. Borrower A visiting /custodian/desk redirected to Borrower Catalog with unauthorized feedback and no Analytics tab. Authenticated GET /api/v1/custodian/reports/summary as Borrower A returned 403 FORBIDDEN_ROLE without report data.
- **Evidence IDs** `TH017-R01-01A-01`, `TH017-R01-01A-02`, `TH017-R01-01A-03`

### UAT-FINAL-01B · PASS

T1 · 2026-12-11 21:09–21:11 ICT · `equipflow-00013-9wt`

- **Inputs** Borrower Quota (3/3: TH017-R01-Q1..Q3); Q4: TH017-R01-Q4 (uat_th017_r01_item_q4); Borrower A (0/3)
- **Expected** Q4 is blocked in the UI. The request returns 400 EXCEEDS_ACTIVE_QUOTA. Q4 stays AVAILABLE, quota stays 3/3, and no request, reservation or audit row is created. Reserved equipment is unavailable.
- **Observed** Borrower Quota showed 3/3 active items and Q4 (AVAILABLE) was blocked in UI (Limit Reached 3/3). POST /api/v1/requests with Q4 itemId returned 400 EXCEEDS_ACTIVE_QUOTA; Q4 stayed AVAILABLE and quota stayed 3/3. Borrower A saw Q1 as RESERVED and unavailable.
- **Evidence IDs** `TH017-R01-01B-01`, `TH017-R01-01B-02`, `TH017-R01-01B-03`

### UAT-FINAL-01C · PASS

T1 · 2026-12-11 21:14–21:22 ICT · `equipflow-00013-9wt`

- **Inputs** M: TH017-R01-M1 (itemId: cmxiyzyvy0000s601s1o03ag2, Serial: SN-TH017-R01-M1, Measurement, GOOD); requestId: cmxj2m8zu0006s60143udwb2l (Borrower A); Borrower B
- **Expected** M can be found by the filters. The maintenance state disables borrowing. A sees the PENDING request and M is RESERVED after it is made available again. B does not see A's request and receives 403 FORBIDDEN_OWNERSHIP on cancellation. M and the pending request stay reserved and pending.
- **Observed** Created TH017-R01-M1, set MAINTENANCE (unavailable in Catalog), returned to AVAILABLE. Borrower A found M via Measurement + AVAILABLE filters and requested it (PENDING, M=RESERVED). Borrower B did not see A's request in My Requests and POST /api/v1/requests/{id}/cancel returned 403 FORBIDDEN_OWNERSHIP.
- **Evidence IDs** `TH017-R01-01C-01A`, `TH017-R01-01C-01B`, `TH017-R01-01C-02`, `TH017-R01-01C-03`

### UAT-FINAL-01D · PASS

T1 · 2026-12-11 21:23–21:40 ICT · `equipflow-00013-9wt`

- **Inputs** requestId: cmxj2m8zu0006s60143udwb2l; loanId: cmxj397rs000as601opztny9z; checkedOutAt: 2026-12-11T14:35:53.367Z (11 Dec 2026); dueDate: 2026-12-16 (5 days)
- **Expected** 6 days returns 400 INVALID_LOAN_DURATION without changing the reservation. 5 days succeeds and stores dueDate = checkedOutAt + 5 days. The approved request appears in History, outside Pending.
- **Observed** Approve & Checkout showed Measurement policy 3 days default (1–5 days allowed); 6 days blocked in UI. POST /api/v1/custodian/checkouts with loanDurationDays=6 returned 400 INVALID_LOAN_DURATION. Checkout with 5 days succeeded (dueDate = 16 Dec 2026). Borrower A saw request in History (outside Pending) and Active Loan.
- **Evidence IDs** `TH017-R01-01D-01A`, `TH017-R01-01D-01B`, `TH017-R01-01D-02`, `TH017-R01-01D-03`

### UAT-FINAL-01E · PASS

T1 · 2026-12-11 21:42–21:45 ICT · `equipflow-00013-9wt`

- **Inputs** itemId: cmxiyzyvy0000s601s1o03ag2 (TH017-R01-M1); loanId: cmxj397rs000as601opztny9z; returnedAt: 2026-12-11T14:42:21.981Z; auditId: cmxj3hjn2000es60195arcdpv (2026-12-11T14:42:21.998Z)
- **Expected** First return succeeds and M is AVAILABLE with condition GOOD. Exactly one LOAN_RETURNED event references the loan. A second return yields 409 LOAN_ALREADY_RETURNED and creates no additional return event.
- **Observed** Process Return with GOOD succeeded; M returned to AVAILABLE (GOOD). Audit History showed exactly one LOAN_RETURNED event (cmxj3hjn2000es60195arcdpv) for loan cmxj397rs000as601opztny9z. Repeat POST /api/v1/custodian/returns with returnCondition=GOOD returned 409 LOAN_ALREADY_RETURNED with no extra audit event.
- **Evidence IDs** `TH017-R01-01E-01`, `TH017-R01-01E-02`, `TH017-R01-01E-03`

### UAT-FINAL-01F · PASS

T2 · 2026-12-11 21:47–21:58 ICT · `equipflow-00013-9wt`

- **Inputs** CXL: TH017-R01-CXL (req: cmxj3npw7000gs601bq13sne4); REJ: TH017-R01-REJ (req: cmxj3p7fi000ms601wf9traqh, reason: UAT TH017-R01 reject test); DMG: TH017-R01-DMG (loan: cmxj3v06i000ss6010v11uxjo)
- **Expected** Cancel and reject release items and quota. The rejected request retains its reason. The walk-in has no linked request. Damaged return closes the loan and moves DMG to MAINTENANCE.
- **Observed** Borrower A cancelled CXL (AVAILABLE, quota released). Custodian rejected REJ with reason 'UAT TH017-R01 reject test'; A's History retained reason and REJ returned to AVAILABLE. Walk-in DMG had no linked request; DAMAGED return closed loan and moved DMG to MAINTENANCE. Borrower A quota returned to 0/3.
- **Evidence IDs** `TH017-R01-01F-01`, `TH017-R01-01F-02`, `TH017-R01-01F-03`

### UAT-FINAL-01G · PASS

T2 · 2026-12-11 22:00–22:08 ICT · `equipflow-00013-9wt`

- **Inputs** ANA: TH017-R01-ANA (uat_th017_r01_item_ana); GET /api/v1/custodian/reports/summary (Baseline -> Walk-in ANA -> Return GOOD)
- **Expected** Checkout moves one AVAILABLE into CHECKED_OUT. Total, deployable and category totals stay fixed. Utilization follows CHECKED_OUT divided by AVAILABLE + RESERVED + CHECKED_OUT. Return restores the counts. Overdue and ranked history agree with the reference, and the Borrower cannot access the report.
- **Observed** Baseline: total=17 (AVAIL=5, RES=6, OUT=4, MAINT=2, RET=0), deployable=15, ratio=26.7% (4/15), overdue=4, byCategory={FPGA:4, Measurement:5, Microcontrollers:8}. Walk-in ANA: AVAIL=4, OUT=5, ratio=33.3% (5/15). Return ANA (GOOD): restored AVAIL=5, OUT=4, ratio=26.7% (4/15). Top 5 ranked correctly; Borrower A blocked (403, see 01A).
- **Evidence IDs** `TH017-R01-01G-01`, `TH017-R01-01G-02`, `TH017-R01-01G-03`

### UAT-FINAL-01H · BLOCKED

T2 · 2026-12-11 22:08–22:25 ICT · `equipflow-00013-9wt`

- **Inputs** OD: TH017-R01-OD (loanId: uat_th017_r01_loan_od, dueDate: 2026-12-05); EXP: TH017-R01-EXP (requestId: uat_th017_r01_req_exp, createdAt: 2026-12-05)
- **Expected** Read shows overdue with no writes. Approved sync makes OD OVERDUE. Approved expiry makes EXP EXPIRED and releases its asset. Repetition adds no duplicate audit. Protected records stay unchanged.
- **Observed** BLOCKED on pre-sync read (01H-01): Sync Overdue Status was triggered prior to capturing the pre-sync overdue badge. Global actions succeeded: Sync Overdue Status marked OD OVERDUE (LOAN_MARKED_OVERDUE) and 48h Expiration Check marked EXP EXPIRED (REQUEST_EXPIRED, item released to AVAILABLE) with no duplicate audits and Protected Fixtures unchanged.
- **Evidence IDs** `TH017-R01-01H-02`, `TH017-R01-01H-03`

### UAT-FINAL-01I · PASS

T2 · 2026-12-12 00:56–01:20 ICT · `equipflow-00013-9wt -> equipflow-00014-xbq`

- **Inputs** M: TH017-R01-M1 (itemId: cmxiyzyvy0000s601s1o03ag2); loanId: cmxj397rs000as601opztny9z; auditId: cmxj3hjn2000es60195arcdpv; Image Digest: sha256:3e9edb1a...df88ed; DB: cpe334-team45:asia-southeast1:equipflow-pg / equipflow
- **Expected** The same item, returned loan and original LOAN_RETURNED audit remain readable after the operation. IDs and return/audit timestamps match, and the assessed SHA, image and durable database match.
- **Observed** Controlled restart (equipflow-00013-9wt -> equipflow-00014-xbq) used identical image digest with no reseed; /api/health (ok) and /api/ready (connected) passed. BEFORE and AFTER UI + read-only DB checks matched 100%: M=AVAILABLE/GOOD, loan=RETURNED (returnedAt 2026-12-11T14:42:21.981Z), audit=LOAN_RETURNED (2026-12-11T14:42:21.998Z). Protected Fixtures (CPE-FPG-001, CPE-OSC-002, CPE-RPI-002 / seed_loan_checked_out) remained unchanged.
- **Evidence IDs** `TH017-R01-01I-01-BEFORE`, `TH017-R01-01I-02-RESTART-1..3`, `TH017-R01-01I-03-AFTER`, `TH017-R01-CLOSE-01`

## Selected evidence captures

These are review excerpts of the supplied captures. Browser chrome, account contact fields, request construction, and unrelated rows were omitted where applicable. The two RESTART-2 excerpts come from the same source capture.

- [TH017-R01-01A-03](TH017-R01-01A-03.png) — Borrower reporting request receives HTTP 403.
- [TH017-R01-01B-01](TH017-R01-01B-01.png) — Borrower Quota is at 3/3 and the request button is unavailable for Q4.
- [TH017-R01-01C-02](TH017-R01-01C-02.png) — Borrower A sees the pending request for TH017-R01-M1.
- [TH017-R01-01D-01B](TH017-R01-01D-01B.png) — Six-day Measurement checkout returns 400 INVALID_LOAN_DURATION.
- [TH017-R01-01E-01](TH017-R01-01E-01.png) — TH017-R01-M1 return with GOOD condition succeeds.
- [TH017-R01-01F-03](TH017-R01-01F-03.png) — Audit history records the damaged return, walk-in, rejection and cancellation.
- [TH017-R01-01G-02](TH017-R01-01G-02.png) — Analytics after the probe checkout reports 5 of 15 deployed items in use (33.3%).
- [TH017-R01-01H-03](TH017-R01-01H-03.png) — Audit history shows the later overdue and expiry transitions. The missing pre-sync capture 01H-01 remains BLOCKED.
- [TH017-R01-01I-01-BEFORE](TH017-R01-01I-01-BEFORE.png) — The application exposes the original return audit before the controlled redeploy.
- [TH017-R01-01I-02-RESTART-2-db-before](TH017-R01-01I-02-RESTART-2-db-before.png) — Read-only database result before the controlled redeploy.
- [TH017-R01-01I-02-RESTART-2-rollout](TH017-R01-01I-02-RESTART-2-rollout.png) — Operator output confirms rollout to revision 00014.
- [TH017-R01-01I-02-RESTART-3](TH017-R01-01I-02-RESTART-3.png) — Post-rollout readiness and matching read-only database result.
- [TH017-R01-01I-03-AFTER](TH017-R01-01I-03-AFTER.png) — The same original return audit is readable after the redeploy.
- [TH017-R01-CLOSE-01](TH017-R01-CLOSE-01.png) — Closeout inventory view shows retained or released fixture states.

## Open verification

The first 01H sync ran before the pre-sync overdue badge was captured. The later OVERDUE and EXPIRED observations remain recorded, with the original case BLOCKED. A targeted independent retest should use an approved synthetic past-due ACTIVE loan and capture its badge and read-only state before any sync. The archived verdict does not imply final acceptance.

01I passed after the controlled redeploy. The item, target returned loan, and original audit ID match across before/after checks. The PDF contains the full record IDs and operator notes.
