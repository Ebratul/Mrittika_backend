import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query, Req, Res } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';

import { Public } from '../../common/decorators/public.decorator.js';
import { ApiErrors } from '../auth/api-docs.js';
import { OnlinePaymentsService } from './online-payments.service.js';
import type {
  BkashCallback,
  BkashStart,
  BkashStarted,
  PaymentMethods,
} from './payment.interface.js';
import {
  bkashCallbackSchema,
  bkashStartedSchema,
  bkashStartSchema,
  paymentMethodsSchema,
} from './payment.schemas.js';

@ApiTags('payments: online')
@Public()
@Controller('payments')
export class OnlinePaymentsController {
  constructor(private readonly payments: OnlinePaymentsService) {}

  @Get('methods')
  @ApiOperation({ summary: 'Which online payments the website offers' })
  @ApiOkResponse({ description: 'Online payment methods', standardSchema: paymentMethodsSchema })
  methods(): PaymentMethods {
    return this.payments.methods();
  }

  @Post('bkash')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Start a bKash payment for what is due on an order',
    description:
      'Order number and phone must both match, as in tracking. Send the customer to redirectUrl; bKash returns them to the order page with ?payment=success, failed, cancelled or pending.',
  })
  @ApiOkResponse({ description: 'Where to send the customer', standardSchema: bkashStartedSchema })
  @ApiErrors(
    [404, 'NOT_FOUND'],
    [409, 'CONFLICT: cancelled, or an earlier payment is still being checked'],
    [429, 'TOO_MANY_REQUESTS'],
    [503, 'SERVICE_UNAVAILABLE: bKash is not set up or does not answer'],
  )
  start(
    @Body({ schema: bkashStartSchema }) body: BkashStart,
    @Req() request: Request,
  ): Promise<BkashStarted> {
    return this.payments.start(body, request.ip ?? null);
  }

  @Get('bkash/callback')
  @ApiOperation({ summary: "The customer's browser coming back from bKash" })
  @ApiResponse({ status: 302, description: 'To the order page' })
  async callback(
    @Query({ schema: bkashCallbackSchema }) query: BkashCallback,
    @Res() response: Response,
  ): Promise<void> {
    response.redirect(HttpStatus.FOUND, await this.payments.callback(query));
  }
}
