import { ItemStatus, LoanStatus, RequestStatus } from '@prisma/client';
import { prisma } from '../prisma.js';
import {
  commitBoundaryExpiry,
  computeOverdueMeta,
  isRequestExpiredAt,
  lockBorrowerInTransaction,
  writeAuditLog,
} from '../domain/lifecycle.js';

export class RequestService {
  static async submitBorrowRequest(borrowerId: string, itemId: string, requestNote?: string) {
    if (!itemId || typeof itemId !== 'string' || itemId.trim() === '') {
      throw {
        status: 400,
        code: 'INVALID_PAYLOAD',
        message: 'A valid equipment itemId is required.',
      };
    }

    const trimmedId = itemId.trim();

    // Cross-instance BR-04 quota serialization via PostgreSQL SELECT ... FOR UPDATE on User row
    return prisma.$transaction(async (tx) => {
      await lockBorrowerInTransaction(tx, borrowerId);

      const [pendingCount, loanCount] = await Promise.all([
        tx.borrowRequest.count({ where: { borrowerId, status: RequestStatus.PENDING } }),
        tx.loan.count({
          where: { borrowerId, status: { in: [LoanStatus.ACTIVE, LoanStatus.OVERDUE] } },
        }),
      ]);
      const activeQuota = pendingCount + loanCount;

      if (activeQuota >= 3) {
        throw {
          status: 400,
          code: 'EXCEEDS_ACTIVE_QUOTA',
          message: 'Cannot submit request: active loans and requests combined cannot exceed 3.',
        };
      }

      const reserved = await tx.equipmentItem.updateMany({
        where: { id: trimmedId, status: ItemStatus.AVAILABLE },
        data: { status: ItemStatus.RESERVED },
      });

      if (reserved.count === 0) {
        const item = await tx.equipmentItem.findUnique({ where: { id: trimmedId } });
        if (!item) {
          throw {
            status: 404,
            code: 'ITEM_NOT_FOUND',
            message: `Equipment asset with ID ${itemId} was not found.`,
          };
        }

        const existingPending = await tx.borrowRequest.findFirst({
          where: { itemId: item.id, status: RequestStatus.PENDING },
          orderBy: { createdAt: 'desc' },
        });

        if (existingPending) {
          throw {
            status: 409,
            code: 'CONCURRENT_REQUEST_CONFLICT',
            message: `Equipment item ${item.assetTag} was just reserved by another competing request.`,
          };
        }

        throw {
          status: 400,
          code: 'ITEM_NOT_AVAILABLE',
          message: `Equipment item ${item.assetTag} is already reserved or checked out.`,
        };
      }

      const sanitizedNote =
        requestNote && typeof requestNote === 'string'
          ? requestNote.trim().slice(0, 250)
          : null;

      const newRequest = await tx.borrowRequest.create({
        data: {
          borrowerId,
          itemId: trimmedId,
          status: RequestStatus.PENDING,
          requestNote: sanitizedNote,
        },
        include: {
          item: {
            select: {
              id: true,
              assetTag: true,
              name: true,
              category: true,
              status: true,
            },
          },
        },
      });

      await writeAuditLog(tx, {
        entityType: 'BorrowRequest',
        entityId: trimmedId,
        action: 'REQUEST_SUBMITTED',
        performedById: borrowerId,
        details: {
          requestId: newRequest.id,
          itemId: trimmedId,
          fromStatus: 'AVAILABLE',
          toStatus: 'RESERVED',
          actorMode: 'USER_ACTION',
        },
      });

      return newRequest;
    }, { maxWait: 5000, timeout: 10000 });
  }

  static async cancelBorrowRequest(requestId: string, borrowerId: string) {
    if (!requestId || typeof requestId !== 'string' || !requestId.trim()) {
      throw { status: 400, code: 'INVALID_REQUEST_ID', message: 'A valid requestId is required.' };
    }

    const trimmedId = requestId.trim();
    const now = new Date();

    const result = await prisma.$transaction(async (tx) => {
      const reqRecord = await tx.borrowRequest.findUnique({
        where: { id: trimmedId },
        include: { item: true },
      });

      if (!reqRecord) {
        throw {
          status: 404,
          code: 'REQUEST_NOT_FOUND',
          message: `Borrow request ${requestId} was not found.`,
        };
      }

      if (reqRecord.borrowerId !== borrowerId) {
        throw {
          status: 403,
          code: 'FORBIDDEN_OWNERSHIP',
          message: 'You are not allowed to cancel another borrower’s request.',
        };
      }

      if (reqRecord.status === RequestStatus.EXPIRED) {
        throw {
          status: 409,
          code: 'REQUEST_EXPIRED',
          message: 'This borrow request has already expired.',
        };
      }

      if (reqRecord.status !== RequestStatus.PENDING) {
        throw {
          status: 409,
          code: 'REQUEST_NOT_CANCELLABLE',
          message: `Borrow request cannot be cancelled because its status is ${reqRecord.status}.`,
        };
      }

      if (isRequestExpiredAt(reqRecord.createdAt, now)) {
        const committedExpiry = await commitBoundaryExpiry(tx, reqRecord);
        if (!committedExpiry) {
          throw {
            status: 409,
            code: 'REQUEST_NOT_CANCELLABLE',
            message: 'Borrow request is no longer pending.',
          };
        }
        return { kind: 'EXPIRED_BOUNDARY' as const };
      }

      const reqUpdate = await tx.borrowRequest.updateMany({
        where: { id: reqRecord.id, status: RequestStatus.PENDING },
        data: { status: RequestStatus.CANCELLED },
      });
      const itemUpdate = await tx.equipmentItem.updateMany({
        where: { id: reqRecord.itemId, status: ItemStatus.RESERVED },
        data: { status: ItemStatus.AVAILABLE },
      });

      if (reqUpdate.count !== 1 || itemUpdate.count !== 1) {
        throw {
          status: 409,
          code: 'REQUEST_NOT_CANCELLABLE',
          message: 'Borrow request could not be cancelled due to a concurrent state change.',
        };
      }

      await writeAuditLog(tx, {
        entityType: 'BorrowRequest',
        entityId: reqRecord.itemId,
        action: 'REQUEST_CANCELLED',
        performedById: borrowerId,
        details: {
          requestId: reqRecord.id,
          itemId: reqRecord.itemId,
          fromStatus: 'PENDING',
          toStatus: 'CANCELLED',
          actorMode: 'USER_ACTION',
        },
      });

      const updated = await tx.borrowRequest.findUniqueOrThrow({
        where: { id: reqRecord.id },
        include: {
          item: {
            select: { id: true, assetTag: true, name: true, category: true, status: true },
          },
        },
      });
      return { kind: 'CANCELLED' as const, data: updated };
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

  static async getBorrowerRequestsAndLoans(borrowerId: string) {
    const now = new Date();
    const [requests, openLoans, pendingCount, loanCount] = await Promise.all([
      prisma.borrowRequest.findMany({
        where: { borrowerId },
        orderBy: { createdAt: 'desc' },
        include: {
          item: {
            select: {
              id: true,
              assetTag: true,
              name: true,
              category: true,
              modelNumber: true,
              status: true,
            },
          },
        },
      }),
      prisma.loan.findMany({
        where: { borrowerId, status: { in: [LoanStatus.ACTIVE, LoanStatus.OVERDUE] } },
        orderBy: { checkedOutAt: 'desc' },
        include: {
          item: {
            select: {
              id: true,
              assetTag: true,
              name: true,
              category: true,
              modelNumber: true,
              status: true,
            },
          },
        },
      }),
      prisma.borrowRequest.count({
        where: { borrowerId, status: RequestStatus.PENDING },
      }),
      prisma.loan.count({
        where: { borrowerId, status: { in: [LoanStatus.ACTIVE, LoanStatus.OVERDUE] } },
      }),
    ]);

    const enrichedLoans = openLoans.map((loan) => ({
      ...loan,
      ...computeOverdueMeta(loan, now),
    }));

    const activeQuota = pendingCount + loanCount;

    return {
      requests,
      loans: enrichedLoans,
      activeLoans: enrichedLoans,
      quota: {
        activeQuota,
        maxQuota: 3,
        pendingRequestsCount: pendingCount,
        activeLoansCount: loanCount,
      },
      activeQuota: {
        current: activeQuota,
        maximum: 3,
      },
    };
  }
}
