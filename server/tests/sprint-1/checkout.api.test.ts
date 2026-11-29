import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { ItemCondition, ItemStatus, PrismaClient, RequestStatus, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { app } from '../../src/app.js';

const prisma = new PrismaClient();
let borrowerToken = '';
let custodianToken = '';
let borrowerId = '';
let custodianId = '';
let borrowerFullName = '';
let borrowerStudentId = '';
const itemIds: string[] = [];
const requestIds: string[] = [];
const loanIds: string[] = [];
const userIds: string[] = [];

describe('Sprint 1 - Custodian Checkout (Feature F-04)', () => {
  beforeAll(async () => {
    await prisma.$connect();
    const borrowerEmail = `checkout-test-${Date.now()}-${Math.random().toString(16).slice(2, 7)}@cpe.kmutt.ac.th`;
    const passwordHash = await bcrypt.hash('Password123!', 10);
    const borrower = await prisma.user.create({
      data: {
        email: borrowerEmail,
        passwordHash,
        fullName: 'Checkout Test Borrower',
        studentOrStaffId: `STU-CHK-${Date.now()}-${Math.random().toString(16).slice(2, 7)}`,
        role: Role.BORROWER,
      },
    });
    userIds.push(borrower.id);
    borrowerId = borrower.id;
    borrowerFullName = borrower.fullName;
    borrowerStudentId = borrower.studentOrStaffId;

    const [borrowerLogin, custodianLogin] = await Promise.all([
      request(app).post('/api/v1/auth/login').send({ email: borrowerEmail, password: 'Password123!' }),
      request(app).post('/api/v1/auth/login').send({ email: 'custodian@cpe.kmutt.ac.th', password: 'Password123!' }),
    ]);
    borrowerToken = borrowerLogin.body.data.token;
    custodianToken = custodianLogin.body.data.token;
    custodianId = custodianLogin.body.data.user.id;
  });

  afterAll(async () => {
    if (itemIds.length || userIds.length) {
      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            ...(itemIds.length ? [{ entityId: { in: itemIds } }] : []),
            ...(userIds.length ? [{ performedById: { in: userIds } }] : []),
          ],
        },
      });
    }
    if (loanIds.length || itemIds.length) {
      await prisma.loan.deleteMany({
        where: {
          OR: [
            ...(loanIds.length ? [{ id: { in: loanIds } }] : []),
            ...(itemIds.length ? [{ itemId: { in: itemIds } }] : []),
          ],
        },
      });
    }
    if (requestIds.length) await prisma.borrowRequest.deleteMany({ where: { id: { in: requestIds } } });
    if (itemIds.length) await prisma.equipmentItem.deleteMany({ where: { id: { in: itemIds } } });
    if (userIds.length) await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  });

  async function createPendingRequest(tag: string, category = 'Testing') {
    const suffix = `${tag}-${Date.now()}-${Math.random().toString(16).slice(2, 7)}`;
    const item = await prisma.equipmentItem.create({
      data: {
        assetTag: `TEST-CHK-${suffix}`,
        serialNumber: `SN-CHK-${suffix}`,
        name: `Checkout Test ${tag}`,
        category,
        condition: ItemCondition.GOOD,
        status: ItemStatus.RESERVED,
      },
    });
    itemIds.push(item.id);
    const borrowRequest = await prisma.borrowRequest.create({
      data: { borrowerId, itemId: item.id, status: RequestStatus.PENDING, requestNote: `Purpose ${tag}` },
    });
    requestIds.push(borrowRequest.id);
    return { item, borrowRequest };
  }

  it('API-01-20: returns pending requests with borrower and item details, plus active loans', async () => {
    const { item, borrowRequest } = await createPendingRequest('QUEUE');
    const response = await request(app).get('/api/v1/custodian/requests').set('Authorization', `Bearer ${custodianToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data.requests).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: borrowRequest.id,
        status: 'PENDING',
        requestNote: 'Purpose QUEUE',
        borrower: expect.objectContaining({ id: borrowerId, fullName: borrowerFullName, studentOrStaffId: borrowerStudentId }),
        item: expect.objectContaining({ id: item.id, assetTag: item.assetTag, name: item.name, status: 'RESERVED' }),
      }),
    ]));
    expect(Array.isArray(response.body.data.activeLoans)).toBe(true);
  });

  it('API-01-21..23: checks out a pending request with a seven-day due date and authenticated custodian attribution', async () => {
    const { item, borrowRequest } = await createPendingRequest('SUCCESS');
    const response = await request(app)
      .post('/api/v1/custodian/checkouts')
      .set('Authorization', `Bearer ${custodianToken}`)
      .send({ requestId: borrowRequest.id, checkoutNotes: 'ID verified', custodianId: 'client-supplied-id' });

    expect(response.status).toBe(201);
    expect(response.body.data).toMatchObject({ requestId: borrowRequest.id, itemId: item.id, borrowerId, custodianId, status: 'ACTIVE', checkoutNotes: 'ID verified' });
    expect(new Date(response.body.data.dueDate).getTime() - new Date(response.body.data.checkedOutAt).getTime()).toBe(7 * 24 * 60 * 60 * 1000);
    loanIds.push(response.body.data.id);
    const [savedRequest, savedItem, savedLoan] = await Promise.all([
      prisma.borrowRequest.findUnique({ where: { id: borrowRequest.id } }),
      prisma.equipmentItem.findUnique({ where: { id: item.id } }),
      prisma.loan.findUnique({ where: { id: response.body.data.id } }),
    ]);
    expect(savedRequest?.status).toBe('APPROVED');
    expect(savedItem?.status).toBe('CHECKED_OUT');
    expect(savedLoan?.custodianId).toBe(custodianId);
  });

  it('API-01-24: rejects a duplicate checkout with CONCURRENT_CHECKOUT_CONFLICT', async () => {
    const { borrowRequest } = await createPendingRequest('DUPLICATE');
    const payload = { requestId: borrowRequest.id };
    const first = await request(app).post('/api/v1/custodian/checkouts').set('Authorization', `Bearer ${custodianToken}`).send(payload);
    expect(first.status).toBe(201);
    loanIds.push(first.body.data.id);

    const second = await request(app).post('/api/v1/custodian/checkouts').set('Authorization', `Bearer ${custodianToken}`).send(payload);
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('CONCURRENT_CHECKOUT_CONFLICT');
  });

  it('API-01-25: allows only one of two concurrent checkouts for the same request', async () => {
    const { borrowRequest } = await createPendingRequest('RACE');
    const payload = { requestId: borrowRequest.id };
    const responses = await Promise.all([
      request(app).post('/api/v1/custodian/checkouts').set('Authorization', `Bearer ${custodianToken}`).send(payload),
      request(app).post('/api/v1/custodian/checkouts').set('Authorization', `Bearer ${custodianToken}`).send(payload),
    ]);

    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
    const success = responses.find(({ status }) => status === 201)!;
    const conflict = responses.find(({ status }) => status === 409)!;
    loanIds.push(success.body.data.id);
    expect(conflict.body.error.code).toBe('CONCURRENT_CHECKOUT_CONFLICT');
    expect(await prisma.loan.count({ where: { requestId: borrowRequest.id } })).toBe(1);
  });

  it('API-01-26: forbids borrower checkout attempts', async () => {
    const { borrowRequest } = await createPendingRequest('ROLE');
    const response = await request(app)
      .post('/api/v1/custodian/checkouts')
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({ requestId: borrowRequest.id });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN_ROLE');
  });

  describe('Lab 7 Maintenance - Category Loan Duration Policy & Bounded Override (BR-05 v2)', () => {
    const DAY_MS = 24 * 60 * 60 * 1000;

    it('API-07-01: applies category default durations for both omitted and explicit JSON null', async () => {
      const scenarios = [
        { category: 'Measurement', expectedDays: 3, tag: 'MEAS' },
        { category: 'FPGA', expectedDays: 5, tag: 'FPGA' },
        { category: 'Microcontrollers', expectedDays: 7, tag: 'MCU' },
      ];

      for (const scenario of scenarios) {
        const omittedCase = await createPendingRequest(`DEF-OMIT-${scenario.tag}`, scenario.category);
        const omittedRes = await request(app)
          .post('/api/v1/custodian/checkouts')
          .set('Authorization', `Bearer ${custodianToken}`)
          .send({ requestId: omittedCase.borrowRequest.id });

        expect(omittedRes.status).toBe(201);
        if (omittedRes.body?.data?.id) loanIds.push(omittedRes.body.data.id);
        expect(omittedRes.body.data.loanDurationDays).toBe(scenario.expectedDays);
        const savedOmitted = await prisma.loan.findUnique({ where: { id: omittedRes.body.data.id } });
        expect(savedOmitted).not.toBeNull();
        expect(savedOmitted!.dueDate.getTime() - savedOmitted!.checkedOutAt.getTime()).toBe(scenario.expectedDays * DAY_MS);

        const nullCase = await createPendingRequest(`DEF-NULL-${scenario.tag}`, scenario.category);
        const nullRes = await request(app)
          .post('/api/v1/custodian/checkouts')
          .set('Authorization', `Bearer ${custodianToken}`)
          .send({ requestId: nullCase.borrowRequest.id, loanDurationDays: null });

        expect(nullRes.status).toBe(201);
        if (nullRes.body?.data?.id) loanIds.push(nullRes.body.data.id);
        expect(nullRes.body.data.loanDurationDays).toBe(scenario.expectedDays);
        const savedNull = await prisma.loan.findUnique({ where: { id: nullRes.body.data.id } });
        expect(savedNull).not.toBeNull();
        expect(savedNull!.dueDate.getTime() - savedNull!.checkedOutAt.getTime()).toBe(scenario.expectedDays * DAY_MS);
      }
    });

    it('API-07-02: accepts valid custodian boundary overrides (minDays=1 and category maxDays)', async () => {
      const boundaries = [
        { category: 'Measurement', days: 1, tag: 'MEAS-MIN' },
        { category: 'Measurement', days: 5, tag: 'MEAS-MAX' },
        { category: 'FPGA', days: 1, tag: 'FPGA-MIN' },
        { category: 'FPGA', days: 7, tag: 'FPGA-MAX' },
        { category: 'Microcontrollers', days: 1, tag: 'MCU-MIN' },
        { category: 'Microcontrollers', days: 14, tag: 'MCU-MAX' },
      ];

      for (const entry of boundaries) {
        const { borrowRequest } = await createPendingRequest(`BND-${entry.tag}`, entry.category);
        const response = await request(app)
          .post('/api/v1/custodian/checkouts')
          .set('Authorization', `Bearer ${custodianToken}`)
          .send({ requestId: borrowRequest.id, loanDurationDays: entry.days });

        expect(response.status).toBe(201);
        if (response.body?.data?.id) loanIds.push(response.body.data.id);
        expect(response.body.data.loanDurationDays).toBe(entry.days);
        const savedLoan = await prisma.loan.findUnique({ where: { id: response.body.data.id } });
        expect(savedLoan).not.toBeNull();
        expect(savedLoan!.dueDate.getTime() - savedLoan!.checkedOutAt.getTime()).toBe(entry.days * DAY_MS);
      }
    });

    it('API-07-03: enforces 7-phase invalid duration, 404 lookup, 409 conflict, and category-max rejection with zero DB mutation', async () => {
      const { item: measItem, borrowRequest: measReq } = await createPendingRequest('INV-P3', 'Measurement');

      // Phase 3: JSON-valid invalid shapes / lower-bound (< 1) reject pre-lookup with 400 INVALID_LOAN_DURATION
      for (const badDuration of [0, -1, 2.5, '3', true]) {
        const res = await request(app)
          .post('/api/v1/custodian/checkouts')
          .set('Authorization', `Bearer ${custodianToken}`)
          .send({ requestId: measReq.id, loanDurationDays: badDuration });

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('INVALID_LOAN_DURATION');
      }

      const [unchangedReq, unchangedItem, loanCount] = await Promise.all([
        prisma.borrowRequest.findUnique({ where: { id: measReq.id } }),
        prisma.equipmentItem.findUnique({ where: { id: measItem.id } }),
        prisma.loan.count({ where: { requestId: measReq.id } }),
      ]);
      expect(unchangedReq?.status).toBe(RequestStatus.PENDING);
      expect(unchangedItem?.status).toBe(ItemStatus.RESERVED);
      expect(loanCount).toBe(0);

      // Phase 3 precedence over Phase 4 (missing request + Phase 3 invalid duration -> 400 INVALID_LOAN_DURATION)
      for (const badDuration of [0, '3']) {
        const missingWithBadShape = await request(app)
          .post('/api/v1/custodian/checkouts')
          .set('Authorization', `Bearer ${custodianToken}`)
          .send({ requestId: 'req_does_not_exist', loanDurationDays: badDuration });
        expect(missingWithBadShape.status).toBe(400);
        expect(missingWithBadShape.body.error.code).toBe('INVALID_LOAN_DURATION');
      }

      // Phase 4: missing request + positive integer -> 404 REQUEST_NOT_FOUND
      for (const positiveDays of [6, 99]) {
        const missingRes = await request(app)
          .post('/api/v1/custodian/checkouts')
          .set('Authorization', `Bearer ${custodianToken}`)
          .send({ requestId: 'req_does_not_exist', loanDurationDays: positiveDays });
        expect(missingRes.status).toBe(404);
        expect(missingRes.body.error.code).toBe('REQUEST_NOT_FOUND');
      }

      // Checkout an asset to test Phase 3 vs Phase 5 on already-checked-out request
      const { borrowRequest: checkedOutReq } = await createPendingRequest('INV-P5', 'Measurement');
      const firstCheckout = await request(app)
        .post('/api/v1/custodian/checkouts')
        .set('Authorization', `Bearer ${custodianToken}`)
        .send({ requestId: checkedOutReq.id });
      expect(firstCheckout.status).toBe(201);
      if (firstCheckout.body?.data?.id) loanIds.push(firstCheckout.body.data.id);

      for (const badDuration of [0, 2.5]) {
        const conflictBadShape = await request(app)
          .post('/api/v1/custodian/checkouts')
          .set('Authorization', `Bearer ${custodianToken}`)
          .send({ requestId: checkedOutReq.id, loanDurationDays: badDuration });
        expect(conflictBadShape.status).toBe(400);
        expect(conflictBadShape.body.error.code).toBe('INVALID_LOAN_DURATION');
      }

      // Phase 5: already checked-out Measurement + positive integer exceeding category max (6) -> 409 CONCURRENT_CHECKOUT_CONFLICT
      const conflictPositiveInt = await request(app)
        .post('/api/v1/custodian/checkouts')
        .set('Authorization', `Bearer ${custodianToken}`)
        .send({ requestId: checkedOutReq.id, loanDurationDays: 6 });
      expect(conflictPositiveInt.status).toBe(409);
      expect(conflictPositiveInt.body.error.code).toBe('CONCURRENT_CHECKOUT_CONFLICT');

      // Phase 6: PENDING/RESERVED item + > categoryMaxDays -> 400 INVALID_LOAN_DURATION with zero DB mutation
      const overMaxCases = [
        { category: 'Measurement', overMax: 6, tag: 'MAX-MEAS' },
        { category: 'FPGA', overMax: 8, tag: 'MAX-FPGA' },
        { category: 'Microcontrollers', overMax: 15, tag: 'MAX-MCU' },
      ];

      for (const over of overMaxCases) {
        const { item, borrowRequest } = await createPendingRequest(over.tag, over.category);
        const res = await request(app)
          .post('/api/v1/custodian/checkouts')
          .set('Authorization', `Bearer ${custodianToken}`)
          .send({ requestId: borrowRequest.id, loanDurationDays: over.overMax });

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('INVALID_LOAN_DURATION');
        const [reqAfter, itemAfter, loansAfter] = await Promise.all([
          prisma.borrowRequest.findUnique({ where: { id: borrowRequest.id } }),
          prisma.equipmentItem.findUnique({ where: { id: item.id } }),
          prisma.loan.count({ where: { requestId: borrowRequest.id } }),
        ]);
        expect(reqAfter?.status).toBe(RequestStatus.PENDING);
        expect(itemAfter?.status).toBe(ItemStatus.RESERVED);
        expect(loansAfter).toBe(0);
      }
    });

    it('API-07-06: attaches category loanPolicy metadata to pending items in GET /api/v1/custodian/requests', async () => {
      const meas = await createPendingRequest('POL-MEAS', 'Measurement');
      const fpga = await createPendingRequest('POL-FPGA', 'FPGA');

      const response = await request(app)
        .get('/api/v1/custodian/requests')
        .set('Authorization', `Bearer ${custodianToken}`);

      expect(response.status).toBe(200);
      expect(response.body.data.requests).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: meas.borrowRequest.id,
            item: expect.objectContaining({
              id: meas.item.id,
              loanPolicy: { defaultDays: 3, minDays: 1, maxDays: 5 },
            }),
          }),
          expect.objectContaining({
            id: fpga.borrowRequest.id,
            item: expect.objectContaining({
              id: fpga.item.id,
              loanPolicy: { defaultDays: 5, minDays: 1, maxDays: 7 },
            }),
          }),
        ])
      );
    });

    it('REG-07-01: keeps 401/403 auth & role precedence ahead of payload duration validation', async () => {
      const unauth = await request(app)
        .post('/api/v1/custodian/checkouts')
        .send({ requestId: 'any-id', loanDurationDays: 0 });
      expect(unauth.status).toBe(401);
      expect(unauth.body.error.code).toBe('UNAUTHENTICATED');

      for (const payloadDuration of [99, 'bad']) {
        const forbidden = await request(app)
          .post('/api/v1/custodian/checkouts')
          .set('Authorization', `Bearer ${borrowerToken}`)
          .send({ requestId: 'any-id', loanDurationDays: payloadDuration });
        expect(forbidden.status).toBe(403);
        expect(forbidden.body.error.code).toBe('FORBIDDEN_ROLE');
      }
    });

    it('REG-07-02: leaves pre-existing historical active loans untouched by new category checkouts', async () => {
      const before = await prisma.loan.findUnique({ where: { id: 'seed_loan_checked_out' } });
      expect(before).not.toBeNull();
      const beforeDueIso = before!.dueDate.toISOString();

      const { borrowRequest } = await createPendingRequest('HIST-IMMUT', 'Measurement');
      const checkout = await request(app)
        .post('/api/v1/custodian/checkouts')
        .set('Authorization', `Bearer ${custodianToken}`)
        .send({ requestId: borrowRequest.id });
      expect(checkout.status).toBe(201);
      if (checkout.body?.data?.id) loanIds.push(checkout.body.data.id);

      const after = await prisma.loan.findUnique({ where: { id: 'seed_loan_checked_out' } });
      expect(after?.dueDate.toISOString()).toBe(beforeDueIso);
    });

    it('REG-07-03: enforces 1-14 day fallback (default 7) for unlisted and Object.prototype category names', async () => {
      for (const unlistedCategory of ['Robotics', 'constructor', 'toString']) {
        const defCase = await createPendingRequest(`FALLBACK-DEF-${unlistedCategory}`, unlistedCategory);
        const defRes = await request(app)
          .post('/api/v1/custodian/checkouts')
          .set('Authorization', `Bearer ${custodianToken}`)
          .send({ requestId: defCase.borrowRequest.id });
        expect(defRes.status).toBe(201);
        if (defRes.body?.data?.id) loanIds.push(defRes.body.data.id);
        expect(defRes.body.data.loanDurationDays).toBe(7);

        const maxCase = await createPendingRequest(`FALLBACK-MAX-${unlistedCategory}`, unlistedCategory);
        const maxRes = await request(app)
          .post('/api/v1/custodian/checkouts')
          .set('Authorization', `Bearer ${custodianToken}`)
          .send({ requestId: maxCase.borrowRequest.id, loanDurationDays: 14 });
        expect(maxRes.status).toBe(201);
        if (maxRes.body?.data?.id) loanIds.push(maxRes.body.data.id);
        expect(maxRes.body.data.loanDurationDays).toBe(14);

        const overCase = await createPendingRequest(`FALLBACK-OVR-${unlistedCategory}`, unlistedCategory);
        const overRes = await request(app)
          .post('/api/v1/custodian/checkouts')
          .set('Authorization', `Bearer ${custodianToken}`)
          .send({ requestId: overCase.borrowRequest.id, loanDurationDays: 15 });
        expect(overRes.status).toBe(400);
        expect(overRes.body.error.code).toBe('INVALID_LOAN_DURATION');
      }
    });
  });
});
