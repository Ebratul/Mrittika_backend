import { z } from 'zod';

export const LOCALES = ['bn', 'en'] as const;
export type Locale = (typeof LOCALES)[number];

export const localeSchema = z
  .enum(LOCALES)
  .default('bn')
  .meta({ description: 'Language of resolved fields; English falls back to Bangla' });

/** The text to show in `locale`: English when present and not blank, Bangla otherwise. */
export function pick(locale: Locale, bn: string, en: string | null | undefined): string {
  return locale === 'en' && en?.trim() ? en : bn;
}

export function pickOptional(
  locale: Locale,
  bn: string | null | undefined,
  en: string | null | undefined,
): string | null {
  if (locale === 'en' && en?.trim()) return en;
  return bn ?? null;
}
