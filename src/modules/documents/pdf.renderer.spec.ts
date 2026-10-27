import type { Browser } from 'playwright-core';
import { afterAll, describe, expect, it } from 'vitest';

import { pdfText } from '../../../test/support/pdf-text.js';
import { testConfig } from '../../../test/support/unit.js';
import { DOCUMENT_FONT, fontFaces } from './fonts.js';
import { PdfRenderer } from './pdf.renderer.js';

const renderer = new PdfRenderer(testConfig({ NODE_ENV: 'test' }));

afterAll(async () => {
  await renderer.onApplicationShutdown();
});

// ক্ষ, ন্ত, শ্র are conjuncts: wrong shaping shows the parts with a visible hasanta (্) instead.
const WORDS = ['পরীক্ষা', 'অন্তত', 'শ্রমিক', 'মৃত্তিকা'];

describe('PdfRenderer', () => {
  it('renders Bangla conjuncts that read back as the same text', { timeout: 60_000 }, async () => {
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>${fontFaces()}
body{font-family:'${DOCUMENT_FONT}'}</style></head><body><p>${WORDS.join(' ')} MCS-000123 ৳৪,১৫০</p></body></html>`;
    const pdf = await renderer.render(html);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    const text = pdfText(pdf).normalize('NFC');
    expect(text.replace(/\s+/g, ' ')).toContain(`${WORDS.join(' ')} MCS-000123`);
    // The comma comes from the Latin subset; the font switch adds spacing, not different characters.
    expect(text.replace(/\s+/g, '')).toContain('৳৪,১৫০');
  });

  it(
    'starts a new browser after the old one died, and renders in parallel',
    { timeout: 60_000 },
    async () => {
      await renderer.render('<p>first</p>');
      const shared = await (renderer as unknown as { browser: Promise<Browser> }).browser;
      await shared.close();
      const again = await Promise.all([1, 2, 3].map((n) => renderer.render(`<p>${String(n)}</p>`)));
      expect(again.every((pdf) => pdf.subarray(0, 5).toString() === '%PDF-')).toBe(true);
    },
  );

  it('answers 503 when PDFs are switched off', async () => {
    const disabled = new PdfRenderer(testConfig({ NODE_ENV: 'test', PDF_RENDERER: 'disabled' }));
    await expect(disabled.render('<p>x</p>')).rejects.toMatchObject({ code: 'PDF_UNAVAILABLE' });
  });
});
