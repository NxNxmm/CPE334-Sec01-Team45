import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { PrismaClient, ItemCondition, ItemStatus } from '@prisma/client';
import { app } from '../../src/app.js';

const prisma = new PrismaClient();
const assetTag = 'TEST-CATALOG-001';
let borrowerToken = '';
let custodianToken = '';
let itemId = '';

describe('Sprint 1 - Serialized Equipment Catalog (Feature F-02)', () => {
  beforeAll(async () => {
    await prisma.$connect();
    const [borrowerLogin, custodianLogin] = await Promise.all([
      request(app).post('/api/v1/auth/login').send({ email: 'borrower@cpe.kmutt.ac.th', password: 'Password123!' }),
      request(app).post('/api/v1/auth/login').send({ email: 'custodian@cpe.kmutt.ac.th', password: 'Password123!' }),
    ]);
    borrowerToken = borrowerLogin.body.data.token;
    custodianToken = custodianLogin.body.data.token;

    const item = await prisma.equipmentItem.upsert({
      where: { assetTag },
      update: { name: 'Catalog Test Oscilloscope', category: 'Measurement', modelNumber: 'TEST-100', serialNumber: 'TEST-SERIAL-001', description: 'A test instrument.', condition: ItemCondition.FAIR, status: ItemStatus.AVAILABLE },
      create: { assetTag, name: 'Catalog Test Oscilloscope', category: 'Measurement', modelNumber: 'TEST-100', serialNumber: 'TEST-SERIAL-001', description: 'A test instrument.', condition: ItemCondition.FAIR, status: ItemStatus.AVAILABLE },
    });
    itemId = item.id;
  });

  afterAll(async () => {
    await prisma.equipmentItem.deleteMany({ where: { assetTag } });
    await prisma.$disconnect();
  });

  it('API-01-11: lists serialized catalog entries and current status for authenticated borrowers', async () => {
    const response = await request(app).get('/api/v1/items').set('Authorization', `Bearer ${borrowerToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: itemId, assetTag, name: 'Catalog Test Oscilloscope', category: 'Measurement', modelNumber: 'TEST-100', condition: 'FAIR', status: 'AVAILABLE' }),
    ]));
    expect(response.body.meta.total).toBeGreaterThan(0);
  });

  it('API-01-12: returns complete equipment details to authenticated custodians', async () => {
    const response = await request(app).get(`/api/v1/items/${itemId}`).set('Authorization', `Bearer ${custodianToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      id: itemId, assetTag, serialNumber: 'TEST-SERIAL-001', description: 'A test instrument.', condition: 'FAIR', status: 'AVAILABLE',
    });
    expect(response.body.data).toHaveProperty('createdAt');
  });

  it('API-01-13: returns ITEM_NOT_FOUND for an unknown item ID', async () => {
    const response = await request(app).get('/api/v1/items/does-not-exist').set('Authorization', `Bearer ${borrowerToken}`);

    expect(response.status).toBe(404);
    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe('ITEM_NOT_FOUND');
  });

  it('requires authentication for catalog access', async () => {
    const response = await request(app).get('/api/v1/items');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('API-07-05: attaches category loanPolicy metadata to catalog list and detail endpoints', async () => {
    const listResponse = await request(app).get('/api/v1/items').set('Authorization', `Bearer ${borrowerToken}`);
    expect(listResponse.status).toBe(200);
    expect(listResponse.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          assetTag: 'CPE-OSC-001',
          category: 'Measurement',
          loanPolicy: { defaultDays: 3, minDays: 1, maxDays: 5 },
        }),
        expect.objectContaining({
          assetTag: 'CPE-FPG-001',
          category: 'FPGA',
          loanPolicy: { defaultDays: 5, minDays: 1, maxDays: 7 },
        }),
        expect.objectContaining({
          assetTag: 'CPE-RPI-001',
          category: 'Microcontrollers',
          loanPolicy: { defaultDays: 7, minDays: 1, maxDays: 14 },
        }),
      ])
    );

    const detailResponse = await request(app).get(`/api/v1/items/${itemId}`).set('Authorization', `Bearer ${custodianToken}`);
    expect(detailResponse.status).toBe(200);
    expect(detailResponse.body.data.loanPolicy).toEqual({
      defaultDays: 3,
      minDays: 1,
      maxDays: 5,
    });
  });

  it('API-07-05B: falls back safely to 1-14 day (default 7) policy for unlisted and Object.prototype category names', async () => {
    const protoAssetTag = 'TEST-CATALOG-PROTO-001';
    const protoItem = await prisma.equipmentItem.upsert({
      where: { assetTag: protoAssetTag },
      update: { name: 'Prototype Key Safety Item', category: 'toString', modelNumber: 'PROT-1', serialNumber: 'TEST-PROTO-SER-001', description: 'Unlisted inherited property key.', condition: ItemCondition.GOOD, status: ItemStatus.AVAILABLE },
      create: { assetTag: protoAssetTag, name: 'Prototype Key Safety Item', category: 'toString', modelNumber: 'PROT-1', serialNumber: 'TEST-PROTO-SER-001', description: 'Unlisted inherited property key.', condition: ItemCondition.GOOD, status: ItemStatus.AVAILABLE },
    });
    try {
      const listRes = await request(app).get('/api/v1/items').set('Authorization', `Bearer ${borrowerToken}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.data).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: protoItem.id,
            category: 'toString',
            loanPolicy: { defaultDays: 7, minDays: 1, maxDays: 14 },
          }),
        ])
      );

      const detailRes = await request(app).get(`/api/v1/items/${protoItem.id}`).set('Authorization', `Bearer ${custodianToken}`);
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.data.loanPolicy).toEqual({ defaultDays: 7, minDays: 1, maxDays: 14 });
    } finally {
      await prisma.equipmentItem.deleteMany({ where: { id: protoItem.id } });
    }
  });
});
