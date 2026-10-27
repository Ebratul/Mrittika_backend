import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

// Ranges as published by @fontsource/noto-sans-bengali; the Bengali block includes the taka sign.
const SUBSETS = [
  {
    name: 'bengali',
    range:
      'U+0951-0952,U+0964-0965,U+0980-09FE,U+1CD0,U+1CD2,U+1CD5-1CD6,U+1CD8,U+1CE1,U+1CEA,U+1CED,U+1CF2,U+1CF5-1CF7,U+200C-200D,U+20B9,U+25CC,U+A8F1',
  },
  {
    name: 'latin',
    range:
      'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
  },
] as const;
const WEIGHTS = [400, 700] as const;

export const DOCUMENT_FONT = 'Noto Sans Bengali';

let css: string | null = null;

/**
 * @font-face rules with the font files inlined, so Chromium shapes Bangla conjuncts the same way on any
 * machine, including a slim container without system fonts (Noto Sans Bengali, SIL Open Font License).
 */
export function fontFaces(): string {
  css ??= SUBSETS.flatMap((subset) =>
    WEIGHTS.map((weight) => {
      const file = require.resolve(
        `@fontsource/noto-sans-bengali/files/noto-sans-bengali-${subset.name}-${String(weight)}-normal.woff2`,
      );
      const data = readFileSync(file).toString('base64');
      return `@font-face{font-family:'${DOCUMENT_FONT}';font-style:normal;font-weight:${String(weight)};src:url(data:font/woff2;base64,${data}) format('woff2');unicode-range:${subset.range};}`;
    }),
  ).join('\n');
  return css;
}
