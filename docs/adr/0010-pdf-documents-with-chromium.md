# 0010. PDF documents through headless Chromium

- Status: Accepted
- Date: 2026-10-27

## Context

The shop hands out a cash memo with every order and prints a kitchen ticket. Both are mostly Bangla: names,
addresses, item names and amounts in Bangla digits. Bangla needs complex text shaping: conjuncts such as ক্ষ, ন্ত
and শ্র are single glyphs built from several characters, and vowel signs reorder around consonants. ADR 0001
planned pdfkit, which lays out glyphs without shaping, so conjuncts would print as broken letters with a
visible hasanta (্). The owner's customers would notice at once.

## Decision

- **HTML templates rendered by headless Chromium** through `playwright-core` 1.64.1
  (`src/modules/documents/`). Chromium shapes text with HarfBuzz, the same engine browsers use for the site.
- **The font travels with the template.** Noto Sans Bengali (SIL Open Font License) comes from
  `@fontsource/noto-sans-bengali` 5.3.0; its Bengali and Latin subsets are inlined as data URIs in
  `@font-face`, so the result does not depend on fonts installed on the machine.
- **Locked-down rendering.** One browser is started on first use and shared. Each document gets a fresh
  context with JavaScript disabled and no network; every database value is HTML-escaped. Playwright starts
  Chromium without its sandbox, which is acceptable only because of these limits.
- **Optional.** `PDF_RENDERER=chromium|disabled`; `CHROMIUM_PATH` points at a browser, otherwise Playwright's
  own download is used. Without a browser the PDF routes answer 503 `PDF_UNAVAILABLE`; nothing else depends on
  it. The Docker image installs Chromium's headless shell and its libraries unless built with
  `--build-arg WITH_PDF=false`. CI installs the same shell (see `.github/workflows/ci.yml`).
- **Tested by reading the text back.** Shaped conjuncts have no Unicode mapping of their own; Chromium writes
  `/ActualText` for them. `test/support/pdf-text.ts` reads a PDF in drawing order using ActualText and the fonts'
  ToUnicode maps, and a unit test checks that পরীক্ষা, অন্তত, শ্রমিক and মৃত্তিকা come back intact.
- **Not used:** pdfkit (no shaping), and pdf.js for the test (it ignores ActualText in page content).

## Consequences

- Bangla prints correctly, and templates are plain HTML and CSS that anyone can adjust.
- The image grows by about 540 MB (measured): the headless shell is 273 MB and the shared libraries it links
  against about 220 MB; Playwright's font packages are not installed because the documents embed their own
  font. The image went from 0.88 GB to 1.7 GB uncompressed. A deployment that does not need PDFs builds with
  `WITH_PDF=false`.
- Rendering costs a browser tab per document (around 100–300 ms warm). Fine for staff printing memos; bulk
  exports in Phase 7 should reuse the same renderer rather than open a browser per row.
- Chromium updates arrive with playwright-core upgrades; the test above guards the shaping.
