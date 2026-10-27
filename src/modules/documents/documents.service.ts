import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../prisma/prisma.service.js';
import { findBusinessProfile } from '../content/business-profile.query.js';
import type { DetailRow, KitchenRow } from '../orders/order.mappers.js';
import { PdfRenderer } from './pdf.renderer.js';
import { type InvoiceAudience, invoiceHtml, kitchenTicketHtml } from './templates.js';

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly renderer: PdfRenderer,
  ) {}

  async invoice(order: DetailRow, audience: InvoiceAudience): Promise<Buffer> {
    const profile = await findBusinessProfile(this.prisma);
    return this.renderer.render(invoiceHtml(order, profile, audience));
  }

  kitchenTicket(order: KitchenRow): Promise<Buffer> {
    return this.renderer.render(kitchenTicketHtml(order));
  }
}
