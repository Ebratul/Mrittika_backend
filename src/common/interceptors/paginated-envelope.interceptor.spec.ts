import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { lastValueFrom, of } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { Paginated } from '../dto/paginated.js';
import { PaginatedEnvelopeInterceptor } from './paginated-envelope.interceptor.js';

const context = {} as ExecutionContext;

function run(value: unknown): Promise<unknown> {
  const next: CallHandler = { handle: () => of(value) };
  return lastValueFrom(new PaginatedEnvelopeInterceptor().intercept(context, next));
}

describe('PaginatedEnvelopeInterceptor', () => {
  it('wraps Paginated results in data and meta', async () => {
    await expect(run(new Paginated(['a', 'b'], 25, 2, 12))).resolves.toEqual({
      data: ['a', 'b'],
      meta: { page: 2, pageSize: 12, total: 25, totalPages: 3 },
    });
  });

  it('reports zero pages for an empty result', async () => {
    await expect(run(new Paginated([], 0, 1, 12))).resolves.toEqual({
      data: [],
      meta: { page: 1, pageSize: 12, total: 0, totalPages: 0 },
    });
  });

  it('leaves single resources untouched', async () => {
    const resource = { id: 1, nameBn: 'বিফ শাহী ডালা' };
    await expect(run(resource)).resolves.toBe(resource);
  });
});
