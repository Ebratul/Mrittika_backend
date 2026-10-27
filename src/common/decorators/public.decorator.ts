import { SetMetadata } from '@nestjs/common';

// Every route needs a token unless it carries this; AuthGuard reads it.
export const IS_PUBLIC_KEY = 'isPublic';

export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC_KEY, true);
