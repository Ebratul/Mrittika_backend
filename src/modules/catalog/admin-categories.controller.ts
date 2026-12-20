import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { z } from 'zod';

import { Permissions } from '../../common/auth/decorators.js';
import { Permission } from '../../common/auth/permissions.js';
import { idParamSchema } from '../../common/dto/fields.js';
import { AuditAction, AuditEntity } from '../audit/audit-actions.js';
import { Audited } from '../audit/audited.decorator.js';
import { ApiErrors } from '../auth/api-docs.js';
import { adminCategorySchema } from './admin-catalog.schemas.js';
import type { AdminCategory, CategoryUpdate, CategoryWrite } from './catalog.interface.js';
import {
  categoryReorderSchema,
  categoryUpdateSchema,
  categoryWriteSchema,
} from './catalog.schemas.js';
import { CategoriesService } from './categories.service.js';

@ApiTags('admin: catalog')
@ApiBearerAuth('staff')
@Permissions(Permission.CatalogWrite)
@ApiErrors([401, 'UNAUTHORIZED'], [403, 'FORBIDDEN (needs catalog:write)'])
@Controller('admin/categories')
export class AdminCategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  @ApiOperation({ summary: 'All categories, including inactive ones' })
  @ApiOkResponse({ description: 'Categories', standardSchema: z.array(adminCategorySchema) })
  list(): Promise<AdminCategory[]> {
    return this.categories.list();
  }

  @Post()
  @Audited(AuditAction.CatalogCreate, AuditEntity.Category)
  @ApiOperation({
    summary: 'Create a category',
    description: 'The slug comes from nameEn, else the transliterated nameBn.',
  })
  @ApiCreatedResponse({ description: 'Created', standardSchema: adminCategorySchema })
  @ApiErrors([409, 'CONFLICT: slug taken'], [422, 'UNPROCESSABLE: parent rules'])
  create(@Body({ schema: categoryWriteSchema }) body: CategoryWrite): Promise<AdminCategory> {
    return this.categories.create(body);
  }

  @Patch('reorder')
  @HttpCode(HttpStatus.OK)
  @Audited(AuditAction.CatalogReorder, AuditEntity.Category)
  @ApiOperation({ summary: 'Reorder the categories under one parent (null = top level)' })
  @ApiOkResponse({
    description: 'All categories in the new order',
    standardSchema: z.array(adminCategorySchema),
  })
  @ApiErrors([400, 'VALIDATION_FAILED: ids must be exactly the siblings'])
  reorder(
    @Body({ schema: categoryReorderSchema }) body: z.infer<typeof categoryReorderSchema>,
  ): Promise<AdminCategory[]> {
    return this.categories.reorder(body.parentId, body.ids);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One category' })
  @ApiOkResponse({ description: 'Category', standardSchema: adminCategorySchema })
  @ApiErrors([404, 'NOT_FOUND'])
  get(@Param('id', { schema: idParamSchema }) id: string): Promise<AdminCategory> {
    return this.categories.get(id);
  }

  @Patch(':id')
  @Audited(AuditAction.CatalogUpdate, AuditEntity.Category)
  @ApiOperation({
    summary: 'Update a category',
    description: 'The slug stays unless regenerateSlug is true or a slug is given.',
  })
  @ApiOkResponse({ description: 'Updated', standardSchema: adminCategorySchema })
  @ApiErrors([404, 'NOT_FOUND'], [409, 'CONFLICT'], [422, 'UNPROCESSABLE'])
  update(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: categoryUpdateSchema }) body: CategoryUpdate,
  ): Promise<AdminCategory> {
    return this.categories.update(id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited(AuditAction.CatalogDelete, AuditEntity.Category)
  @ApiOperation({ summary: 'Remove an empty category' })
  @ApiNoContentResponse({ description: 'Removed' })
  @ApiErrors([404, 'NOT_FOUND'], [409, 'CONFLICT: still has products or sub-categories'])
  remove(@Param('id', { schema: idParamSchema }) id: string): Promise<void> {
    return this.categories.remove(id);
  }
}
