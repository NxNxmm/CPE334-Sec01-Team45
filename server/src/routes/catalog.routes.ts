import { Router } from 'express';
import { requireAuth, requireRole } from '../middlewares/auth.middleware.js';
import { ItemStatus, Prisma, Role } from '@prisma/client';
import { prisma } from '../prisma.js';
import { getLoanPolicyForCategory } from '../domain/loan-policy.js';

export const catalogRouter = Router();
const catalogRoles = [Role.BORROWER, Role.CUSTODIAN];
const ALLOWED_STATUSES = new Set<string>(Object.values(ItemStatus));

catalogRouter.get('/', requireAuth, requireRole(catalogRoles), async (req, res) => {
  const rawSearch = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const rawCategory = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const rawStatus = typeof req.query.status === 'string' ? req.query.status.trim() : '';

  if (rawStatus && rawStatus.toUpperCase() !== 'ALL' && !ALLOWED_STATUSES.has(rawStatus)) {
    res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_STATUS_FILTER',
        message: 'Status filter must be one of AVAILABLE, RESERVED, CHECKED_OUT, MAINTENANCE, or RETIRED.',
        details: null,
      },
      meta: { timestamp: new Date().toISOString() },
    });
    return;
  }

  const where: Prisma.EquipmentItemWhereInput = {};
  if (rawSearch) {
    where.OR = [
      { name: { contains: rawSearch, mode: 'insensitive' } },
      { assetTag: { contains: rawSearch, mode: 'insensitive' } },
      { modelNumber: { contains: rawSearch, mode: 'insensitive' } },
      { description: { contains: rawSearch, mode: 'insensitive' } },
    ];
  }
  if (rawCategory && rawCategory.toUpperCase() !== 'ALL') {
    where.category = { equals: rawCategory, mode: 'insensitive' };
  }
  if (rawStatus && rawStatus.toUpperCase() !== 'ALL') {
    where.status = rawStatus as ItemStatus;
  }

  try {
    const [items, categoryRows] = await Promise.all([
      prisma.equipmentItem.findMany({
        where,
        orderBy: [{ category: 'asc' }, { assetTag: 'asc' }],
        select: {
          id: true,
          assetTag: true,
          name: true,
          category: true,
          modelNumber: true,
          condition: true,
          status: true,
        },
      }),
      prisma.equipmentItem.findMany({
        distinct: ['category'],
        orderBy: { category: 'asc' },
        select: { category: true },
      }),
    ]);

    const itemsWithPolicy = items.map((item) => ({
      ...item,
      loanPolicy: getLoanPolicyForCategory(item.category),
    }));

    const categories = categoryRows.map((entry) => entry.category);

    res.status(200).json({
      success: true,
      data: itemsWithPolicy,
      meta: {
        total: itemsWithPolicy.length,
        categories,
        timestamp: new Date().toISOString(),
      },
    });
  } catch (_error) {
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Unable to load the equipment catalog.', details: null },
      meta: { timestamp: new Date().toISOString() },
    });
  }
});

catalogRouter.get('/:id', requireAuth, requireRole(catalogRoles), async (req, res) => {
  const itemId = String(req.params.id);
  try {
    const item = await prisma.equipmentItem.findUnique({
      where: { id: itemId },
      select: {
        id: true,
        assetTag: true,
        name: true,
        category: true,
        modelNumber: true,
        serialNumber: true,
        description: true,
        condition: true,
        status: true,
        createdAt: true,
      },
    });

    if (!item) {
      res.status(404).json({
        success: false,
        error: { code: 'ITEM_NOT_FOUND', message: `Equipment asset with ID ${itemId} was not found.`, details: null },
        meta: { timestamp: new Date().toISOString() },
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: {
        ...item,
        loanPolicy: getLoanPolicyForCategory(item.category),
      },
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (_error) {
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Unable to load equipment details.', details: null },
      meta: { timestamp: new Date().toISOString() },
    });
  }
});
