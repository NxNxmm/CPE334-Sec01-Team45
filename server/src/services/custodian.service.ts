import { ItemCondition, ItemStatus, LoanStatus, Prisma, RequestStatus, Role } from '@prisma/client';
import { prisma } from '../prisma.js';
import {
  DAY_MS,
  getLoanPolicyForCategory,
  resolveLoanDurationDays,
  validateLoanDurationInput,
} from '../domain/loan-policy.js';
import {
  commitBoundaryExpiry,
  computeOverdueMeta,
  countBorrowerActiveQuota,
  EXPIRY_MS,
  getPolicyEffectiveAt,
  isProtectedHistoricalLoan,
  isRequestExpiredAt,
  lockBorrowerInTransaction,
  writeAuditLog,
} from '../domain/lifecycle.js';

const conflict = () => ({
  status: 409,
  code: 'CONCURRENT_CHECKOUT_CONFLICT',
  message: 'Checkout failed: the request is not pending or item is not reserved.',
});

const ALLOWED_CONDITIONS = new Set<string>(Object.values(ItemCondition));
const ALLOWED_ADMIN_STATUSES = new Set<string>([
  ItemStatus.AVAILABLE,
  ItemStatus.MAINTENANCE,
  ItemStatus.RETIRED,
]);

class RollbackSentinel extends Error {}

export interface ExpireStaleHooks {
  onItemUpdatedBeforeRequestUpdate?: (context: {
    requestId: string;
    itemId: string;
    updatedItemCount: number;
  }) => Promise<void>;
}

export class CustodianService {
  static async getAnalyticsSummary(now: Date) {
    const { statusCounts, categoryCounts, overdueLoanCount, rankedItems } = await prisma.$transaction(async (tx) => {
      const statusCounts = await tx.equipmentItem.groupBy({ by: ['status'], _count: { _all: true } });
      const categoryCounts = await tx.equipmentItem.groupBy({
        by: ['category'],
        _count: { _all: true },
        orderBy: { category: 'asc' },
      });
      const overdueLoanCount = await tx.loan.count({
        where: {
          OR: [
            { status: LoanStatus.OVERDUE },
            { status: LoanStatus.ACTIVE, dueDate: { lt: now } },
          ],
        },
      });
      const rankedItems = await tx.equipmentItem.findMany({
        where: { loans: { some: {} } },
        orderBy: [{ loans: { _count: 'desc' } }, { assetTag: 'asc' }],
        take: 5,
        select: { assetTag: true, name: true, category: true, _count: { select: { loans: true } } },
      });
      return { statusCounts, categoryCounts, overdueLoanCount, rankedItems };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });

    const byStatus = {
      AVAILABLE: 0,
      RESERVED: 0,
      CHECKED_OUT: 0,
      MAINTENANCE: 0,
      RETIRED: 0,
    };
    let totalItems = 0;
    for (const { status, _count } of statusCounts) {
      byStatus[status] = _count._all;
      totalItems += _count._all;
    }

    const checkedOutItems = byStatus.CHECKED_OUT;
    const deployableItems = byStatus.AVAILABLE + byStatus.RESERVED + checkedOutItems;
    return {
      inventory: {
        totalItems,
        byStatus,
        byCategory: categoryCounts.map(({ category, _count }) => ({ category, count: _count._all })),
      },
      utilization: { checkedOutItems, deployableItems, ratio: deployableItems ? checkedOutItems / deployableItems : 0 },
      overdueLoanCount,
      topBorrowedItems: rankedItems.map(({ assetTag, name, category, _count }) => ({
        assetTag, name, category, loanCount: _count.loans,
      })),
    };
  }

  static async getDeskData() {
    const now = new Date();
    const [requests, openLoans] = await Promise.all([
      prisma.borrowRequest.findMany({
        where: { status: RequestStatus.PENDING },
        orderBy: { createdAt: 'asc' },
        include: {
          borrower: { select: { id: true, fullName: true, studentOrStaffId: true, email: true } },
          item: { select: { id: true, assetTag: true, name: true, category: true, status: true } },
        },
      }),
      prisma.loan.findMany({
        where: { status: { in: [LoanStatus.ACTIVE, LoanStatus.OVERDUE] } },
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
      activeLoans: openLoans.map((loan) => ({
        ...loan,
        ...computeOverdueMeta(loan, now),
      })),
    };
  }

  static async listBorrowers() {
    return prisma.user.findMany({
      where: { role: Role.BORROWER, isActive: true },
      orderBy: { fullName: 'asc' },
      select: {
        id: true,
        fullName: true,
        email: true,
        studentOrStaffId: true,
      },
    });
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
    const now = new Date();

    try {
      const result = await prisma.$transaction(async (tx) => {
        // Phase 4: lookup request & associated equipment category.
        const pendingRequest = await tx.borrowRequest.findUnique({
          where: { id: requestId.trim() },
          include: { item: true },
        });
        if (!pendingRequest) {
          throw { status: 404, code: 'REQUEST_NOT_FOUND', message: `Borrow request ${requestId} was not found.` };
        }
        // Serialize request->loan conversion on the borrower's User row alongside admission paths
        await lockBorrowerInTransaction(tx, pendingRequest.borrowerId);
        const lockedRequest = await tx.borrowRequest.findUnique({
          where: { id: pendingRequest.id },
          include: { item: true },
        });
        // Phase 5: verify request/item remain eligible (and check 48h expiry boundary) prior to category max check.
        if (!lockedRequest || lockedRequest.status !== RequestStatus.PENDING || lockedRequest.item.status !== ItemStatus.RESERVED) {
          throw conflict();
        }
        if (isRequestExpiredAt(lockedRequest.createdAt, now)) {
          const committedExpiry = await commitBoundaryExpiry(tx, lockedRequest);
          if (!committedExpiry) throw conflict();
          return { kind: 'EXPIRED_BOUNDARY' as const };
        }
        // Phase 6: enforce category-specific maxDays before any write mutations.
        const { days: effectiveDays } = resolveLoanDurationDays(lockedRequest.item.category, requestedDays);

        // Phase 7: canonical lock order (EquipmentItem -> BorrowRequest) matches expiry/cancel/reject.
        const itemUpdate = await tx.equipmentItem.updateMany({
          where: { id: lockedRequest.itemId, status: ItemStatus.RESERVED },
          data: { status: ItemStatus.CHECKED_OUT },
        });
        const requestUpdate = await tx.borrowRequest.updateMany({
          where: { id: lockedRequest.id, status: RequestStatus.PENDING },
          data: { status: RequestStatus.APPROVED },
        });
        if (itemUpdate.count !== 1 || requestUpdate.count !== 1) throw conflict();

        const checkedOutAt = new Date();
        const dueDate = new Date(checkedOutAt.getTime() + effectiveDays * DAY_MS);
        const notes = typeof checkoutNotes === 'string' ? checkoutNotes.trim().slice(0, 500) || null : null;
        const loan = await tx.loan.create({
          data: {
            requestId: lockedRequest.id,
            itemId: lockedRequest.itemId,
            borrowerId: lockedRequest.borrowerId,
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

        await writeAuditLog(tx, {
          entityType: 'Loan',
          entityId: lockedRequest.itemId,
          action: 'CHECKOUT_RECORDED',
          performedById: custodianId,
          details: {
            requestId: lockedRequest.id,
            loanId: loan.id,
            itemId: lockedRequest.itemId,
            borrowerId: lockedRequest.borrowerId,
            loanDurationDays: effectiveDays,
            fromStatus: 'RESERVED',
            toStatus: 'CHECKED_OUT',
            actorMode: 'CUSTODIAN_ACTION',
          },
        });

        return {
          kind: 'CHECKED_OUT' as const,
          data: {
            ...loan,
            loanDurationDays: effectiveDays,
          },
        };
      }, { maxWait: 5000, timeout: 10000 });

      if (result.kind === 'EXPIRED_BOUNDARY') {
        throw {
          status: 409,
          code: 'REQUEST_EXPIRED',
          message: 'This borrow request exceeded the 48-hour validity window and has expired.',
        };
      }
      return result.data;
    } catch (error: any) {
      if (error?.code === 'P2002' || error?.code === 'P2034' || error?.code === 'P1008' || error?.code === 'SQLITE_BUSY') {
        throw conflict();
      }
      throw error;
    }
  }

  static async walkInCheckout(
    borrowerId: unknown,
    itemId: unknown,
    custodianId: string,
    checkoutNotes?: unknown,
    loanDurationDays?: unknown
  ) {
    if (typeof borrowerId !== 'string' || !borrowerId.trim() || typeof itemId !== 'string' || !itemId.trim()) {
      throw { status: 400, code: 'INVALID_PAYLOAD', message: 'Valid borrowerId and itemId are required.' };
    }
    if (checkoutNotes !== undefined && checkoutNotes !== null && typeof checkoutNotes !== 'string') {
      throw { status: 400, code: 'INVALID_CHECKOUT_NOTES', message: 'checkoutNotes must be a string.' };
    }
    const requestedDays = validateLoanDurationInput(loanDurationDays);
    const trimmedBorrowerId = borrowerId.trim();
    const trimmedItemId = itemId.trim();

    try {
      return await prisma.$transaction(async (tx) => {
        const borrower = await tx.user.findUnique({ where: { id: trimmedBorrowerId } });
        if (!borrower) {
          throw { status: 404, code: 'BORROWER_NOT_FOUND', message: `Borrower ${trimmedBorrowerId} was not found.` };
        }
        if (borrower.role !== Role.BORROWER || !borrower.isActive) {
          throw { status: 400, code: 'INVALID_BORROWER', message: 'Selected user is not an active borrower.' };
        }

        // Shared cross-instance PostgreSQL lock with POST /api/v1/requests and single-statement quota count
        await lockBorrowerInTransaction(tx, trimmedBorrowerId);

        const activeQuota = await countBorrowerActiveQuota(tx, trimmedBorrowerId);
        if (activeQuota >= 3) {
          throw {
            status: 400,
            code: 'EXCEEDS_ACTIVE_QUOTA',
            message: 'Borrower has reached the maximum combined active quota of 3 items.',
          };
        }

        const item = await tx.equipmentItem.findUnique({ where: { id: trimmedItemId } });
        if (!item) {
          throw { status: 404, code: 'ITEM_NOT_FOUND', message: `Equipment item ${trimmedItemId} was not found.` };
        }
        if (item.status !== ItemStatus.AVAILABLE) {
          throw {
            status: 400,
            code: 'ITEM_NOT_AVAILABLE',
            message: `Equipment item ${item.assetTag} is currently ${item.status.toLowerCase()} and not available for walk-in checkout.`,
          };
        }

        const { days: effectiveDays } = resolveLoanDurationDays(item.category, requestedDays);

        const itemUpdate = await tx.equipmentItem.updateMany({
          where: { id: trimmedItemId, status: ItemStatus.AVAILABLE },
          data: { status: ItemStatus.CHECKED_OUT },
        });
        if (itemUpdate.count !== 1) throw conflict();

        const checkedOutAt = new Date();
        const dueDate = new Date(checkedOutAt.getTime() + effectiveDays * DAY_MS);
        const notes = typeof checkoutNotes === 'string' ? checkoutNotes.trim().slice(0, 500) || null : null;

        const loan = await tx.loan.create({
          data: {
            requestId: null,
            itemId: trimmedItemId,
            borrowerId: trimmedBorrowerId,
            custodianId,
            status: LoanStatus.ACTIVE,
            checkedOutAt,
            dueDate,
            checkoutNotes: notes,
          },
          include: {
            item: { select: { assetTag: true, name: true, status: true } },
            borrower: { select: { id: true, fullName: true, studentOrStaffId: true } },
            custodian: { select: { id: true, fullName: true, studentOrStaffId: true } },
          },
        });

        await writeAuditLog(tx, {
          entityType: 'Loan',
          entityId: trimmedItemId,
          action: 'WALKIN_CHECKOUT',
          performedById: custodianId,
          details: {
            loanId: loan.id,
            itemId: trimmedItemId,
            borrowerId: trimmedBorrowerId,
            loanDurationDays: effectiveDays,
            fromStatus: 'AVAILABLE',
            toStatus: 'CHECKED_OUT',
            actorMode: 'CUSTODIAN_ACTION',
          },
        });

        return {
          ...loan,
          loanDurationDays: effectiveDays,
        };
      }, { maxWait: 5000, timeout: 10000 });
    } catch (error: any) {
      if (error?.code === 'P2034' || error?.code === 'P1008') {
        throw conflict();
      }
      throw error;
    }
  }

  static async rejectRequest(requestId: unknown, custodianId: string, rejectionReason: unknown) {
    if (typeof requestId !== 'string' || !requestId.trim()) {
      throw { status: 400, code: 'INVALID_REQUEST_ID', message: 'A valid requestId is required.' };
    }
    if (typeof rejectionReason !== 'string' || !rejectionReason.trim()) {
      throw {
        status: 400,
        code: 'INVALID_REJECTION_REASON',
        message: 'A non-empty rejectionReason is required when rejecting a request.',
      };
    }

    const trimmedId = requestId.trim();
    const sanitizedReason = rejectionReason.trim().slice(0, 500);
    const now = new Date();

    const result = await prisma.$transaction(async (tx) => {
      const reqRecord = await tx.borrowRequest.findUnique({
        where: { id: trimmedId },
        include: { item: true },
      });
      if (!reqRecord) {
        throw { status: 404, code: 'REQUEST_NOT_FOUND', message: `Borrow request ${requestId} was not found.` };
      }
      if (reqRecord.status === RequestStatus.EXPIRED) {
        throw { status: 409, code: 'REQUEST_EXPIRED', message: 'This borrow request has already expired.' };
      }
      if (reqRecord.status !== RequestStatus.PENDING) {
        throw {
          status: 409,
          code: 'REQUEST_NOT_PENDING',
          message: `Borrow request cannot be rejected because its status is ${reqRecord.status}.`,
        };
      }

      if (isRequestExpiredAt(reqRecord.createdAt, now)) {
        const committedExpiry = await commitBoundaryExpiry(tx, reqRecord);
        if (!committedExpiry) {
          throw { status: 409, code: 'REQUEST_NOT_PENDING', message: 'Borrow request is no longer pending.' };
        }
        return { kind: 'EXPIRED_BOUNDARY' as const };
      }

      // Canonical lock order: EquipmentItem -> BorrowRequest
      const itemUpd = await tx.equipmentItem.updateMany({
        where: { id: reqRecord.itemId, status: ItemStatus.RESERVED },
        data: { status: ItemStatus.AVAILABLE },
      });
      const reqUpd = await tx.borrowRequest.updateMany({
        where: { id: reqRecord.id, status: RequestStatus.PENDING },
        data: { status: RequestStatus.REJECTED, rejectionReason: sanitizedReason },
      });

      if (itemUpd.count !== 1 || reqUpd.count !== 1) {
        throw { status: 409, code: 'REQUEST_NOT_PENDING', message: 'Request state changed concurrently.' };
      }

      await writeAuditLog(tx, {
        entityType: 'BorrowRequest',
        entityId: reqRecord.itemId,
        action: 'REQUEST_REJECTED',
        performedById: custodianId,
        details: {
          requestId: reqRecord.id,
          itemId: reqRecord.itemId,
          fromStatus: 'PENDING',
          toStatus: 'REJECTED',
          rejectionReason: sanitizedReason,
          actorMode: 'CUSTODIAN_ACTION',
        },
      });

      const updated = await tx.borrowRequest.findUniqueOrThrow({
        where: { id: reqRecord.id },
        include: { item: { select: { id: true, assetTag: true, name: true, status: true } } },
      });
      return { kind: 'REJECTED' as const, data: updated };
    }, { maxWait: 5000, timeout: 10000 });

    if (result.kind === 'EXPIRED_BOUNDARY') {
      throw {
        status: 409,
        code: 'REQUEST_EXPIRED',
        message: 'This borrow request exceeded the 48-hour validity window and has expired.',
      };
    }

    return result.data;
  }

  static async processReturn(
    loanId: unknown,
    custodianId: string,
    returnCondition: unknown,
    returnNotes?: unknown
  ) {
    if (typeof loanId !== 'string' || !loanId.trim()) {
      throw { status: 400, code: 'INVALID_PAYLOAD', message: 'A valid loanId is required.' };
    }
    if (typeof returnCondition !== 'string' || !ALLOWED_CONDITIONS.has(returnCondition)) {
      throw {
        status: 400,
        code: 'INVALID_RETURN_CONDITION',
        message: 'returnCondition must be one of NEW, GOOD, FAIR, or DAMAGED.',
      };
    }
    if (returnNotes !== undefined && returnNotes !== null && typeof returnNotes !== 'string') {
      throw { status: 400, code: 'INVALID_PAYLOAD', message: 'returnNotes must be a string.' };
    }

    const trimmedLoanId = loanId.trim();
    const condition = returnCondition as ItemCondition;
    const notes = typeof returnNotes === 'string' ? returnNotes.trim().slice(0, 500) || null : null;
    const nextItemStatus = condition === ItemCondition.DAMAGED ? ItemStatus.MAINTENANCE : ItemStatus.AVAILABLE;

    return prisma.$transaction(async (tx) => {
      const lockedLoans = await tx.$queryRaw<Array<{ id: string; itemId: string; status: string }>>`
        SELECT id, "itemId", status::text AS status FROM "Loan" WHERE id = ${trimmedLoanId} FOR UPDATE
      `;
      if (lockedLoans.length === 0) {
        throw { status: 404, code: 'LOAN_NOT_FOUND', message: `Loan ${trimmedLoanId} was not found.` };
      }
      const loan = lockedLoans[0];
      if (loan.status === LoanStatus.RETURNED) {
        throw {
          status: 409,
          code: 'LOAN_ALREADY_RETURNED',
          message: 'Loan has already been returned and cannot be modified.',
        };
      }

      const loanUpdate = await tx.loan.updateMany({
        where: { id: loan.id, status: { in: [LoanStatus.ACTIVE, LoanStatus.OVERDUE] } },
        data: {
          status: LoanStatus.RETURNED,
          returnedAt: new Date(),
          returnCondition: condition,
          returnNotes: notes,
        },
      });
      if (loanUpdate.count !== 1) {
        throw {
          status: 409,
          code: 'LOAN_ALREADY_RETURNED',
          message: 'Loan has already been returned.',
        };
      }

      await tx.equipmentItem.update({
        where: { id: loan.itemId },
        data: {
          condition,
          status: nextItemStatus,
        },
      });

      await writeAuditLog(tx, {
        entityType: 'Loan',
        entityId: loan.itemId,
        action: 'LOAN_RETURNED',
        performedById: custodianId,
        details: {
          loanId: loan.id,
          itemId: loan.itemId,
          returnCondition: condition,
          nextItemStatus,
          returnNotes: notes,
          fromStatus: loan.status,
          toStatus: 'RETURNED',
          actorMode: 'CUSTODIAN_ACTION',
        },
      });

      return tx.loan.findUniqueOrThrow({
        where: { id: loan.id },
        include: {
          item: { select: { id: true, assetTag: true, name: true, condition: true, status: true } },
        },
      });
    }, { maxWait: 5000, timeout: 10000 });
  }

  static async createItem(body: any, custodianId: string) {
    const assetTag = typeof body?.assetTag === 'string' ? body.assetTag.trim() : '';
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const category = typeof body?.category === 'string' ? body.category.trim() : '';
    const serialNumber = typeof body?.serialNumber === 'string' ? body.serialNumber.trim() : '';
    const modelNumber = typeof body?.modelNumber === 'string' ? body.modelNumber.trim() || null : null;
    const description = typeof body?.description === 'string' ? body.description.trim() || null : null;
    const rawCondition = body?.condition ?? ItemCondition.GOOD;

    if (!assetTag || !name || !category || !serialNumber || typeof rawCondition !== 'string' || !ALLOWED_CONDITIONS.has(rawCondition)) {
      throw {
        status: 400,
        code: 'INVALID_PAYLOAD',
        message: 'assetTag, name, category, serialNumber, and a valid condition (NEW|GOOD|FAIR|DAMAGED) are required.',
      };
    }

    try {
      return await prisma.$transaction(async (tx) => {
        const created = await tx.equipmentItem.create({
          data: {
            assetTag,
            name,
            category,
            serialNumber,
            modelNumber,
            description,
            condition: rawCondition as ItemCondition,
            status: ItemStatus.AVAILABLE,
          },
        });

        await writeAuditLog(tx, {
          entityType: 'EquipmentItem',
          entityId: created.id,
          action: 'ITEM_CREATED',
          performedById: custodianId,
          details: {
            itemId: created.id,
            assetTag: created.assetTag,
            fromStatus: null,
            toStatus: 'AVAILABLE',
            actorMode: 'CUSTODIAN_ACTION',
          },
        });

        return {
          ...created,
          loanPolicy: getLoanPolicyForCategory(created.category),
        };
      }, { maxWait: 5000, timeout: 10000 });
    } catch (error: any) {
      if (error?.code === 'P2002') {
        throw {
          status: 409,
          code: 'DUPLICATE_ASSET',
          message: 'An equipment item with that assetTag or serialNumber already exists.',
        };
      }
      throw error;
    }
  }

  static async updateItemStatus(itemId: unknown, statusInput: unknown, notesInput: unknown, custodianId: string) {
    if (typeof itemId !== 'string' || !itemId.trim()) {
      throw { status: 400, code: 'INVALID_PAYLOAD', message: 'A valid item id is required.' };
    }
    if (typeof statusInput !== 'string' || !ALLOWED_ADMIN_STATUSES.has(statusInput)) {
      throw {
        status: 400,
        code: 'INVALID_STATUS',
        message: 'Status must be one of AVAILABLE, MAINTENANCE, or RETIRED.',
      };
    }

    const trimmedId = itemId.trim();
    const targetStatus = statusInput as ItemStatus;
    const notes = typeof notesInput === 'string' ? notesInput.trim().slice(0, 500) || null : null;

    return prisma.$transaction(async (tx) => {
      // Lock the EquipmentItem row before reading its prior status so overlapping updates
      // capture and audit the true sequential state transitions.
      const locked = await tx.$queryRaw<Array<{ id: string; status: string }>>`
        SELECT id, status::text AS status FROM "EquipmentItem" WHERE id = ${trimmedId} FOR UPDATE
      `;
      if (locked.length === 0) {
        throw { status: 404, code: 'ITEM_NOT_FOUND', message: `Equipment item ${trimmedId} was not found.` };
      }

      const previousStatus = locked[0].status as ItemStatus;
      if (!ALLOWED_ADMIN_STATUSES.has(previousStatus)) {
        throw {
          status: 409,
          code: 'ITEM_STATUS_CONFLICT',
          message: 'Cannot change status while item is reserved or checked out.',
        };
      }

      const saved = await tx.equipmentItem.update({
        where: { id: trimmedId },
        data: { status: targetStatus },
      });

      await writeAuditLog(tx, {
        entityType: 'EquipmentItem',
        entityId: saved.id,
        action: 'ITEM_STATUS_UPDATED',
        performedById: custodianId,
        details: {
          itemId: saved.id,
          fromStatus: previousStatus,
          toStatus: targetStatus,
          notes,
          actorMode: 'CUSTODIAN_ACTION',
        },
      });

      return {
        ...saved,
        loanPolicy: getLoanPolicyForCategory(saved.category),
      };
    }, { maxWait: 5000, timeout: 10000 });
  }

  static async syncOverdueLoans(custodianId: string) {
    const now = new Date();
    const policyEffectiveAt = getPolicyEffectiveAt();
    const candidates = await prisma.loan.findMany({
      where: { status: LoanStatus.ACTIVE, dueDate: { lt: now } },
      select: { id: true, itemId: true, borrowerId: true, checkedOutAt: true, dueDate: true },
    });

    const updatedLoanIds: string[] = [];
    let skippedProtectedCount = 0;

    for (const loan of candidates) {
      if (isProtectedHistoricalLoan(loan, policyEffectiveAt)) {
        skippedProtectedCount++;
        continue;
      }

      const updated = await prisma.$transaction(async (tx) => {
        const res = await tx.loan.updateMany({
          where: { id: loan.id, status: LoanStatus.ACTIVE },
          data: { status: LoanStatus.OVERDUE },
        });
        if (res.count !== 1) return false;

        await writeAuditLog(tx, {
          entityType: 'Loan',
          entityId: loan.itemId,
          action: 'LOAN_MARKED_OVERDUE',
          performedById: custodianId,
          details: {
            loanId: loan.id,
            itemId: loan.itemId,
            borrowerId: loan.borrowerId,
            fromStatus: 'ACTIVE',
            toStatus: 'OVERDUE',
            dueDate: loan.dueDate.toISOString(),
            actorMode: 'CUSTODIAN_TRIGGERED',
          },
        });
        return true;
      }, { maxWait: 5000, timeout: 10000 });

      if (updated) updatedLoanIds.push(loan.id);
    }

    return {
      overdueCount: updatedLoanIds.length,
      updatedLoanIds,
      skippedProtectedCount,
    };
  }

  static async expireStaleRequests(custodianId: string, hooks?: ExpireStaleHooks) {
    const now = new Date();
    const policyEffectiveAt = getPolicyEffectiveAt();
    const cutoff = new Date(now.getTime() - EXPIRY_MS);

    const pendingRows = await prisma.borrowRequest.findMany({
      where: { status: RequestStatus.PENDING },
      select: { id: true, itemId: true, borrowerId: true, createdAt: true },
    });

    const expiredRequestIds: string[] = [];
    let skippedProtectedCount = 0;

    for (const row of pendingRows) {
      if (row.createdAt.getTime() < policyEffectiveAt.getTime()) {
        skippedProtectedCount++;
        continue;
      }
      if (row.createdAt.getTime() > cutoff.getTime()) {
        continue;
      }

      try {
        await prisma.$transaction(async (tx) => {
          // Canonical lock order matching checkout/cancel/reject: EquipmentItem -> BorrowRequest
          const itemUpd = await tx.equipmentItem.updateMany({
            where: { id: row.itemId, status: ItemStatus.RESERVED },
            data: { status: ItemStatus.AVAILABLE },
          });
          if (itemUpd.count !== 1) {
            throw new RollbackSentinel();
          }

          if (hooks?.onItemUpdatedBeforeRequestUpdate) {
            await hooks.onItemUpdatedBeforeRequestUpdate({
              requestId: row.id,
              itemId: row.itemId,
              updatedItemCount: itemUpd.count,
            });
          }

          const reqUpd = await tx.borrowRequest.updateMany({
            where: { id: row.id, status: RequestStatus.PENDING },
            data: { status: RequestStatus.EXPIRED },
          });
          if (reqUpd.count !== 1) {
            throw new RollbackSentinel();
          }

          await writeAuditLog(tx, {
            entityType: 'BorrowRequest',
            entityId: row.itemId,
            action: 'REQUEST_EXPIRED',
            performedById: custodianId,
            details: {
              requestId: row.id,
              itemId: row.itemId,
              borrowerId: row.borrowerId,
              fromStatus: 'PENDING',
              toStatus: 'EXPIRED',
              expiredAfterHours: 48,
              actorMode: 'CUSTODIAN_TRIGGERED',
            },
          });
        }, { maxWait: 5000, timeout: 10000 });

        expiredRequestIds.push(row.id);
      } catch (error: any) {
        if (error instanceof RollbackSentinel || error?.code === 'P2034' || error?.code === '40P01') {
          continue;
        }
        throw error;
      }
    }

    return {
      expiredCount: expiredRequestIds.length,
      expiredRequestIds,
      skippedProtectedCount,
    };
  }

  static async getAuditLogs(query: { action?: unknown; itemId?: unknown; limit?: unknown }) {
    const action = typeof query.action === 'string' ? query.action.trim() : '';
    const itemId = typeof query.itemId === 'string' ? query.itemId.trim() : '';

    let limit = 50;
    if (query.limit !== undefined && query.limit !== '') {
      const parsed = Number(query.limit);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 200) {
        throw {
          status: 400,
          code: 'INVALID_QUERY',
          message: 'limit must be a whole number between 1 and 200.',
        };
      }
      limit = parsed;
    }

    return prisma.auditLog.findMany({
      where: {
        ...(action ? { action } : {}),
        ...(itemId ? { entityId: itemId } : {}),
      },
      orderBy: { timestamp: 'desc' },
      take: limit,
      include: {
        performedBy: { select: { id: true, fullName: true, email: true, role: true } },
        item: { select: { id: true, assetTag: true, name: true, category: true } },
      },
    });
  }
}
