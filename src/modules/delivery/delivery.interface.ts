import type { z } from 'zod';

import type {
  riderCreateSchema,
  riderSchema,
  riderUpdateSchema,
  zoneCreateSchema,
  zoneSchema,
  zoneUpdateSchema,
} from './delivery.schemas.js';

export type ZoneDto = z.infer<typeof zoneSchema>;

export type ZoneCreate = z.infer<typeof zoneCreateSchema>;

export type ZoneUpdate = z.infer<typeof zoneUpdateSchema>;

export type RiderDto = z.infer<typeof riderSchema>;

export type RiderCreate = z.infer<typeof riderCreateSchema>;

export type RiderUpdate = z.infer<typeof riderUpdateSchema>;
