import type { NextFunction, Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';

import {
  REQUEST_ID_HEADER,
  requestIdMiddleware,
  resolveRequestId,
} from './request-id.middleware.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('resolveRequestId', () => {
  it('keeps a well-formed incoming id', () => {
    expect(resolveRequestId('order-MCS_000001.retry-2')).toBe('order-MCS_000001.retry-2');
  });

  it.each([undefined, '', 'has space', 'semi;colon', 'x'.repeat(129), ['a', 'b']])(
    'replaces %o with a UUID',
    (incoming) => {
      expect(resolveRequestId(incoming)).toMatch(UUID);
    },
  );
});

describe('requestIdMiddleware', () => {
  it('normalises the request header and echoes it on the response', () => {
    const req = { headers: { [REQUEST_ID_HEADER]: 'bad id' } } as unknown as Request;
    const setHeader = vi.fn();
    const res = { setHeader } as unknown as Response;
    const next = vi.fn() as NextFunction;

    requestIdMiddleware(req, res, next);

    const id = req.headers[REQUEST_ID_HEADER];
    expect(id).toMatch(UUID);
    expect(setHeader).toHaveBeenCalledWith(REQUEST_ID_HEADER, id);
    expect(next).toHaveBeenCalledOnce();
  });
});
