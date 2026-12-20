import { Body, Controller, HttpCode, HttpStatus, Post, Req, Res } from '@nestjs/common';
import { ApiAcceptedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';

import { CsrfProtected } from '../../common/auth/decorators.js';
import { Audience } from '../../common/auth/principal.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { ApiCsrf, ApiErrors } from './api-docs.js';
import type {
  CustomerLoginResponse,
  OtpRequestBody,
  OtpRequested,
  OtpVerifyBody,
} from './auth.interface.js';
import {
  customerLoginResponseSchema,
  otpRequestedSchema,
  otpRequestSchema,
  otpVerifySchema,
} from './auth.schemas.js';
import { clientMeta } from './client-meta.js';
import { CustomerOtpService } from './customer-otp.service.js';
import { SessionCookies } from './session-cookies.js';

const MINUTE = 60_000;

const OTP_REQUESTED: OtpRequested = {
  message: 'If this number can receive SMS, a code has been sent.',
};

@ApiTags('auth: customer')
@Public()
@Controller('auth/customer/otp')
export class CustomerAuthController {
  constructor(
    private readonly otp: CustomerOtpService,
    private readonly cookies: SessionCookies,
  ) {}

  @Post('request')
  @Throttle({ default: { limit: 10, ttl: MINUTE } })
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Send a sign-in code by SMS',
    description:
      'Always answers 202 with the same body, whether or not a code was sent: at most 1 code per minute and 5 per hour per number, none to blocked numbers. 20 requests per hour per network answer 429. Codes are 6 digits, valid 5 minutes, 5 attempts.',
  })
  @ApiAcceptedResponse({ description: 'Request accepted', standardSchema: otpRequestedSchema })
  @ApiErrors(
    [400, 'VALIDATION_FAILED: not a Bangladeshi mobile number'],
    [429, 'TOO_MANY_REQUESTS (Retry-After)'],
  )
  async request(
    @Body({ schema: otpRequestSchema }) body: OtpRequestBody,
    @Req() request: Request,
  ): Promise<OtpRequested> {
    await this.otp.request(body.phone, clientMeta(request));
    return OTP_REQUESTED;
  }

  @Post('verify')
  @CsrfProtected()
  @Throttle({ default: { limit: 10, ttl: MINUTE } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Sign in with the SMS code',
    description:
      'Creates the customer on first sign-in. Returns a 30-minute access token (audience customer) and sets the httpOnly refresh cookie mcs_crt plus the session hint cookie mcs_customer (value 1, Path=/, grants nothing).',
  })
  @ApiOkResponse({
    description: 'Signed in; mcs_crt and mcs_customer cookies set',
    standardSchema: customerLoginResponseSchema,
  })
  @ApiCsrf()
  @ApiErrors([400, 'VALIDATION_FAILED'], [401, 'INVALID_OTP'], [429, 'TOO_MANY_REQUESTS'])
  async verify(
    @Body({ schema: otpVerifySchema }) body: OtpVerifyBody,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<CustomerLoginResponse> {
    const session = await this.otp.verify(body.phone, body.code, clientMeta(request));
    this.cookies.set(response, Audience.Customer, session.refresh.token, session.refresh.expiresAt);
    return {
      accessToken: session.accessToken,
      expiresIn: session.expiresIn,
      customer: session.customer,
    };
  }
}
