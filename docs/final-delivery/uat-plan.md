# UAT-FINAL-01 — Independent acceptance plan

**Status:** Planned. No execution or acceptance is recorded here.  
**Tracking issue:** [#73](https://github.com/NxNxmm/CPE334-Sec01-Team45/issues/73)  
**Related baseline:** [Lab 6 EquipFlow plan](../labs/lab-06/uat-plan.md) and [independent retest](../labs/lab-06/acceptance-record.md).  
**Independent testers:** Invite TH-017, the Lab 6 partner. Record the actual independent tester for every case.

## Release and handoff

Before executing, record the deployed HTTPS URL, exact main commit and serving Cloud Run revision. Confirm the deployment is ready, the test window is agreed, and each setup record and account belongs to this run. Share access details privately along with the synthetic asset tags and expected starting states. Use a unique run ID in synthetic assets and notes.

| Account label | Starting condition |
| --- | --- |
| Borrower A | Has quota capacity for the main request and checkout journey. |
| Borrower B | Signs in separately and does not own Borrower A's request. |
| Borrower Quota | A third synthetic borrower, separate from A and B. Before case 01B, prepare three pending requests on distinct synthetic items and confirm the account shows 3/3. Use a fourth, still-available synthetic item for the rejected request. |
| Custodian | Has the Custodian role and may operate on this run's synthetic records. |

Verify `CPE-OSC-002`, `CPE-FPG-001` and `seed_loan_checked_out` read-only before and after the run. Never select them for checkout, cancellation, return, reset, or any other write. Confirm Borrower A has capacity for the standard checkout and Borrower B has no ownership of A's request. Use separate sessions. Capture HTTP status/error code and a masked response excerpt for API checks. Keep credentials, tokens and personal data out of the PR and all captures.

## Execution order

| Case | Starting conditions and steps | Expected result | Coverage |
| --- | --- | --- | --- |
| UAT-FINAL-01A | Anonymous calls the Custodian Analytics API. Sign in as Borrower A, visit `/custodian/desk`, and call the same API. | API returns `401 UNAUTHENTICATED` and `403 FORBIDDEN_ROLE` respectively, without report data. Borrower is returned to the catalog with access feedback. | Lab 6 `UAT-EF-04`, `DEF-EF-01`; FR-04, FR-21 |
| UAT-FINAL-01B | Sign in as Borrower Quota and confirm the account shows 3/3. Try submitting a request for the fourth available synthetic item. Check that a reserved or maintenance synthetic item is unavailable in Catalog. | `400 EXCEEDS_ACTIVE_QUOTA` for the quota case. No new request, reservation or audit row. Unavailable items cannot be selected. | Lab 6 `UAT-EF-02/03`; BR-01/BR-04 |
| UAT-FINAL-01C | As Custodian, create a synthetic Measurement asset. As Borrower A, find it by tag and request it. As Borrower B, try to view A's records and cancel that exact request. | Catalog filter finds the new item; A owns the pending request; B's history excludes it and cancel returns `403 FORBIDDEN_OWNERSHIP`. The request stays pending and the item reserved. | Lab 6 `UAT-EF-01/05`; FR-07, FR-10/11/19 |
| UAT-FINAL-01D | Custodian tries checkout of C's request with a 6-day Measurement override, then checks out with 5 days. Borrower A refreshes or signs out and back in. | 6-day override returns `400 INVALID_LOAN_DURATION` with reservation intact. 5-day checkout succeeds, saved due date is checkout time + 5 days, and the approved request appears in history with its loan, outside Pending. | Lab 6 `UAT-EF-01/06`, `DEF-EF-02`; BR-05 |
| UAT-FINAL-01E | Return D's synthetic loan in `GOOD` condition. Read the item and query Audit History for the item ID and `LOAN_RETURNED` action. Attempt a second return on that same loan. | Item is `AVAILABLE`, return succeeds once, exactly one `LOAN_RETURNED` event links to the loan, and duplicate return gives `409 LOAN_ALREADY_RETURNED`. | FR-17/20; BR-07 |
| UAT-FINAL-01F | Use separate synthetic items. Submit and cancel one request as its owner. Submit another, then reject it as Custodian with a reason. Walk in a separate available item using a borrower with capacity and return it `DAMAGED`. | Cancel and reject release the items and free quota. Borrower sees the rejection reason. Walk-in creates a loan without a request. Damaged return moves that item to `MAINTENANCE`. | FR-12, FR-15/16/17 |
| UAT-FINAL-01G | As Custodian, compare Analytics UI and the summary API. During an agreed quiet window, capture a baseline, then perform one walk-in checkout on a designated available deployable synthetic item with a borrower below quota. Compare the report and return that probe item. | Total/deployable and category counts are stable; checked-out count increases by one and utilization follows the new ratio. Panel shows percentages, overdue count and ranking consistent with API data. The return restores the availability and utilization counts. Loan history may increase the ranking count. | FR-21, AC-S3-05/06 |
| UAT-FINAL-01H | Read overdue flags on an eligible synthetic past-due active loan. If the operator confirms the deployed data is scoped to the approved candidates, run overdue sync and 48h expiry using designated synthetic candidates only. Otherwise leave these two global actions blocked and cite automated evidence separately. | Reads make no writes. Eligible test loan becomes `OVERDUE` and eligible aged pending request becomes `EXPIRED` with its item released; repeat creates no duplicate audits. Protected fixtures remain unchanged. | FR-18, BR-06, AC-S2-14/15 |
| UAT-FINAL-01I | After a controlled application restart or redeploy against the same durable DB, query the exact item and return audit IDs from E. Use the operator's read-only DB check for the same returned loan ID. Record both serving revisions or restart evidence. | The item, returned loan and original `LOAN_RETURNED` audit remain retrievable. There is no reseed between observations. | AC-S3-04 / NFR-05 |

## Reset and outcomes

Run destructive workflows only on the supplied synthetic records. Clean up via normal transitions: cancel pending synthetic requests, including Borrower Quota's three setup requests, return active synthetic loans and release or retire approved synthetic items. Keep append-only history for evidence. An absent starting condition or an unavailable controlled restart is **BLOCKED**, with the reason recorded. Re-test failed cases on the actual fixed deployment and retain the initial result and its version. An independent tester signs off only after reviewing the observed outcomes.

| Case ID | Tester name/ID | Date/time ICT | URL, exact SHA and revision | Actual inputs and result | PASS/FAIL/BLOCKED | Evidence ID |
| --- | --- | --- | --- | --- | --- | --- |
| | | | | | | |
