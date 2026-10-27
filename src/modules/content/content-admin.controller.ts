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

import { CurrentUser, Permissions } from '../../common/auth/decorators.js';
import { Permission } from '../../common/auth/permissions.js';
import type { StaffPrincipal } from '../../common/auth/principal.js';
import { ApiPaginated } from '../../common/decorators/api-paginated.decorator.js';
import { idParamSchema, slugParamSchema } from '../../common/dto/fields.js';
import type { Paginated } from '../../common/dto/paginated.js';
import { type ReorderBody, reorderSchema } from '../../common/reorder.js';
import { AuditAction, AuditEntity } from '../audit/audit-actions.js';
import { Audited } from '../audit/audited.decorator.js';
import { ApiErrors } from '../auth/api-docs.js';
import { imageUpload } from '../media/image-upload.js';
import { uploadBody } from '../media/media.schemas.js';
import type { UploadedImage } from '../media/media.service.js';
import {
  type AdminReviewDto,
  adminReviewQuerySchema,
  adminReviewSchema,
  type AlbumCreate,
  albumCreateSchema,
  type AlbumUpdate,
  albumUpdateSchema,
  type BusinessProfileDto,
  businessProfileSchema,
  type BusinessProfileWrite,
  businessProfileWriteSchema,
  type GalleryAlbumDetail,
  galleryAlbumDetailSchema,
  type GalleryAlbumDto,
  galleryAlbumSchema,
  galleryImageCreateSchema,
  type GalleryImageDto,
  galleryImageSchema,
  galleryImageUpdateSchema,
  type HeroCreate,
  heroCreateSchema,
  type HeroSlideDto,
  heroSlideSchema,
  type HeroUpdate,
  heroUpdateSchema,
  type PageDto,
  pageSchema,
  type PageWrite,
  pageWriteSchema,
} from './content.schemas.js';
import { ContentService } from './content.service.js';
import { ReviewsService } from './reviews.service.js';
import { type SettingKey, settingKeySchema } from './settings.registry.js';
import { SettingsService } from './settings.service.js';

const UPLOAD_ERRORS: [number, string][] = [
  [400, 'VALIDATION_FAILED: no file'],
  [413, 'PAYLOAD_TOO_LARGE'],
  [422, 'UNPROCESSABLE: not a jpg, png or webp'],
  [503, 'MEDIA_NOT_CONFIGURED'],
];

@ApiTags('admin: content')
@ApiBearerAuth('staff')
@Permissions(Permission.ContentWrite)
@ApiErrors([401, 'UNAUTHORIZED'], [403, 'FORBIDDEN (needs content:write)'])
@Controller('admin')
export class ContentAdminController {
  constructor(
    private readonly content: ContentService,
    private readonly reviews: ReviewsService,
  ) {}

  // ─── Hero slides ────────────────────────────────────────────────────────────────────────────────

  @Get('hero-slides')
  @ApiOperation({ summary: 'All slides, including inactive ones' })
  @ApiOkResponse({ description: 'Slides', standardSchema: z.array(heroSlideSchema) })
  slides(): Promise<HeroSlideDto[]> {
    return this.content.slides('bn', true);
  }

  @Post('hero-slides')
  @Audited(AuditAction.ContentCreate, AuditEntity.HeroSlide)
  @ApiOperation({
    summary: 'Create a slide; upload its image with PUT /admin/hero-slides/:id/image',
  })
  @ApiCreatedResponse({ description: 'Created', standardSchema: heroSlideSchema })
  createSlide(@Body({ schema: heroCreateSchema }) body: HeroCreate): Promise<HeroSlideDto> {
    return this.content.createSlide(body);
  }

  @Patch('hero-slides/reorder')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited(AuditAction.ContentReorder, AuditEntity.HeroSlide)
  @ApiOperation({ summary: 'Reorder slides' })
  @ApiNoContentResponse({ description: 'Reordered' })
  reorderSlides(@Body({ schema: reorderSchema }) body: ReorderBody): Promise<void> {
    return this.content.reorderSlides(body.ids);
  }

  @Patch('hero-slides/:id')
  @Audited(AuditAction.ContentUpdate, AuditEntity.HeroSlide)
  @ApiOperation({ summary: 'Update a slide' })
  @ApiOkResponse({ description: 'Updated', standardSchema: heroSlideSchema })
  @ApiErrors([404, 'NOT_FOUND'])
  updateSlide(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: heroUpdateSchema }) body: HeroUpdate,
  ): Promise<HeroSlideDto> {
    return this.content.updateSlide(id, body);
  }

  @Put('hero-slides/:id/image')
  @UseInterceptors(FileInterceptor('file', imageUpload))
  @Audited(AuditAction.ImageAdd, AuditEntity.HeroSlide)
  @ApiConsumes('multipart/form-data')
  @ApiBody(uploadBody())
  @ApiOperation({ summary: 'Upload or replace the slide image (stored as WebP 400/800/1600 px)' })
  @ApiOkResponse({ description: 'Slide', standardSchema: heroSlideSchema })
  @ApiErrors([404, 'NOT_FOUND'], ...UPLOAD_ERRORS)
  slideImage(
    @Param('id', { schema: idParamSchema }) id: string,
    @UploadedFile() file: UploadedImage | undefined,
  ): Promise<HeroSlideDto> {
    return this.content.replaceSlideImage(id, file);
  }

  @Delete('hero-slides/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited(AuditAction.ContentDelete, AuditEntity.HeroSlide)
  @ApiOperation({ summary: 'Delete a slide and its image' })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiErrors([404, 'NOT_FOUND'])
  removeSlide(@Param('id', { schema: idParamSchema }) id: string): Promise<void> {
    return this.content.removeSlide(id);
  }

  // ─── Gallery ────────────────────────────────────────────────────────────────────────────────────

  @Get('gallery/albums')
  @ApiOperation({ summary: 'All albums, including inactive ones' })
  @ApiOkResponse({ description: 'Albums', standardSchema: z.array(galleryAlbumSchema) })
  albums(): Promise<GalleryAlbumDto[]> {
    return this.content.albums('bn', true);
  }

  @Post('gallery/albums')
  @Audited(AuditAction.ContentCreate, AuditEntity.GalleryAlbum)
  @ApiOperation({ summary: 'Create an album' })
  @ApiCreatedResponse({ description: 'Created', standardSchema: galleryAlbumDetailSchema })
  @ApiErrors([409, 'CONFLICT: slug taken'])
  createAlbum(@Body({ schema: albumCreateSchema }) body: AlbumCreate): Promise<GalleryAlbumDetail> {
    return this.content.createAlbum(body);
  }

  @Patch('gallery/albums/reorder')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited(AuditAction.ContentReorder, AuditEntity.GalleryAlbum)
  @ApiOperation({ summary: 'Reorder albums' })
  @ApiNoContentResponse({ description: 'Reordered' })
  reorderAlbums(@Body({ schema: reorderSchema }) body: ReorderBody): Promise<void> {
    return this.content.reorderAlbums(body.ids);
  }

  @Get('gallery/albums/:id')
  @ApiOperation({ summary: 'One album with its images' })
  @ApiOkResponse({ description: 'Album', standardSchema: galleryAlbumDetailSchema })
  @ApiErrors([404, 'NOT_FOUND'])
  album(@Param('id', { schema: idParamSchema }) id: string): Promise<GalleryAlbumDetail> {
    return this.content.album(id);
  }

  @Patch('gallery/albums/:id')
  @Audited(AuditAction.ContentUpdate, AuditEntity.GalleryAlbum)
  @ApiOperation({ summary: 'Update an album' })
  @ApiOkResponse({ description: 'Updated', standardSchema: galleryAlbumDetailSchema })
  @ApiErrors([404, 'NOT_FOUND'], [409, 'CONFLICT'])
  updateAlbum(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: albumUpdateSchema }) body: AlbumUpdate,
  ): Promise<GalleryAlbumDetail> {
    return this.content.updateAlbum(id, body);
  }

  @Delete('gallery/albums/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited(AuditAction.ContentDelete, AuditEntity.GalleryAlbum)
  @ApiOperation({ summary: 'Remove an album' })
  @ApiNoContentResponse({ description: 'Removed' })
  @ApiErrors([404, 'NOT_FOUND'])
  removeAlbum(@Param('id', { schema: idParamSchema }) id: string): Promise<void> {
    return this.content.removeAlbum(id);
  }

  @Post('gallery/albums/:id/images')
  @UseInterceptors(FileInterceptor('file', imageUpload))
  @Audited(AuditAction.ImageAdd, AuditEntity.GalleryImage)
  @ApiConsumes('multipart/form-data')
  @ApiBody(uploadBody({ captionBn: { type: 'string' }, captionEn: { type: 'string' } }))
  @ApiOperation({ summary: 'Upload an image into an album' })
  @ApiCreatedResponse({ description: 'Image', standardSchema: galleryImageSchema })
  @ApiErrors([404, 'NOT_FOUND'], ...UPLOAD_ERRORS)
  addImage(
    @Param('id', { schema: idParamSchema }) id: string,
    @UploadedFile() file: UploadedImage | undefined,
    @Body({ schema: galleryImageCreateSchema }) body: z.infer<typeof galleryImageCreateSchema>,
  ): Promise<GalleryImageDto> {
    return this.content.addImage(id, file, body.captionBn, body.captionEn);
  }

  @Patch('gallery/albums/:id/images/reorder')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited(AuditAction.ImageReorder, AuditEntity.GalleryAlbum)
  @ApiOperation({ summary: 'Reorder the images of an album' })
  @ApiNoContentResponse({ description: 'Reordered' })
  reorderImages(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: reorderSchema }) body: ReorderBody,
  ): Promise<void> {
    return this.content.reorderImages(id, body.ids);
  }

  @Patch('gallery/images/:id')
  @Audited(AuditAction.ImageUpdate, AuditEntity.GalleryImage)
  @ApiOperation({ summary: 'Change image captions' })
  @ApiOkResponse({ description: 'Image', standardSchema: galleryImageSchema })
  @ApiErrors([404, 'NOT_FOUND'])
  updateImage(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: galleryImageUpdateSchema }) body: z.infer<typeof galleryImageUpdateSchema>,
  ): Promise<GalleryImageDto> {
    return this.content.updateImage(id, body.captionBn, body.captionEn);
  }

  @Delete('gallery/images/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited(AuditAction.ImageDelete, AuditEntity.GalleryImage)
  @ApiOperation({ summary: 'Delete an image and all its stored sizes' })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiErrors([404, 'NOT_FOUND'])
  removeImage(@Param('id', { schema: idParamSchema }) id: string): Promise<void> {
    return this.content.removeImage(id);
  }

  // ─── Pages ──────────────────────────────────────────────────────────────────────────────────────

  @Get('pages')
  @ApiOperation({ summary: 'All static pages' })
  @ApiOkResponse({ description: 'Pages', standardSchema: z.array(pageSchema) })
  pages(): Promise<PageDto[]> {
    return this.content.pages();
  }

  @Put('pages/:slug')
  @Audited(AuditAction.ContentUpdate, AuditEntity.Page)
  @ApiOperation({ summary: 'Create or replace a page (Markdown bodies)' })
  @ApiOkResponse({ description: 'Page', standardSchema: pageSchema })
  savePage(
    @Param('slug', { schema: slugParamSchema }) slug: string,
    @Body({ schema: pageWriteSchema }) body: PageWrite,
  ): Promise<PageDto> {
    return this.content.savePage(slug, body);
  }

  // ─── Reviews ────────────────────────────────────────────────────────────────────────────────────

  @Get('reviews')
  @ApiOperation({ summary: 'Reviews by moderation status (default pending)' })
  @ApiPaginated(adminReviewSchema)
  reviewList(
    @Query({ schema: adminReviewQuerySchema }) query: z.infer<typeof adminReviewQuerySchema>,
  ): Promise<Paginated<AdminReviewDto>> {
    return this.reviews.list(query.status, query.page, query.pageSize);
  }

  @Post('reviews/:id/approve')
  @HttpCode(HttpStatus.OK)
  @Audited(AuditAction.ReviewApprove, AuditEntity.Review)
  @ApiOperation({ summary: 'Publish a review' })
  @ApiOkResponse({ description: 'Review', standardSchema: adminReviewSchema })
  @ApiErrors([404, 'NOT_FOUND'])
  approve(
    @Param('id', { schema: idParamSchema }) id: string,
    @CurrentUser() user: StaffPrincipal,
  ): Promise<AdminReviewDto> {
    return this.reviews.moderate(id, true, user.id);
  }

  @Post('reviews/:id/reject')
  @HttpCode(HttpStatus.OK)
  @Audited(AuditAction.ReviewReject, AuditEntity.Review)
  @ApiOperation({ summary: 'Unpublish a review (it stays in the pending list)' })
  @ApiOkResponse({ description: 'Review', standardSchema: adminReviewSchema })
  @ApiErrors([404, 'NOT_FOUND'])
  reject(
    @Param('id', { schema: idParamSchema }) id: string,
    @CurrentUser() user: StaffPrincipal,
  ): Promise<AdminReviewDto> {
    return this.reviews.moderate(id, false, user.id);
  }

  @Delete('reviews/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited(AuditAction.ReviewDelete, AuditEntity.Review)
  @ApiOperation({ summary: 'Delete a review' })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiErrors([404, 'NOT_FOUND'])
  removeReview(@Param('id', { schema: idParamSchema }) id: string): Promise<void> {
    return this.reviews.remove(id);
  }
}

@ApiTags('admin: settings')
@ApiBearerAuth('staff')
@Permissions(Permission.SettingsManage)
@ApiErrors([401, 'UNAUTHORIZED'], [403, 'FORBIDDEN (needs settings:manage)'])
@Controller('admin')
export class SettingsAdminController {
  constructor(private readonly settings: SettingsService) {}

  @Get('site-settings')
  @ApiOperation({ summary: 'Every setting, private ones included' })
  @ApiOkResponse({ description: 'Key → value', standardSchema: z.record(z.string(), z.unknown()) })
  all(): Promise<Record<string, unknown>> {
    return this.settings.allValues();
  }

  @Put('site-settings/:key')
  @Audited(AuditAction.SettingUpdate, AuditEntity.SiteSetting)
  @ApiOperation({
    summary: 'Set one setting',
    description: 'Only keys in the registry; the value must match its type.',
  })
  @ApiOkResponse({
    description: 'The new value',
    standardSchema: z.record(z.string(), z.unknown()),
  })
  @ApiErrors([400, 'VALIDATION_FAILED: unknown key or wrong type'])
  set(
    @Param('key', { schema: settingKeySchema }) key: SettingKey,
    @Body({ schema: z.object({ value: z.unknown() }).strict() }) body: { value?: unknown },
  ): Promise<Record<string, unknown>> {
    return this.settings.set(key, body.value);
  }

  @Get('business-profile')
  @ApiOperation({ summary: 'Business profile' })
  @ApiOkResponse({ description: 'Business profile', standardSchema: businessProfileSchema })
  @ApiErrors([404, 'NOT_FOUND'])
  profile(): Promise<BusinessProfileDto> {
    return this.settings.profile('bn');
  }

  @Put('business-profile')
  @Audited(AuditAction.BusinessProfileUpdate, AuditEntity.BusinessProfile)
  @ApiOperation({ summary: 'Replace the business profile' })
  @ApiOkResponse({ description: 'Business profile', standardSchema: businessProfileSchema })
  saveProfile(
    @Body({ schema: businessProfileWriteSchema }) body: BusinessProfileWrite,
  ): Promise<BusinessProfileDto> {
    return this.settings.saveProfile(body);
  }
}
