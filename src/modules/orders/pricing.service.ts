import { HttpStatus, Injectable } from '@nestjs/common';

import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { Prisma, ProductKind, StockStatus } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ZERO } from './order-money.js';
import type { CartLine } from './orders.schemas.js';

type Decimal = Prisma.Decimal;

/** One order line as it will be stored: catalog links, name and label snapshots, server prices. */
export interface PricedLine {
  productId: string | null;
  variantId: string | null;
  setMenuId: string | null;
  nameBn: string;
  nameEn: string | null;
  variantLabelBn: string | null;
  variantLabelEn: string | null;
  persons: number | null;
  quantity: number;
  unitPrice: Decimal;
  lineTotal: Decimal;
}

export interface PricedCart {
  lines: PricedLine[];
  subtotal: Decimal;
  /** The longest lead time any product in the cart asks for, beyond the site setting. */
  productLeadHours: number;
}

interface Problem {
  index: number;
  reason: string;
  minQty?: number;
}

const LIVE = { isActive: true, deletedAt: null } as const;

function isLiveCategory(category: {
  isActive: boolean;
  deletedAt: Date | null;
  parent: { isActive: boolean; deletedAt: Date | null } | null;
}): boolean {
  const live = (c: { isActive: boolean; deletedAt: Date | null }) => c.isActive && !c.deletedAt;
  return live(category) && (!category.parent || live(category.parent));
}

@Injectable()
export class PricingService {
  constructor(private readonly prisma: PrismaService) {}

  /** Prices every line from the database; client prices are never read. Unavailable lines → 422. */
  async price(lines: readonly CartLine[]): Promise<PricedCart> {
    this.assertNoDuplicates(lines);
    const productIds = lines.flatMap((line) => (line.productId ? [line.productId] : []));
    const setMenuIds = lines.flatMap((line) => (line.setMenuId ? [line.setMenuId] : []));
    const [products, setMenus] = await Promise.all([
      this.prisma.db.product.findMany({
        where: { id: { in: productIds } },
        include: {
          variants: { where: LIVE },
          category: { include: { parent: { select: { isActive: true, deletedAt: true } } } },
        },
      }),
      this.prisma.db.setMenu.findMany({ where: { id: { in: setMenuIds } } }),
    ]);
    const productById = new Map(products.map((product) => [product.id, product]));
    const setMenuById = new Map(setMenus.map((menu) => [menu.id, menu]));

    const problems: Problem[] = [];
    const priced: PricedLine[] = [];
    let productLeadHours = 0;
    for (const [index, line] of lines.entries()) {
      if (line.setMenuId) {
        const menu = setMenuById.get(line.setMenuId);
        if (!menu?.isActive) {
          problems.push({ index, reason: 'not available' });
          continue;
        }
        if (line.quantity < menu.minQty) {
          problems.push({ index, reason: 'below the minimum quantity', minQty: menu.minQty });
          continue;
        }
        priced.push({
          productId: null,
          variantId: null,
          setMenuId: menu.id,
          nameBn: menu.nameBn,
          nameEn: menu.nameEn,
          variantLabelBn: null,
          variantLabelEn: null,
          persons: line.quantity,
          quantity: line.quantity,
          unitPrice: menu.pricePerPerson,
          lineTotal: menu.pricePerPerson.times(line.quantity),
        });
        continue;
      }
      const product = line.productId ? productById.get(line.productId) : undefined;
      if (!product?.isActive || !isLiveCategory(product.category)) {
        problems.push({ index, reason: 'not available' });
        continue;
      }
      if (product.stockStatus === StockStatus.OUT_OF_STOCK) {
        problems.push({ index, reason: 'out of stock' });
        continue;
      }
      productLeadHours = Math.max(productLeadHours, product.minLeadHours ?? 0);
      if (product.kind === ProductKind.DALA) {
        const variant = product.variants.find((candidate) => candidate.id === line.variantId);
        if (!variant) {
          problems.push({ index, reason: 'choose one of the offered sizes' });
          continue;
        }
        priced.push({
          productId: product.id,
          variantId: variant.id,
          setMenuId: null,
          nameBn: product.nameBn,
          nameEn: product.nameEn,
          variantLabelBn: variant.labelBn,
          variantLabelEn: variant.labelEn,
          persons: variant.persons,
          quantity: line.quantity,
          unitPrice: variant.price,
          lineTotal: variant.price.times(line.quantity),
        });
        continue;
      }
      if (line.variantId || !product.basePrice) {
        problems.push({
          index,
          reason: line.variantId ? 'this item has no sizes' : 'not available',
        });
        continue;
      }
      priced.push({
        productId: product.id,
        variantId: null,
        setMenuId: null,
        nameBn: product.nameBn,
        nameEn: product.nameEn,
        variantLabelBn: null,
        variantLabelEn: null,
        persons: null,
        quantity: line.quantity,
        unitPrice: product.basePrice,
        lineTotal: product.basePrice.times(line.quantity),
      });
    }
    if (problems.length > 0) {
      throw new AppError(
        ErrorCode.ITEM_UNAVAILABLE,
        'Some items cannot be ordered',
        HttpStatus.UNPROCESSABLE_ENTITY,
        problems.map((problem) => ({ path: `items.${String(problem.index)}`, ...problem })),
      );
    }
    const subtotal = priced.reduce((sum, line) => sum.plus(line.lineTotal), ZERO);
    return { lines: priced, subtotal, productLeadHours };
  }

  private assertNoDuplicates(lines: readonly CartLine[]): void {
    const seen = new Set<string>();
    for (const [index, line] of lines.entries()) {
      const key = line.setMenuId ?? `${line.productId ?? ''}/${line.variantId ?? ''}`;
      if (seen.has(key)) {
        throw new AppError(
          ErrorCode.VALIDATION_FAILED,
          'The same item appears twice; change its quantity instead',
          HttpStatus.BAD_REQUEST,
          [{ path: `items.${String(index)}`, message: 'duplicate line' }],
        );
      }
      seen.add(key);
    }
  }
}
