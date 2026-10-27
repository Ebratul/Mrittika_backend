import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import { Public } from '../decorators/public.decorator.js';
import { CACHE_TAG_PATTERN, STATIC_TAGS } from './cache-tags.js';
import { CacheVersionService } from './cache-version.service.js';

const versionsQuerySchema = z
  .object({
    tags: z
      .string()
      .max(2000)
      .optional()
      .transform((value) =>
        value
          ?.split(',')
          .map((tag) => tag.trim())
          .filter(Boolean),
      )
      .pipe(z.array(z.string().regex(CACHE_TAG_PATTERN, 'unknown cache tag')).max(50).optional())
      .meta({
        description: 'Comma-separated tags; default all static tags',
        example: 'products,product:beef-shahi-dala',
      }),
  })
  .strict();

const versionsSchema = z
  .record(z.string(), z.int())
  .meta({ example: { products: 12, 'product:beef-shahi-dala': 3 } });

@ApiTags('cache')
@Public()
@Controller('cache')
export class CacheController {
  constructor(private readonly versions: CacheVersionService) {}

  @Get('versions')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Current version of each revalidation tag',
    description: 'A tag whose number changed since the page was rendered has stale content.',
  })
  @ApiOkResponse({ description: 'Tag → version', standardSchema: versionsSchema })
  get(
    @Query({ schema: versionsQuerySchema }) query: z.infer<typeof versionsQuerySchema>,
  ): Promise<Record<string, number>> {
    return this.versions.versions(query.tags ?? STATIC_TAGS);
  }
}
