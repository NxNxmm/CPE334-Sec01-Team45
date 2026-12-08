import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ItemStatus, LoanStatus, PrismaClient, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveAndValidateTestDatabaseUrl } from '../../src/config/test-db.js';

const endpoint = '/api/v1/custodian/reports/summary';
const now = new Date('2026-12-08T12:00:00.000Z');
const schema = `fr21_${randomUUID().replaceAll('-', '')}`;
const password = 'Password123!';
let app: Express;
let prisma: PrismaClient;
let custodianId: string;
let borrowerId: string;
let custodianToken: string;
let borrowerToken: string;

async function login(role: Role) {
  const response = await request(app).post('/api/v1/auth/login').send({
    email: `${role.toLowerCase()}@cpe.kmutt.ac.th`,
    password,
  });
  expect(response.status).toBe(200);
  return response.body.data.token as string;
}

function getSummary(token = custodianToken) {
  return request(app).get(endpoint).auth(token, { type: 'bearer' });
}

function addItem(assetTag: string, status: ItemStatus, category = 'Measurement') {
  return prisma.equipmentItem.create({
    data: { assetTag, serialNumber: `FR21-${assetTag}`, name: `Hardware ${assetTag}`, category, status },
  });
}

function addLoan(itemId: string, status: LoanStatus, dueDate = new Date(now.getTime() - 1)) {
  const checkedOutAt = new Date(now.getTime() - 86_400_000);
  return prisma.loan.create({
    data: {
      itemId, borrowerId, custodianId, status, checkedOutAt, dueDate,
      returnedAt: status === LoanStatus.RETURNED ? now : null,
    },
  });
}

function snapshot() {
  return Promise.all([
    prisma.equipmentItem.findMany({ orderBy: { id: 'asc' } }),
    prisma.loan.findMany({ orderBy: { id: 'asc' } }),
    prisma.borrowRequest.findMany({ orderBy: { id: 'asc' } }),
    prisma.auditLog.findMany({ orderBy: { id: 'asc' } }),
  ]);
}

describe('API-S3-05: Custodian Analytics summary', () => {
  beforeAll(async () => {
    // The regular suite is seeded. Give this aggregate an empty schema in the validated test database.
    const db = new URL(resolveAndValidateTestDatabaseUrl({ TEST_DATABASE_URL: process.env.TEST_DATABASE_URL }));
    db.searchParams.set('schema', schema);
    vi.stubEnv('DATABASE_URL', db.toString());
    // Run the installed CLI with Node so migration setup does not depend on an npm shell shim.
    const require = createRequire(import.meta.url);
    const prismaManifest = require.resolve('prisma/package.json');
    const { bin } = require(prismaManifest) as { bin: { prisma: string } };
    const prismaCli = resolve(dirname(prismaManifest), bin.prisma);
    execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
      cwd: fileURLToPath(new URL('../../../', import.meta.url)),
      env: { ...process.env, DATABASE_URL: db.toString() },
    });
    ({ prisma } = await import('../../src/prisma.js'));
    ({ app } = await import('../../src/app.js'));
    const passwordHash = await bcrypt.hash(password, 10);
    const users = await prisma.user.createManyAndReturn({
      data: [Role.CUSTODIAN, Role.BORROWER].map((role) => ({
        role, email: `${role.toLowerCase()}@cpe.kmutt.ac.th`, passwordHash, fullName: role, studentOrStaffId: role,
      })),
    });
    custodianId = users.find(({ role }) => role === Role.CUSTODIAN)!.id;
    borrowerId = users.find(({ role }) => role === Role.BORROWER)!.id;
  }, 20_000);

  beforeEach(async () => {
    await prisma.$transaction([
      prisma.auditLog.deleteMany(),
      prisma.loan.deleteMany(),
      prisma.borrowRequest.deleteMany(),
      prisma.equipmentItem.deleteMany(),
      prisma.revokedToken.deleteMany(),
    ]);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    [custodianToken, borrowerToken] = await Promise.all([login(Role.CUSTODIAN), login(Role.BORROWER)]);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    try {
      // The identifier is generated above from a UUID; only this suite's schema is removed.
      if (prisma) await prisma.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`);
    } finally {
      await prisma?.$disconnect();
      vi.unstubAllEnvs();
    }
  });

  it('matches the seeded counts and ranking without modifying any records', async () => {
    const a = await addItem('EQ-01', ItemStatus.AVAILABLE);
    const b = await addItem('EQ-02', ItemStatus.RESERVED);
    const c = await addItem('EQ-03', ItemStatus.CHECKED_OUT);
    await addItem('EQ-04', ItemStatus.MAINTENANCE);
    const d = await addItem('EQ-05', ItemStatus.CHECKED_OUT, 'FPGA');
    const e = await addItem('EQ-06', ItemStatus.CHECKED_OUT, 'FPGA');
    const f = await addItem('EQ-07', ItemStatus.RETIRED, 'FPGA');
    await prisma.borrowRequest.create({ data: { itemId: b.id, borrowerId, status: 'PENDING' } });
    await Promise.all([
      addLoan(a.id, LoanStatus.RETURNED), addLoan(a.id, LoanStatus.RETURNED),
      addLoan(c.id, LoanStatus.RETURNED), addLoan(c.id, LoanStatus.RETURNED), addLoan(c.id, LoanStatus.ACTIVE),
      addLoan(d.id, LoanStatus.RETURNED), addLoan(d.id, LoanStatus.OVERDUE, new Date(now.getTime() + 1)),
      addLoan(e.id, LoanStatus.ACTIVE, now),
      addLoan(f.id, LoanStatus.RETURNED),
    ]);
    const before = await snapshot();
    const response = await getSummary();
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      data: {
        inventory: {
          totalItems: 7,
          byStatus: { AVAILABLE: 1, RESERVED: 1, CHECKED_OUT: 3, MAINTENANCE: 1, RETIRED: 1 },
          byCategory: [{ category: 'FPGA', count: 3 }, { category: 'Measurement', count: 4 }],
        },
        utilization: { checkedOutItems: 3, deployableItems: 5, ratio: 0.6 },
        overdueLoanCount: 2,
        topBorrowedItems: ([[c, 3], [a, 2], [d, 2], [e, 1], [f, 1]] as const)
          .map(([{ assetTag, name, category }, loanCount]) => ({ assetTag, name, category, loanCount })),
      },
      meta: { timestamp: now.toISOString() },
    });
    expect(await snapshot()).toEqual(before);
  });

  it('returns zeroes for empty inventory and a zero ratio with no deployable items', async () => {
    const empty = await getSummary();
    expect(empty.status).toBe(200);
    expect(empty.body.data).toEqual({
      inventory: {
        totalItems: 0,
        byStatus: { AVAILABLE: 0, RESERVED: 0, CHECKED_OUT: 0, MAINTENANCE: 0, RETIRED: 0 },
        byCategory: [],
      },
      utilization: { checkedOutItems: 0, deployableItems: 0, ratio: 0 },
      overdueLoanCount: 0,
      topBorrowedItems: [],
    });
    await addItem('MAINT', ItemStatus.MAINTENANCE);
    await addItem('RETIRED', ItemStatus.RETIRED);
    const unavailable = await getSummary();
    expect(unavailable.status).toBe(200);
    expect(unavailable.body.data.inventory.totalItems).toBe(2);
    expect(unavailable.body.data.utilization).toEqual({ checkedOutItems: 0, deployableItems: 0, ratio: 0 });
  });

  it('breaks a six-item tie by asset tag and returns only five', async () => {
    for (const suffix of [6, 4, 2, 5, 1, 3]) {
      const item = await addItem(`TIE-${suffix}`, ItemStatus.AVAILABLE);
      await addLoan(item.id, LoanStatus.RETURNED);
    }
    const response = await getSummary();
    expect(response.status).toBe(200);
    expect(response.body.data.topBorrowedItems.map(({ assetTag }: { assetTag: string }) => assetTag))
      .toEqual(['TIE-1', 'TIE-2', 'TIE-3', 'TIE-4', 'TIE-5']);
  });

  it('denies missing, invalid and revoked credentials, wrong roles, and query parameters without mutation', async () => {
    const logout = await request(app).post('/api/v1/auth/logout').auth(custodianToken, { type: 'bearer' });
    expect(logout.status).toBe(200);
    const revokedToken = custodianToken;
    custodianToken = await login(Role.CUSTODIAN);
    const before = await snapshot();
    const cases = [
      [request(app).get(endpoint), 401, 'UNAUTHENTICATED'],
      [getSummary('invalid'), 401, 'INVALID_TOKEN'],
      [getSummary(revokedToken), 401, 'TOKEN_REVOKED'],
      [getSummary(borrowerToken).query({ limit: 1 }), 403, 'FORBIDDEN_ROLE'],
      [getSummary().query({ limit: 1 }), 400, 'INVALID_QUERY'],
    ] as const;
    for (const [call, status, code] of cases) {
      const response = await call;
      expect(response.status).toBe(status);
      expect(response.body.error.code).toBe(code);
      expect(response.body).not.toHaveProperty('data');
    }
    expect(await snapshot()).toEqual(before);
  });

  it('returns a generic 500 without exposing a database error', async () => {
    vi.spyOn(prisma, '$transaction').mockRejectedValueOnce(Object.assign(new Error('private diagnostic'), { code: 'P2028' }));
    const response = await getSummary();
    expect(response.status).toBe(500);
    expect(response.body.error).toEqual({ code: 'INTERNAL_ERROR', message: 'Unable to load the analytics summary.' });
    expect(response.body).not.toHaveProperty('data');
  });
});
