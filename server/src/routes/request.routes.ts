import { Router, Response } from 'express';
import { Role } from '@prisma/client';
import { requireAuth, requireRole, AuthenticatedRequest } from '../middlewares/auth.middleware.js';
import { RequestService } from '../services/request.service.js';

export const requestRouter = Router();

function sendRequestError(res: Response, error: any, fallbackMessage: string) {
  const status = error?.status || 500;
  const code = error?.code || 'INTERNAL_ERROR';
  const message = error?.message || fallbackMessage;
  res.status(status).json({
    success: false,
    error: { code, message },
    meta: { timestamp: new Date().toISOString() },
  });
}

// Submit a new borrow request (Borrowers only)
requestRouter.post('/', requireAuth, requireRole(Role.BORROWER), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { itemId, requestNote } = req.body ?? {};
    const newRequest = await RequestService.submitBorrowRequest(
      req.user!.userId,
      itemId,
      requestNote
    );

    res.status(201).json({
      success: true,
      data: newRequest,
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (error: any) {
    sendRequestError(res, error, 'An unexpected error occurred processing borrow request.');
  }
});

// Get personal borrow requests and active/overdue loans (Borrowers only)
requestRouter.get('/my', requireAuth, requireRole(Role.BORROWER), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const data = await RequestService.getBorrowerRequestsAndLoans(req.user!.userId);
    res.status(200).json({
      success: true,
      data,
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (error: any) {
    sendRequestError(res, error, 'Unable to retrieve requests and loans.');
  }
});

// Cancel borrower's own pending request (Borrowers only)
requestRouter.post('/:id/cancel', requireAuth, requireRole(Role.BORROWER), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const cancelled = await RequestService.cancelBorrowRequest(String(req.params.id), req.user!.userId);
    res.status(200).json({
      success: true,
      data: cancelled,
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (error: any) {
    sendRequestError(res, error, 'Unable to cancel borrow request.');
  }
});
