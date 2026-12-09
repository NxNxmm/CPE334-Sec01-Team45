import { FormEvent, useCallback, useEffect, useState } from 'react';
import { CustodianAnalytics } from './CustodianAnalytics.js';
import { formatDueDateBangkok, getFallbackLoanPolicy, LoanPolicy } from '../utils/loanPolicy.js';

interface DeskRequest {
  id: string;
  requestNote: string | null;
  createdAt: string;
  borrower: { id: string; fullName: string; studentOrStaffId: string; email: string };
  item: { id: string; assetTag: string; name: string; category: string; status: string; loanPolicy?: LoanPolicy };
}

interface ActiveLoan {
  id: string;
  checkedOutAt: string;
  dueDate: string;
  status?: string;
  isOverdue?: boolean;
  daysOverdue?: number;
  borrower: { fullName: string; studentOrStaffId: string };
  custodian: { fullName: string; studentOrStaffId: string };
  item: { assetTag: string; name: string };
}

interface DeskData {
  requests: DeskRequest[];
  activeLoans: ActiveLoan[];
}

interface BorrowerOption {
  id: string;
  fullName: string;
  email: string;
  studentOrStaffId: string;
}

interface InventoryItem {
  id: string;
  assetTag: string;
  name: string;
  category: string;
  modelNumber?: string | null;
  condition: string;
  status: string;
  loanPolicy?: LoanPolicy;
}

interface AuditLogEntry {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  details: string | null;
  timestamp: string;
  performedBy: { id: string; fullName: string; email: string; role: string };
  item?: { id: string; assetTag: string; name: string; category: string } | null;
}

interface CustodianDeskProps {
  token: string;
}

type DeskTab = 'desk' | 'inventory' | 'logs' | 'analytics';

const AUDIT_ACTIONS = [
  'ITEM_CREATED',
  'ITEM_STATUS_UPDATED',
  'REQUEST_SUBMITTED',
  'REQUEST_CANCELLED',
  'REQUEST_REJECTED',
  'REQUEST_EXPIRED',
  'CHECKOUT_RECORDED',
  'WALKIN_CHECKOUT',
  'LOAN_MARKED_OVERDUE',
  'LOAN_RETURNED',
];

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

async function readError(response: Response): Promise<string> {
  const body = await response.json().catch(() => null);
  return body?.error?.message ?? 'The request could not be completed. Please try again.';
}

function validateBoundedDuration(rawInput: string, policy: LoanPolicy) {
  const trimmed = rawInput.trim();
  const parsed = trimmed === '' ? Number.NaN : Number(trimmed);
  const valid = Number.isInteger(parsed) && parsed >= policy.minDays && parsed <= policy.maxDays;
  return { parsed, valid };
}

export function CustodianDesk({ token }: CustodianDeskProps) {
  const [activeTab, setActiveTab] = useState<DeskTab>('desk');
  const [data, setData] = useState<DeskData>({ requests: [], activeLoans: [] });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Request Checkout modal state
  const [selectedRequest, setSelectedRequest] = useState<DeskRequest | null>(null);
  const [loanDurationInput, setLoanDurationInput] = useState('7');
  const [checkoutNotes, setCheckoutNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Reject Request modal state
  const [rejectTarget, setRejectTarget] = useState<DeskRequest | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [isRejecting, setIsRejecting] = useState(false);

  // Walk-in Checkout modal state
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [borrowers, setBorrowers] = useState<BorrowerOption[]>([]);
  const [availableItems, setAvailableItems] = useState<InventoryItem[]>([]);
  const [walkInBorrowerId, setWalkInBorrowerId] = useState('');
  const [walkInItemId, setWalkInItemId] = useState('');
  const [walkInDurationInput, setWalkInDurationInput] = useState('3');
  const [walkInNotes, setWalkInNotes] = useState('');
  const [walkInError, setWalkInError] = useState<string | null>(null);
  const [isWalkInSubmitting, setIsWalkInSubmitting] = useState(false);

  // Return Inspection modal state
  const [returnTarget, setReturnTarget] = useState<ActiveLoan | null>(null);
  const [returnCondition, setReturnCondition] = useState<'NEW' | 'GOOD' | 'FAIR' | 'DAMAGED'>('GOOD');
  const [returnNotes, setReturnNotes] = useState('');
  const [returnError, setReturnError] = useState<string | null>(null);
  const [isReturning, setIsReturning] = useState(false);

  // Inventory Manager state
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [inventoryLoading, setInventoryLoading] = useState(false);
  const [inventoryError, setInventoryError] = useState<string | null>(null);
  const [newAssetTag, setNewAssetTag] = useState('');
  const [newItemName, setNewItemName] = useState('');
  const [newItemCategory, setNewItemCategory] = useState('Measurement');
  const [newSerialNumber, setNewSerialNumber] = useState('');
  const [newModelNumber, setNewModelNumber] = useState('');
  const [newCondition, setNewCondition] = useState('GOOD');
  const [newDescription, setNewDescription] = useState('');
  const [creatingItem, setCreatingItem] = useState(false);

  // Audit History state (Sprint 3 Phase 1)
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logsError, setLogsError] = useState<string | null>(null);
  const [logActionFilter, setLogActionFilter] = useState('');

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setError(null);
    fetch('/api/v1/custodian/requests', { headers: { Authorization: `Bearer ${token}` } })
      .then(async (response) => {
        if (!response.ok) throw new Error(await readError(response));
        return response.json();
      })
      .then((body) => {
        if (active) setData(body.data ?? { requests: [], activeLoans: [] });
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Unable to load the custodian desk.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => { active = false; };
  }, [token, refreshVersion]);

  const loadInventory = useCallback(async () => {
    setInventoryLoading(true);
    setInventoryError(null);
    try {
      const response = await fetch('/api/v1/items', { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) throw new Error(await readError(response));
      const body = await response.json();
      setInventoryItems(body.data ?? []);
    } catch (cause: unknown) {
      setInventoryError(cause instanceof Error ? cause.message : 'Unable to load inventory.');
    } finally {
      setInventoryLoading(false);
    }
  }, [token]);

  const loadAuditLogs = useCallback(async (actionFilterValue: string) => {
    setLogsLoading(true);
    setLogsError(null);
    try {
      const params = new URLSearchParams();
      if (actionFilterValue) params.set('action', actionFilterValue);
      const url = params.toString() ? `/api/v1/custodian/logs?${params.toString()}` : '/api/v1/custodian/logs';
      const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) throw new Error(await readError(response));
      const body = await response.json();
      setLogs(body.data ?? []);
    } catch (cause: unknown) {
      setLogsError(cause instanceof Error ? cause.message : 'Unable to load audit logs.');
    } finally {
      setLogsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (activeTab === 'inventory') void loadInventory();
    if (activeTab === 'logs') void loadAuditLogs(logActionFilter);
  }, [activeTab, logActionFilter, loadInventory, loadAuditLogs]);

  const activePolicy: LoanPolicy = selectedRequest
    ? (selectedRequest.item.loanPolicy ?? getFallbackLoanPolicy(selectedRequest.item.category))
    : { defaultDays: 7, minDays: 1, maxDays: 14 };

  const { parsed: parsedDuration, valid: isDurationValid } = validateBoundedDuration(loanDurationInput, activePolicy);
  const scheduledDueDate = isDurationValid
    ? new Date(Date.now() + parsedDuration * 24 * 60 * 60 * 1000)
    : null;
  const durationValidationMessage = selectedRequest
    ? `Loan duration for ${selectedRequest.item.category} equipment must be a whole number between ${activePolicy.minDays} and ${activePolicy.maxDays} days.`
    : '';

  const selectedWalkInItem = availableItems.find((it) => it.id === walkInItemId) ?? null;
  const walkInPolicy: LoanPolicy = selectedWalkInItem
    ? (selectedWalkInItem.loanPolicy ?? getFallbackLoanPolicy(selectedWalkInItem.category))
    : { defaultDays: 7, minDays: 1, maxDays: 14 };
  const { parsed: parsedWalkInDays, valid: isWalkInDurationValid } = validateBoundedDuration(walkInDurationInput, walkInPolicy);
  const walkInDueDate = isWalkInDurationValid
    ? new Date(Date.now() + parsedWalkInDays * 24 * 60 * 60 * 1000)
    : null;

  const openCheckout = (entry: DeskRequest) => {
    const policy = entry.item.loanPolicy ?? getFallbackLoanPolicy(entry.item.category);
    setSelectedRequest(entry);
    setLoanDurationInput(String(policy.defaultDays));
    setCheckoutNotes('');
    setSubmitError(null);
  };

  const confirmCheckout = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedRequest || isSubmitting) return;
    if (!isDurationValid) {
      setSubmitError(durationValidationMessage);
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const response = await fetch('/api/v1/custodian/checkouts', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestId: selectedRequest.id,
          loanDurationDays: parsedDuration,
          checkoutNotes: checkoutNotes.trim() || undefined,
        }),
      });
      if (!response.ok) throw new Error(await readError(response));
      setSuccessMessage(`Checkout recorded for ${selectedRequest.item.assetTag}.`);
      setSelectedRequest(null);
      setRefreshVersion((version) => version + 1);
    } catch (cause: unknown) {
      setSubmitError(cause instanceof Error ? cause.message : 'Unable to record this checkout.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const confirmReject = async (event: FormEvent) => {
    event.preventDefault();
    if (!rejectTarget || isRejecting) return;
    if (!rejectionReason.trim()) {
      setRejectError('Please provide a rejection reason.');
      return;
    }

    setIsRejecting(true);
    setRejectError(null);
    try {
      const response = await fetch(`/api/v1/custodian/requests/${encodeURIComponent(rejectTarget.id)}/reject`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ rejectionReason: rejectionReason.trim() }),
      });
      if (!response.ok) throw new Error(await readError(response));
      setSuccessMessage(`Rejected request for ${rejectTarget.item.assetTag}.`);
      setRejectTarget(null);
      setRejectionReason('');
      setRefreshVersion((v) => v + 1);
    } catch (cause: unknown) {
      setRejectError(cause instanceof Error ? cause.message : 'Unable to reject request.');
    } finally {
      setIsRejecting(false);
    }
  };

  const openWalkInModal = async () => {
    setWalkInOpen(true);
    setWalkInError(null);
    setWalkInNotes('');
    try {
      const [borrowerRes, itemRes] = await Promise.all([
        fetch('/api/v1/custodian/borrowers', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/v1/items?status=AVAILABLE', { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (borrowerRes.ok) {
        const bJson = await borrowerRes.json();
        const bList: BorrowerOption[] = bJson.data ?? [];
        setBorrowers(bList);
        if (bList.length > 0) setWalkInBorrowerId(bList[0].id);
      }
      if (itemRes.ok) {
        const iJson = await itemRes.json();
        const iList: InventoryItem[] = iJson.data ?? [];
        setAvailableItems(iList);
        if (iList.length > 0) {
          setWalkInItemId(iList[0].id);
          const pol = iList[0].loanPolicy ?? getFallbackLoanPolicy(iList[0].category);
          setWalkInDurationInput(String(pol.defaultDays));
        }
      }
    } catch {
      setWalkInError('Unable to load walk-in borrowers or available items.');
    }
  };

  const confirmWalkIn = async (event: FormEvent) => {
    event.preventDefault();
    if (isWalkInSubmitting) return;
    if (!walkInBorrowerId || !walkInItemId) {
      setWalkInError('Select both an active borrower and an available item.');
      return;
    }
    if (!isWalkInDurationValid) {
      setWalkInError(`Loan duration must be between ${walkInPolicy.minDays} and ${walkInPolicy.maxDays} days.`);
      return;
    }

    setIsWalkInSubmitting(true);
    setWalkInError(null);
    try {
      const response = await fetch('/api/v1/custodian/checkouts/walk-in', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          borrowerId: walkInBorrowerId,
          itemId: walkInItemId,
          loanDurationDays: parsedWalkInDays,
          checkoutNotes: walkInNotes.trim() || undefined,
        }),
      });
      if (!response.ok) throw new Error(await readError(response));
      setSuccessMessage('Walk-in checkout recorded successfully.');
      setWalkInOpen(false);
      setRefreshVersion((v) => v + 1);
    } catch (cause: unknown) {
      setWalkInError(cause instanceof Error ? cause.message : 'Unable to record walk-in checkout.');
    } finally {
      setIsWalkInSubmitting(false);
    }
  };

  const confirmReturn = async (event: FormEvent) => {
    event.preventDefault();
    if (!returnTarget || isReturning) return;

    setIsReturning(true);
    setReturnError(null);
    try {
      const response = await fetch('/api/v1/custodian/returns', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          loanId: returnTarget.id,
          returnCondition,
          returnNotes: returnNotes.trim() || undefined,
        }),
      });
      if (!response.ok) throw new Error(await readError(response));
      setSuccessMessage(`Processed return for ${returnTarget.item.assetTag} (${returnCondition}).`);
      setReturnTarget(null);
      setReturnNotes('');
      setRefreshVersion((v) => v + 1);
    } catch (cause: unknown) {
      setReturnError(cause instanceof Error ? cause.message : 'Unable to process equipment return.');
    } finally {
      setIsReturning(false);
    }
  };

  const runMaintenanceAction = async (endpoint: string, label: string) => {
    setError(null);
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (!response.ok) throw new Error(await readError(response));
      const body = await response.json();
      const count = body?.data?.expiredCount ?? body?.data?.overdueCount ?? 0;
      setSuccessMessage(`${label} completed (${count} updated).`);
      setRefreshVersion((v) => v + 1);
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : `Unable to run ${label}.`);
    }
  };

  const handleCreateItem = async (event: FormEvent) => {
    event.preventDefault();
    if (creatingItem) return;
    setCreatingItem(true);
    setInventoryError(null);
    try {
      const response = await fetch('/api/v1/custodian/items', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assetTag: newAssetTag.trim(),
          name: newItemName.trim(),
          category: newItemCategory.trim(),
          serialNumber: newSerialNumber.trim(),
          modelNumber: newModelNumber.trim() || undefined,
          condition: newCondition,
          description: newDescription.trim() || undefined,
        }),
      });
      if (!response.ok) throw new Error(await readError(response));
      setSuccessMessage(`Equipment asset ${newAssetTag.trim()} created.`);
      setNewAssetTag('');
      setNewItemName('');
      setNewSerialNumber('');
      setNewModelNumber('');
      setNewDescription('');
      await loadInventory();
    } catch (cause: unknown) {
      setInventoryError(cause instanceof Error ? cause.message : 'Unable to register equipment item.');
    } finally {
      setCreatingItem(false);
    }
  };

  const handleStatusChange = async (itemId: string, nextStatus: string) => {
    setInventoryError(null);
    try {
      const response = await fetch(`/api/v1/custodian/items/${encodeURIComponent(itemId)}/status`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!response.ok) throw new Error(await readError(response));
      setSuccessMessage(`Updated equipment status to ${nextStatus}.`);
      await loadInventory();
    } catch (cause: unknown) {
      setInventoryError(cause instanceof Error ? cause.message : 'Unable to update item status.');
    }
  };

  return (
    <section aria-labelledby="custodian-desk-title">
      <div className="d-flex justify-content-between align-items-start flex-wrap gap-3 mb-3">
        <div>
          <p className="eyebrow mb-2">CUSTODIAN PORTAL</p>
          <h1 id="custodian-desk-title" className="h2 fw-bold mb-2">Custodian Triage &amp; Checkout Desk</h1>
          <p className="catalog-muted mb-0">Review student requests, verify physical custody, and record checkouts.</p>
        </div>
        <div className="d-flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary" onClick={() => void openWalkInModal()}>
            + Walk-in Checkout
          </button>
          <button type="button" className="btn btn-details" onClick={() => setRefreshVersion((version) => version + 1)} disabled={isLoading}>
            ↻ Refresh Queue
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="d-flex flex-wrap gap-2 mb-4" role="tablist" aria-label="Custodian Workspace Sections">
        <button
          type="button"
          className={`btn ${activeTab === 'desk' ? 'btn-primary' : 'btn-details'}`}
          onClick={() => setActiveTab('desk')}
        >
          Operations Desk
        </button>
        <button
          type="button"
          className={`btn ${activeTab === 'inventory' ? 'btn-primary' : 'btn-details'}`}
          onClick={() => setActiveTab('inventory')}
        >
          Inventory Manager
        </button>
        <button
          type="button"
          className={`btn ${activeTab === 'logs' ? 'btn-primary' : 'btn-details'}`}
          onClick={() => setActiveTab('logs')}
        >
          Audit History
        </button>
        <button
          type="button"
          className={`btn ${activeTab === 'analytics' ? 'btn-primary' : 'btn-details'}`}
          onClick={() => setActiveTab('analytics')}
        >
          Analytics
        </button>
      </div>

      {successMessage && <p className="custodian-success" role="status">{successMessage}</p>}
      {error && <p className="catalog-alert" role="alert">{error}</p>}

      {activeTab === 'desk' && (
        <>
          {isLoading && <p className="catalog-panel" role="status">Loading custodian queue…</p>}

          {!isLoading && !error && (
            <>
              <div className="d-flex flex-wrap gap-2 mb-3">
                <button
                  type="button"
                  className="btn btn-sm btn-details"
                  onClick={() => void runMaintenanceAction('/api/v1/custodian/requests/expire-stale', '48h Expiration Check')}
                >
                  Run 48h Expiration Check
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-details"
                  onClick={() => void runMaintenanceAction('/api/v1/custodian/loans/sync-overdue', 'Overdue Sync')}
                >
                  Sync Overdue Status
                </button>
              </div>

              <section className="mb-5" aria-labelledby="triage-queue-title">
                <h2 id="triage-queue-title" className="h5 fw-bold mb-3">Pending Requests ({data.requests.length})</h2>
                {data.requests.length === 0 ? (
                  <p className="catalog-panel">There are no pending requests to review.</p>
                ) : (
                  <div className="table-responsive table-equipflow">
                    <table className="table align-middle mb-0">
                      <thead><tr>
                        <th scope="col">Requested Time</th><th scope="col">Student Name</th><th scope="col">Student ID</th>
                        <th scope="col">Asset Tag</th><th scope="col">Equipment Name</th><th scope="col">Notes</th><th scope="col">Action</th>
                      </tr></thead>
                      <tbody>{data.requests.map((entry) => (
                        <tr key={entry.id}>
                          <td><time dateTime={entry.createdAt}>{formatDate(entry.createdAt)}</time></td>
                          <td>{entry.borrower.fullName}</td>
                          <td><code className="student-id-badge">{entry.borrower.studentOrStaffId}</code></td>
                          <td className="fw-bold">{entry.item.assetTag}</td>
                          <td>{entry.item.name}</td>
                          <td>{entry.requestNote || '—'}</td>
                          <td>
                            <div className="d-flex flex-wrap gap-2">
                              <button type="button" className="btn btn-primary text-nowrap" onClick={() => openCheckout(entry)}>Approve &amp; Checkout</button>
                              <button
                                type="button"
                                className="btn btn-details text-nowrap"
                                onClick={() => {
                                  setRejectTarget(entry);
                                  setRejectionReason('');
                                  setRejectError(null);
                                }}
                              >
                                Reject
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                )}
              </section>

              <section aria-labelledby="department-active-loans-title">
                <h2 id="department-active-loans-title" className="h5 fw-bold mb-3">Active Loans Monitor ({data.activeLoans.length})</h2>
                {data.activeLoans.length === 0 ? (
                  <p className="catalog-panel">There are no active loans.</p>
                ) : (
                  <div className="table-responsive table-equipflow">
                    <table className="table align-middle mb-0">
                      <thead><tr>
                        <th scope="col">Asset Tag</th><th scope="col">Equipment Name</th><th scope="col">Borrower Name</th>
                        <th scope="col">Checked Out At</th><th scope="col">Due Date</th><th scope="col">Accountable Custodian</th><th scope="col">Action</th>
                      </tr></thead>
                      <tbody>{data.activeLoans.map((loan) => {
                        const overdue = loan.status === 'OVERDUE' || Boolean(loan.isOverdue);
                        return (
                          <tr key={loan.id}>
                            <td className="fw-bold">{loan.item.assetTag}</td>
                            <td>{loan.item.name}</td>
                            <td>{loan.borrower.fullName}</td>
                            <td><time dateTime={loan.checkedOutAt}>{formatDate(loan.checkedOutAt)}</time></td>
                            <td className="fw-bold">
                              <time dateTime={loan.dueDate}>{formatDate(loan.dueDate)}</time>
                              {overdue && (
                                <span className="status-badge status-maintenance ms-2">
                                  OVERDUE ({loan.daysOverdue ?? 1}d)
                                </span>
                              )}
                            </td>
                            <td>{loan.custodian.fullName}</td>
                            <td>
                              <button
                                type="button"
                                className="btn btn-sm btn-primary text-nowrap"
                                onClick={() => {
                                  setReturnTarget(loan);
                                  setReturnCondition('GOOD');
                                  setReturnNotes('');
                                  setReturnError(null);
                                }}
                              >
                                Process Return
                              </button>
                            </td>
                          </tr>
                        );
                      })}</tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </>
      )}

      {activeTab === 'inventory' && (
        <section aria-labelledby="inventory-manager-title">
          <h2 id="inventory-manager-title" className="h5 fw-bold mb-3">Inventory Catalog Manager</h2>
          {inventoryError && <p className="catalog-alert" role="alert">{inventoryError}</p>}

          <form onSubmit={handleCreateItem} className="catalog-panel p-3 mb-4">
            <h3 className="h6 fw-bold mb-3">Register New Equipment Asset</h3>
            <div className="row g-2">
              <div className="col-12 col-md-4">
                <label htmlFor="inv-asset-tag" className="form-label small fw-semibold">Asset Tag</label>
                <input id="inv-asset-tag" className="form-control" required value={newAssetTag} onChange={(e) => setNewAssetTag(e.target.value)} placeholder="CPE-PWR-001" />
              </div>
              <div className="col-12 col-md-4">
                <label htmlFor="inv-name" className="form-label small fw-semibold">Equipment Name</label>
                <input id="inv-name" className="form-control" required value={newItemName} onChange={(e) => setNewItemName(e.target.value)} placeholder="Rigol DP832 Supply" />
              </div>
              <div className="col-12 col-md-4">
                <label htmlFor="inv-category" className="form-label small fw-semibold">Category</label>
                <input id="inv-category" className="form-control" required value={newItemCategory} onChange={(e) => setNewItemCategory(e.target.value)} />
              </div>
              <div className="col-12 col-md-4">
                <label htmlFor="inv-serial" className="form-label small fw-semibold">Serial Number</label>
                <input id="inv-serial" className="form-control" required value={newSerialNumber} onChange={(e) => setNewSerialNumber(e.target.value)} placeholder="SN-DP832-001" />
              </div>
              <div className="col-6 col-md-4">
                <label htmlFor="inv-model" className="form-label small fw-semibold">Model Number</label>
                <input id="inv-model" className="form-control" value={newModelNumber} onChange={(e) => setNewModelNumber(e.target.value)} placeholder="DP832" />
              </div>
              <div className="col-6 col-md-4">
                <label htmlFor="inv-condition" className="form-label small fw-semibold">Condition</label>
                <select id="inv-condition" className="form-select" value={newCondition} onChange={(e) => setNewCondition(e.target.value)}>
                  <option value="NEW">NEW</option>
                  <option value="GOOD">GOOD</option>
                  <option value="FAIR">FAIR</option>
                  <option value="DAMAGED">DAMAGED</option>
                </select>
              </div>
              <div className="col-12">
                <label htmlFor="inv-description" className="form-label small fw-semibold">Description</label>
                <input id="inv-description" className="form-control" value={newDescription} onChange={(e) => setNewDescription(e.target.value)} placeholder="Technical summary (optional)" />
              </div>
            </div>
            <div className="mt-3">
              <button type="submit" className="btn btn-primary" disabled={creatingItem}>
                {creatingItem ? 'Adding…' : 'Add Equipment'}
              </button>
            </div>
          </form>

          {inventoryLoading ? (
            <p className="catalog-panel" role="status">Loading inventory…</p>
          ) : (
            <div className="table-responsive table-equipflow">
              <table className="table align-middle mb-0">
                <thead><tr>
                  <th scope="col">Asset Tag</th><th scope="col">Equipment Name</th><th scope="col">Category</th>
                  <th scope="col">Condition</th><th scope="col">Current Status</th><th scope="col">Set Status</th>
                </tr></thead>
                <tbody>
                  {inventoryItems.map((it) => {
                    const locked = it.status === 'RESERVED' || it.status === 'CHECKED_OUT';
                    return (
                      <tr key={it.id}>
                        <td className="fw-bold">{it.assetTag}</td>
                        <td>{it.name}</td>
                        <td>{it.category}</td>
                        <td>{it.condition}</td>
                        <td><span className={`status-badge status-${it.status.toLowerCase()}`}>{it.status}</span></td>
                        <td>
                          <select
                            aria-label={`Change status for ${it.assetTag}`}
                            className="form-select form-select-sm"
                            disabled={locked}
                            value={locked ? '' : it.status}
                            onChange={(e) => void handleStatusChange(it.id, e.target.value)}
                          >
                            {locked && <option value="">Locked ({it.status})</option>}
                            <option value="AVAILABLE">AVAILABLE</option>
                            <option value="MAINTENANCE">MAINTENANCE</option>
                            <option value="RETIRED">RETIRED</option>
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === 'logs' && (
        <section aria-labelledby="audit-history-title">
          <div className="d-flex justify-content-between align-items-end flex-wrap gap-2 mb-3">
            <h2 id="audit-history-title" className="h5 fw-bold mb-0">System Audit History</h2>
            <div className="d-flex gap-2 align-items-center">
              <select
                aria-label="Filter by audit action"
                className="form-select form-select-sm"
                value={logActionFilter}
                onChange={(e) => setLogActionFilter(e.target.value)}
              >
                <option value="">All Actions</option>
                {AUDIT_ACTIONS.map((act) => (
                  <option key={act} value={act}>{act}</option>
                ))}
              </select>
              <button type="button" className="btn btn-sm btn-details" onClick={() => void loadAuditLogs(logActionFilter)}>
                Refresh Logs
              </button>
            </div>
          </div>
          {logsError && <p className="catalog-alert" role="alert">{logsError}</p>}
          {logsLoading ? (
            <p className="catalog-panel" role="status">Loading audit history…</p>
          ) : logs.length === 0 ? (
            <p className="catalog-panel">No audit events recorded yet.</p>
          ) : (
            <div className="table-responsive table-equipflow">
              <table className="table align-middle mb-0">
                <thead><tr>
                  <th scope="col">Timestamp</th><th scope="col">Action</th><th scope="col">Asset Tag</th>
                  <th scope="col">Actor</th><th scope="col">Details</th>
                </tr></thead>
                <tbody>
                  {logs.map((entry) => (
                    <tr key={entry.id}>
                      <td><time dateTime={entry.timestamp}>{formatDateTime(entry.timestamp)}</time></td>
                      <td><code>{entry.action}</code></td>
                      <td className="fw-bold">{entry.item?.assetTag ?? entry.entityId}</td>
                      <td>{entry.performedBy?.id === 'seed_user_system' ? 'System Automation' : entry.performedBy?.fullName}</td>
                      <td className="small">{entry.details || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === 'analytics' && <CustodianAnalytics key={token} token={token} />}

      {/* Existing Request Checkout Modal */}
      {selectedRequest && (
        <div className="catalog-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !isSubmitting) setSelectedRequest(null); }}>
          <section className="catalog-modal" role="dialog" aria-modal="true" aria-labelledby="checkout-modal-title">
            <header className="catalog-modal-header">
              <h2 id="checkout-modal-title" className="h5 fw-bold mb-0">Confirm Physical Checkout</h2>
              <button type="button" className="btn-modal-close" aria-label="Close checkout" disabled={isSubmitting} onClick={() => setSelectedRequest(null)}>×</button>
            </header>
            <form onSubmit={confirmCheckout} noValidate>
              <div className="catalog-modal-body">
                <dl className="detail-list mb-3">
                  <div><dt>Borrower</dt><dd>{selectedRequest.borrower.fullName} ({selectedRequest.borrower.studentOrStaffId})</dd></div>
                  <div><dt>Equipment</dt><dd>{selectedRequest.item.assetTag} ({selectedRequest.item.name})</dd></div>
                </dl>
                <div className="mb-3">
                  <label htmlFor="loan-duration-days" className="form-label fw-semibold">Loan Duration (Days)</label>
                  <input
                    id="loan-duration-days"
                    type="number"
                    className={`form-control${isDurationValid ? '' : ' is-invalid'}`}
                    aria-invalid={!isDurationValid}
                    min={activePolicy.minDays}
                    max={activePolicy.maxDays}
                    step={1}
                    value={loanDurationInput}
                    onChange={(event) => {
                      setLoanDurationInput(event.target.value);
                      if (submitError) setSubmitError(null);
                    }}
                    disabled={isSubmitting}
                  />
                  <div className="form-text">
                    Category policy ({selectedRequest.item.category}): {activePolicy.defaultDays} days default, allowed {activePolicy.minDays}–{activePolicy.maxDays} days.
                  </div>
                </div>
                {scheduledDueDate ? (
                  <div className="checkout-due-callout mb-3">
                    <div>
                      📅 Estimated Due Date: <strong><time dateTime={scheduledDueDate.toISOString()}>{formatDueDateBangkok(scheduledDueDate)}</time></strong> ({parsedDuration} {parsedDuration === 1 ? 'day' : 'days'} from checkout · Asia/Bangkok)
                    </div>
                    <div className="small mt-1">
                      Authority: the persisted due date uses the server&apos;s actual checkout timestamp upon confirmation.
                    </div>
                  </div>
                ) : (
                  <div className="catalog-alert mb-3" role="status">
                    ⚠️ Enter a whole number between {activePolicy.minDays} and {activePolicy.maxDays} days to preview the estimated due date.
                  </div>
                )}
                <label htmlFor="checkout-notes" className="form-label fw-semibold">Checkout Staff Notes <span className="fw-normal">(optional)</span></label>
                <textarea id="checkout-notes" className="form-control" rows={3} maxLength={500} value={checkoutNotes} onChange={(event) => setCheckoutNotes(event.target.value)} placeholder="e.g. Verified student ID card; handed over with power cord." disabled={isSubmitting} />
                {submitError && <p className="catalog-alert mt-3 mb-0" role="alert">{submitError}</p>}
              </div>
              <footer className="checkout-modal-footer">
                <button type="button" className="btn btn-details" disabled={isSubmitting} onClick={() => setSelectedRequest(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={isSubmitting}>{isSubmitting ? 'Processing checkout…' : 'Confirm Physical Checkout'}</button>
              </footer>
            </form>
          </section>
        </div>
      )}

      {/* Reject Request Modal */}
      {rejectTarget && (
        <div className="catalog-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && !isRejecting) setRejectTarget(null); }}>
          <section className="catalog-modal" role="dialog" aria-modal="true" aria-labelledby="reject-modal-title">
            <header className="catalog-modal-header">
              <h2 id="reject-modal-title" className="h5 fw-bold mb-0">Reject Borrow Request</h2>
              <button type="button" className="btn-modal-close" aria-label="Close reject modal" disabled={isRejecting} onClick={() => setRejectTarget(null)}>×</button>
            </header>
            <form onSubmit={confirmReject} noValidate>
              <div className="catalog-modal-body">
                <p className="mb-3">
                  Reject request from <strong>{rejectTarget.borrower.fullName}</strong> for <strong>{rejectTarget.item.assetTag}</strong> and restore availability.
                </p>
                <label htmlFor="rejection-reason" className="form-label fw-semibold">Rejection Reason</label>
                <textarea
                  id="rejection-reason"
                  className="form-control"
                  rows={3}
                  maxLength={500}
                  required
                  value={rejectionReason}
                  onChange={(e) => {
                    setRejectionReason(e.target.value);
                    if (rejectError) setRejectError(null);
                  }}
                  placeholder="e.g. Scheduled for senior project lab exam"
                  disabled={isRejecting}
                />
                {rejectError && <p className="catalog-alert mt-3 mb-0" role="alert">{rejectError}</p>}
              </div>
              <footer className="checkout-modal-footer">
                <button type="button" className="btn btn-details" disabled={isRejecting} onClick={() => setRejectTarget(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={isRejecting}>
                  {isRejecting ? 'Rejecting…' : 'Confirm Rejection'}
                </button>
              </footer>
            </form>
          </section>
        </div>
      )}

      {/* Walk-in Checkout Modal */}
      {walkInOpen && (
        <div className="catalog-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && !isWalkInSubmitting) setWalkInOpen(false); }}>
          <section className="catalog-modal" role="dialog" aria-modal="true" aria-labelledby="walkin-modal-title">
            <header className="catalog-modal-header">
              <h2 id="walkin-modal-title" className="h5 fw-bold mb-0">Walk-in Checkout</h2>
              <button type="button" className="btn-modal-close" aria-label="Close walk-in modal" disabled={isWalkInSubmitting} onClick={() => setWalkInOpen(false)}>×</button>
            </header>
            <form onSubmit={confirmWalkIn} noValidate>
              <div className="catalog-modal-body">
                <div className="mb-3">
                  <label htmlFor="walkin-borrower" className="form-label fw-semibold">Borrower</label>
                  <select
                    id="walkin-borrower"
                    className="form-select"
                    value={walkInBorrowerId}
                    onChange={(e) => setWalkInBorrowerId(e.target.value)}
                    disabled={isWalkInSubmitting}
                  >
                    {borrowers.map((b) => (
                      <option key={b.id} value={b.id}>{b.fullName} ({b.studentOrStaffId})</option>
                    ))}
                  </select>
                </div>
                <div className="mb-3">
                  <label htmlFor="walkin-item" className="form-label fw-semibold">Available Equipment</label>
                  <select
                    id="walkin-item"
                    className="form-select"
                    value={walkInItemId}
                    onChange={(e) => {
                      setWalkInItemId(e.target.value);
                      const chosen = availableItems.find((x) => x.id === e.target.value);
                      if (chosen) {
                        const pol = chosen.loanPolicy ?? getFallbackLoanPolicy(chosen.category);
                        setWalkInDurationInput(String(pol.defaultDays));
                      }
                    }}
                    disabled={isWalkInSubmitting}
                  >
                    {availableItems.map((it) => (
                      <option key={it.id} value={it.id}>{it.assetTag} — {it.name} ({it.category})</option>
                    ))}
                  </select>
                </div>
                <div className="mb-3">
                  <label htmlFor="walkin-duration-days" className="form-label fw-semibold">Loan Duration (Days)</label>
                  <input
                    id="walkin-duration-days"
                    type="number"
                    className={`form-control${isWalkInDurationValid ? '' : ' is-invalid'}`}
                    min={walkInPolicy.minDays}
                    max={walkInPolicy.maxDays}
                    value={walkInDurationInput}
                    onChange={(e) => setWalkInDurationInput(e.target.value)}
                    disabled={isWalkInSubmitting}
                  />
                  {walkInDueDate && (
                    <div className="form-text">
                      Estimated Due Date: {formatDueDateBangkok(walkInDueDate)} ({parsedWalkInDays} days · Asia/Bangkok)
                    </div>
                  )}
                </div>
                <label htmlFor="walkin-notes" className="form-label fw-semibold">Checkout Notes <span className="fw-normal">(optional)</span></label>
                <textarea id="walkin-notes" className="form-control" rows={2} maxLength={500} value={walkInNotes} onChange={(e) => setWalkInNotes(e.target.value)} disabled={isWalkInSubmitting} />
                {walkInError && <p className="catalog-alert mt-3 mb-0" role="alert">{walkInError}</p>}
              </div>
              <footer className="checkout-modal-footer">
                <button type="button" className="btn btn-details" disabled={isWalkInSubmitting} onClick={() => setWalkInOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={isWalkInSubmitting}>
                  {isWalkInSubmitting ? 'Recording…' : 'Confirm Walk-in Checkout'}
                </button>
              </footer>
            </form>
          </section>
        </div>
      )}

      {/* Process Return Modal */}
      {returnTarget && (
        <div className="catalog-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && !isReturning) setReturnTarget(null); }}>
          <section className="catalog-modal" role="dialog" aria-modal="true" aria-labelledby="return-modal-title">
            <header className="catalog-modal-header">
              <h2 id="return-modal-title" className="h5 fw-bold mb-0">Process Equipment Return</h2>
              <button type="button" className="btn-modal-close" aria-label="Close return modal" disabled={isReturning} onClick={() => setReturnTarget(null)}>×</button>
            </header>
            <form onSubmit={confirmReturn} noValidate>
              <div className="catalog-modal-body">
                <dl className="detail-list mb-3">
                  <div><dt>Equipment</dt><dd>{returnTarget.item.assetTag} ({returnTarget.item.name})</dd></div>
                  <div><dt>Borrower</dt><dd>{returnTarget.borrower.fullName}</dd></div>
                </dl>
                <div className="mb-3">
                  <label htmlFor="return-condition" className="form-label fw-semibold">Return Condition</label>
                  <select
                    id="return-condition"
                    className="form-select"
                    value={returnCondition}
                    onChange={(e) => setReturnCondition(e.target.value as 'NEW' | 'GOOD' | 'FAIR' | 'DAMAGED')}
                    disabled={isReturning}
                  >
                    <option value="NEW">NEW (Restore to Available)</option>
                    <option value="GOOD">GOOD (Restore to Available)</option>
                    <option value="FAIR">FAIR (Restore to Available)</option>
                    <option value="DAMAGED">DAMAGED (Route to Maintenance)</option>
                  </select>
                </div>
                <label htmlFor="return-notes" className="form-label fw-semibold">Inspection Notes <span className="fw-normal">(optional)</span></label>
                <textarea id="return-notes" className="form-control" rows={2} maxLength={500} value={returnNotes} onChange={(e) => setReturnNotes(e.target.value)} disabled={isReturning} />
                {returnError && <p className="catalog-alert mt-3 mb-0" role="alert">{returnError}</p>}
              </div>
              <footer className="checkout-modal-footer">
                <button type="button" className="btn btn-details" disabled={isReturning} onClick={() => setReturnTarget(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={isReturning}>
                  {isReturning ? 'Processing…' : 'Confirm Return'}
                </button>
              </footer>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}
