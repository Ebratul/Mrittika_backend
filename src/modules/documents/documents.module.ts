import { Module } from '@nestjs/common';

import { DocumentsService } from './documents.service.js';
import { PdfRenderer } from './pdf.renderer.js';

@Module({
  providers: [PdfRenderer, DocumentsService],
  exports: [DocumentsService, PdfRenderer],
})
export class DocumentsModule {}
