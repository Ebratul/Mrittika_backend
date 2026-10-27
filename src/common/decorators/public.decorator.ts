import { SetMetadata } from '@nestjs/common';

// Read by the auth guard added in Phase 4; until then every route is reachable.
export const IS_PUBLIC_KEY = 'isPublic';

export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC_KEY, true);
