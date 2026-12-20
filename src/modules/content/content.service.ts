import { HttpStatus, Injectable } from '@nestjs/common';

import { CacheTag } from '../../common/cache/cache-tags.js';
import { CacheVersionService } from '../../common/cache/cache-version.service.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { type Locale, pick, pickOptional } from '../../common/i18n/locale.js';
import { assertSameMembers } from '../../common/reorder.js';
import { slugify, slugSource, uniqueSlug } from '../../common/slug/slug.js';
import type { GalleryAlbum, GalleryImage, HeroSlide, Page } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditContext } from '../audit/audit-context.js';
import type { UrlsFor } from '../catalog/catalog.mappers.js';
import type { UploadedImage } from '../media/media.interface.js';
import { MediaService } from '../media/media.service.js';
import type {
  AlbumCreate,
  AlbumUpdate,
  GalleryAlbumDetail,
  GalleryAlbumDto,
  GalleryImageDto,
  HeroCreate,
  HeroSlideDto,
  HeroUpdate,
  PageDto,
  PageWrite,
} from './content.interface.js';

function notFound(what: string): AppError {
  return new AppError(ErrorCode.NOT_FOUND, `${what} not found`, HttpStatus.NOT_FOUND);
}

function toSlide(row: HeroSlide, locale: Locale, urls: UrlsFor): HeroSlideDto {
  return {
    id: row.id,
    titleBn: row.titleBn,
    titleEn: row.titleEn,
    title: pick(locale, row.titleBn, row.titleEn),
    subtitleBn: row.subtitleBn,
    subtitleEn: row.subtitleEn,
    subtitle: pickOptional(locale, row.subtitleBn, row.subtitleEn),
    image:
      row.imageKey && row.imageWidth && row.imageHeight
        ? { width: row.imageWidth, height: row.imageHeight, ...urls(row.imageKey, row.imageWidth) }
        : null,
    ctaLabelBn: row.ctaLabelBn,
    ctaLabelEn: row.ctaLabelEn,
    ctaLabel: pickOptional(locale, row.ctaLabelBn, row.ctaLabelEn),
    ctaHref: row.ctaHref,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
  };
}

function toImage(row: GalleryImage, locale: Locale, urls: UrlsFor): GalleryImageDto {
  return {
    id: row.id,
    width: row.width,
    height: row.height,
    ...urls(row.storageKey, row.width),
    captionBn: row.captionBn,
    captionEn: row.captionEn,
    caption: pickOptional(locale, row.captionBn, row.captionEn),
    sortOrder: row.sortOrder,
  };
}

function toAlbum(
  row: GalleryAlbum & { _count: { images: number }; images?: GalleryImage[] },
  locale: Locale,
  urls: UrlsFor,
): GalleryAlbumDto {
  const first = row.images?.[0];
  return {
    id: row.id,
    slug: row.slug,
    titleBn: row.titleBn,
    titleEn: row.titleEn,
    title: pick(locale, row.titleBn, row.titleEn),
    descriptionBn: row.descriptionBn,
    descriptionEn: row.descriptionEn,
    description: pickOptional(locale, row.descriptionBn, row.descriptionEn),
    coverImageUrl: row.coverImageUrl ?? (first ? urls(first.storageKey, first.width).url : null),
    imageCount: row._count.images,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
  };
}

function toPage(row: Page, locale: Locale): PageDto {
  return {
    slug: row.slug,
    titleBn: row.titleBn,
    titleEn: row.titleEn,
    title: pick(locale, row.titleBn, row.titleEn),
    bodyBn: row.bodyBn,
    bodyEn: row.bodyEn,
    body: pick(locale, row.bodyBn, row.bodyEn),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const LIVE_IMAGES = { where: { deletedAt: null }, orderBy: { sortOrder: 'asc' } } as const;
const IMAGE_COUNT = { _count: { select: { images: { where: { deletedAt: null } } } } } as const;

@Injectable()
export class ContentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditContext,
    private readonly cache: CacheVersionService,
    private readonly media: MediaService,
  ) {}

  private readonly urls: UrlsFor = (key, width) => this.media.urls(key, width);

  // ─── Hero slides ────────────────────────────────────────────────────────────────────────────────

  async slides(locale: Locale, includeInactive = false): Promise<HeroSlideDto[]> {
    const rows = await this.prisma.db.heroSlide.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map((row) => toSlide(row, locale, this.urls));
  }

  private async loadSlide(id: string): Promise<HeroSlide> {
    const row = await this.prisma.db.heroSlide.findUnique({ where: { id } });
    if (!row) throw notFound('Slide');
    return row;
  }

  async createSlide(body: HeroCreate): Promise<HeroSlideDto> {
    const last = await this.prisma.db.heroSlide.aggregate({ _max: { sortOrder: true } });
    const row = await this.prisma.heroSlide.create({
      data: { ...body, sortOrder: (last._max.sortOrder ?? -1) + 1 },
    });
    await this.cache.bump(CacheTag.Content);
    return toSlide(row, 'bn', this.urls);
  }

  async updateSlide(id: string, body: HeroUpdate): Promise<HeroSlideDto> {
    this.audit.setBefore(toSlide(await this.loadSlide(id), 'bn', this.urls));
    const row = await this.prisma.heroSlide.update({ where: { id }, data: body });
    await this.cache.bump(CacheTag.Content);
    return toSlide(row, 'bn', this.urls);
  }

  /** Stores a new image for the slide and deletes the previous one. */
  async replaceSlideImage(id: string, file: UploadedImage | undefined): Promise<HeroSlideDto> {
    const before = await this.loadSlide(id);
    this.audit.setBefore(toSlide(before, 'bn', this.urls));
    const stored = await this.media.store(file, 'hero', id);
    const row = await this.media.saveOrDiscard(stored, () =>
      this.prisma.heroSlide.update({
        where: { id },
        data: { imageKey: stored.storageKey, imageWidth: stored.width, imageHeight: stored.height },
      }),
    );
    await this.media.remove(before.imageKey);
    await this.cache.bump(CacheTag.Content);
    return toSlide(row, 'bn', this.urls);
  }

  async removeSlide(id: string): Promise<void> {
    const before = await this.loadSlide(id);
    this.audit.setBefore(toSlide(before, 'bn', this.urls));
    await this.prisma.heroSlide.delete({ where: { id } });
    await this.media.remove(before.imageKey);
    await this.cache.bump(CacheTag.Content);
  }

  async reorderSlides(ids: string[]): Promise<void> {
    this.audit.setOrder(ids);
    const members = await this.prisma.db.heroSlide.findMany({ select: { id: true } });
    assertSameMembers(
      members.map((row) => row.id),
      ids,
    );
    await this.prisma.$transaction(
      ids.map((id, sortOrder) =>
        this.prisma.heroSlide.update({ where: { id }, data: { sortOrder } }),
      ),
    );
    await this.cache.bump(CacheTag.Content);
  }

  // ─── Gallery ────────────────────────────────────────────────────────────────────────────────────

  async albums(locale: Locale, includeInactive = false): Promise<GalleryAlbumDto[]> {
    const rows = await this.prisma.db.galleryAlbum.findMany({
      where: includeInactive ? {} : { isActive: true },
      include: { ...IMAGE_COUNT, images: { ...LIVE_IMAGES, take: 1 } },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map((row) => toAlbum(row, locale, this.urls));
  }

  async albumBySlug(slug: string, locale: Locale): Promise<GalleryAlbumDetail> {
    const row = await this.prisma.db.galleryAlbum.findFirst({
      where: { slug, isActive: true },
      include: { ...IMAGE_COUNT, images: LIVE_IMAGES },
    });
    if (!row) throw notFound('Album');
    return {
      ...toAlbum(row, locale, this.urls),
      images: row.images.map((image) => toImage(image, locale, this.urls)),
    };
  }

  private async loadAlbum(id: string) {
    const row = await this.prisma.db.galleryAlbum.findUnique({
      where: { id },
      include: { ...IMAGE_COUNT, images: LIVE_IMAGES },
    });
    if (!row) throw notFound('Album');
    return row;
  }

  async album(id: string): Promise<GalleryAlbumDetail> {
    const row = await this.loadAlbum(id);
    return {
      ...toAlbum(row, 'bn', this.urls),
      images: row.images.map((image) => toImage(image, 'bn', this.urls)),
    };
  }

  private albumSlugTaken(exceptId?: string) {
    return async (slug: string) =>
      (await this.prisma.galleryAlbum.count({
        where: { slug, ...(exceptId && { id: { not: exceptId } }) },
      })) > 0;
  }

  async createAlbum(body: AlbumCreate): Promise<GalleryAlbumDetail> {
    const { slug: given, ...fields } = body;
    const slug =
      given ??
      (await uniqueSlug(slugify(slugSource(body.titleBn, body.titleEn)), this.albumSlugTaken()));
    const last = await this.prisma.db.galleryAlbum.aggregate({ _max: { sortOrder: true } });
    const row = await this.prisma.galleryAlbum.create({
      data: { ...fields, slug, sortOrder: (last._max.sortOrder ?? -1) + 1 },
    });
    await this.cache.bump(CacheTag.Content);
    return this.album(row.id);
  }

  async updateAlbum(id: string, body: AlbumUpdate): Promise<GalleryAlbumDetail> {
    const before = await this.loadAlbum(id);
    this.audit.setBefore(toAlbum(before, 'bn', this.urls));
    const { slug: given, regenerateSlug, ...fields } = body;
    const slug =
      given ??
      (regenerateSlug
        ? await uniqueSlug(
            slugify(
              slugSource(
                body.titleBn ?? before.titleBn,
                body.titleEn !== undefined ? body.titleEn : before.titleEn,
              ),
            ),
            this.albumSlugTaken(id),
          )
        : undefined);
    await this.prisma.galleryAlbum.update({ where: { id }, data: { ...fields, slug } });
    await this.cache.bump(CacheTag.Content);
    return this.album(id);
  }

  /** The album row stays for its slug; its photos are deleted so they stop being public. */
  async removeAlbum(id: string): Promise<void> {
    const before = await this.loadAlbum(id);
    this.audit.setBefore(toAlbum(before, 'bn', this.urls));
    await this.prisma.$transaction([
      this.prisma.galleryImage.deleteMany({ where: { albumId: id } }),
      this.prisma.galleryAlbum.update({
        where: { id },
        data: { deletedAt: new Date(), isActive: false },
      }),
    ]);
    await Promise.all(before.images.map((image) => this.media.remove(image.storageKey)));
    await this.cache.bump(CacheTag.Content);
  }

  async reorderAlbums(ids: string[]): Promise<void> {
    this.audit.setOrder(ids);
    const members = await this.prisma.db.galleryAlbum.findMany({ select: { id: true } });
    assertSameMembers(
      members.map((row) => row.id),
      ids,
    );
    await this.prisma.$transaction(
      ids.map((id, sortOrder) =>
        this.prisma.galleryAlbum.update({ where: { id }, data: { sortOrder } }),
      ),
    );
    await this.cache.bump(CacheTag.Content);
  }

  async addImage(
    albumId: string,
    file: UploadedImage | undefined,
    captionBn?: string | null,
    captionEn?: string | null,
  ): Promise<GalleryImageDto> {
    const album = await this.loadAlbum(albumId);
    const stored = await this.media.store(file, 'gallery', albumId);
    const row = await this.media.saveOrDiscard(stored, () =>
      this.prisma.galleryImage.create({
        data: {
          albumId,
          ...stored,
          captionBn: captionBn ?? null,
          captionEn: captionEn ?? null,
          sortOrder: album.images.length,
        },
      }),
    );
    this.audit.setEntityId(row.id);
    await this.cache.bump(CacheTag.Content);
    return toImage(row, 'bn', this.urls);
  }

  private async loadImage(id: string): Promise<GalleryImage> {
    const row = await this.prisma.db.galleryImage.findUnique({ where: { id } });
    if (!row) throw notFound('Image');
    return row;
  }

  async updateImage(
    id: string,
    captionBn?: string | null,
    captionEn?: string | null,
  ): Promise<GalleryImageDto> {
    this.audit.setBefore(toImage(await this.loadImage(id), 'bn', this.urls));
    const row = await this.prisma.galleryImage.update({
      where: { id },
      data: { captionBn, captionEn },
    });
    await this.cache.bump(CacheTag.Content);
    return toImage(row, 'bn', this.urls);
  }

  async removeImage(id: string): Promise<void> {
    const before = await this.loadImage(id);
    this.audit.setBefore(toImage(before, 'bn', this.urls));
    await this.prisma.galleryImage.delete({ where: { id } });
    await this.media.remove(before.storageKey);
    await this.cache.bump(CacheTag.Content);
  }

  async reorderImages(albumId: string, ids: string[]): Promise<void> {
    this.audit.setOrder(ids, albumId);
    const album = await this.loadAlbum(albumId);
    assertSameMembers(
      album.images.map((image) => image.id),
      ids,
    );
    await this.prisma.$transaction(
      ids.map((id, sortOrder) =>
        this.prisma.galleryImage.update({ where: { id }, data: { sortOrder } }),
      ),
    );
    await this.cache.bump(CacheTag.Content);
  }

  // ─── Pages ──────────────────────────────────────────────────────────────────────────────────────

  async page(slug: string, locale: Locale): Promise<PageDto> {
    const row = await this.prisma.db.page.findUnique({ where: { slug } });
    if (!row) throw notFound('Page');
    return toPage(row, locale);
  }

  async pages(): Promise<PageDto[]> {
    const rows = await this.prisma.db.page.findMany({ orderBy: { slug: 'asc' } });
    return rows.map((row) => toPage(row, 'bn'));
  }

  async savePage(slug: string, body: PageWrite): Promise<PageDto> {
    const before = await this.prisma.db.page.findUnique({ where: { slug } });
    if (before) this.audit.setBefore(toPage(before, 'bn'));
    this.audit.setEntityId(slug);
    const row = await this.prisma.page.upsert({
      where: { slug },
      create: { ...body, slug },
      update: { ...body, deletedAt: null },
    });
    await this.cache.bump(CacheTag.Content);
    return toPage(row, 'bn');
  }
}
