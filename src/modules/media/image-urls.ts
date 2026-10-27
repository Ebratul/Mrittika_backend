export const VARIANT_WIDTHS = [400, 800, 1600] as const;
export type VariantWidth = (typeof VARIANT_WIDTHS)[number];

export function variantKey(storageKey: string, width: VariantWidth): string {
  return `${storageKey}/${String(width)}.webp`;
}

export function variantKeys(storageKey: string): string[] {
  return VARIANT_WIDTHS.map((width) => variantKey(storageKey, width));
}

export interface ImageUrls {
  /** The 800 px variant: a sensible default for cards and content. */
  url: string;
  variants: { width: number; url: string }[];
}

/**
 * Variants are never upscaled, so a narrow original has variants narrower than their key says. Each entry
 * carries its real width (for srcset), and keys that hold the same file are listed once.
 */
export function imageUrls(
  storageKey: string,
  storedWidth: number,
  publicUrl: (key: string) => string,
): ImageUrls {
  const variants: ImageUrls['variants'] = [];
  for (const key of VARIANT_WIDTHS) {
    const width = Math.min(key, storedWidth);
    if (variants.at(-1)?.width !== width)
      variants.push({ width, url: publicUrl(variantKey(storageKey, key)) });
  }
  return { url: publicUrl(variantKey(storageKey, 800)), variants };
}
