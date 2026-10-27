import { StreamableFile } from '@nestjs/common';

/** Shown in the browser (inline) and saved under a readable name. Never cached: totals change. */
export function pdfFile(buffer: Buffer, name: string): StreamableFile {
  return new StreamableFile(buffer, {
    type: 'application/pdf',
    disposition: `inline; filename="${name}.pdf"`,
    length: buffer.length,
  });
}
