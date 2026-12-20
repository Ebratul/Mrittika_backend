import { Body, Controller, Headers, HttpCode, HttpStatus, Post, Query, Res } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { z } from 'zod';

import { Audiences, OptionalPrincipal } from '../../common/auth/decorators.js';
import { Audience, type Principal } from '../../common/auth/principal.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { ApiErrors } from '../auth/api-docs.js';
import type { LocaleQuery } from '../catalog/catalog.interface.js';
import { localeQuerySchema } from '../catalog/catalog.schemas.js';
import { CheckoutService } from './checkout.service.js';
import type {
  CheckoutBody,
  CheckoutResponse,
  QuoteBody,
  QuoteResponse,
} from './order.interface.js';
import {
  checkoutResponseSchema,
  checkoutSchema,
  quoteResponseSchema,
  quoteSchema,
} from './order.schemas.js';

const idempotencyKeySchema = z.string().trim().min(8).max(100);

@ApiTags('checkout')
@Public()
@Audiences(Audience.Customer)
@ApiBearerAuth('customer')
@Controller('checkout')
export class CheckoutController {
  constructor(private readonly checkout: CheckoutService) {}

  @Post('quote')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Price a cart without ordering',
    description:
      'Same checks as checkout (availability, minimum quantities, lead time when scheduledAt is sent). The delivery charge is always pending.',
  })
  @ApiOkResponse({ description: 'Server prices', standardSchema: quoteResponseSchema })
  @ApiErrors(
    [400, 'VALIDATION_FAILED'],
    [422, 'ITEM_UNAVAILABLE (details per line) or LEAD_TIME (details.earliest)'],
  )
  quote(
    @Body({ schema: quoteSchema }) body: QuoteBody,
    @Query({ schema: localeQuerySchema }) query: LocaleQuery,
  ): Promise<QuoteResponse> {
    return this.checkout.quote(body, query.locale);
  }

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description:
      'A fresh random value per order attempt (8–100 characters). A retry with the same key and body returns the first result for 24 hours.',
  })
  @ApiOperation({
    summary: 'Place an order',
    description:
      'Guests and signed-in customers. Every line is re-priced; if the subtotal differs from expectedSubtotal the answer is 409 PRICE_CHANGED with the new prices. The order starts PENDING_CONFIRMATION with the delivery charge pending (business-rules §2.1).',
  })
  @ApiCreatedResponse({ description: 'Order placed', standardSchema: checkoutResponseSchema })
  @ApiOkResponse({
    description: 'A retry with the same Idempotency-Key and body: the first answer again',
    standardSchema: checkoutResponseSchema,
  })
  @ApiErrors(
    [400, 'VALIDATION_FAILED (also a missing Idempotency-Key)'],
    [401, 'TOKEN_INVALID (a sent customer token is no longer valid)'],
    [409, 'PRICE_CHANGED (details.items) or IDEMPOTENCY_IN_PROGRESS'],
    [422, 'ITEM_UNAVAILABLE, LEAD_TIME, IDEMPOTENCY_MISMATCH or UNPROCESSABLE (zone)'],
    [429, 'TOO_MANY_REQUESTS'],
  )
  async place(
    @Body({ schema: checkoutSchema }) body: CheckoutBody,
    @Res({ passthrough: true }) response: Response,
    @Headers('idempotency-key') key: string | undefined,
    @OptionalPrincipal() principal: Principal | undefined,
  ): Promise<CheckoutResponse> {
    const parsed = idempotencyKeySchema.safeParse(key);
    if (!parsed.success) {
      throw new AppError(
        ErrorCode.VALIDATION_FAILED,
        'Send an Idempotency-Key header',
        HttpStatus.BAD_REQUEST,
        [{ path: 'Idempotency-Key', message: '8–100 characters' }],
      );
    }
    const placed = await this.checkout.place(
      body,
      parsed.data,
      principal?.kind === 'customer' ? principal : undefined,
    );
    if (placed.replayed) response.status(HttpStatus.OK);
    return placed.result;
  }
}
