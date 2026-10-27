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

/**
 * Site-wide companions of the refresh cookies that only say "a session probably exists", so the website's
 * middleware (which never sees the auth-path refresh cookie) can redirect before rendering. They carry no
 * secret and grant nothing: every API call still needs an access token (ADR 0008).
 */
export const SESSION_HINT_COOKIE: Readonly<Record<Audience, string>> = {
  [Audience.Staff]: 'mcs_staff',
  [Audience.Customer]: 'mcs_customer',
};

const SESSION_HINT_VALUE = '1';

@Injectable()
export class SessionCookies {
  constructor(private readonly config: AppConfig) {}

  private options(path: string): CookieOptions {
    return {
      httpOnly: true,
      secure: this.config.get('COOKIE_SECURE'),
      sameSite: 'lax',
      path,
      domain: this.config.get('COOKIE_DOMAIN'),
    };
  }

  // Only the auth routes ever see the refresh token.
  private refreshOptions(): CookieOptions {
    return this.options(`/${this.config.get('API_PREFIX')}/v1/auth`);
  }

  private hintOptions(): CookieOptions {
    return this.options('/');
  }

  read(request: Request, audience: Audience): string | undefined {
    return readCookie(request.headers.cookie, REFRESH_COOKIE[audience]);
  }

  set(response: Response, audience: Audience, token: string, expiresAt: Date): void {
    response.cookie(REFRESH_COOKIE[audience], token, {
      ...this.refreshOptions(),
      expires: expiresAt,
    });
    response.cookie(SESSION_HINT_COOKIE[audience], SESSION_HINT_VALUE, {
      ...this.hintOptions(),
      expires: expiresAt,
    });
  }

  clear(response: Response, audience: Audience): void {
    response.clearCookie(REFRESH_COOKIE[audience], this.refreshOptions());
    response.clearCookie(SESSION_HINT_COOKIE[audience], this.hintOptions());
  }
}
