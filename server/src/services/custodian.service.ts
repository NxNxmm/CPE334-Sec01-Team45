import { ItemStatus, LoanStatus, RequestStatus } from '@prisma/client';
import { prisma } from '../prisma.js';
import {
  DAY_MS,
  getLoanPolicyForCategory,
  resolveLoanDurationDays,
  validateLoanDurationInput,
} from '../domain/loan-policy.js';

const conflict = () => ({
  status: 409,
  code: 'CONCURRENT_CHECKOUT_CONFLICT',
  message: 'Checkout failed: the request is not pending or item is not reserved.',
});

export class CustodianService {
  static async getDeskData() {
    const [requests, activeLoans] = await Promise.all([
      prisma.borrowRequest.findMany({
        where: { status: RequestStatus.PENDING },
        orderBy: { createdAt: 'asc' },
        include: {
          borrower: { select: { id: true, fullName: true, studentOrStaffId: true, email: true } },
          item: { select: { id: true, assetTag: true, name: true, category: true, status: true } },
        },
      }),
      prisma.loan.findMany({
        where: { status: LoanStatus.ACTIVE },
        orderBy: { checkedOutAt: 'asc' },
        include: {
          borrower: { select: { id: true, fullName: true, studentOrStaffId: true } },
          custodian: { select: { id: true, fullName: true, studentOrStaffId: true } },
          item: { select: { id: true, assetTag: true, name: true } },
        },
      }),
    ]);

    return {
      requests: requests.map((entry) => ({
        ...entry,
        item: {
          ...entry.item,
          loanPolicy: getLoanPolicyForCategory(entry.item.category),
        },
      })),
      activeLoans,
    };
  }

  static async checkout(requestId: unknown, custodianId: string, checkoutNotes?: unknown, loanDurationDays?: unknown) {
    // Phase 3: pre-lookup payload shape & lower-bound checks run before DB lookup.
    if (typeof requestId !== 'string' || !requestId.trim()) {
      throw { status: 400, code: 'INVALID_REQUEST_ID', message: 'A valid requestId is required.' };
    }
    if (checkoutNotes !== undefined && checkoutNotes !== null && typeof checkoutNotes !== 'string') {
      throw { status: 400, code: 'INVALID_CHECKOUT_NOTES', message: 'checkoutNotes must be a string.' };
    }
    const requestedDays = validateLoanDurationInput(loanDurationDays);

    try {
      return await prisma.$transaction(async (tx) => {
        // Phase 4: lookup request & associated equipment category.
        const pendingRequest = await tx.borrowRequest.findUnique({
          where: { id: requestId.trim() },
          include: { item: true },
        });
        if (!pendingRequest) {
          throw { status: 404, code: 'REQUEST_NOT_FOUND', message: `Borrow request ${requestId} was not found.` };
        }
        // Phase 5: verify request/item remain eligible prior to category max check.
        if (pendingRequest.status !== RequestStatus.PENDING || pendingRequest.item.status !== ItemStatus.RESERVED) {
          throw conflict();
        }
        // Phase 6: enforce category-specific maxDays before any write mutations.
        const { days: effectiveDays } = resolveLoanDurationDays(pendingRequest.item.category, requestedDays);

        // Phase 7: conditional updates ensure only one transaction claims the reserved item/request.
        const itemUpdate = await tx.equipmentItem.updateMany({
          where: { id: pendingRequest.itemId, status: ItemStatus.RESERVED },
          data: { status: ItemStatus.CHECKED_OUT },
        });
        const requestUpdate = await tx.borrowRequest.updateMany({
          where: { id: pendingRequest.id, status: RequestStatus.PENDING },
          data: { status: RequestStatus.APPROVED },
        });
        if (itemUpdate.count !== 1 || requestUpdate.count !== 1) throw conflict();

        const checkedOutAt = new Date();
        const dueDate = new Date(checkedOutAt.getTime() + effectiveDays * DAY_MS);
        const notes = typeof checkoutNotes === 'string' ? checkoutNotes.trim().slice(0, 500) || null : null;
        const loan = await tx.loan.create({
          data: {
            requestId: pendingRequest.id,
            itemId: pendingRequest.itemId,
            borrowerId: pendingRequest.borrowerId,
            custodianId,
            status: LoanStatus.ACTIVE,
            checkedOutAt,
            dueDate,
            checkoutNotes: notes,
          },
          include: {
            item: { select: { assetTag: true, name: true, status: true } },
          },
        });
        return {
          ...loan,
          loanDurationDays: effectiveDays,
        };
      }, { maxWait: 5000, timeout: 10000 });
    } catch (error: any) {
      if (error?.code === 'P2002' || error?.code === 'P2034' || error?.code === 'P1008' || error?.code === 'SQLITE_BUSY') {
        throw conflict();
      }
      throw error;
    }
  }
}
