// Control characters, zero-width marks, line/paragraph separators and bidi overrides, as code point ranges.
const INVISIBLE_RANGES: readonly (readonly [number, number])[] = [
  [0x00, 0x08],
  [0x0b, 0x0c],
  [0x0e, 0x1f],
  [0x7f, 0x7f],
  [0x200b, 0x200f],
  [0x2028, 0x202e],
  [0x2066, 0x2069],
];
const INVISIBLE = new RegExp(
  `[${INVISIBLE_RANGES.map(([from, to]) => `${String.fromCharCode(from)}-${String.fromCharCode(to)}`).join('')}]`,
  'g',
);

/**
 * Plain text from user input: tags and control characters removed, whitespace collapsed. Reviews are shown
 * as text, never HTML, so this keeps stored text clean rather than being the only XSS defence.
 */
export function plainText(input: string): string {
  return input
    .replace(/<[^>]*>?/g, ' ')
    .replace(INVISIBLE, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}
