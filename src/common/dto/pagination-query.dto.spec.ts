import { describe, expect, it } from 'vitest';

import { paginationQuerySchema } from './pagination-query.dto.js';

describe('paginationQuerySchema', () => {
  it('defaults to page 1 with 12 per page', () => {
    expect(paginationQuerySchema.parse({})).toEqual({ page: 1, pageSize: 12 });
  });

  it('coerces query-string values', () => {
    expect(paginationQuerySchema.parse({ page: '3', pageSize: '24' })).toEqual({
      page: 3,
      pageSize: 24,
    });
  });

  it.each(['9', '12', '18', '24', '50'])('accepts page size %s', (pageSize) => {
    expect(paginationQuerySchema.safeParse({ pageSize }).success).toBe(true);
  });

  it.each([
    { page: '0' },
    { page: '1.5' },
    { page: 'abc' },
    { pageSize: '10' },
    { pageSize: '100' },
  ])('rejects %o', (query) => {
    expect(paginationQuerySchema.safeParse(query).success).toBe(false);
  });
});
