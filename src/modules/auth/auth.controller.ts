import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, Res } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';

import {
  AllowPendingPasswordChange,
  Audiences,
  CsrfProtected,
  CurrentPrincipal,
  CurrentUser,
} from '../../common/auth/decorators.js';
import { Audience, type Principal, type StaffPrincipal } from '../../common/auth/principal.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditAction, AuditEntity } from '../audit/audit-actions.js';
import { AuditContext } from '../audit/audit-context.js';
import { Audited } from '../audit/audited.decorator.js';
import { toStaffDto } from '../users/user.mappers.js';
import { ApiCsrf, ApiErrors } from './api-docs.js';
import type {
  AccessTokenResponse,
  ChangePasswordBody,
  MeResponse,
  StaffLoginBody,
  StaffLoginResponse,
  SubjectBody,
} from './auth.interface.js';
import {
  accessTokenSchema,
  changePasswordSchema,
  meSchema,
  staffLoginResponseSchema,
  staffLoginSchema,
  subjectSchema,
} from './auth.schemas.js';
import { clientMeta } from './client-meta.js';
import { SessionService } from './session.service.js';
import { SessionCookies } from './session-cookies.js';
import { StaffAuthService } from './staff-auth.service.js';

const MINUTE = 60_000;

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly staffAuth: StaffAuthService,
    private readonly sessions: SessionService,
    private readonly cookies: SessionCookies,
    private readonly prisma: PrismaService,
    private readonly audit: AuditContext,
  ) {}

  @Post('staff/login')
  @Public()
  @CsrfProtected()
  @Throttle({ default: { limit: 10, ttl: MINUTE } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Staff sign-in',
    description:
      'Returns a 15-minute access token and sets the httpOnly refresh cookie mcs_rt plus the session hint cookie mcs_staff (value 1, Path=/, grants nothing). Failures are always INVALID_CREDENTIALS; repeated failures back off with 429 TOO_MANY_ATTEMPTS and Retry-After.',
  })
  @ApiOkResponse({
    description: 'Signed in; mcs_rt and mcs_staff cookies set',
    standardSchema: staffLoginResponseSchema,
  })
  @ApiCsrf()
  @ApiErrors(
    [400, 'VALIDATION_FAILED'],
    [401, 'INVALID_CREDENTIALS'],
    [429, 'TOO_MANY_ATTEMPTS (Retry-After) or TOO_MANY_REQUESTS'],
  )
  async staffLogin(
    @Body({ schema: staffLoginSchema }) body: StaffLoginBody,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StaffLoginResponse> {
    const session = await this.staffAuth.login(body.email, body.password, clientMeta(request));
    this.cookies.set(response, Audience.Staff, session.refresh.token, session.refresh.expiresAt);
    return { accessToken: session.accessToken, expiresIn: session.expiresIn, user: session.user };
  }

  @Post('refresh')
  @Public()
  @CsrfProtected()
  @Throttle({ default: { limit: 30, ttl: MINUTE } })
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth('mcs_rt')
  @ApiCookieAuth('mcs_crt')
  @ApiOperation({
    summary: 'New access token from the refresh cookie',
    description:
      'Reads mcs_rt (subject staff) or mcs_crt (subject customer), rotates it and returns a new access token; the matching hint cookie (mcs_staff or mcs_customer) is renewed with it, and both are cleared when the refresh fails. Presenting an already-rotated token revokes the whole session family.',
  })
  @ApiOkResponse({ description: 'Rotated; cookie replaced', standardSchema: accessTokenSchema })
  @ApiCsrf()
  @ApiErrors(
    [401, 'TOKEN_INVALID: missing, expired, revoked or reused refresh token'],
    [429, 'TOO_MANY_REQUESTS'],
  )
  async refresh(
    @Body({ schema: subjectSchema }) body: SubjectBody,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AccessTokenResponse> {
    const token = this.cookies.read(request, body.subject);
    if (!token) {
      throw new AppError(ErrorCode.TOKEN_INVALID, 'No refresh token', HttpStatus.UNAUTHORIZED);
    }
    try {
      const session = await this.sessions.refresh(token, body.subject, clientMeta(request));
      this.cookies.set(response, body.subject, session.refresh.token, session.refresh.expiresAt);
      return { accessToken: session.accessToken, expiresIn: session.expiresIn };
    } catch (error) {
      this.cookies.clear(response, body.subject);
      throw error;
    }
  }

  @Post('logout')
  @Public()
  @CsrfProtected()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'End this device session',
    description:
      'Revokes the refresh cookie session and clears it together with its session hint cookie.',
  })
  @ApiNoContentResponse({ description: 'Signed out (also when there was no session)' })
  @ApiCsrf()
  async logout(
    @Body({ schema: subjectSchema }) body: SubjectBody,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const token = this.cookies.read(request, body.subject);
    if (token) await this.sessions.end(token, body.subject);
    this.cookies.clear(response, body.subject);
  }

  @Post('logout-all')
  @Audiences(Audience.Staff, Audience.Customer)
  @AllowPendingPasswordChange()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited(AuditAction.LogoutAll, AuditEntity.User)
  @ApiBearerAuth('staff')
  @ApiBearerAuth('customer')
  @ApiOperation({
    summary: 'End every session of the signed-in account',
    description: 'Invalidates all access tokens (tokenVersion) and revokes all refresh tokens.',
  })
  @ApiNoContentResponse({ description: 'All sessions ended' })
  @ApiErrors([401, 'UNAUTHORIZED or TOKEN_INVALID'])
  async logoutAll(
    @CurrentPrincipal() principal: Principal,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    this.audit.setEntity(
      principal.kind === 'staff' ? AuditEntity.User : AuditEntity.Customer,
      principal.id,
    );
    await this.sessions.endAll(principal);
    this.cookies.clear(response, principal.kind === 'staff' ? Audience.Staff : Audience.Customer);
  }

  @Get('me')
  @Audiences(Audience.Staff, Audience.Customer)
  @AllowPendingPasswordChange()
  @ApiBearerAuth('staff')
  @ApiBearerAuth('customer')
  @ApiOperation({ summary: 'The signed-in staff member or customer' })
  @ApiOkResponse({ description: 'Current account', standardSchema: meSchema })
  @ApiErrors([401, 'UNAUTHORIZED or TOKEN_INVALID'])
  async me(@CurrentPrincipal() principal: Principal): Promise<MeResponse> {
    if (principal.kind === 'staff') {
      const user = await this.prisma.db.user.findUniqueOrThrow({ where: { id: principal.id } });
      return { kind: 'staff', ...toStaffDto(user) };
    }
    const customer = await this.prisma.db.customer.findUniqueOrThrow({
      where: { id: principal.id },
    });
    return { kind: 'customer', id: customer.id, phone: customer.phone, name: customer.name };
  }

  @Post('staff/change-password')
  @AllowPendingPasswordChange()
  @Throttle({ default: { limit: 10, ttl: MINUTE } })
  @HttpCode(HttpStatus.OK)
  @Audited(AuditAction.PasswordChanged, AuditEntity.User)
  @ApiBearerAuth('staff')
  @ApiOperation({
    summary: 'Change own password',
    description:
      'At least 10 characters, not a common password, not containing the email or name. Ends every other session and returns a new access token and refresh cookie.',
  })
  @ApiOkResponse({
    description: 'Password changed; new session',
    standardSchema: accessTokenSchema,
  })
  @ApiErrors(
    [401, 'INVALID_CREDENTIALS (current password wrong) or TOKEN_INVALID'],
    [422, 'PASSWORD_POLICY with the reasons in details'],
    [429, 'TOO_MANY_ATTEMPTS'],
  )
  async changePassword(
    @CurrentUser() user: StaffPrincipal,
    @Body({ schema: changePasswordSchema }) body: ChangePasswordBody,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AccessTokenResponse> {
    const session = await this.staffAuth.changePassword(
      user,
      body.currentPassword,
      body.newPassword,
      clientMeta(request),
    );
    this.cookies.set(response, Audience.Staff, session.refresh.token, session.refresh.expiresAt);
    return { accessToken: session.accessToken, expiresIn: session.expiresIn };
  }
}
