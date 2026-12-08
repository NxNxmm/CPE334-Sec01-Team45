import { useEffect, useState } from 'react';

const inventoryStatusLabels = {
  AVAILABLE: 'Available',
  RESERVED: 'Reserved',
  CHECKED_OUT: 'Checked out',
  MAINTENANCE: 'Maintenance',
  RETIRED: 'Retired',
} as const;
const inventoryStatuses = Object.keys(inventoryStatusLabels) as (keyof typeof inventoryStatusLabels)[];
const formatPercentage = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });

interface AnalyticsSummary {
  inventory: {
    totalItems: number;
    byStatus: Record<keyof typeof inventoryStatusLabels, number>;
    byCategory: { category: string; count: number }[];
  };
  utilization: { checkedOutItems: number; deployableItems: number; ratio: number };
  overdueLoanCount: number;
  topBorrowedItems: { assetTag: string; name: string; category: string; loanCount: number }[];
}

type AnalyticsState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; summary: AnalyticsSummary };

export function CustodianAnalytics({ token }: { token: string }) {
  const [state, setState] = useState<AnalyticsState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch('/api/v1/custodian/reports/summary', {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (!response.ok) {
          if (!controller.signal.aborted) setState({ status: 'error' });
          return;
        }

        const result: { success: boolean; data: AnalyticsSummary } = await response.json();
        if (!controller.signal.aborted) {
          setState(result.success && result.data ? { status: 'ready', summary: result.data } : { status: 'error' });
        }
      } catch {
        if (!controller.signal.aborted) setState({ status: 'error' });
      }
    }

    void load();
    return () => controller.abort();
  }, [attempt, token]);

  return (
    <section aria-labelledby="custodian-analytics-title">
      <h2 id="custodian-analytics-title" className="h5 fw-bold mb-3">Custodian Analytics</h2>
      {state.status === 'loading' && <p className="catalog-panel" role="status">Loading analytics…</p>}
      {state.status === 'error' && (
        <div className="catalog-panel">
          <p className="catalog-alert" role="alert">Unable to load analytics.</p>
          <button
            className="btn btn-details"
            type="button"
            onClick={() => {
              setState({ status: 'loading' });
              setAttempt((previous) => previous + 1);
            }}
          >
            Retry
          </button>
        </div>
      )}
      {state.status === 'ready' && <AnalyticsResults summary={state.summary} />}
    </section>
  );
}

function AnalyticsResults({ summary }: { summary: AnalyticsSummary }) {
  const { inventory, utilization, overdueLoanCount, topBorrowedItems } = summary;
  return (
    <>
      <div className="row g-2 mb-3">
        <div className="col-12 col-sm-4">
          <dl className="catalog-panel h-100 mb-0">
            <dt>Total equipment</dt>
            <dd className="h4 mb-0">{inventory.totalItems}</dd>
          </dl>
        </div>
        <div className="col-12 col-sm-4">
          <dl className="catalog-panel h-100 mb-0">
            <dt>Utilization</dt>
            <dd className="h4 mb-1">{formatPercentage.format(utilization.ratio)}</dd>
            <dd className="small mb-0">{utilization.checkedOutItems} of {utilization.deployableItems} deployable items</dd>
          </dl>
        </div>
        <div className="col-12 col-sm-4">
          <dl className="catalog-panel h-100 mb-0">
            <dt>Overdue loans</dt>
            <dd className="h4 mb-0">{overdueLoanCount}</dd>
          </dl>
        </div>
      </div>

      <div className="row g-2 mb-3">
        <div className="col-12 col-md-6">
          <section className="catalog-panel h-100">
            <h3 className="h6">Equipment by status</h3>
            <dl className="mb-0">
              {inventoryStatuses.map((status) => (
                <div className="d-flex justify-content-between gap-2" key={status}>
                  <dt>{inventoryStatusLabels[status]}</dt>
                  <dd className="mb-1">{inventory.byStatus[status]}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
        <div className="col-12 col-md-6">
          <section className="catalog-panel h-100">
            <h3 className="h6">Equipment by category</h3>
            {inventory.byCategory.length === 0 ? <p className="mb-0">No categories to display.</p> : (
              <dl className="mb-0">
                {inventory.byCategory.map(({ category, count }) => (
                  <div className="d-flex justify-content-between gap-2" key={category}>
                    <dt className="text-break">{category}</dt>
                    <dd className="mb-1">{count}</dd>
                  </div>
                ))}
              </dl>
            )}
          </section>
        </div>
      </div>

      <section className="catalog-panel">
        <h3 id="analytics-ranking-title" className="h6">Top borrowed equipment</h3>
        {topBorrowedItems.length === 0 ? <p className="mb-0">No borrowing history yet.</p> : (
          <ol aria-labelledby="analytics-ranking-title" className="mb-0">
            {topBorrowedItems.map(({ assetTag, name, category, loanCount }) => (
              <li className="text-break mb-1" key={assetTag}>
                <strong>{assetTag}</strong> · {name} ({category}) · {loanCount} {loanCount === 1 ? 'loan' : 'loans'}
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}
