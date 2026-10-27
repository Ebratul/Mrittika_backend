const INDEPENDENT_VOWELS: Readonly<Record<string, string>> = {
  অ: 'o',
  আ: 'a',
  ই: 'i',
  ঈ: 'i',
  উ: 'u',
  ঊ: 'u',
  ঋ: 'ri',
  এ: 'e',
  ঐ: 'oi',
  ও: 'o',
  ঔ: 'ou',
};
const CONSONANTS: Readonly<Record<string, string>> = {
  ক: 'k',
  খ: 'kh',
  গ: 'g',
  ঘ: 'gh',
  ঙ: 'ng',
  চ: 'ch',
  ছ: 'chh',
  জ: 'j',
  ঝ: 'jh',
  ঞ: 'n',
  ট: 't',
  ঠ: 'th',
  ড: 'd',
  ঢ: 'dh',
  ণ: 'n',
  ত: 't',
  থ: 'th',
  দ: 'd',
  ধ: 'dh',
  ন: 'n',
  প: 'p',
  ফ: 'f',
  ব: 'b',
  ভ: 'bh',
  ম: 'm',
  য: 'j',
  র: 'r',
  ল: 'l',
  শ: 'sh',
  ষ: 'sh',
  স: 's',
  হ: 'h',
  ড়: 'r',
  ঢ়: 'rh',
  য়: 'y',
  ৎ: 't',
};
const VOWEL_SIGNS: Readonly<Record<string, string>> = {
  'া': 'a',
  'ি': 'i',
  'ী': 'i',
  'ু': 'u',
  'ূ': 'u',
  'ৃ': 'ri',
  'ে': 'e',
  'ৈ': 'oi',
  'ো': 'o',
  'ৌ': 'ou',
};
const SIGNS: Readonly<Record<string, string>> = { 'ং': 'ng', 'ঃ': 'h', 'ঁ': '' };
// ড়, ঢ় and য় are composition exclusions: NFC keeps them as base letter + nukta.
const NUKTA = '\u09BC';
const NUKTA_FORMS: Readonly<Record<string, string>> = { ড: 'r', ঢ: 'rh', য: 'y' };
const HASANT = '্';
const BANGLA_DIGITS = '০১২৩৪৫৬৭৮৯';

function isBanglaLetter(char: string | undefined): boolean {
  return char !== undefined && /[\u0980-\u09FF]/.test(char) && SIGNS[char] === undefined;
}

/**
 * Latin spelling of Bangla text, close to how names are written on signboards ("বিফ শাহী ডালা" → "bif shahi
 * dala"). Inherent vowels are dropped, as speech does mid-word, except after a word's first consonant when
 * another consonant follows ("জনের" → "joner").
 */
export function transliterateBangla(text: string): string {
  const chars = Array.from(text.normalize('NFC'));
  let out = '';
  for (let index = 0; index < chars.length; index += 1) {
    const char = chars[index] ?? '';
    const consonant = chars[index + 1] === NUKTA ? NUKTA_FORMS[char] : CONSONANTS[char];
    if (consonant !== undefined) {
      if (chars[index + 1] === NUKTA) index += 1;
      out += consonant;
      const next = chars[index + 1];
      const startsWord = !isBanglaLetter(chars[index - (chars[index] === NUKTA ? 2 : 1)]);
      if (startsWord && next !== undefined && CONSONANTS[next] !== undefined) out += 'o';
      continue;
    }
    if (char === HASANT || char === NUKTA) continue;
    const digit = BANGLA_DIGITS.indexOf(char);
    out +=
      VOWEL_SIGNS[char] ??
      INDEPENDENT_VOWELS[char] ??
      SIGNS[char] ??
      (digit >= 0 ? String(digit) : char);
  }
  return out;
}

const MAX_SLUG_LENGTH = 80;

/** URL slug: Latin letters, digits and single dashes. Bangla is transliterated first. */
export function slugify(text: string): string {
  return transliterateBangla(text)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/g, '');
}

/** `base`, or `base-2`, `base-3` … whichever `isTaken` reports free. */
export async function uniqueSlug(
  base: string,
  isTaken: (slug: string) => Promise<boolean>,
): Promise<string> {
  const root = base || 'item';
  if (!(await isTaken(root))) return root;
  for (let suffix = 2; ; suffix += 1) {
    const candidate = `${root.slice(0, MAX_SLUG_LENGTH - String(suffix).length - 1)}-${String(suffix)}`;
    if (!(await isTaken(candidate))) return candidate;
  }
}

export function slugSource(nameBn: string, nameEn: string | null | undefined): string {
  return nameEn?.trim() ? nameEn : nameBn;
}
