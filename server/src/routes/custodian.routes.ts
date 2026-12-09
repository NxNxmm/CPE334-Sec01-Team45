import { Response, Router } from 'express';
import { Role } from '@prisma/client';
import { AuthenticatedRequest, requireAuth, requireRole } from '../middlewares/auth.middleware.js';
import { CustodianService } from '../services/custodian.service.js';

export const custodianRouter = Router();

function sendCustodianError(res: Response, error: any, fallbackMessage: string) {
  const status = error?.status || 500;
  const code = error?.code || 'INTERNAL_ERROR';
  const message = error?.message || fallbackMessage;
  res.status(status).json({
    success: false,
    error: { code, message },
    meta: { timestamp: new Date().toISOString() },
  });
}

custodianRouter.get('/requests', requireAuth, requireRole(Role.CUSTODIAN), async (_req, res) => {
  try {
    const data = await CustodianService.getDeskData();
    res.status(200).json({
      success: true,
      data,
      meta: { total: data.requests.length, timestamp: new Date().toISOString() },
    });
  } catch (error: any) {
    sendCustodianError(res, error, 'Unable to retrieve the custodian queue.');
  }
});

custodianRouter.get('/borrowers', requireAuth, requireRole(Role.CUSTODIAN), async (_req, res) => {
  try {
    const borrowers = await CustodianService.listBorrowers();
    res.status(200).json({
      success: true,
      data: borrowers,
      meta: { total: borrowers.length, timestamp: new Date().toISOString() },
    });
  } catch (error: any) {
    sendCustodianError(res, error, 'Unable to retrieve borrowers.');
  }
});

custodianRouter.post('/checkouts', requireAuth, requireRole(Role.CUSTODIAN), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { requestId, checkoutNotes, loanDurationDays } = req.body ?? {};
    const loan = await CustodianService.checkout(requestId, req.user!.userId, checkoutNotes, loanDurationDays);
    res.status(201).json({
      success: true,
      data: loan,
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (error: any) {
    sendCustodianError(res, error, 'An unexpected error occurred processing checkout.');
  }
});

custodianRouter.post('/checkouts/walk-in', requireAuth, requireRole(Role.CUSTODIAN), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { borrowerId, itemId, checkoutNotes, loanDurationDays } = req.body ?? {};
    const loan = await CustodianService.walkInCheckout(
      borrowerId,
      itemId,
      req.user!.userId,
      checkoutNotes,
      loanDurationDays
    );
    res.status(201).json({
      success: true,
      data: loan,
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (error: any) {
    sendCustodianError(res, error, 'Unable to record walk-in checkout.');
  }
});

custodianRouter.post('/requests/:id/reject', requireAuth, requireRole(Role.CUSTODIAN), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { rejectionReason } = req.body ?? {};
    const rejected = await CustodianService.rejectRequest(String(req.params.id), req.user!.userId, rejectionReason);
    res.status(200).json({
      success: true,
      data: rejected,
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (error: any) {
    sendCustodianError(res, error, 'Unable to reject borrow request.');
  }
});

custodianRouter.post('/requests/expire-stale', requireAuth, requireRole(Role.CUSTODIAN), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const result = await CustodianService.expireStaleRequests(req.user!.userId);
    res.status(200).json({
      success: true,
      data: result,
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (error: any) {
    sendCustodianError(res, error, 'Unable to expire stale requests.');
  }
});

custodianRouter.post('/loans/sync-overdue', requireAuth, requireRole(Role.CUSTODIAN), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const result = await CustodianService.syncOverdueLoans(req.user!.userId);
    res.status(200).json({
      success: true,
      data: result,
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (error: any) {
    sendCustodianError(res, error, 'Unable to synchronize overdue loans.');
  }
});

custodianRouter.post('/returns', requireAuth, requireRole(Role.CUSTODIAN), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { loanId, returnCondition, returnNotes } = req.body ?? {};
    const returned = await CustodianService.processReturn(
      loanId,
      req.user!.userId,
      returnCondition,
      returnNotes
    );
    res.status(200).json({
      success: true,
      data: returned,
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (error: any) {
    sendCustodianError(res, error, 'Unable to process equipment return.');
  }
});

custodianRouter.post('/items', requireAuth, requireRole(Role.CUSTODIAN), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const created = await CustodianService.createItem(req.body, req.user!.userId);
    res.status(201).json({
      success: true,
      data: created,
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (error: any) {
    sendCustodianError(res, error, 'Unable to register equipment item.');
  }
});

custodianRouter.patch('/items/:id/status', requireAuth, requireRole(Role.CUSTODIAN), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { status, notes } = req.body ?? {};
    const updated = await CustodianService.updateItemStatus(
      String(req.params.id),
      status,
      notes,
      req.user!.userId
    );
    res.status(200).json({
      success: true,
      data: updated,
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (error: any) {
    sendCustodianError(res, error, 'Unable to update equipment item status.');
  }
});

custodianRouter.get('/logs', requireAuth, requireRole(Role.CUSTODIAN), async (req, res) => {
  try {
    const logs = await CustodianService.getAuditLogs({
      action: req.query.action,
      itemId: req.query.itemId,
      limit: req.query.limit,
    });
    res.status(200).json({
      success: true,
      data: logs,
      meta: { total: logs.length, timestamp: new Date().toISOString() },
    });
  } catch (error: any) {
    sendCustodianError(res, error, 'Unable to load audit logs.');
  }
});

custodianRouter.get('/reports/summary', requireAuth, requireRole(Role.CUSTODIAN), async (req, res) => {
  if (Object.keys(req.query).length > 0) {
    sendCustodianError(res, { status: 400, code: 'INVALID_QUERY' }, 'This report does not accept query parameters.');
    return;
  }

  const now = new Date();
  try {
    const data = await CustodianService.getAnalyticsSummary(now);
    res.status(200).json({ success: true, data, meta: { timestamp: now.toISOString() } });
  } catch {
    sendCustodianError(res, undefined, 'Unable to load the analytics summary.');
  }
});
