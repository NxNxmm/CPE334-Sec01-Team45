import 'dotenv/config';
import { test, expect } from '@playwright/test';
import { PrismaClient, ItemCondition, ItemStatus, LoanStatus, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';
import fs from 'node:fs';
import path from 'node:path';
import { resolveAndValidateTestDatabaseUrl } from '../../server/src/config/test-db.js';

const prisma = new PrismaClient({
  datasources: { db: { url: resolveAndValidateTestDatabaseUrl(process.env) } },
});

const screenshotDir = path.resolve(process.cwd(), 'docs/sprints/sprint-2/evidence/screenshots');

async function signIn(page: any, email: string, password = 'Password123!') {
  await page.goto('/');
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill(password);
  await page.getByRole('button', { name: /sign in/i }).click();
}

async function signOut(page: any) {
  await page.getByRole('button', { name: /sign out/i }).click();
  await expect(page.getByRole('button', { name: /sign in/i })).toBeVisible();
}

test.describe('Sprint 2 & Sprint 3 Phase 1 E2E Workflows', () => {
  const createdItemIds: string[] = [];
  const createdUserIds: string[] = [];
  let borrowerEmail = '';
  let borrowerId = '';
  let cancelItemId = '';
  let walkInItemId = '';
  let custodianId = '';

  test.beforeAll(async () => {
    fs.mkdirSync(screenshotDir, { recursive: true });
    await prisma.$connect();

    const suffix = Date.now().toString().slice(-6);
    const passwordHash = await bcrypt.hash('Password123!', 10);
    borrowerEmail = `e2e.s2.${suffix}@cpe.kmutt.ac.th`;
    const borrower = await prisma.user.create({
      data: {
        email: borrowerEmail,
        passwordHash,
        fullName: 'E2E Sprint2 Borrower',
        studentOrStaffId: `670709${suffix.slice(-4)}`,
        role: Role.BORROWER,
      },
    });
    borrowerId = borrower.id;
    createdUserIds.push(borrower.id);

    const custodian = await prisma.user.findUniqueOrThrow({ where: { email: 'custodian@cpe.kmutt.ac.th' } });
    custodianId = custodian.id;

    const cancelItem = await prisma.equipmentItem.create({
      data: {
        assetTag: `CPE-S2C-${suffix}`,
        serialNumber: `SN-S2C-${suffix}`,
        name: 'Keysight E2E Cancel Probe',
        category: 'Measurement',
        modelNumber: 'S2-MOD',
        condition: ItemCondition.GOOD,
        status: ItemStatus.AVAILABLE,
      },
    });
    cancelItemId = cancelItem.id;
    createdItemIds.push(cancelItem.id);

    const walkInItem = await prisma.equipmentItem.create({
      data: {
        assetTag: `CPE-S2W-${suffix}`,
        serialNumber: `SN-S2W-${suffix}`,
        name: 'Xilinx Walk-in Kit',
        category: 'FPGA',
        modelNumber: 'XC7A',
        condition: ItemCondition.GOOD,
        status: ItemStatus.AVAILABLE,
      },
    });
    walkInItemId = walkInItem.id;
    createdItemIds.push(walkInItem.id);
  });

  test.afterAll(async () => {
    await prisma.auditLog.deleteMany({
      where: {
        OR: [
          ...(createdItemIds.length ? [{ entityId: { in: createdItemIds } }] : []),
          ...(createdUserIds.length ? [{ performedById: { in: createdUserIds } }] : []),
        ],
      },
    });
    await prisma.loan.deleteMany({
      where: {
        OR: [
          ...(createdItemIds.length ? [{ itemId: { in: createdItemIds } }] : []),
          ...(createdUserIds.length ? [{ borrowerId: { in: createdUserIds } }] : []),
        ],
      },
    });
    await prisma.borrowRequest.deleteMany({
      where: {
        OR: [
          ...(createdItemIds.length ? [{ itemId: { in: createdItemIds } }] : []),
          ...(createdUserIds.length ? [{ borrowerId: { in: createdUserIds } }] : []),
        ],
      },
    });
    if (createdItemIds.length) await prisma.equipmentItem.deleteMany({ where: { id: { in: createdItemIds } } });
    if (createdUserIds.length) await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    await prisma.$disconnect();
  });

  test('E2E-S2-01: Borrower searches catalog, submits request, cancels own pending request, and views overdue badge', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    // Create a temporary synthetic overdue loan so MyRequests displays the OVERDUE badge cleanly
    const ovrItem = await prisma.equipmentItem.create({
      data: {
        assetTag: `CPE-S2O-${Date.now().toString().slice(-5)}`,
        serialNumber: `SN-S2O-${Date.now().toString().slice(-5)}`,
        name: 'Overdue Demo Kit',
        category: 'Microcontrollers',
        condition: ItemCondition.GOOD,
        status: ItemStatus.CHECKED_OUT,
      },
    });
    createdItemIds.push(ovrItem.id);
    await prisma.loan.create({
      data: {
        itemId: ovrItem.id,
        borrowerId,
        custodianId,
        status: LoanStatus.OVERDUE,
        checkedOutAt: new Date('2026-11-29T16:00:00.000Z'),
        dueDate: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
      },
    });

    await signIn(page, borrowerEmail);
    await expect(page.getByRole('heading', { name: /department equipment catalog/i })).toBeVisible();

    await page.getByPlaceholder(/search name, asset tag, model/i).fill('Cancel Probe');
    await expect(page.getByRole('heading', { name: 'Keysight E2E Cancel Probe' })).toBeVisible();
    await page.screenshot({ path: path.join(screenshotDir, 's2-catalog-filter.png'), fullPage: true });

    await page.getByRole('button', { name: /request to borrow keysight e2e cancel probe/i }).click();
    await page.getByRole('button', { name: /confirm request/i }).click();
    await expect(page.getByText(/request submitted successfully/i)).toBeVisible();
    await page.getByRole('button', { name: 'Close', exact: true }).click();

    await page.getByRole('button', { name: /my requests/i }).click();
    await expect(page.getByText(/overdue \(/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /cancel request/i })).toBeVisible();
    await page.screenshot({ path: path.join(screenshotDir, 's2-myrequests-overdue-cancel.png'), fullPage: true });

    await page.getByRole('button', { name: /cancel request/i }).click();
    await expect(page.getByText(/cancelled request for/i)).toBeVisible();

    const itemAfterCancel = await prisma.equipmentItem.findUnique({ where: { id: cancelItemId } });
    expect(itemAfterCancel?.status).toBe(ItemStatus.AVAILABLE);

    await signOut(page);
  });

  test('E2E-S2-02: Custodian performs walk-in checkout, processes return, adds inventory item, and inspects Audit History', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await signIn(page, 'custodian@cpe.kmutt.ac.th');
    await expect(page.getByRole('heading', { name: /custodian triage & checkout desk/i })).toBeVisible();

    // Walk-in checkout
    await page.getByRole('button', { name: /\+ walk-in checkout/i }).click();
    const walkInDialog = page.getByRole('dialog', { name: /walk-in checkout/i });
    await expect(walkInDialog).toBeVisible();
    await walkInDialog.getByLabel(/borrower/i).selectOption(borrowerId);
    await walkInDialog.getByLabel(/available equipment/i).selectOption(walkInItemId);
    await walkInDialog.getByRole('button', { name: /confirm walk-in checkout/i }).click();
    await expect(page.getByText(/walk-in checkout recorded successfully/i)).toBeVisible();
    await page.screenshot({ path: path.join(screenshotDir, 's2-custodian-desk-actions.png'), fullPage: true });

    // Process return on the walk-in item row
    const walkInRow = page.locator('tr', { hasText: 'Xilinx Walk-in Kit' });
    await walkInRow.getByRole('button', { name: /process return/i }).click();
    const retDialog = page.getByRole('dialog', { name: /process equipment return/i });
    await retDialog.getByLabel(/return condition/i).selectOption('GOOD');
    await retDialog.getByRole('button', { name: /confirm return/i }).click();
    await expect(page.getByText(/processed return for/i)).toBeVisible();

    // Inventory Manager: create new asset
    await page.getByRole('button', { name: /inventory manager/i }).click();
    const uniq = Date.now().toString().slice(-5);
    const createdTag = `CPE-INV-${uniq}`;
    await page.getByLabel(/asset tag/i).fill(createdTag);
    await page.getByLabel(/equipment name/i).fill('E2E Bench Supply');
    await page.getByLabel(/serial number/i).fill(`SN-INV-${uniq}`);
    await page.getByRole('button', { name: /add equipment/i }).click();
    await expect(page.getByText(`Equipment asset ${createdTag} created.`)).toBeVisible();
    const createdDbItem = await prisma.equipmentItem.findUnique({ where: { assetTag: createdTag } });
    if (createdDbItem) createdItemIds.push(createdDbItem.id);
    await page.screenshot({ path: path.join(screenshotDir, 's2-inventory-manager.png'), fullPage: true });

    // Audit History (Sprint 3 Phase 1)
    await page.getByRole('button', { name: /audit history/i }).click();
    await expect(page.locator('table code', { hasText: 'WALKIN_CHECKOUT' }).first()).toBeVisible();
    await expect(page.locator('table code', { hasText: 'LOAN_RETURNED' }).first()).toBeVisible();
    await expect(page.locator('table code', { hasText: 'ITEM_CREATED' }).first()).toBeVisible();
    await page.screenshot({ path: path.join(screenshotDir, 's3-audit-history.png'), fullPage: true });

    await signOut(page);
  });

  test('E2E-S2-03: Verifies zero horizontal overflow across 375px, 768px, and 1280px viewports on Sprint 2 views', async ({ page }) => {
    const viewports = [
      { width: 375, height: 812 },
      { width: 768, height: 1024 },
      { width: 1280, height: 800 },
    ];

    await signIn(page, borrowerEmail);
    for (const vp of viewports) {
      await page.setViewportSize(vp);
      const overflowCatalog = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(overflowCatalog).toBe(false);
    }
    await signOut(page);

    await signIn(page, 'custodian@cpe.kmutt.ac.th');
    for (const vp of viewports) {
      await page.setViewportSize(vp);
      const overflowDesk = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(overflowDesk).toBe(false);
    }
    await signOut(page);
  });

  test('UI-S3-02: Custodian can read Analytics without overflow and Borrower cannot access it', async ({ page }) => {
    await signIn(page, 'custodian@cpe.kmutt.ac.th');
    const reportResponse = page.waitForResponse((response) =>
      new URL(response.url()).pathname === '/api/v1/custodian/reports/summary'
    );
    await page.getByRole('button', { name: 'Analytics', exact: true }).click();
    const report = await reportResponse;
    expect(report.status()).toBe(200);

    const panel = page.getByRole('region', { name: 'Custodian Analytics' });
    await expect(panel.getByText('Utilization', { exact: true })).toBeVisible();
    await expect(panel.getByText('Overdue loans', { exact: true })).toBeVisible();
    await expect(panel.getByRole('heading', { name: 'Top borrowed equipment' })).toBeVisible();

    for (const viewport of [{ width: 375, height: 812 }, { width: 768, height: 1024 }, { width: 1280, height: 800 }]) {
      await page.setViewportSize(viewport);
      await expect(page.getByRole('button', { name: 'Analytics', exact: true })).toBeInViewport();
      await expect(panel).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }

    await signOut(page);
    await signIn(page, borrowerEmail);
    await expect(page.getByRole('button', { name: /sign out/i })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Analytics', exact: true })).toHaveCount(0);
  });
});
