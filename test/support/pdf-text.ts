import { inflateSync } from 'node:zlib';

/**
 * Text of a Chromium-made PDF in drawing order. Shaped Bangla conjuncts are single glyphs without a
 * Unicode mapping; Chromium wraps them in `/Span <</ActualText <…>>> BDC … EMC`, which this reader uses,
 * like poppler's pdftotext and unlike pdf.js. Other glyphs go through their font's ToUnicode CMap.
 */
export function pdfText(pdf: Buffer): string {
  const raw = pdf.toString('latin1');
  const objects = new Map<number, { dict: string; stream: string | null }>();
  for (const match of raw.matchAll(/(\d+) 0 obj([\s\S]*?)endobj/g)) {
    const body = match[2] ?? '';
    const streamMatch = /stream\r?\n([\s\S]*?)\r?\nendstream/.exec(body);
    let stream: string | null = null;
    if (streamMatch?.[1] !== undefined) {
      const bytes = Buffer.from(streamMatch[1], 'latin1');
      stream = body.includes('/FlateDecode')
        ? inflateSync(bytes).toString('latin1')
        : bytes.toString('latin1');
    }
    objects.set(Number(match[1]), { dict: body.split('stream')[0] ?? body, stream });
  }

  const utf16 = (hex: string) =>
    Buffer.from(hex.replace(/^FEFF/i, ''), 'hex').swap16().toString('utf16le');

  const cmapOf = (fontId: number): Map<string, string> => {
    const map = new Map<string, string>();
    const ref = /\/ToUnicode (\d+) 0 R/.exec(objects.get(fontId)?.dict ?? '');
    const cmap = ref ? (objects.get(Number(ref[1]))?.stream ?? '') : '';
    for (const block of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g))
      for (const pair of (block[1] ?? '').matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g))
        map.set((pair[1] ?? '').toUpperCase(), utf16(pair[2] ?? ''));
    for (const block of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g))
      for (const range of (block[1] ?? '').matchAll(
        /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g,
      )) {
        const [from, to, start] = [range[1], range[2], range[3]].map((hex) =>
          parseInt(hex ?? '0', 16),
        ) as [number, number, number];
        const width = (range[1] ?? '').length;
        for (let cid = from; cid <= to; cid += 1)
          map.set(
            cid.toString(16).toUpperCase().padStart(width, '0'),
            String.fromCharCode(start + cid - from),
          );
      }
    return map;
  };

  const fonts = new Map<string, Map<string, string>>();
  for (const { dict } of objects.values())
    for (const font of dict.matchAll(/\/(F\d+) (\d+) 0 R/g))
      if (!fonts.has(font[1] ?? '')) fonts.set(font[1] ?? '', cmapOf(Number(font[2])));

  let text = '';
  for (const { dict, stream } of objects.values()) {
    if (
      !stream ||
      /\/(Type|Subtype)\s*\/(Font|XObject|Image)|\/Length1/.test(dict) ||
      stream.includes('begincmap')
    )
      continue;
    let cmap = new Map<string, string>();
    let inSpan = false;
    for (const token of stream.matchAll(
      /\/(F\d+) [\d.]+ Tf|\/Span\s*<<\s*\/ActualText\s*<([0-9A-Fa-f]+)>\s*>>\s*BDC|(EMC)|<([0-9A-Fa-f]+)>\s*Tj|(\bET\b)/g,
    )) {
      if (token[1]) cmap = fonts.get(token[1]) ?? new Map<string, string>();
      else if (token[2]) {
        text += utf16(token[2]);
        inSpan = true;
      } else if (token[3]) inSpan = false;
      else if (token[4] && !inSpan) {
        const hex = token[4].toUpperCase();
        for (let at = 0; at < hex.length; at += 4) text += cmap.get(hex.slice(at, at + 4)) ?? '';
      } else if (token[5]) text += '\n';
    }
  }
  return text;
}
