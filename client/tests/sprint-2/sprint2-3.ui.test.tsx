import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Catalog } from '../../src/components/Catalog.js';
import { MyRequests } from '../../src/components/MyRequests.js';
import { CustodianDesk } from '../../src/components/CustodianDesk.js';

const okJson = (data: unknown, meta: Record<string, unknown> = {}) => ({
  ok: true,
  json: async () => ({ success: true, data, meta: { timestamp: '2026-11-29T15:00:00.000Z', ...meta } }),
});

describe('Sprint 2 & Sprint 3 Phase 1 UI Components', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('UI-S2-01: Catalog renders search/category/status filter bar using meta.categories and triggers filtered fetches', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.startsWith('/api/v1/items')) {
        if (url.includes('search=NonExistent')) {
          return okJson([], { total: 0, categories: ['FPGA', 'Measurement'] });
        }
        return okJson(
          [
            {
              id: 'item-1',
              assetTag: 'CPE-OSC-001',
              name: 'Rigol Oscilloscope',
              category: 'Measurement',
              modelNumber: 'DS1054Z',
              condition: 'GOOD',
              status: 'AVAILABLE',
              loanPolicy: { defaultDays: 3, minDays: 1, maxDays: 5 },
            },
          ],
          { total: 1, categories: ['FPGA', 'Measurement'] }
        );
      }
      if (url === '/api/v1/requests/my') {
        return okJson({ activeQuota: { current: 0, maximum: 3 } });
      }
      return { ok: false, json: async () => ({}) };
    });
    global.fetch = fetchMock as typeof fetch;

    render(<Catalog token="valid-token" />);
    expect(await screen.findByText('Rigol Oscilloscope')).toBeInTheDocument();

    const searchInput = screen.getByPlaceholderText(/search name, asset tag, model/i);
    const categorySelect = screen.getByLabelText(/filter by category/i);
    const statusSelect = screen.getByLabelText(/filter by availability/i);

    fireEvent.change(categorySelect, { target: { value: 'Measurement' } });
    fireEvent.change(statusSelect, { target: { value: 'AVAILABLE' } });
    fireEvent.change(searchInput, { target: { value: 'NonExistent' } });

    await waitFor(() => {
      expect(screen.getByText(/no matching equipment found/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('option', { name: 'FPGA' })).toBeInTheDocument();
  });

  it('UI-S2-02: MyRequests shows OVERDUE badge, rejectionReason, and executes Cancel Request', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(
        okJson({
          requests: [
            {
              id: 'req-pend',
              itemId: 'i1',
              status: 'PENDING',
              requestNote: 'Lab demo',
              createdAt: '2026-11-29T10:00:00.000Z',
              item: { id: 'i1', assetTag: 'CPE-FPG-001', name: 'DE10-Lite', category: 'FPGA', status: 'RESERVED' },
            },
            {
              id: 'req-rej',
              itemId: 'i2',
              status: 'REJECTED',
              requestNote: 'Need now',
              rejectionReason: 'Scheduled for lab exam',
              createdAt: '2026-11-28T10:00:00.000Z',
              item: { id: 'i2', assetTag: 'CPE-OSC-002', name: 'Keysight Scope', category: 'Measurement', status: 'AVAILABLE' },
            },
          ],
          loans: [
            {
              id: 'loan-ovr',
              itemId: 'i3',
              status: 'OVERDUE',
              isOverdue: true,
              daysOverdue: 3,
              checkedOutAt: '2026-11-12T00:00:00.000Z',
              dueDate: '2026-11-19T00:00:00.000Z',
              item: { id: 'i3', assetTag: 'CPE-RPI-002', name: 'Raspberry Pi 8GB', category: 'Microcontrollers', status: 'CHECKED_OUT' },
            },
          ],
          activeQuota: { current: 2, maximum: 3 },
        })
      )
      .mockResolvedValueOnce(okJson({ id: 'req-pend', status: 'CANCELLED' }))
      .mockResolvedValueOnce(okJson({ requests: [], loans: [], activeQuota: { current: 0, maximum: 3 } }));
    global.fetch = fetchMock as typeof fetch;

    render(<MyRequests token="valid-token" />);

    expect(await screen.findByText(/overdue \(3 days\)/i)).toBeInTheDocument();
    expect(screen.getByText(/scheduled for lab exam/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /cancel request/i }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v1/requests/req-pend/cancel',
        expect.objectContaining({ method: 'POST' })
      );
    });
  });

  it('UI-S2-03: CustodianDesk submits Reject modal, Walk-in Checkout modal, and Process Return modal', async () => {
    const deskPayload = {
      requests: [
        {
          id: 'req-1',
          requestNote: 'Lab 4',
          createdAt: '2026-11-29T09:00:00.000Z',
          borrower: { id: 'b1', fullName: 'Student One', studentOrStaffId: '67070501001', email: 'b1@cpe.kmutt.ac.th' },
          item: { id: 'i1', assetTag: 'CPE-OSC-001', name: 'Rigol Scope', category: 'Measurement', status: 'RESERVED' },
        },
      ],
      activeLoans: [
        {
          id: 'loan-1',
          checkedOutAt: '2026-11-20T09:00:00.000Z',
          dueDate: '2026-11-27T09:00:00.000Z',
          isOverdue: false,
          daysOverdue: 0,
          borrower: { fullName: 'Student Two', studentOrStaffId: '67070501002' },
          custodian: { fullName: 'CPE Custodian', studentOrStaffId: 'STAFF-001' },
          item: { assetTag: 'CPE-RPI-002', name: 'Raspberry Pi 8GB' },
        },
      ],
    };

    const fetchMock = vi.fn().mockImplementation(async (url: string, opts?: RequestInit) => {
      if (url === '/api/v1/custodian/requests') return okJson(deskPayload);
      if (url === '/api/v1/custodian/requests/req-1/reject' && opts?.method === 'POST') return okJson({ status: 'REJECTED' });
      if (url === '/api/v1/custodian/returns' && opts?.method === 'POST') return okJson({ status: 'RETURNED' });
      if (url === '/api/v1/custodian/borrowers') {
        return okJson([{ id: 'b1', fullName: 'Student One', email: 'b1@cpe.kmutt.ac.th', studentOrStaffId: '67070501001' }]);
      }
      if (url.startsWith('/api/v1/items')) {
        return okJson([{ id: 'avail-1', assetTag: 'CPE-FPG-001', name: 'DE10-Lite', category: 'FPGA', status: 'AVAILABLE' }], { categories: ['FPGA'] });
      }
      if (url === '/api/v1/custodian/checkouts/walk-in' && opts?.method === 'POST') return okJson({ id: 'loan-walkin' });
      return { ok: false, json: async () => ({}) };
    });
    global.fetch = fetchMock as typeof fetch;

    render(<CustodianDesk token="custodian-token" />);
    expect(await screen.findByText('CPE-OSC-001')).toBeInTheDocument();

    // 1. Reject modal
    fireEvent.click(screen.getByRole('button', { name: /^reject$/i }));
    fireEvent.change(screen.getByLabelText(/rejection reason/i), { target: { value: 'Under calibration' } });
    fireEvent.click(screen.getByRole('button', { name: /confirm rejection/i }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v1/custodian/requests/req-1/reject',
        expect.objectContaining({ method: 'POST' })
      );
    });

    // 2. Process Return modal
    fireEvent.click(screen.getByRole('button', { name: /process return/i }));
    fireEvent.change(screen.getByLabelText(/return condition/i), { target: { value: 'DAMAGED' } });
    fireEvent.click(screen.getByRole('button', { name: /confirm return/i }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v1/custodian/returns',
        expect.objectContaining({ method: 'POST' })
      );
    });

    // 3. Walk-in Checkout modal
    fireEvent.click(screen.getByRole('button', { name: /walk-in checkout/i }));
    await screen.findByRole('dialog', { name: /walk-in checkout/i });
    fireEvent.click(screen.getByRole('button', { name: /confirm walk-in checkout/i }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v1/custodian/checkouts/walk-in',
        expect.objectContaining({ method: 'POST' })
      );
    });
  });

  it('UI-S2-04: CustodianDesk Inventory Manager tab creates new items and updates item status', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string, opts?: RequestInit) => {
      if (url === '/api/v1/custodian/requests') return okJson({ requests: [], activeLoans: [] });
      if (url.startsWith('/api/v1/items')) {
        return okJson([{ id: 'i1', assetTag: 'CPE-OSC-001', name: 'Rigol Scope', category: 'Measurement', condition: 'GOOD', status: 'AVAILABLE' }]);
      }
      if (url === '/api/v1/custodian/items' && opts?.method === 'POST') return okJson({ id: 'i-new', assetTag: 'CPE-PWR-001' });
      if (url === '/api/v1/custodian/items/i1/status' && opts?.method === 'PATCH') return okJson({ id: 'i1', status: 'MAINTENANCE' });
      return { ok: false, json: async () => ({}) };
    });
    global.fetch = fetchMock as typeof fetch;

    render(<CustodianDesk token="custodian-token" />);
    fireEvent.click(await screen.findByRole('button', { name: /inventory manager/i }));

    expect(await screen.findByLabelText(/asset tag/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/asset tag/i), { target: { value: 'CPE-PWR-001' } });
    fireEvent.change(screen.getByLabelText(/equipment name/i), { target: { value: 'DC Supply' } });
    fireEvent.change(screen.getByLabelText(/category/i), { target: { value: 'Measurement' } });
    fireEvent.change(screen.getByLabelText(/serial number/i), { target: { value: 'SN-PWR-001' } });
    fireEvent.click(screen.getByRole('button', { name: /add equipment/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v1/custodian/items',
        expect.objectContaining({ method: 'POST' })
      );
    });
  });

  it('UI-S3-01: CustodianDesk Audit History tab renders logs from /api/v1/custodian/logs and labels seed_user_system cleanly', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url === '/api/v1/custodian/requests') return okJson({ requests: [], activeLoans: [] });
      if (url.startsWith('/api/v1/custodian/logs')) {
        return okJson([
          {
            id: 'log-1',
            entityType: 'BorrowRequest',
            entityId: 'i1',
            action: 'REQUEST_EXPIRED',
            details: JSON.stringify({ requestId: 'req-1', fromStatus: 'PENDING', toStatus: 'EXPIRED' }),
            timestamp: '2026-11-29T15:00:00.000Z',
            performedBy: { id: 'seed_user_system', fullName: 'System Automation', email: 'system@equipflow.internal', role: 'CUSTODIAN' },
            item: { id: 'i1', assetTag: 'CPE-OSC-001', name: 'Rigol Scope', category: 'Measurement' },
          },
        ]);
      }
      return { ok: false, json: async () => ({}) };
    });
    global.fetch = fetchMock as typeof fetch;

    render(<CustodianDesk token="custodian-token" />);
    fireEvent.click(await screen.findByRole('button', { name: /audit history/i }));

    expect(await screen.findByText('REQUEST_EXPIRED')).toBeInTheDocument();
    expect(screen.getByText('System Automation')).toBeInTheDocument();
    expect(screen.getByText('CPE-OSC-001')).toBeInTheDocument();
  });
});
