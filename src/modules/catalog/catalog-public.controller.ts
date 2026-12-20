import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';

import { CacheTag } from '../../common/cache/cache-tags.js';
import { PublicCache } from '../../common/cache/public-cache.js';
import { ApiPaginated } from '../../common/decorators/api-paginated.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { slugParamSchema } from '../../common/dto/fields.js';
import type { Paginated } from '../../common/dto/paginated.js';
import { ApiErrors } from '../auth/api-docs.js';
import type {
  CategoryNode,
  LocaleQuery,
  ProductCard,
  ProductDetail,
  ProductListQuery,
} from './catalog.interface.js';
import {
  categoryTreeSchema,
  localeQuerySchema,
  productCardSchema,
  productDetailSchema,
  productListQuerySchema,
} from './catalog.schemas.js';
import { CatalogPublicService } from './catalog-public.service.js';

@ApiTags('catalog')
@Public()
@Controller()
export class CatalogPublicController {
  constructor(private readonly catalog: CatalogPublicService) {}

  @Get('categories')
  @PublicCache(CacheTag.Categories)
  @ApiOperation({
    summary: 'Active category tree with product counts (children included in the parent count)',
  })
  @ApiOkResponse({ description: 'Categories', standardSchema: categoryTreeSchema })
  categories(@Query({ schema: localeQuerySchema }) query: LocaleQuery): Promise<CategoryNode[]> {
    return this.catalog.categories(query.locale);
  }

  @Get('products')
  @PublicCache(CacheTag.Products)
  @ApiOperation({
    summary: 'Product listing',
    description:
      'Filters combine. `persons` keeps dalas offered for that party size; prices compare the "from" price (cheapest variant or base price); `q` matches Bangla or English names by similarity and substring.',
  })
  @ApiPaginated(productCardSchema)
  @ApiErrors([400, 'VALIDATION_FAILED'])
  products(
    @Query({ schema: productListQuerySchema }) query: ProductListQuery,
  ): Promise<Paginated<ProductCard>> {
    return this.catalog.products(query);
  }

  @Get('products/:slug')
  @PublicCache(CacheTag.Products, 'product::slug')
  @ApiOperation({ summary: 'Product with images, variants, dala contents and related items' })
  @ApiParam({ name: 'slug', example: 'beef-shahi-dala' })
  @ApiOkResponse({ description: 'Product', standardSchema: productDetailSchema })
  @ApiErrors([404, 'NOT_FOUND'])
  product(
    @Param('slug', { schema: slugParamSchema }) slug: string,
    @Query({ schema: localeQuerySchema }) query: LocaleQuery,
  ): Promise<ProductDetail> {
    return this.catalog.product(slug, query.locale);
  }
}
