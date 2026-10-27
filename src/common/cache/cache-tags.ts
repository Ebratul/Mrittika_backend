/** Revalidation tags shared with the frontend (docs/API_SPEC.md). `product:<slug>` is built per product. */
export const CacheTag = {
  Categories: 'categories',
  Products: 'products',
  Menus: 'menus',
  Content: 'content',
  Settings: 'settings',
} as const;

export type CacheTag = (typeof CacheTag)[keyof typeof CacheTag];

export const STATIC_TAGS: readonly CacheTag[] = Object.values(CacheTag);

export function productTag(slug: string): string {
  return `product:${slug}`;
}

export const CACHE_TAG_PATTERN =
  /^(categories|products|menus|content|settings|product:[a-z0-9-]{1,80})$/;
