import { toBanglaDigits } from '../../common/i18n/digits.js';
import { type Locale, pick } from '../../common/i18n/locale.js';
import type {
  Category,
  Prisma,
  Product,
  ProductImage,
  ProductVariant,
} from '../../generated/prisma/client.js';
import type { ImageUrls } from '../media/media.interface.js';
import type { ProductCard } from './catalog.interface.js';
import { money } from './price.js';

export const CARD_INCLUDE = {
  category: { select: { id: true, slug: true, nameBn: true, nameEn: true } },
  images: { where: { deletedAt: null }, orderBy: { sortOrder: 'asc' }, take: 1 },
  variants: { where: { deletedAt: null, isActive: true }, orderBy: { persons: 'asc' } },
} as const satisfies Prisma.ProductInclude;

// A sub-category is only as visible as its parent: hiding "Dala" hides everything under it.
export const LIVE_CATEGORY: Prisma.CategoryWhereInput = {
  isActive: true,
  deletedAt: null,
  OR: [{ parentId: null }, { parent: { isActive: true, deletedAt: null } }],
};

export type CardRow = Product & {
  category: Pick<Category, 'id' | 'slug' | 'nameBn' | 'nameEn'>;
  images: ProductImage[];
  variants: ProductVariant[];
};

export type UrlsFor = (storageKey: string, storedWidth: number) => ImageUrls;

export function defaultVariantLabels(persons: number): { labelBn: string; labelEn: string } {
  return { labelBn: `${toBanglaDigits(persons)} জনের`, labelEn: `${String(persons)} persons` };
}

export function toImage(image: ProductImage, urls: UrlsFor): NonNullable<ProductCard['image']> {
  return {
    id: image.id,
    alt: image.alt,
    width: image.width,
    height: image.height,
    ...urls(image.storageKey, image.width),
  };
}

export function toVariant(
  variant: ProductVariant,
  locale: Locale,
): ProductCard['variants'][number] {
  return {
    id: variant.id,
    persons: variant.persons,
    labelBn: variant.labelBn,
    labelEn: variant.labelEn,
    label: pick(locale, variant.labelBn, variant.labelEn),
    price: variant.price.toFixed(2),
  };
}

export function toCard(row: CardRow, locale: Locale, urls: UrlsFor): ProductCard {
  const image = row.images[0];
  return {
    id: row.id,
    slug: row.slug,
    kind: row.kind,
    nameBn: row.nameBn,
    nameEn: row.nameEn,
    name: pick(locale, row.nameBn, row.nameEn),
    priceFrom: money(row.priceFrom),
    compareAtPrice: money(row.compareAtPrice),
    stockStatus: row.stockStatus,
    isHot: row.isHot,
    isFeatured: row.isFeatured,
    image: image ? toImage(image, urls) : null,
    variants: row.variants.map((variant) => toVariant(variant, locale)),
    category: { ...row.category, name: pick(locale, row.category.nameBn, row.category.nameEn) },
  };
}
