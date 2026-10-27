import { randomUUID } from 'node:crypto';

import { HttpStatus, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { z } from 'zod';

import { Audience } from '../../common/auth/principal.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { Clock } from '../../common/time/clock.js';
import { durationToMs } from '../../common/time/duration.js';
import { AppConfig } from '../../config/app-config.js';
import { UserRole } from '../../generated/prisma/client.js';

const ISSUER = 'mrittika-api';

const claimsSchema = z.object({
  sub: z.uuid(),
  typ: z.enum([Audience.Staff, Audience.Customer]),
  aud: z.enum([Audience.Staff, Audience.Customer]),
  tv: z.int().min(0),
  role: z.enum(UserRole).optional(),
});

export type AccessClaims = z.infer<typeof claimsSchema>;

export interface IssuedAccessToken {
  accessToken: string;
  /** Seconds. */
  expiresIn: number;
}

function invalidToken(): AppError {
  return new AppError(ErrorCode.TOKEN_INVALID, 'Invalid or expired token', HttpStatus.UNAUTHORIZED);
}

@Injectable()
export class AccessTokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: AppConfig,
    private readonly clock: Clock,
  ) {}

  issue(claims: { sub: string; typ: Audience; tv: number; role?: UserRole }): IssuedAccessToken {
    const ttl =
      claims.typ === Audience.Staff
        ? this.config.get('JWT_ACCESS_TTL')
        : this.config.get('CUSTOMER_ACCESS_TTL');
    const expiresIn = durationToMs(ttl) / 1000;
    const accessToken = this.jwt.sign(
      {
        typ: claims.typ,
        tv: claims.tv,
        role: claims.role,
        iat: Math.floor(this.clock.now().getTime() / 1000),
      },
      {
        secret: this.config.get('JWT_ACCESS_SECRET'),
        algorithm: 'HS256',
        subject: claims.sub,
        audience: claims.typ,
        issuer: ISSUER,
        expiresIn,
        jwtid: randomUUID(),
      },
    );
    return { accessToken, expiresIn };
  }

  /** Verified claims for a token whose audience is one of `audiences`; otherwise TOKEN_INVALID. */
  verify(token: string, audiences: readonly [Audience, ...Audience[]]): AccessClaims {
    let payload: unknown;
    try {
      payload = this.jwt.verify(token, {
        secret: this.config.get('JWT_ACCESS_SECRET'),
        algorithms: ['HS256'],
        issuer: ISSUER,
        audience: [...audiences] as [Audience, ...Audience[]],
        clockTimestamp: Math.floor(this.clock.now().getTime() / 1000),
      });
    } catch {
      throw invalidToken();
    }
    const claims = claimsSchema.safeParse(payload);
    if (!claims.success || claims.data.typ !== claims.data.aud) throw invalidToken();
    return claims.data;
  }
}
