import { applyDecorators } from '@nestjs/common';
import { ApiOkResponse } from '@nestjs/swagger';
import { z } from 'zod';

import { paginationMetaSchema } from '../dto/pagination-query.dto.js';

function paginatedSchema<T extends z.ZodType>(item: T) {
  return z.object({ data: z.array(item), meta: paginationMetaSchema });
}

export function ApiPaginated(
  item: z.ZodType,
  description = 'One page of results',
): MethodDecorator {
  return applyDecorators(ApiOkResponse({ description, standardSchema: paginatedSchema(item) }));
}
