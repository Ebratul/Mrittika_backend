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
  Put,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { z } from 'zod';

import { Permissions } from '../../common/auth/decorators.js';
import { Permission } from '../../common/auth/permissions.js';
import { ApiPaginated } from '../../common/decorators/api-paginated.decorator.js';
import { idParamSchema } from '../../common/dto/fields.js';
import type { Paginated } from '../../common/dto/paginated.js';
import { type ReorderBody, reorderSchema } from '../../common/reorder.js';
import { AuditAction, AuditEntity } from '../audit/audit-actions.js';
import { Audited } from '../audit/audited.decorator.js';
import { ApiErrors } from '../auth/api-docs.js';
import { imageUpload } from '../media/image-upload.js';
import type { UploadedImage } from '../media/media.interface.js';
import { uploadBody } from '../media/media.schemas.js';
import { adminImageSchema, adminProductSchema } from './admin-catalog.schemas.js';
import type {
  AdminProduct,
  AdminProductListQuery,
  BulkPriceBody,
  BulkPriceRow,
  ProductCreate,
  ProductUpdate,
} from './catalog.interface.js';
import {
  adminProductListQuerySchema,
  bulkPriceRowSchema,
  bulkPriceSchema,
  imageUpdateSchema,
  imageUploadFieldsSchema,
  productCreateSchema,
  productReorderSchema,
  productUpdateSchema,
  stockStatusSchema,
} from './catalog.schemas.js';
import { ProductsService } from './products.service.js';

type Image = AdminProduct['images'][number];

@ApiTags('admin: catalog')
@ApiBearerAuth('staff')
@Permissions(Permission.CatalogWrite)
@ApiErrors([401, 'UNAUTHORIZED'], [403, 'FORBIDDEN (needs catalog:write)'])
@Controller('admin/products')
export class AdminProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  @ApiOperation({ summary: 'Products, including inactive ones' })
  @ApiPaginated(adminProductSchema)
  list(
    @Query({ schema: adminProductListQuerySchema }) query: AdminProductListQuery,
  ): Promise<Paginated<AdminProduct>> {
    return this.products.list(query);
  }

  @Post()
  @Audited(AuditAction.CatalogCreate, AuditEntity.Product)
  @ApiOperation({
    summary: 'Create a product with its variants and dala contents',
    description:
      'One transaction. Dalas need variants (2, 3, 4, 6, 8 or 10 persons) and no basePrice; items and combos need basePrice and no variants. Labels default to "৬ জনের" / "6 persons", SKUs to <SLUG>-<persons>.',
  })
  @ApiCreatedResponse({ description: 'Created', standardSchema: adminProductSchema })
  @ApiErrors(
    [409, 'CONFLICT: slug or SKU taken'],
    [422, 'UNPROCESSABLE: pricing rules or unknown category'],
  )
  create(@Body({ schema: productCreateSchema }) body: ProductCreate): Promise<AdminProduct> {
    return this.products.create(body);
  }

  @Patch('reorder')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited(AuditAction.CatalogReorder, AuditEntity.Product)
  @ApiOperation({ summary: 'Reorder the products of one category' })
  @ApiNoContentResponse({ description: 'Reordered' })
  @ApiErrors([400, 'VALIDATION_FAILED: ids must be exactly the category’s products'])
  reorder(
    @Body({ schema: productReorderSchema }) body: z.infer<typeof productReorderSchema>,
  ): Promise<void> {
    return this.products.reorder(body.categoryId, body.ids);
  }

  @Post('bulk-price/preview')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Preview a bulk price change', description: 'Nothing is written.' })
  @ApiOkResponse({ description: 'Old and new prices', standardSchema: z.array(bulkPriceRowSchema) })
  preview(@Body({ schema: bulkPriceSchema }) body: BulkPriceBody): Promise<BulkPriceRow[]> {
    return this.products.preview(body);
  }

  @Post('bulk-price/apply')
  @HttpCode(HttpStatus.OK)
  @Audited(AuditAction.ProductBulkPrice, AuditEntity.Product)
  @ApiOperation({
    summary: 'Apply a bulk price change',
    description: 'Writes exactly what preview shows, in one transaction.',
  })
  @ApiOkResponse({ description: 'Changed prices', standardSchema: z.array(bulkPriceRowSchema) })
  apply(@Body({ schema: bulkPriceSchema }) body: BulkPriceBody): Promise<BulkPriceRow[]> {
    return this.products.apply(body);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One product with variants, contents and images' })
  @ApiOkResponse({ description: 'Product', standardSchema: adminProductSchema })
  @ApiErrors([404, 'NOT_FOUND'])
  get(@Param('id', { schema: idParamSchema }) id: string): Promise<AdminProduct> {
    return this.products.get(id);
  }

  @Patch(':id')
  @Audited(AuditAction.CatalogUpdate, AuditEntity.Product)
  @ApiOperation({
    summary: 'Update a product',
    description:
      'variants and components, when sent, replace the current lists; removed variants are kept for order history.',
  })
  @ApiOkResponse({ description: 'Updated', standardSchema: adminProductSchema })
  @ApiErrors([404, 'NOT_FOUND'], [409, 'CONFLICT'], [422, 'UNPROCESSABLE'])
  update(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: productUpdateSchema }) body: ProductUpdate,
  ): Promise<AdminProduct> {
    return this.products.update(id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited(AuditAction.CatalogDelete, AuditEntity.Product)
  @ApiOperation({ summary: 'Remove a product (kept for order history)' })
  @ApiNoContentResponse({ description: 'Removed' })
  @ApiErrors([404, 'NOT_FOUND'])
  remove(@Param('id', { schema: idParamSchema }) id: string): Promise<void> {
    return this.products.remove(id);
  }

  @Post(':id/duplicate')
  @Audited(AuditAction.ProductDuplicate, AuditEntity.Product)
  @ApiOperation({
    summary: 'Copy a product',
    description: 'The copy is inactive, named "(কপি)", and has no images.',
  })
  @ApiCreatedResponse({ description: 'The copy', standardSchema: adminProductSchema })
  @ApiErrors([404, 'NOT_FOUND'])
  duplicate(@Param('id', { schema: idParamSchema }) id: string): Promise<AdminProduct> {
    return this.products.duplicate(id);
  }

  @Patch(':id/stock-status')
  @Audited(AuditAction.ProductStockStatus, AuditEntity.Product)
  @ApiOperation({ summary: 'Set in stock / out of stock / pre-order' })
  @ApiOkResponse({ description: 'Updated', standardSchema: adminProductSchema })
  @ApiErrors([404, 'NOT_FOUND'])
  stockStatus(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: stockStatusSchema }) body: z.infer<typeof stockStatusSchema>,
  ): Promise<AdminProduct> {
    return this.products.setStockStatus(id, body.stockStatus);
  }

  @Post(':id/images')
  @UseInterceptors(FileInterceptor('file', imageUpload))
  @Audited(AuditAction.ImageAdd, AuditEntity.ProductImage)
  @ApiConsumes('multipart/form-data')
  @ApiBody(uploadBody({ alt: { type: 'string', description: 'Alt text' } }))
  @ApiOperation({
    summary: 'Upload a product image',
    description:
      'jpg, png or webp up to 5 MB, checked by content. Stored as WebP 400/800/1600 px without metadata.',
  })
  @ApiCreatedResponse({ description: 'Image', standardSchema: adminImageSchema })
  @ApiErrors(
    [400, 'VALIDATION_FAILED: no file'],
    [404, 'NOT_FOUND'],
    [413, 'PAYLOAD_TOO_LARGE'],
    [422, 'UNPROCESSABLE: not a jpg, png or webp'],
    [503, 'MEDIA_NOT_CONFIGURED'],
  )
  addImage(
    @Param('id', { schema: idParamSchema }) id: string,
    @UploadedFile() file: UploadedImage | undefined,
    @Body({ schema: imageUploadFieldsSchema }) body: z.infer<typeof imageUploadFieldsSchema>,
  ): Promise<Image> {
    return this.products.addImage(id, file, body.alt);
  }

  @Patch(':id/images/reorder')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited(AuditAction.ImageReorder, AuditEntity.Product)
  @ApiOperation({ summary: 'Reorder product images (the first is the card image)' })
  @ApiNoContentResponse({ description: 'Reordered' })
  reorderImages(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: reorderSchema }) body: ReorderBody,
  ): Promise<void> {
    return this.products.reorderImages(id, body.ids);
  }

  @Put(':id/images/:imageId')
  @Audited(AuditAction.ImageUpdate, AuditEntity.ProductImage)
  @ApiOperation({ summary: 'Change the alt text of an image' })
  @ApiOkResponse({ description: 'Image', standardSchema: adminImageSchema })
  @ApiErrors([404, 'NOT_FOUND'])
  updateImage(
    @Param('id', { schema: idParamSchema }) id: string,
    @Param('imageId', { schema: idParamSchema }) imageId: string,
    @Body({ schema: imageUpdateSchema }) body: z.infer<typeof imageUpdateSchema>,
  ): Promise<Image> {
    return this.products.updateImage(id, imageId, body.alt);
  }

  @Delete(':id/images/:imageId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited(AuditAction.ImageDelete, AuditEntity.ProductImage)
  @ApiOperation({ summary: 'Delete an image and all its stored sizes' })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiErrors([404, 'NOT_FOUND'])
  removeImage(
    @Param('id', { schema: idParamSchema }) id: string,
    @Param('imageId', { schema: idParamSchema }) imageId: string,
  ): Promise<void> {
    return this.products.removeImage(id, imageId);
  }
}
