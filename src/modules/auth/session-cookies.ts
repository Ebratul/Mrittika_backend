import { Injectable } from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';

import { Audience } from '../../common/auth/principal.js';
import { readCookie } from '../../common/http/cookies.js';
import { AppConfig } from '../../config/app-config.js';

/** Separate cookies so one browser can hold a staff and a customer session (ADR 0008). */
export const REFRESH_COOKIE: Readonly<Record<Audience, string>> = {
  [Audience.Staff]: 'mcs_rt',
  [Audience.Customer]: 'mcs_crt',
};

@Injectable()
export class SessionCookies {
  constructor(private readonly config: AppConfig) {}

  private options(): CookieOptions {
    return {
      httpOnly: true,
      secure: this.config.get('COOKIE_SECURE'),
      sameSite: 'lax',
      // Only the auth routes ever see the refresh token.
      path: `/${this.config.get('API_PREFIX')}/v1/auth`,
      domain: this.config.get('COOKIE_DOMAIN'),
    };
  }

  read(request: Request, audience: Audience): string | undefined {
    return readCookie(request.headers.cookie, REFRESH_COOKIE[audience]);
  }

  set(response: Response, audience: Audience, token: string, expiresAt: Date): void {
    response.cookie(REFRESH_COOKIE[audience], token, { ...this.options(), expires: expiresAt });
  }

  clear(response: Response, audience: Audience): void {
    response.clearCookie(REFRESH_COOKIE[audience], this.options());
  }
}
