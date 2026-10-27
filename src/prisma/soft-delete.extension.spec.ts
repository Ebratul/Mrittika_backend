import { describe, expect, it } from 'vitest';

import { INCLUDE_DELETED, liveRowsOnly, ONLY_DELETED } from './soft-delete.extension.js';

const noArgs = undefined as { where?: Record<string, unknown> } | undefined;

describe('liveRowsOnly', () => {
  it('adds deletedAt: null to reads of soft-deletable models', () => {
    expect(liveRowsOnly('Product', 'findMany', { where: { isActive: true } })).toEqual({
      where: { isActive: true, deletedAt: null },
    });
  });

  it('filters reads without arguments', () => {
    expect(liveRowsOnly('Category', 'count', noArgs)).toEqual({ where: { deletedAt: null } });
  });

  it.each([
    'findUnique',
    'findUniqueOrThrow',
    'findFirst',
    'findFirstOrThrow',
    'aggregate',
    'groupBy',
  ])('filters %s', (operation) => {
    expect(liveRowsOnly('Customer', operation, { where: { phone: '01700000001' } })).toEqual({
      where: { phone: '01700000001', deletedAt: null },
    });
  });

  it('leaves the query alone when the caller sets deletedAt', () => {
    const includeAll = { where: { ...INCLUDE_DELETED, slug: 'dala' } };
    const onlyDeleted = { where: { ...ONLY_DELETED } };
    expect(liveRowsOnly('Category', 'findMany', includeAll)).toBe(includeAll);
    expect(liveRowsOnly('Category', 'findMany', onlyDeleted)).toBe(onlyDeleted);
  });

  it('still filters when deletedAt only appears inside AND or OR', () => {
    const where = { OR: [{ deletedAt: { not: null } }, { slug: 'dala' }] };
    expect(liveRowsOnly('Category', 'findMany', { where })).toEqual({
      where: { ...where, deletedAt: null },
    });
  });

  it('ignores writes', () => {
    const args = { where: { id: 'x' } };
    expect(liveRowsOnly('Product', 'update', args)).toBe(args);
    expect(liveRowsOnly('Product', 'deleteMany', args)).toBe(args);
  });

  it('ignores models without deletedAt', () => {
    const args = { where: { orderNo: 'MCS-000001' } };
    expect(liveRowsOnly('Order', 'findUnique', args)).toBe(args);
    expect(liveRowsOnly('AuditLog', 'findMany', noArgs)).toBeUndefined();
  });
});
