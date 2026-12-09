import { fork } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { ItemCondition, ItemStatus, LoanStatus, PrismaClient, RequestStatus, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { app } from '../../src/app.js';
import { CustodianService } from '../../src/services/custodian.service.js';
import { resolveAndValidateTestDatabaseUrl } from '../../src/config/test-db.js';

const prisma = new PrismaClient();
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

let borrowerAToken = '';
let borrowerBToken = '';
let borrowerQuotaToken = '';
let borrowerOverdueToken = '';
let custodianToken = '';

let borrowerAId = '';
let borrowerBId = '';
let borrowerQuotaId = '';
let borrowerOverdueId = '';
let custodianId = '';

const itemIds: string[] = [];
const requestIds: string[] = [];
const loanIds: string[] = [];
const userIds: string[] = [];

describe('Sprint 2 & Sprint 3 Phase 1 Contracts (Features F-02..F-08)', () => {
  beforeAll(async () => {
    await prisma.$connect();
    const runTag = `${Date.now()}-${Math.random().toString(16).slice(2, 7)}`;
    const passwordHash = await bcrypt.hash('Password123!', 10);

    const createBorrower = async (tag: string, name: string) => {
      const email = `s2-${tag.toLowerCase()}-${runTag}@cpe.kmutt.ac.th`;
      const user = await prisma.user.create({
        data: {
          email,
          passwordHash,
          fullName: name,
          studentOrStaffId: `STU-S2-${tag}-${runTag}`,
          role: Role.BORROWER,
        },
      });
      userIds.push(user.id);
      const login = await request(app).post('/api/v1/auth/login').send({ email, password: 'Password123!' });
      if (login.status !== 200) {
        throw new Error(`Borrower test login failed (${login.status}): ${JSON.stringify(login.body)}`);
      }
      return { id: user.id, token: login.body.data.token as string };
    };

    const [a, b, q, o, custLogin] = await Promise.all([
      createBorrower('A', 'Sprint2 Borrower A'),
      createBorrower('B', 'Sprint2 Borrower B'),
      createBorrower('Q', 'Sprint2 Quota Borrower'),
      createBorrower('OVR', 'Sprint2 Overdue Borrower'),
      request(app).post('/api/v1/auth/login').send({ email: 'custodian@cpe.kmutt.ac.th', password: 'Password123!' }),
    ]);

    borrowerAId = a.id;
    borrowerAToken = a.token;
    borrowerBId = b.id;
    borrowerBToken = b.token;
    borrowerQuotaId = q.id;
    borrowerQuotaToken = q.token;
    borrowerOverdueId = o.id;
    borrowerOverdueToken = o.token;
    custodianToken = custLogin.body.data.token;
    custodianId = custLogin.body.data.user.id;
  });

  afterAll(async () => {
    vi.useRealTimers();
    await prisma.auditLog.deleteMany({
      where: {
        OR: [
          ...(itemIds.length ? [{ entityId: { in: itemIds } }] : []),
          ...(userIds.length ? [{ performedById: { in: userIds } }] : []),
        ],
      },
    });
    if (loanIds.length || itemIds.length || userIds.length) {
      await prisma.loan.deleteMany({
        where: {
          OR: [
            ...(loanIds.length ? [{ id: { in: loanIds } }] : []),
            ...(itemIds.length ? [{ itemId: { in: itemIds } }] : []),
            ...(userIds.length ? [{ borrowerId: { in: userIds } }] : []),
          ],
        },
      });
    }
    if (requestIds.length || itemIds.length || userIds.length) {
      await prisma.borrowRequest.deleteMany({
        where: {
          OR: [
            ...(requestIds.length ? [{ id: { in: requestIds } }] : []),
            ...(itemIds.length ? [{ itemId: { in: itemIds } }] : []),
            ...(userIds.length ? [{ borrowerId: { in: userIds } }] : []),
          ],
        },
      });
    }
    if (itemIds.length) {
      await prisma.equipmentItem.deleteMany({ where: { id: { in: itemIds } } });
    }
    if (userIds.length) {
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await prisma.$disconnect();
  });

  async function createItem(tag: string, category = 'Measurement', status: ItemStatus = ItemStatus.AVAILABLE) {
    const suffix = `${tag}-${Date.now()}-${Math.random().toString(16).slice(2, 7)}`;
    const item = await prisma.equipmentItem.create({
      data: {
        assetTag: `TEST-S2-${suffix}`,
        serialNumber: `SN-S2-${suffix}`,
        name: `Sprint2 Hardware ${tag}`,
        category,
        modelNumber: `MOD-${tag}`,
        description: `Description for ${tag}`,
        condition: ItemCondition.GOOD,
        status,
      },
    });
    itemIds.push(item.id);
    return item;
  }

  async function createPendingReq(
    borrowerId: string,
    tag: string,
    createdAt: Date = new Date(),
    category = 'Measurement'
  ) {
    const item = await createItem(tag, category, ItemStatus.RESERVED);
    const req = await prisma.borrowRequest.create({
      data: {
        borrowerId,
        itemId: item.id,
        status: RequestStatus.PENDING,
        requestNote: `Note ${tag}`,
        createdAt,
      },
    });
    requestIds.push(req.id);
    return { item, request: req };
  }

  it('API-S2-01: custodian creates new equipment asset with loanPolicy and atomic ITEM_CREATED audit', async () => {
    const suffix = `${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
    const payload = {
      assetTag: `CPE-PWR-${suffix}`,
      name: 'Rigol DP832 Bench Supply',
      category: 'Measurement',
      serialNumber: `DP832-${suffix}`,
      modelNumber: 'DP832',
      description: 'Triple-output DC supply',
      condition: 'NEW',
    };

    const res = await request(app)
      .post('/api/v1/custodian/items')
      .set('Authorization', `Bearer ${custodianToken}`)
      .send(payload);

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      assetTag: payload.assetTag,
      name: payload.name,
      category: 'Measurement',
      status: 'AVAILABLE',
      condition: 'NEW',
      loanPolicy: { defaultDays: 3, minDays: 1, maxDays: 5 },
    });
    itemIds.push(res.body.data.id);

    const audit = await prisma.auditLog.findFirst({
      where: { entityId: res.body.data.id, action: 'ITEM_CREATED' },
    });
    expect(audit).not.toBeNull();
    expect(audit!.performedById).toBe(custodianId);
  });

  it('API-S2-02: rejects duplicate assetTag/serialNumber and invalid create payloads with zero mutation', async () => {
    const existing = await createItem('DUP');
    const auditBefore = await prisma.auditLog.count({ where: { entityId: existing.id } });

    const dupTag = await request(app)
      .post('/api/v1/custodian/items')
      .set('Authorization', `Bearer ${custodianToken}`)
      .send({
        assetTag: existing.assetTag,
        name: 'Duplicate Tag',
        category: 'Measurement',
        serialNumber: `UNIQ-SN-${Date.now()}`,
      });
    expect(dupTag.status).toBe(409);
    expect(dupTag.body.error.code).toBe('DUPLICATE_ASSET');

    const badPayload = await request(app)
      .post('/api/v1/custodian/items')
      .set('Authorization', `Bearer ${custodianToken}`)
      .send({ assetTag: '', name: 'Bad', category: 'Measurement', serialNumber: 'SN-BAD', condition: 'BROKEN' });
    expect(badPayload.status).toBe(400);
    expect(badPayload.body.error.code).toBe('INVALID_PAYLOAD');

    const auditAfter = await prisma.auditLog.count({ where: { entityId: existing.id } });
    expect(auditAfter).toBe(auditBefore);
  });

  it('API-S2-03: toggles item status MAINTENANCE/RETIRED/AVAILABLE and blocks requests while unborrowable', async () => {
    const item = await createItem('STAT');

    const toMaint = await request(app)
      .patch(`/api/v1/custodian/items/${item.id}/status`)
      .set('Authorization', `Bearer ${custodianToken}`)
      .send({ status: 'MAINTENANCE', notes: 'Calibration' });
    expect(toMaint.status).toBe(200);
    expect(toMaint.body.data.status).toBe('MAINTENANCE');

    const reqWhileMaint = await request(app)
      .post('/api/v1/requests')
      .set('Authorization', `Bearer ${borrowerAToken}`)
      .send({ itemId: item.id });
    expect(reqWhileMaint.status).toBe(400);
    expect(reqWhileMaint.body.error.code).toBe('ITEM_NOT_AVAILABLE');

    const toRetired = await request(app)
      .patch(`/api/v1/custodian/items/${item.id}/status`)
      .set('Authorization', `Bearer ${custodianToken}`)
      .send({ status: 'RETIRED' });
    expect(toRetired.status).toBe(200);
    expect(toRetired.body.data.status).toBe('RETIRED');

    const audits = await prisma.auditLog.findMany({
      where: { entityId: item.id, action: 'ITEM_STATUS_UPDATED' },
    });
    expect(audits.length).toBe(2);

    // Concurrent overlapping status edits serialize under FOR UPDATE and record exact chained transitions
    const concurrentItem = await createItem('STAT-RACE', 'Measurement', ItemStatus.AVAILABLE);
    const [race1, race2] = await Promise.all([
      request(app)
        .patch(`/api/v1/custodian/items/${concurrentItem.id}/status`)
        .set('Authorization', `Bearer ${custodianToken}`)
        .send({ status: 'MAINTENANCE', notes: 'Concurrent A' }),
      request(app)
        .patch(`/api/v1/custodian/items/${concurrentItem.id}/status`)
        .set('Authorization', `Bearer ${custodianToken}`)
        .send({ status: 'RETIRED', notes: 'Concurrent B' }),
    ]);
    expect([race1.status, race2.status]).toEqual([200, 200]);

    const finalConcurrentItem = await prisma.equipmentItem.findUniqueOrThrow({ where: { id: concurrentItem.id } });
    const raceAudits = await prisma.auditLog.findMany({
      where: { entityId: concurrentItem.id, action: 'ITEM_STATUS_UPDATED' },
      orderBy: [{ timestamp: 'asc' }, { id: 'asc' }],
    });
    expect(raceAudits).toHaveLength(2);
    const parsedTransitions = raceAudits.map((row) => JSON.parse(row.details || '{}'));
    const validChains = [
      [{ fromStatus: 'AVAILABLE', toStatus: 'MAINTENANCE' }, { fromStatus: 'MAINTENANCE', toStatus: 'RETIRED' }],
      [{ fromStatus: 'AVAILABLE', toStatus: 'RETIRED' }, { fromStatus: 'RETIRED', toStatus: 'MAINTENANCE' }],
    ];
    const matchedChain = validChains.find(
      (chain) =>
        parsedTransitions[0].fromStatus === chain[0].fromStatus &&
        parsedTransitions[0].toStatus === chain[0].toStatus &&
        parsedTransitions[1].fromStatus === chain[1].fromStatus &&
        parsedTransitions[1].toStatus === chain[1].toStatus
    );
    expect(matchedChain).toBeDefined();
    expect(parsedTransitions[1].toStatus).toBe(finalConcurrentItem.status);
  });

  it('API-S2-04: rejects status edits on RESERVED/CHECKED_OUT items or invalid status enums', async () => {
    const reserved = await createItem('RESV-STAT', 'FPGA', ItemStatus.RESERVED);

    const conflictRes = await request(app)
      .patch(`/api/v1/custodian/items/${reserved.id}/status`)
      .set('Authorization', `Bearer ${custodianToken}`)
      .send({ status: 'MAINTENANCE' });
    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.error.code).toBe('ITEM_STATUS_CONFLICT');

    const badEnumRes = await request(app)
      .patch(`/api/v1/custodian/items/${reserved.id}/status`)
      .set('Authorization', `Bearer ${custodianToken}`)
      .send({ status: 'CHECKED_OUT' });
    expect(badEnumRes.status).toBe(400);
    expect(badEnumRes.body.error.code).toBe('INVALID_STATUS');

    expect(await prisma.auditLog.count({ where: { entityId: reserved.id } })).toBe(0);
  });

  it('API-S2-05: borrower cancels own eligible PENDING request and restores AVAILABLE status', async () => {
    const item = await createItem('CANCEL');
    const createRes = await request(app)
      .post('/api/v1/requests')
      .set('Authorization', `Bearer ${borrowerAToken}`)
      .send({ itemId: item.id, requestNote: 'Need brief test' });
    expect(createRes.status).toBe(201);
    const reqId = createRes.body.data.id as string;
    requestIds.push(reqId);

    const cancelRes = await request(app)
      .post(`/api/v1/requests/${reqId}/cancel`)
      .set('Authorization', `Bearer ${borrowerAToken}`);

    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.status).toBe('CANCELLED');

    const savedItem = await prisma.equipmentItem.findUnique({ where: { id: item.id } });
    expect(savedItem?.status).toBe(ItemStatus.AVAILABLE);

    const cancelAudit = await prisma.auditLog.findFirst({
      where: { entityId: item.id, action: 'REQUEST_CANCELLED' },
    });
    expect(cancelAudit).not.toBeNull();
    expect(cancelAudit!.performedById).toBe(borrowerAId);
  });

  it('API-S2-06: blocks cancelling another borrower request (403) and already cancelled request (409)', async () => {
    const { item, request: pendingReq } = await createPendingReq(borrowerAId, 'OWN-CANCEL');

    const crossUser = await request(app)
      .post(`/api/v1/requests/${pendingReq.id}/cancel`)
      .set('Authorization', `Bearer ${borrowerBToken}`);
    expect(crossUser.status).toBe(403);
    expect(crossUser.body.error.code).toBe('FORBIDDEN_OWNERSHIP');

    const ownCancel = await request(app)
      .post(`/api/v1/requests/${pendingReq.id}/cancel`)
      .set('Authorization', `Bearer ${borrowerAToken}`);
    expect(ownCancel.status).toBe(200);

    const doubleCancel = await request(app)
      .post(`/api/v1/requests/${pendingReq.id}/cancel`)
      .set('Authorization', `Bearer ${borrowerAToken}`);
    expect(doubleCancel.status).toBe(409);
    expect(doubleCancel.body.error.code).toBe('REQUEST_NOT_CANCELLABLE');

    const savedItem = await prisma.equipmentItem.findUnique({ where: { id: item.id } });
    expect(savedItem?.status).toBe(ItemStatus.AVAILABLE);
  });

  it('API-S2-07 & API-S2-08: custodian rejects PENDING request with required reason and restores item', async () => {
    const { item, request: pendingReq } = await createPendingReq(borrowerAId, 'REJECT');

    const blankReason = await request(app)
      .post(`/api/v1/custodian/requests/${pendingReq.id}/reject`)
      .set('Authorization', `Bearer ${custodianToken}`)
      .send({ rejectionReason: '   ' });
    expect(blankReason.status).toBe(400);
    expect(blankReason.body.error.code).toBe('INVALID_REJECTION_REASON');

    const rejectRes = await request(app)
      .post(`/api/v1/custodian/requests/${pendingReq.id}/reject`)
      .set('Authorization', `Bearer ${custodianToken}`)
      .send({ rejectionReason: 'Reserved for senior capstone defense' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.status).toBe('REJECTED');
    expect(rejectRes.body.data.rejectionReason).toBe('Reserved for senior capstone defense');

    const savedItem = await prisma.equipmentItem.findUnique({ where: { id: item.id } });
    expect(savedItem?.status).toBe(ItemStatus.AVAILABLE);

    const secondReject = await request(app)
      .post(`/api/v1/custodian/requests/${pendingReq.id}/reject`)
      .set('Authorization', `Bearer ${custodianToken}`)
      .send({ rejectionReason: 'Duplicate' });
    expect(secondReject.status).toBe(409);
    expect(secondReject.body.error.code).toBe('REQUEST_NOT_PENDING');
  });

  it('API-S2-09: lists active borrowers and executes walk-in checkout respecting BR-05 policy', async () => {
    const borrowersRes = await request(app)
      .get('/api/v1/custodian/borrowers')
      .set('Authorization', `Bearer ${custodianToken}`);
    expect(borrowersRes.status).toBe(200);
    expect(borrowersRes.body.data).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: borrowerAId })])
    );
    expect(borrowersRes.body.data.some((u: any) => u.id === 'seed_user_system')).toBe(false);

    const item = await createItem('WALKIN', 'FPGA');
    const walkInRes = await request(app)
      .post('/api/v1/custodian/checkouts/walk-in')
      .set('Authorization', `Bearer ${custodianToken}`)
      .send({
        borrowerId: borrowerAId,
        itemId: item.id,
        loanDurationDays: 7,
        checkoutNotes: 'Walk-in bench handoff',
      });

    expect(walkInRes.status).toBe(201);
    loanIds.push(walkInRes.body.data.id);
    expect(walkInRes.body.data).toMatchObject({
      requestId: null,
      itemId: item.id,
      borrowerId: borrowerAId,
      custodianId,
      status: 'ACTIVE',
      loanDurationDays: 7,
    });
    expect(new Date(walkInRes.body.data.dueDate).getTime() - new Date(walkInRes.body.data.checkedOutAt).getTime()).toBe(
      7 * DAY_MS
    );

    const savedItem = await prisma.equipmentItem.findUnique({ where: { id: item.id } });
    expect(savedItem?.status).toBe(ItemStatus.CHECKED_OUT);
  });

  it('API-S2-10: rejected walk-in checkout produces strictly zero DB or audit mutations', async () => {
    const unavailable = await createItem('WALKIN-UNAVAIL', 'Measurement', ItemStatus.MAINTENANCE);
    const overMaxItem = await createItem('WALKIN-MAX', 'Measurement', ItemStatus.AVAILABLE);

    const badDuration = await request(app)
      .post('/api/v1/custodian/checkouts/walk-in')
      .set('Authorization', `Bearer ${custodianToken}`)
      .send({ borrowerId: borrowerAId, itemId: overMaxItem.id, loanDurationDays: 6 });
    expect(badDuration.status).toBe(400);
    expect(badDuration.body.error.code).toBe('INVALID_LOAN_DURATION');

    const badAvail = await request(app)
      .post('/api/v1/custodian/checkouts/walk-in')
      .set('Authorization', `Bearer ${custodianToken}`)
      .send({ borrowerId: borrowerAId, itemId: unavailable.id });
    expect(badAvail.status).toBe(400);
    expect(badAvail.body.error.code).toBe('ITEM_NOT_AVAILABLE');

    const [maxLoans, unavailLoans, maxAudits, unavailAudits] = await Promise.all([
      prisma.loan.count({ where: { itemId: overMaxItem.id } }),
      prisma.loan.count({ where: { itemId: unavailable.id } }),
      prisma.auditLog.count({ where: { entityId: overMaxItem.id } }),
      prisma.auditLog.count({ where: { entityId: unavailable.id } }),
    ]);
    expect(maxLoans + unavailLoans + maxAudits + unavailAudits).toBe(0);
  });

  it('API-S2-10B: serializes quota across independent DB clients via SELECT FOR UPDATE and across HTTP request/walk-in', async () => {
    // Part A: Separate PrismaClient holding PostgreSQL SELECT ... FOR UPDATE lock proves cross-process serialization (no in-memory queue)
    const passwordHash = await bcrypt.hash('Password123!', 10);
    const lockTag = `${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
    const lockEmail = `s2-lock-${lockTag}@cpe.kmutt.ac.th`;
    const lockBorrower = await prisma.user.create({
      data: { email: lockEmail, passwordHash, fullName: 'Lock Race Borrower', studentOrStaffId: `STU-LCK-${lockTag}`, role: Role.BORROWER },
    });
    userIds.push(lockBorrower.id);
    const lockLogin = await request(app).post('/api/v1/auth/login').send({ email: lockEmail, password: 'Password123!' });
    const lockToken = lockLogin.body.data.token as string;

    await createPendingReq(lockBorrower.id, 'LCK-P1');
    await createPendingReq(lockBorrower.id, 'LCK-P2');
    const lockItemExt = await createItem('LCK-EXT');
    const lockItemReq = await createItem('LCK-REQ');
    const lockItemWalk = await createItem('LCK-WALK');

    const extPrisma = new PrismaClient();
    await extPrisma.$connect();
    try {
      const extPromise = extPrisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${lockBorrower.id} FOR UPDATE`;
        await new Promise((r) => setTimeout(r, 150));
        await tx.equipmentItem.update({ where: { id: lockItemExt.id }, data: { status: ItemStatus.CHECKED_OUT } });
        const extLoan = await tx.loan.create({
          data: {
            itemId: lockItemExt.id,
            borrowerId: lockBorrower.id,
            custodianId,
            status: LoanStatus.ACTIVE,
            dueDate: new Date(Date.now() + 3 * DAY_MS),
          },
        });
        loanIds.push(extLoan.id);
        return extLoan;
      });

      await new Promise((r) => setTimeout(r, 30));
      const [extReqRes, extWalkRes] = await Promise.all([
        request(app).post('/api/v1/requests').set('Authorization', `Bearer ${lockToken}`).send({ itemId: lockItemReq.id }),
        request(app)
          .post('/api/v1/custodian/checkouts/walk-in')
          .set('Authorization', `Bearer ${custodianToken}`)
          .send({ borrowerId: lockBorrower.id, itemId: lockItemWalk.id }),
      ]);
      await extPromise;

      expect(extReqRes.status).toBe(400);
      expect(extReqRes.body.error.code).toBe('EXCEEDS_ACTIVE_QUOTA');
      expect(extWalkRes.status).toBe(400);
      expect(extWalkRes.body.error.code).toBe('EXCEEDS_ACTIVE_QUOTA');
    } finally {
      await extPrisma.$disconnect();
    }

    // Part B: Simultaneous HTTP request + walk-in at quota 2 for different items
    const { item: p1 } = await createPendingReq(borrowerQuotaId, 'Q1');
    const { item: p2 } = await createPendingReq(borrowerQuotaId, 'Q2');
    expect(p1.id).toBeDefined();
    expect(p2.id).toBeDefined();

    const itemA = await createItem('CONC-A');
    const itemB = await createItem('CONC-B');

    const [reqRes, walkInRes] = await Promise.all([
      request(app).post('/api/v1/requests').set('Authorization', `Bearer ${borrowerQuotaToken}`).send({ itemId: itemA.id }),
      request(app)
        .post('/api/v1/custodian/checkouts/walk-in')
        .set('Authorization', `Bearer ${custodianToken}`)
        .send({ borrowerId: borrowerQuotaId, itemId: itemB.id }),
    ]);

    const statuses = [reqRes.status, walkInRes.status].sort();
    expect(statuses).toEqual([201, 400]);

    const failed = reqRes.status === 400 ? reqRes : walkInRes;
    expect(failed.body.error.code).toBe('EXCEEDS_ACTIVE_QUOTA');

    if (reqRes.status === 201) requestIds.push(reqRes.body.data.id);
    if (walkInRes.status === 201) loanIds.push(walkInRes.body.data.id);

    const [pendingCount, openLoanCount] = await Promise.all([
      prisma.borrowRequest.count({ where: { borrowerId: borrowerQuotaId, status: RequestStatus.PENDING } }),
      prisma.loan.count({ where: { borrowerId: borrowerQuotaId, status: { in: [LoanStatus.ACTIVE, LoanStatus.OVERDUE] } } }),
    ]);
    expect(pendingCount + openLoanCount).toBe(3);
  });

  it('API-S2-10C: normal checkout conversion overlapping new admission counts quota consistently from one snapshot', async () => {
    const hash = await bcrypt.hash('Password123!', 10);
    const convTag = `${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
    const convEmail = `s2-conv-${convTag}@cpe.kmutt.ac.th`;
    const convBorrower = await prisma.user.create({
      data: { email: convEmail, passwordHash: hash, fullName: 'Conv Snapshot Borrower', studentOrStaffId: `STU-CNV-${convTag}`, role: Role.BORROWER },
    });
    userIds.push(convBorrower.id);
    const convLogin = await request(app).post('/api/v1/auth/login').send({ email: convEmail, password: 'Password123!' });
    const convToken = convLogin.body.data.token as string;

    const { request: convPending1 } = await createPendingReq(convBorrower.id, 'CNV-1');
    await createPendingReq(convBorrower.id, 'CNV-2');
    const convItem3 = await createItem('CNV-3');

    const [chkRes, admRes] = await Promise.all([
      request(app)
        .post('/api/v1/custodian/checkouts')
        .set('Authorization', `Bearer ${custodianToken}`)
        .send({ requestId: convPending1.id }),
      request(app)
        .post('/api/v1/requests')
        .set('Authorization', `Bearer ${convToken}`)
        .send({ itemId: convItem3.id }),
    ]);

    expect(chkRes.status).toBe(201);
    expect(admRes.status).toBe(201);
    loanIds.push(chkRes.body.data.id);
    requestIds.push(admRes.body.data.id);
  });

  it('API-S2-11..13: processes GOOD and DAMAGED returns and enforces BR-07 duplicate return rejection', async () => {
    const goodItem = await createItem('RET-GOOD', 'Measurement', ItemStatus.CHECKED_OUT);
    const goodLoan = await prisma.loan.create({
      data: {
        itemId: goodItem.id,
        borrowerId: borrowerBId,
        custodianId,
        status: LoanStatus.ACTIVE,
        checkedOutAt: new Date(Date.now() - 2 * DAY_MS),
        dueDate: new Date(Date.now() + DAY_MS),
      },
    });
    loanIds.push(goodLoan.id);

    const retGood = await request(app)
      .post('/api/v1/custodian/returns')
      .set('Authorization', `Bearer ${custodianToken}`)
      .send({ loanId: goodLoan.id, returnCondition: 'GOOD', returnNotes: 'All probes present' });
    expect(retGood.status).toBe(200);
    expect(retGood.body.data.status).toBe('RETURNED');
    expect(retGood.body.data.item.status).toBe('AVAILABLE');

    const dupReturn = await request(app)
      .post('/api/v1/custodian/returns')
      .set('Authorization', `Bearer ${custodianToken}`)
      .send({ loanId: goodLoan.id, returnCondition: 'GOOD' });
    expect(dupReturn.status).toBe(409);
    expect(dupReturn.body.error.code).toBe('LOAN_ALREADY_RETURNED');

    const badCond = await request(app)
      .post('/api/v1/custodian/returns')
      .set('Authorization', `Bearer ${custodianToken}`)
      .send({ loanId: goodLoan.id, returnCondition: 'BROKEN' });
    expect(badCond.status).toBe(400);
    expect(badCond.body.error.code).toBe('INVALID_RETURN_CONDITION');

    const damagedItem = await createItem('RET-DMG', 'FPGA', ItemStatus.CHECKED_OUT);
    const damagedLoan = await prisma.loan.create({
      data: {
        itemId: damagedItem.id,
        borrowerId: borrowerBId,
        custodianId,
        status: LoanStatus.OVERDUE,
        checkedOutAt: new Date(Date.now() - 10 * DAY_MS),
        dueDate: new Date(Date.now() - 2 * DAY_MS),
      },
    });
    loanIds.push(damagedLoan.id);

    const retDmg = await request(app)
      .post('/api/v1/custodian/returns')
      .set('Authorization', `Bearer ${custodianToken}`)
      .send({ loanId: damagedLoan.id, returnCondition: 'DAMAGED', returnNotes: 'Bent pin header' });
    expect(retDmg.status).toBe(200);
    expect(retDmg.body.data.status).toBe('RETURNED');
    expect(retDmg.body.data.item.status).toBe('MAINTENANCE');
    expect(retDmg.body.data.item.condition).toBe('DAMAGED');
  });

  it('API-S2-14: preserves seed_loan_checked_out, syncs eligible OVERDUE once without duplicate audit, and counts OVERDUE in BR-04 quota', async () => {
    const overdueItem = await createItem('OVR-1', 'Measurement', ItemStatus.CHECKED_OUT);
    const pastLoan = await prisma.loan.create({
      data: {
        itemId: overdueItem.id,
        borrowerId: borrowerOverdueId,
        custodianId,
        status: LoanStatus.ACTIVE,
        checkedOutAt: new Date('2026-11-29T16:00:00.000Z'),
        dueDate: new Date(Date.now() - 60_000),
      },
    });
    loanIds.push(pastLoan.id);

    // Read endpoints remain strictly read-only
    const myRes = await request(app).get('/api/v1/requests/my').set('Authorization', `Bearer ${borrowerOverdueToken}`);
    expect(myRes.status).toBe(200);
    const foundLoan = myRes.body.data.loans.find((l: any) => l.id === pastLoan.id);
    expect(foundLoan).toMatchObject({ isOverdue: true });
    expect(foundLoan.daysOverdue).toBeGreaterThanOrEqual(1);
    expect((await prisma.loan.findUnique({ where: { id: pastLoan.id } }))?.status).toBe(LoanStatus.ACTIVE);

    // Explicit sync transitions eligible post-rollout loan ONCE while preserving seed_loan_checked_out
    const syncRes = await request(app)
      .post('/api/v1/custodian/loans/sync-overdue')
      .set('Authorization', `Bearer ${custodianToken}`)
      .send({});
    expect(syncRes.status).toBe(200);
    expect(syncRes.body.data.updatedLoanIds).toContain(pastLoan.id);
    expect(syncRes.body.data.updatedLoanIds).not.toContain('seed_loan_checked_out');
    expect(syncRes.body.data.skippedProtectedCount).toBeGreaterThanOrEqual(1);
    expect((await prisma.loan.findUnique({ where: { id: pastLoan.id } }))?.status).toBe(LoanStatus.OVERDUE);
    expect((await prisma.loan.findUnique({ where: { id: 'seed_loan_checked_out' } }))?.status).toBe(LoanStatus.ACTIVE);

    // Repeat sync produces zero updates and zero duplicate audit logs
    const repeatSync = await request(app)
      .post('/api/v1/custodian/loans/sync-overdue')
      .set('Authorization', `Bearer ${custodianToken}`)
      .send({});
    expect(repeatSync.status).toBe(200);
    expect(repeatSync.body.data.updatedLoanIds).not.toContain(pastLoan.id);
    expect(await prisma.auditLog.count({ where: { entityId: overdueItem.id, action: 'LOAN_MARKED_OVERDUE' } })).toBe(1);

    // Overdue loan + 2 pending requests = quota 3 blocks both request and walk-in
    await createPendingReq(borrowerOverdueId, 'OVR-P1');
    await createPendingReq(borrowerOverdueId, 'OVR-P2');
    const extraItem = await createItem('OVR-EXTRA');

    const reqBlocked = await request(app)
      .post('/api/v1/requests')
      .set('Authorization', `Bearer ${borrowerOverdueToken}`)
      .send({ itemId: extraItem.id });
    expect(reqBlocked.status).toBe(400);
    expect(reqBlocked.body.error.code).toBe('EXCEEDS_ACTIVE_QUOTA');

    const walkInBlocked = await request(app)
      .post('/api/v1/custodian/checkouts/walk-in')
      .set('Authorization', `Bearer ${custodianToken}`)
      .send({ borrowerId: borrowerOverdueId, itemId: extraItem.id });
    expect(walkInBlocked.status).toBe(400);
    expect(walkInBlocked.body.error.code).toBe('EXCEEDS_ACTIVE_QUOTA');
  });

  it('API-S2-15: enforces fixed-clock 48h boundaries, rollout fixture protection, read-only catalog, and atomic races', async () => {
    const fixedNow = new Date('2026-12-05T12:00:00.000Z');
    const exactCutoff = new Date(fixedNow.getTime() - 48 * HOUR_MS); // 2026-12-03T12:00:00.000Z

    const under48 = await createPendingReq(borrowerBId, 'EXP-UNDER', new Date(exactCutoff.getTime() + 1000));
    const exact48 = await createPendingReq(borrowerBId, 'EXP-EXACT', exactCutoff);
    const over48 = await createPendingReq(borrowerBId, 'EXP-OVER', new Date(exactCutoff.getTime() - HOUR_MS));
    const protectedOld = await createPendingReq(borrowerBId, 'EXP-PROT', new Date('2026-11-20T00:00:00.000Z'));
    const boundaryCancel = await createPendingReq(borrowerAId, 'EXP-BND-CANCEL', exactCutoff);
    const boundaryReject = await createPendingReq(borrowerAId, 'EXP-BND-REJECT', exactCutoff);
    const boundaryCheckout = await createPendingReq(borrowerAId, 'EXP-BND-CHK', exactCutoff);

    vi.useFakeTimers({ toFake: ['Date'], now: fixedNow });
    try {
      const passwordHash = await bcrypt.hash('Password123!', 10);
      const fakeSuffix = Date.now();
      const fakeBorrowerEmail = `s2-fixed-${fakeSuffix}@cpe.kmutt.ac.th`;
      const fakeCustEmail = `s2-fixed-cust-${fakeSuffix}@cpe.kmutt.ac.th`;
      const [fakeBUser, fakeCustUser] = await Promise.all([
        prisma.user.create({
          data: { email: fakeBorrowerEmail, passwordHash, fullName: 'Fixed Clock Borrower', studentOrStaffId: `STU-FC-${fakeSuffix}`, role: Role.BORROWER },
        }),
        prisma.user.create({
          data: { email: fakeCustEmail, passwordHash, fullName: 'Fixed Clock Custodian', studentOrStaffId: `STF-FC-${fakeSuffix}`, role: Role.CUSTODIAN },
        }),
      ]);
      userIds.push(fakeBUser.id, fakeCustUser.id);
      const [fakeBLogin, fakeCustLogin] = await Promise.all([
        request(app).post('/api/v1/auth/login').send({ email: fakeBorrowerEmail, password: 'Password123!' }),
        request(app).post('/api/v1/auth/login').send({ email: fakeCustEmail, password: 'Password123!' }),
      ]);
      const fcBorrowerToken = fakeBLogin.body.data.token as string;
      const fcCustToken = fakeCustLogin.body.data.token as string;
      // Transfer boundaryCancel ownership to fakeBUser so JWT and borrower ownership both match
      await prisma.borrowRequest.update({
        where: { id: boundaryCancel.request.id },
        data: { borrowerId: fakeBUser.id },
      });

      // Ordinary catalog read must be strictly read-only
      const catRead = await request(app).get('/api/v1/items').set('Authorization', `Bearer ${fcBorrowerToken}`);
      expect(catRead.status).toBe(200);
      expect((await prisma.borrowRequest.findUnique({ where: { id: over48.request.id } }))?.status).toBe(RequestStatus.PENDING);

      // Cancel / Reject / Normal Checkout at exact 48h00m00s commit atomic expiry under seed_user_system
      const cRes = await request(app).post(`/api/v1/requests/${boundaryCancel.request.id}/cancel`).set('Authorization', `Bearer ${fcBorrowerToken}`);
      expect(cRes.status).toBe(409);
      expect(cRes.body.error.code).toBe('REQUEST_EXPIRED');

      const rRes = await request(app)
        .post(`/api/v1/custodian/requests/${boundaryReject.request.id}/reject`)
        .set('Authorization', `Bearer ${fcCustToken}`)
        .send({ rejectionReason: 'Too late' });
      expect(rRes.status).toBe(409);
      expect(rRes.body.error.code).toBe('REQUEST_EXPIRED');

      const chRes = await request(app)
        .post('/api/v1/custodian/checkouts')
        .set('Authorization', `Bearer ${fcCustToken}`)
        .send({ requestId: boundaryCheckout.request.id });
      expect(chRes.status).toBe(409);
      expect(chRes.body.error.code).toBe('REQUEST_EXPIRED');

      const sysAudits = await prisma.auditLog.findMany({
        where: { entityId: boundaryCancel.item.id },
      });
      expect(sysAudits).toHaveLength(1);
      expect(sysAudits[0].action).toBe('REQUEST_EXPIRED');
      expect(sysAudits[0].performedById).toBe('seed_user_system');
      expect(sysAudits[0].performedById).not.toBe(fakeBUser.id);

      // Explicit sweep expires exact48 & over48 while leaving under48 and pre-rollout protected fixture PENDING
      const sweepRes = await request(app)
        .post('/api/v1/custodian/requests/expire-stale')
        .set('Authorization', `Bearer ${fcCustToken}`)
        .send({});
      expect(sweepRes.status).toBe(200);
      expect(sweepRes.body.data.expiredRequestIds).toEqual(expect.arrayContaining([exact48.request.id, over48.request.id]));
      expect(sweepRes.body.data.expiredRequestIds).not.toContain(under48.request.id);
      expect(sweepRes.body.data.expiredRequestIds).not.toContain(protectedOld.request.id);
      expect(sweepRes.body.data.skippedProtectedCount).toBeGreaterThanOrEqual(1);

      expect((await prisma.borrowRequest.findUnique({ where: { id: under48.request.id } }))?.status).toBe(RequestStatus.PENDING);
      expect((await prisma.borrowRequest.findUnique({ where: { id: protectedOld.request.id } }))?.status).toBe(RequestStatus.PENDING);
      expect((await prisma.equipmentItem.findUnique({ where: { id: over48.item.id } }))?.status).toBe(ItemStatus.AVAILABLE);

      // Partial-update rollback fixture: 48h+ PENDING request pointing to a CHECKED_OUT item must roll back cleanly
      const mismatchItem = await createItem('EXP-MISMATCH', 'Measurement', ItemStatus.CHECKED_OUT);
      const mismatchReq = await prisma.borrowRequest.create({
        data: { borrowerId: fakeBUser.id, itemId: mismatchItem.id, status: RequestStatus.PENDING, createdAt: exactCutoff },
      });
      requestIds.push(mismatchReq.id);

      // Concurrent race between sweep and cancel + checkout on separate 48h+ requests
      const raceCancel = await createPendingReq(fakeBUser.id, 'EXP-RACE-CAN', exactCutoff);
      const raceCheckout = await createPendingReq(fakeBUser.id, 'EXP-RACE-CHK', exactCutoff);

      const [concSweep, concCancel, concChk] = await Promise.all([
        request(app).post('/api/v1/custodian/requests/expire-stale').set('Authorization', `Bearer ${fcCustToken}`).send({}),
        request(app).post(`/api/v1/requests/${raceCancel.request.id}/cancel`).set('Authorization', `Bearer ${fcBorrowerToken}`),
        request(app).post('/api/v1/custodian/checkouts').set('Authorization', `Bearer ${fcCustToken}`).send({ requestId: raceCheckout.request.id }),
      ]);

      expect(concSweep.status).toBe(200);
      expect(concCancel.status).toBe(409);
      expect(concChk.status).toBe(409);

      // Losing/winning race leaves both pairs atomically consistent with strictly 1 REQUEST_EXPIRED audit each
      expect((await prisma.borrowRequest.findUnique({ where: { id: raceCancel.request.id } }))?.status).toBe(RequestStatus.EXPIRED);
      expect((await prisma.equipmentItem.findUnique({ where: { id: raceCancel.item.id } }))?.status).toBe(ItemStatus.AVAILABLE);
      expect((await prisma.borrowRequest.findUnique({ where: { id: raceCheckout.request.id } }))?.status).toBe(RequestStatus.EXPIRED);
      expect((await prisma.equipmentItem.findUnique({ where: { id: raceCheckout.item.id } }))?.status).toBe(ItemStatus.AVAILABLE);
      expect(await prisma.auditLog.count({ where: { entityId: raceCancel.item.id, action: 'REQUEST_EXPIRED' } })).toBe(1);
      expect(await prisma.auditLog.count({ where: { entityId: raceCheckout.item.id, action: 'REQUEST_EXPIRED' } })).toBe(1);

      // Verify mismatch rollback left request PENDING, item CHECKED_OUT, and wrote 0 audit rows
      expect((await prisma.borrowRequest.findUnique({ where: { id: mismatchReq.id } }))?.status).toBe(RequestStatus.PENDING);
      expect((await prisma.equipmentItem.findUnique({ where: { id: mismatchItem.id } }))?.status).toBe(ItemStatus.CHECKED_OUT);
      expect(await prisma.auditLog.count({ where: { entityId: mismatchItem.id, action: 'REQUEST_EXPIRED' } })).toBe(0);

      // Deterministic 2nd-write rollback: observe item RESERVED -> AVAILABLE (count=1) inside sweep tx,
      // commit competing CANCELLED via independent PrismaClient before reqUpd, forcing reqUpd count=0 -> rollback
      const rbPair = await createPendingReq(fakeBUser.id, 'EXP-RB2', exactCutoff);
      const extRbPrisma = new PrismaClient();
      await extRbPrisma.$connect();
      try {
        let syncHookCalled = false;
        let observedFirstWriteCount = 0;

        const rbResult = await CustodianService.expireStaleRequests(fakeCustUser.id, {
          onItemUpdatedBeforeRequestUpdate: async ({ requestId, updatedItemCount }) => {
            if (requestId !== rbPair.request.id) return;
            syncHookCalled = true;
            observedFirstWriteCount = updatedItemCount;
            await extRbPrisma.borrowRequest.update({
              where: { id: rbPair.request.id },
              data: { status: RequestStatus.CANCELLED },
            });
          },
        });

        expect(syncHookCalled).toBe(true);
        expect(observedFirstWriteCount).toBe(1);
        expect(rbResult.expiredRequestIds).not.toContain(rbPair.request.id);
        expect((await prisma.equipmentItem.findUnique({ where: { id: rbPair.item.id } }))?.status).toBe(ItemStatus.RESERVED);
        expect((await prisma.borrowRequest.findUnique({ where: { id: rbPair.request.id } }))?.status).toBe(RequestStatus.CANCELLED);
        expect(await prisma.auditLog.count({ where: { entityId: rbPair.item.id, action: 'REQUEST_EXPIRED' } })).toBe(0);
      } finally {
        await extRbPrisma.$disconnect();
      }

      // Repeat sweep writes 0 duplicate REQUEST_EXPIRED audit rows
      const repeatSweep = await request(app)
        .post('/api/v1/custodian/requests/expire-stale')
        .set('Authorization', `Bearer ${fcCustToken}`)
        .send({});
      expect(repeatSweep.status).toBe(200);
      expect(repeatSweep.body.data.expiredCount).toBe(0);
      expect(await prisma.auditLog.count({ where: { entityId: over48.item.id, action: 'REQUEST_EXPIRED' } })).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('API-S2-16: filters catalog by search, category, status while preserving unfiltered contract and meta.categories', async () => {
    const unfiltered = await request(app).get('/api/v1/items').set('Authorization', `Bearer ${borrowerAToken}`);
    expect(unfiltered.status).toBe(200);
    expect(Array.isArray(unfiltered.body.data)).toBe(true);
    expect(Array.isArray(unfiltered.body.meta.categories)).toBe(true);
    expect(unfiltered.body.meta.categories).toEqual(expect.arrayContaining(['Measurement', 'FPGA']));

    const filtered = await request(app)
      .get('/api/v1/items?search=ds1054z&category=Measurement&status=AVAILABLE')
      .set('Authorization', `Bearer ${borrowerAToken}`);
    expect(filtered.status).toBe(200);
    expect(filtered.body.data.length).toBeGreaterThanOrEqual(1);
    expect(filtered.body.data.every((i: any) => i.category === 'Measurement' && i.status === 'AVAILABLE')).toBe(true);
    expect(filtered.body.meta.categories).toContain('FPGA');

    const badStatus = await request(app)
      .get('/api/v1/items?status=INVALID_STATUS')
      .set('Authorization', `Bearer ${borrowerAToken}`);
    expect(badStatus.status).toBe(400);
    expect(badStatus.body.error.code).toBe('INVALID_STATUS_FILTER');
  });

  it('API-S2-17: enforces 401 and 403 across all Sprint 2 & Sprint 3 endpoints', async () => {
    const probes = [
      { method: 'post', path: '/api/v1/custodian/items', wrongToken: borrowerAToken, body: {} },
      { method: 'patch', path: '/api/v1/custodian/items/fake-id/status', wrongToken: borrowerAToken, body: { status: 'MAINTENANCE' } },
      { method: 'post', path: '/api/v1/requests/fake-id/cancel', wrongToken: custodianToken, body: {} },
      { method: 'get', path: '/api/v1/custodian/borrowers', wrongToken: borrowerAToken },
      { method: 'post', path: '/api/v1/custodian/requests/fake-id/reject', wrongToken: borrowerAToken, body: { rejectionReason: 'No' } },
      { method: 'post', path: '/api/v1/custodian/checkouts/walk-in', wrongToken: borrowerAToken, body: {} },
      { method: 'post', path: '/api/v1/custodian/returns', wrongToken: borrowerAToken, body: {} },
      { method: 'post', path: '/api/v1/custodian/requests/expire-stale', wrongToken: borrowerAToken, body: {} },
      { method: 'post', path: '/api/v1/custodian/loans/sync-overdue', wrongToken: borrowerAToken, body: {} },
      { method: 'get', path: '/api/v1/custodian/logs', wrongToken: borrowerAToken },
    ] as const;

    for (const p of probes) {
      const unauth = await (request(app) as any)[p.method](p.path).send(p.body ?? {});
      expect(unauth.status).toBe(401);
      expect(unauth.body.error.code).toBe('UNAUTHENTICATED');

      const forbidden = await (request(app) as any)[p.method](p.path)
        .set('Authorization', `Bearer ${p.wrongToken}`)
        .send(p.body ?? {});
      expect(forbidden.status).toBe(403);
      expect(forbidden.body.error.code).toBe('FORBIDDEN_ROLE');
    }
  });

  it('PERF-S2-01/02: filtered catalog and normal checkout meet p95 < 200 ms with 55 seeded items', async () => {
    const perfPrefix = `PERF-S2-${Date.now()}`;
    const createdRows = Array.from({ length: 55 }, (_, i) => ({
      id: `${perfPrefix}-id-${i}`,
      assetTag: `${perfPrefix}-${String(i).padStart(3, '0')}`,
      serialNumber: `SN-${perfPrefix}-${i}`,
      name: `Benchmark Scope ${i}`,
      category: i % 2 === 0 ? 'Measurement' : 'FPGA',
      status: ItemStatus.AVAILABLE,
      condition: ItemCondition.GOOD,
    }));
    await prisma.equipmentItem.createMany({ data: createdRows });
    createdRows.forEach((r) => itemIds.push(r.id));

    const samples: number[] = [];
    for (let i = 0; i < 20; i++) {
      const start = performance.now();
      const res = await request(app)
        .get(`/api/v1/items?search=${perfPrefix}&status=AVAILABLE`)
        .set('Authorization', `Bearer ${borrowerAToken}`);
      samples.push(performance.now() - start);
      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(55);
    }

    const checkoutSamples: number[] = [];
    const borrower = await prisma.user.create({
      data: {
        email: `${perfPrefix.toLowerCase()}@cpe.kmutt.ac.th`,
        passwordHash: await bcrypt.hash('Password123!', 10),
        fullName: 'Checkout Benchmark Borrower',
        studentOrStaffId: perfPrefix,
        role: Role.BORROWER,
      },
    });
    userIds.push(borrower.id);

    for (const { id: itemId } of createdRows.slice(0, 20)) {
      await prisma.equipmentItem.update({ where: { id: itemId }, data: { status: ItemStatus.RESERVED } });
      const pending = await prisma.borrowRequest.create({
        data: { itemId, borrowerId: borrower.id, status: RequestStatus.PENDING },
      });
      const start = performance.now();
      const checkout = await request(app).post('/api/v1/custodian/checkouts')
        .set('Authorization', `Bearer ${custodianToken}`).send({ requestId: pending.id });
      checkoutSamples.push(performance.now() - start);
      expect(checkout.status).toBe(201);
      expect(checkout.body.data).toMatchObject({ itemId, requestId: pending.id, status: LoanStatus.ACTIVE });

      // Close each synthetic loan outside the timed checkout to keep the borrower within quota.
      const returned = await request(app).post('/api/v1/custodian/returns')
        .set('Authorization', `Bearer ${custodianToken}`)
        .send({ loanId: checkout.body.data.id, returnCondition: 'GOOD' });
      expect(returned.status).toBe(200);
    }

    for (const [caseId, timings] of [['PERF-S2-01', samples], ['PERF-S2-02', checkoutSamples]] as const) {
      timings.sort((a, b) => a - b);
      const p95 = timings[Math.ceil(timings.length * 0.95) - 1];
      console.info(`${caseId}: p95=${p95.toFixed(2)} ms (n=${timings.length}, 55 synthetic items, threshold <200 ms)`);
      expect(p95).toBeLessThan(200);
    }
  });

  it('API-S3-01 & API-S3-02: audits REQUEST_SUBMITTED, CHECKOUT_RECORDED, and queries GET /api/v1/custodian/logs', async () => {
    const hash = await bcrypt.hash('Password123!', 10);
    const auditTag = `${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
    const auditEmail = `s3-audit-${auditTag}@cpe.kmutt.ac.th`;
    const auditUser = await prisma.user.create({
      data: { email: auditEmail, passwordHash: hash, fullName: 'Audit Iso Borrower', studentOrStaffId: `STU-AUD-${auditTag}`, role: Role.BORROWER },
    });
    userIds.push(auditUser.id);
    const auditLogin = await request(app).post('/api/v1/auth/login').send({ email: auditEmail, password: 'Password123!' });
    const auditToken = auditLogin.body.data.token as string;

    const item = await createItem('AUDIT-FLOW', 'FPGA');
    const subRes = await request(app)
      .post('/api/v1/requests')
      .set('Authorization', `Bearer ${auditToken}`)
      .send({ itemId: item.id, requestNote: 'Audit test' });
    expect(subRes.status).toBe(201);
    requestIds.push(subRes.body.data.id);

    const chkRes = await request(app)
      .post('/api/v1/custodian/checkouts')
      .set('Authorization', `Bearer ${custodianToken}`)
      .send({ requestId: subRes.body.data.id, loanDurationDays: 5 });
    expect(chkRes.status).toBe(201);
    loanIds.push(chkRes.body.data.id);

    const logsRes = await request(app)
      .get(`/api/v1/custodian/logs?itemId=${encodeURIComponent(item.id)}&limit=10`)
      .set('Authorization', `Bearer ${custodianToken}`);
    expect(logsRes.status).toBe(200);
    expect(logsRes.body.data.map((entry: any) => entry.action)).toEqual(
      expect.arrayContaining(['REQUEST_SUBMITTED', 'CHECKOUT_RECORDED'])
    );

    const badLimit = await request(app)
      .get('/api/v1/custodian/logs?limit=999')
      .set('Authorization', `Bearer ${custodianToken}`);
    expect(badLimit.status).toBe(400);
    expect(badLimit.body.error.code).toBe('INVALID_QUERY');

    // System actor cannot sign in
    const sysLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'system@equipflow.internal', password: 'Password123!' });
    expect([401, 403]).toContain(sysLogin.status);
  });

  it('API-S3-03: persists the item, returned loan and audit trail across a fresh DB client and server restart', async () => {
    const suffix = `${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
    const testDatabaseUrl = resolveAndValidateTestDatabaseUrl({ TEST_DATABASE_URL: process.env.TEST_DATABASE_URL });
    const assetTag = `CPE-PERS-${suffix}`;
    const auth = `Bearer ${custodianToken}`;
    const borrower = await prisma.user.create({
      data: {
        email: `persistence-${suffix}@cpe.kmutt.ac.th`,
        passwordHash: await bcrypt.hash('Password123!', 10),
        fullName: 'Persistence Probe Borrower',
        studentOrStaffId: `PERS-${suffix}`,
        role: Role.BORROWER,
      },
    });
    userIds.push(borrower.id);

    async function withServer<T>(verify: (api: ReturnType<typeof request>) => Promise<T>) {
      const child = fork(fileURLToPath(new URL('../support/persistence-server.mjs', import.meta.url)), {
        execArgv: ['--import', 'tsx'],
        env: { ...process.env, DATABASE_URL: testDatabaseUrl },
        stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
      });
      const finished = once(child, 'exit');
      // The exit promise may reject before the listener reaches cleanup when spawning fails.
      void finished.catch(() => {});
      try {
        const [port] = await Promise.race([
          once(child, 'message', { signal: AbortSignal.timeout(8000) }),
          finished.then(([code, signal]) => {
            throw new Error(`Persistence server stopped before listening (${code ?? signal})`);
          }),
        ]);
        expect(typeof port).toBe('number');
        const api = request(`http://127.0.0.1:${port}`);
        const ready = await api.get('/api/ready').timeout(5000);
        expect(ready.status).toBe(200);
        return await verify(api);
      } finally {
        child.kill();
        await finished;
      }
    }

    async function readViaHttp(api: ReturnType<typeof request>, itemId: string, loanId: string) {
      const item = await api.get(`/api/v1/items/${itemId}`).set('Authorization', auth).timeout(5000);
      expect(item.status).toBe(200);
      expect(item.body.data).toMatchObject({ id: itemId, assetTag, status: 'AVAILABLE', condition: 'GOOD' });

      const audit = await api.get('/api/v1/custodian/logs')
        .query({ itemId, action: 'LOAN_RETURNED' }).set('Authorization', auth).timeout(5000);
      expect(audit.status).toBe(200);
      expect(audit.body.data).toHaveLength(1);
      const [record] = audit.body.data;
      expect(record).toMatchObject({ action: 'LOAN_RETURNED', entityId: itemId });
      expect(JSON.parse(record.details)).toMatchObject({ loanId, toStatus: 'RETURNED' });
      return { item: item.body.data, auditId: record.id };
    }

    const before = await withServer(async (api) => {
      const created = await api.post('/api/v1/custodian/items').set('Authorization', auth).timeout(5000)
        .send({ assetTag, name: 'Persistence Probe', category: 'Microcontrollers', serialNumber: `PERS-${suffix}` });
      expect(created.status).toBe(201);
      const itemId = created.body.data.id as string;
      itemIds.push(itemId);

      const checkout = await api.post('/api/v1/custodian/checkouts/walk-in').set('Authorization', auth).timeout(5000)
        .send({ itemId, borrowerId: borrower.id });
      expect(checkout.status).toBe(201);
      const loanId = checkout.body.data.id as string;

      const returned = await api.post('/api/v1/custodian/returns').set('Authorization', auth).timeout(5000)
        .send({ loanId, returnCondition: 'GOOD' });
      expect(returned.status).toBe(200);

      return { itemId, loanId, returnedAt: returned.body.data.returnedAt, ...await readViaHttp(api, itemId, loanId) };
    });

    // No DB reset or reseed occurs between the two separate HTTP server processes.
    expect(await withServer((api) => readViaHttp(api, before.itemId, before.loanId)))
      .toEqual({ item: before.item, auditId: before.auditId });

    const freshClient = new PrismaClient({ datasources: { db: { url: testDatabaseUrl } } });
    try {
      const [item, loan, audit] = await Promise.all([
        freshClient.equipmentItem.findUniqueOrThrow({ where: { id: before.itemId } }),
        freshClient.loan.findUniqueOrThrow({ where: { id: before.loanId } }),
        freshClient.auditLog.findMany({ where: { entityId: before.itemId }, orderBy: { action: 'asc' } }),
      ]);
      expect(item).toMatchObject({ assetTag, status: 'AVAILABLE', condition: 'GOOD' });
      expect(loan).toMatchObject({
        itemId: before.itemId,
        status: LoanStatus.RETURNED,
        returnedAt: new Date(before.returnedAt),
        returnCondition: 'GOOD',
      });
      expect(audit.map(({ action }) => action)).toEqual(['ITEM_CREATED', 'LOAN_RETURNED', 'WALKIN_CHECKOUT']);
      expect(audit[1].id).toBe(before.auditId);
      expect(JSON.parse(audit[1].details!)).toMatchObject({ loanId: before.loanId, toStatus: 'RETURNED' });
    } finally {
      await freshClient.$disconnect();
    }
  }, 30_000);
});
