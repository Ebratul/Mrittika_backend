import type { Request } from 'express';

import type { ClientMeta } from './auth.interface.js';

/** The client IP honours TRUST_PROXY (Express `trust proxy`). */
export function clientMeta(request: Request): ClientMeta {
  return { ip: request.ip ?? null, userAgent: request.get('user-agent') ?? null };
}
