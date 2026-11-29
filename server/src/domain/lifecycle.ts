import { EquipmentItem, ItemStatus, Loan, LoanStatus, Prisma, RequestStatus, Role } from '@prisma/client';
import { DAY_MS } from './loan-policy.js';

export const SYSTEM_ACTOR_ID = 'seed_user_system';
export const EXPIRY_MS = 48 * 60 * 60 * 1000;
export const DEFAULT_POLICY_EFFECTIVE_AT = new Date('2026-11-29T16:00:00.000Z');

export function getPolicyEffectiveAt(): Date {
  const configured = (process.env.BR06_EFFECTIVE_AT ?? process.env.LIFECYCLE_EFFECTIVE_AT)?.trim();
  if (configured) {
    const parsed = new Date(configured);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return DEFAULT_POLICY_EFFECTIVE_AT;
}

export function isRequestExpiredAt(
  createdAt: Date,
  now: Date = new Date(),
  policyEffectiveAt: Date = getPolicyEffectiveAt()
): boolean {
  if (createdAt.getTime() < policyEffectiveAt.getTime()) return false;
  return now.getTime() - createdAt.getTime() >= EXPIRY_MS;
}

export function isProtectedHistoricalLoan(
  loan: Pick<Loan, 'id' | 'checkedOutAt'>,
  policyEffectiveAt: Date = getPolicyEffectiveAt()
): boolean {
  return loan.id === 'seed_loan_checked_out' || loan.checkedOutAt.getTime() < policyEffectiveAt.getTime();
}

export function computeOverdueMeta(
  loan: Pick<Loan, 'status' | 'dueDate'>,
  now: Date = new Date()
): { isOverdue: boolean; daysOverdue: number } {
  const pastDue = loan.dueDate.getTime() < now.getTime();
  const isOverdue = loan.status === LoanStatus.OVERDUE || (loan.status === LoanStatus.ACTIVE && pastDue);
  if (!isOverdue) return { isOverdue: false, daysOverdue: 0 };
  const diff = Math.max(DAY_MS, now.getTime() - loan.dueDate.getTime());
  return { isOverdue: true, daysOverdue: Math.max(1, Math.ceil(diff / DAY_MS)) };
}

/**
 * Acquires a PostgreSQL transaction-scoped row lock on the borrower's User row.
 * Shared across POST /api/v1/requests and POST /api/v1/custodian/checkouts/walk-in
 * so BR-04 active quota holds across multiple Cloud Run instances and Prisma clients.
 */
export async function lockBorrowerInTransaction(
  tx: Prisma.TransactionClient,
  borrowerId: string
): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${borrowerId} FOR UPDATE`;
}

/**
 * Counts a borrower's open obligations (PENDING requests + ACTIVE/OVERDUE loans)
 * in a single PostgreSQL SQL statement so both sides observe one consistent snapshot.
 */
export async function countBorrowerActiveQuota(
  tx: Prisma.TransactionClient,
  borrowerId: string
): Promise<number> {
  const rows = await tx.$queryRaw<Array<{ total: number }>>`
    SELECT (
      (SELECT COUNT(*)::int FROM "BorrowRequest" WHERE "borrowerId" = ${borrowerId} AND "status"::text = 'PENDING') +
      (SELECT COUNT(*)::int FROM "Loan" WHERE "borrowerId" = ${borrowerId} AND "status"::text IN ('ACTIVE', 'OVERDUE'))
    )::int AS total
  `;
  return Number(rows[0]?.total ?? 0);
}

export async function ensureSystemActor(tx: Prisma.TransactionClient): Promise<string> {
  await tx.user.upsert({
    where: { id: SYSTEM_ACTOR_ID },
    update: {},
    create: {
      id: SYSTEM_ACTOR_ID,
      email: 'system@equipflow.internal',
      passwordHash: '$2b$10$DISABLED_SYSTEM_ACTOR_NON_LOGIN_HASH_00000000000000000',
      fullName: 'System Automation',
      studentOrStaffId: 'SYS-AUTO-000',
      role: Role.CUSTODIAN,
      isActive: false,
    },
  });
  return SYSTEM_ACTOR_ID;
}

export interface AuditWriteInput {
  entityType: 'EquipmentItem' | 'BorrowRequest' | 'Loan';
  entityId: string;
  action:
    | 'ITEM_CREATED'
    | 'ITEM_STATUS_UPDATED'
    | 'REQUEST_SUBMITTED'
    | 'REQUEST_CANCELLED'
    | 'REQUEST_REJECTED'
    | 'REQUEST_EXPIRED'
    | 'CHECKOUT_RECORDED'
    | 'WALKIN_CHECKOUT'
    | 'LOAN_MARKED_OVERDUE'
    | 'LOAN_RETURNED';
  performedById: string;
  details?: Record<string, unknown> | null;
}

export async function writeAuditLog(
  tx: Prisma.TransactionClient,
  input: AuditWriteInput
): Promise<void> {
  if (input.performedById === SYSTEM_ACTOR_ID) {
    await ensureSystemActor(tx);
  }
  await tx.auditLog.create({
    data: {
      entityType: input.entityType,
      entityId: input.entityId,
      action: input.action,
      performedById: input.performedById,
      details: input.details ? JSON.stringify(input.details) : null,
    },
  });
}

/**
 * Atomically expires a pending post-rollout request that has crossed the 48-hour threshold.
 * Locks EquipmentItem before BorrowRequest (canonical order matching checkout/cancel/reject/expire)
 * and rolls back via caller throw if either conditional update returns count !== 1.
 */
export async function commitBoundaryExpiry(
  tx: Prisma.TransactionClient,
  requestRecord: { id: string; itemId: string; item: Pick<EquipmentItem, 'status'> }
): Promise<boolean> {
  const itemUpd = await tx.equipmentItem.updateMany({
    where: { id: requestRecord.itemId, status: ItemStatus.RESERVED },
    data: { status: ItemStatus.AVAILABLE },
  });
  if (itemUpd.count !== 1) {
    return false;
  }
  const reqUpd = await tx.borrowRequest.updateMany({
    where: { id: requestRecord.id, status: RequestStatus.PENDING },
    data: { status: RequestStatus.EXPIRED },
  });
  if (reqUpd.count !== 1) {
    return false;
  }
  await writeAuditLog(tx, {
    entityType: 'BorrowRequest',
    entityId: requestRecord.itemId,
    action: 'REQUEST_EXPIRED',
    performedById: SYSTEM_ACTOR_ID,
    details: {
      requestId: requestRecord.id,
      itemId: requestRecord.itemId,
      fromStatus: 'PENDING',
      toStatus: 'EXPIRED',
      expiredAfterHours: 48,
      actorMode: 'SYSTEM_AUTOMATED',
    },
  });
  return true;
}
