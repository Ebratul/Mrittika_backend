import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { AppError } from '../errors/app-error.js';
import { ErrorCode } from '../errors/error-code.js';
import { createValidationPipe } from './validation.pipe.js';

const schema = z.object({
  name: z.string().min(1),
  address: z.object({ zone: z.string() }),
  items: z.array(z.object({ qty: z.int().positive() })),
});

describe('createValidationPipe', () => {
  const pipe = createValidationPipe();
  const metadata = { type: 'body' as const, schema };

  it('returns the parsed value when the input is valid', async () => {
    const input = { name: 'Rahim', address: { zone: 'Kotowali' }, items: [{ qty: 2 }] };
    await expect(pipe.transform(input, metadata)).resolves.toEqual(input);
  });

  it('throws VALIDATION_FAILED with dotted field paths', async () => {
    const result = pipe.transform({ name: '', address: {}, items: [{ qty: 0 }] }, metadata);
    await expect(result).rejects.toBeInstanceOf(AppError);
    const error = (await result.catch((caught: unknown) => caught)) as AppError;
    expect(error.code).toBe(ErrorCode.VALIDATION_FAILED);
    expect(error.getStatus()).toBe(400);
    expect((error.details as { path: string }[]).map((detail) => detail.path)).toEqual([
      'name',
      'address.zone',
      'items.0.qty',
    ]);
  });
});
