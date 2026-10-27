import type { Response } from 'express';
import { describe, expect, it, vi } from 'vitest';

import { testConfig } from '../../../test/support/unit.js';
import { Audience } from '../../common/auth/principal.js';
import { SessionCookies } from './session-cookies.js';

function fakeResponse() {
  const response = { cookie: vi.fn(), clearCookie: vi.fn() };
  return { response, res: response as unknown as Response };
}

const cookies = new SessionCookies(
  testConfig({ COOKIE_DOMAIN: '.mrittika.test', COOKIE_SECURE: 'true' }),
);

describe('SessionCookies', () => {
  it.each([
    [Audience.Staff, 'mcs_rt', 'mcs_staff'],
    [Audience.Customer, 'mcs_crt', 'mcs_customer'],
  ])(
    'sets the %s refresh cookie on the auth path and a site-wide hint with the same expiry',
    (audience, refresh, hint) => {
      const { response, res } = fakeResponse();
      const expires = new Date('2026-11-03T06:00:00.000Z');

      cookies.set(res, audience, 'opaque-token', expires);

      const shared = {
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
        domain: '.mrittika.test',
        expires,
      };
      expect(response.cookie).toHaveBeenCalledWith(refresh, 'opaque-token', {
        ...shared,
        path: '/api/v1/auth',
      });
      expect(response.cookie).toHaveBeenCalledWith(hint, '1', { ...shared, path: '/' });
    },
  );

  it.each([
    [Audience.Staff, 'mcs_rt', 'mcs_staff'],
    [Audience.Customer, 'mcs_crt', 'mcs_customer'],
  ])('clears the %s refresh cookie and its hint on their own paths', (audience, refresh, hint) => {
    const { response, res } = fakeResponse();

    cookies.clear(res, audience);

    expect(response.clearCookie).toHaveBeenCalledWith(
      refresh,
      expect.objectContaining({ path: '/api/v1/auth', domain: '.mrittika.test' }),
    );
    expect(response.clearCookie).toHaveBeenCalledWith(
      hint,
      expect.objectContaining({ path: '/', domain: '.mrittika.test' }),
    );
  });
});
