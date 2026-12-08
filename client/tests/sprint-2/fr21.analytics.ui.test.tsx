import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { CustodianDesk } from '../../src/components/CustodianDesk.js';

const empty = {
  inventory: {
    totalItems: 0,
    byStatus: { AVAILABLE: 0, RESERVED: 0, CHECKED_OUT: 0, MAINTENANCE: 0, RETIRED: 0 },
    byCategory: [],
  },
  utilization: { checkedOutItems: 0, deployableItems: 0, ratio: 0 },
  overdueLoanCount: 0,
  topBorrowedItems: [],
};

const json = (data: unknown) => ({ ok: true, json: async () => ({ success: true, data }) });
const queue = json({ requests: [], activeLoans: [] });

function openAnalytics(report: () => unknown) {
  const fetchMock = vi.fn(async (url: string) => {
    if (url === '/api/v1/custodian/requests') return queue;
    if (url === '/api/v1/custodian/reports/summary') return report();
    throw new Error(`Unexpected URL: ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  render(<CustodianDesk token="test-token" />);
  fireEvent.click(screen.getByRole('button', { name: 'Analytics' }));
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

it('UI-S3-02 renders inventory, utilization, overdue and the ranked hardware in response order', async () => {
  const tags = ['EQ-03', 'EQ-01', 'EQ-05', 'EQ-06', 'EQ-07'];
  const report = {
    inventory: {
      totalItems: 7,
      byStatus: { AVAILABLE: 1, RESERVED: 1, CHECKED_OUT: 3, MAINTENANCE: 1, RETIRED: 1 },
      byCategory: [{ category: 'FPGA', count: 3 }, { category: 'Measurement', count: 4 }],
    },
    utilization: { checkedOutItems: 3, deployableItems: 5, ratio: 0.6 },
    overdueLoanCount: 2,
    topBorrowedItems: tags.map((assetTag, i) => ({
      assetTag, name: `Hardware ${assetTag}`, category: 'Measurement', loanCount: [3, 2, 2, 1, 1][i],
    })),
  };
  const fetchMock = openAnalytics(() => json(report));
  const panel = await screen.findByRole('region', { name: 'Custodian Analytics' });
  expect(await within(panel).findByText('60%')).toBeVisible();
  expect(within(panel).getByText('Overdue loans').parentElement).toHaveTextContent('2');
  expect(within(panel).getByText('Checked out', { exact: true }).parentElement).toHaveTextContent('3');
  expect(within(panel).getByText('FPGA', { exact: true }).parentElement).toHaveTextContent('3');
  const ranking = within(panel).getByRole('list', { name: 'Top borrowed equipment' });
  expect(within(ranking).getAllByRole('listitem').map((item) => item.querySelector('strong')?.textContent)).toEqual(tags);
  expect(fetchMock).toHaveBeenCalledWith('/api/v1/custodian/reports/summary', expect.objectContaining({
    headers: { Authorization: 'Bearer test-token' },
  }));
});

it('UI-S3-02 shows loading then valid empty data', async () => {
  let finish!: (value: ReturnType<typeof json>) => void;
  const pending = new Promise<ReturnType<typeof json>>((resolve) => { finish = resolve; });
  openAnalytics(() => pending);
  expect(screen.getByText(/loading analytics/i)).toBeVisible();
  finish(json(empty));
  expect(await screen.findByText('No categories to display.')).toBeVisible();
  expect(screen.getByText('No borrowing history yet.')).toBeVisible();
  expect(screen.getByText('0%')).toBeVisible();
});

it('UI-S3-02 shows errors without false zeroes and retries with a clean fractional percentage', async () => {
  const report = vi.fn().mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce(json({
    ...empty,
    utilization: { checkedOutItems: 1, deployableItems: 3, ratio: 1 / 3 },
  }));
  openAnalytics(report);
  expect(await screen.findByText('Unable to load analytics.')).toBeVisible();
  expect(screen.queryByText('0%')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('33.3%')).toBeVisible();
});
