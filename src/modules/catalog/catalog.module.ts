import { Module } from '@nestjs/common';

import { AdminCategoriesController } from './admin-categories.controller.js';
import { AdminProductsController } from './admin-products.controller.js';
import { CatalogPublicController } from './catalog-public.controller.js';
import { CatalogPublicService } from './catalog-public.service.js';
import { CategoriesService } from './categories.service.js';
import { ProductsService } from './products.service.js';

@Module({
  controllers: [CatalogPublicController, AdminCategoriesController, AdminProductsController],
  providers: [CatalogPublicService, CategoriesService, ProductsService],
})
export class CatalogModule {}
