import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { z } from 'zod';

import { CacheTag } from '../../common/cache/cache-tags.js';
import { PublicCache } from '../../common/cache/public-cache.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { slugParamSchema } from '../../common/dto/fields.js';
import { ApiErrors } from '../auth/api-docs.js';
import type { LocaleQuery } from '../catalog/catalog.interface.js';
import { localeQuerySchema } from '../catalog/catalog.schemas.js';
import type {
  BusinessProfileDto,
  GalleryAlbumDetail,
  GalleryAlbumDto,
  HeroSlideDto,
  PageDto,
  ReviewPage,
  ReviewSubmit,
} from './content.interface.js';
import {
  businessProfileSchema,
  galleryAlbumDetailSchema,
  galleryAlbumSchema,
  heroSlideSchema,
  pageSchema,
  reviewListQuerySchema,
  reviewPageSchema,
  reviewSubmitSchema,
  reviewSubmittedSchema,
} from './content.schemas.js';
import { ContentService } from './content.service.js';
import { ReviewsService } from './reviews.service.js';
import { SettingsService } from './settings.service.js';

const REVIEW_RECEIVED = { message: 'Thank you. Your review will appear after approval.' };

@ApiTags('content')
@Public()
@Controller()
export class ContentPublicController {
  constructor(
    private readonly content: ContentService,
    private readonly reviews: ReviewsService,
    private readonly settings: SettingsService,
  ) {}

  @Get('hero-slides')
  @PublicCache(CacheTag.Content)
  @ApiOperation({ summary: 'Active home page slides in order' })
  @ApiOkResponse({ description: 'Slides', standardSchema: z.array(heroSlideSchema) })
  slides(@Query({ schema: localeQuerySchema }) query: LocaleQuery): Promise<HeroSlideDto[]> {
    return this.content.slides(query.locale);
  }

  @Get('gallery/albums')
  @PublicCache(CacheTag.Content)
  @ApiOperation({ summary: 'Gallery albums with cover and image count' })
  @ApiOkResponse({ description: 'Albums', standardSchema: z.array(galleryAlbumSchema) })
  albums(@Query({ schema: localeQuerySchema }) query: LocaleQuery): Promise<GalleryAlbumDto[]> {
    return this.content.albums(query.locale);
  }

  @Get('gallery/albums/:slug')
  @PublicCache(CacheTag.Content)
  @ApiOperation({ summary: 'One album with its images' })
  @ApiParam({ name: 'slug', example: 'wedding-2026' })
  @ApiOkResponse({ description: 'Album', standardSchema: galleryAlbumDetailSchema })
  @ApiErrors([404, 'NOT_FOUND'])
  album(
    @Param('slug', { schema: slugParamSchema }) slug: string,
    @Query({ schema: localeQuerySchema }) query: LocaleQuery,
  ): Promise<GalleryAlbumDetail> {
    return this.content.albumBySlug(slug, query.locale);
  }

  @Get('reviews')
  @PublicCache(CacheTag.Content)
  @ApiOperation({
    summary: 'Approved reviews, newest first, with average, count and 1–5 distribution',
  })
  @ApiOkResponse({ description: 'Reviews', standardSchema: reviewPageSchema })
  reviewList(
    @Query({ schema: reviewListQuerySchema }) query: z.infer<typeof reviewListQuerySchema>,
  ): Promise<ReviewPage> {
    return this.reviews.approved(query.page, query.pageSize);
  }

  @Post('reviews')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Submit a review',
    description:
      'Shown after approval. Markup is removed. At most 5 reviews an hour per network. Leave `website` empty.',
  })
  @ApiAcceptedResponse({
    description: 'Received for moderation',
    standardSchema: reviewSubmittedSchema,
  })
  @ApiErrors([400, 'VALIDATION_FAILED'], [429, 'TOO_MANY_REQUESTS (Retry-After)'])
  async submit(
    @Body({ schema: reviewSubmitSchema }) body: ReviewSubmit,
    @Req() request: Request,
  ): Promise<typeof REVIEW_RECEIVED> {
    await this.reviews.submit(body, request.ip ?? null);
    return REVIEW_RECEIVED;
  }

  @Get('pages/:slug')
  @PublicCache(CacheTag.Content)
  @ApiOperation({ summary: 'Static page (about, policy, terms); body is Markdown' })
  @ApiParam({ name: 'slug', example: 'about' })
  @ApiOkResponse({ description: 'Page', standardSchema: pageSchema })
  @ApiErrors([404, 'NOT_FOUND'])
  page(
    @Param('slug', { schema: slugParamSchema }) slug: string,
    @Query({ schema: localeQuerySchema }) query: LocaleQuery,
  ): Promise<PageDto> {
    return this.content.page(slug, query.locale);
  }

  @Get('site-settings')
  @PublicCache(CacheTag.Settings)
  @ApiOperation({
    summary: 'Settings the website may read (payment numbers, lead time, same-day ordering)',
  })
  @ApiOkResponse({
    description: 'Key → value',
    standardSchema: z.record(z.string(), z.unknown()).meta({
      example: {
        'payment.bkashNumber': '',
        'payment.nagadNumber': '',
        'order.minLeadHours': 24,
        'order.sameDayAllowed': false,
      },
    }),
  })
  siteSettings(): Promise<Record<string, unknown>> {
    return this.settings.publicValues();
  }

  @Get('business-profile')
  @PublicCache(CacheTag.Settings)
  @ApiOperation({ summary: 'Business name, address, phones, social links and stats' })
  @ApiOkResponse({ description: 'Business profile', standardSchema: businessProfileSchema })
  @ApiErrors([404, 'NOT_FOUND'])
  businessProfile(
    @Query({ schema: localeQuerySchema }) query: LocaleQuery,
  ): Promise<BusinessProfileDto> {
    return this.settings.profile(query.locale);
  }
}
