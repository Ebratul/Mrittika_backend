import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';

import { hmacSha256Hex, randomOtp, safeEqualHex } from '../../common/crypto/crypto.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { maskPhone } from '../../common/phone/bd-phone.js';
import { Clock } from '../../common/time/clock.js';
import { AppConfig } from '../../config/app-config.js';
import { OtpPurpose, RefreshSubject } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RateWindowService } from '../../redis/rate-window.service.js';
import type { ClientMeta } from './refresh-token.service.js';
import { type Session, SessionService } from './session.service.js';
import { SMS_PROVIDER, type SmsProvider } from './sms/sms.provider.js';

export const OTP_MAX_ATTEMPTS = 5;
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
export const OTP_LIMITS = {
  perPhonePerMinute: 1,
  perPhonePerHour: 5,
  perIpPerHour: 20,
  // Caps SMS spend and abuse across rotating IPs and numbers; reaching it is logged as an error.
  sitePerHour: 500,
} as const;

export interface CustomerSession extends Session {
  customer: { id: string; phone: string; name: string | null };
}

function invalidOtp(): AppError {
  return new AppError(
    ErrorCode.INVALID_OTP,
    'The code is wrong or has expired',
    HttpStatus.UNAUTHORIZED,
  );
}

@Injectable()
export class CustomerOtpService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
    private readonly clock: Clock,
    private readonly windows: RateWindowService,
    private readonly sessions: SessionService,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
    @InjectPinoLogger(CustomerOtpService.name) private readonly logger: PinoLogger,
  ) {}

  private hmac(value: string): string {
    return hmacSha256Hex(this.config.get('OTP_PEPPER'), value);
  }

  /**
   * Sends a code when allowed. The caller answers 202 either way: blocked numbers and per-phone limits are
   * silent so nothing about a phone number can be learned. Only the per-IP limit is reported (429).
   */
  async request(phone: string, meta: ClientMeta): Promise<void> {
    if (this.isDemoPhone(phone)) return;
    const ipHash = this.hmac(meta.ip ?? 'unknown');
    const network = await this.windows.tryHit(`otp:ip:${ipHash}`, HOUR_MS, OTP_LIMITS.perIpPerHour);
    if (!network.allowed) {
      const seconds = String(Math.max(1, Math.ceil(network.waitMs / 1000)));
      throw new AppError(
        ErrorCode.TOO_MANY_REQUESTS,
        'Too many code requests from this network; try again later',
        HttpStatus.TOO_MANY_REQUESTS,
        undefined,
        { 'Retry-After': seconds },
      );
    }
    const customer = await this.prisma.customer.findUnique({
      where: { phone },
      select: { isBlocked: true, deletedAt: true },
    });
    if (customer?.isBlocked || customer?.deletedAt) return;
    if (
      !(
        await this.windows.tryHit(
          `otp:phone:minute:${phone}`,
          MINUTE_MS,
          OTP_LIMITS.perPhonePerMinute,
        )
      ).allowed
    )
      return;
    if (
      !(await this.windows.tryHit(`otp:phone:hour:${phone}`, HOUR_MS, OTP_LIMITS.perPhonePerHour))
        .allowed
    )
      return;
    if (!(await this.windows.tryHit('otp:site', HOUR_MS, OTP_LIMITS.sitePerHour)).allowed) {
      this.logger.error(
        { limit: OTP_LIMITS.sitePerHour },
        'Site-wide OTP SMS limit reached; codes are not being sent',
      );
      return;
    }

    const now = this.clock.now();
    const ttlSeconds = this.config.get('OTP_TTL_SECONDS');
    const code = randomOtp();
    await this.prisma.$transaction([
      this.prisma.otpCode.updateMany({
        where: { phone, purpose: OtpPurpose.LOGIN, consumedAt: null },
        data: { consumedAt: now },
      }),
      this.prisma.otpCode.create({
        data: {
          phone,
          codeHash: this.hmac(code),
          ipHash,
          purpose: OtpPurpose.LOGIN,
          expiresAt: new Date(now.getTime() + ttlSeconds * 1000),
        },
      }),
    ]);
    const minutes = String(Math.round(ttlSeconds / 60));
    // Not awaited: a gateway round trip would make "code sent" measurably slower than the silent paths.
    this.sms
      .send(
        phone,
        `মৃত্তিকা: আপনার লগইন কোড ${code}। ${minutes} মিনিটের মধ্যে ব্যবহার করুন, কাউকে জানাবেন না।`,
      )
      .catch((error: unknown) => {
        this.logger.error({ err: error, to: maskPhone(phone) }, 'OTP SMS failed');
      });
  }

  async verify(phone: string, code: string, meta: ClientMeta): Promise<CustomerSession> {
    const now = this.clock.now();
    if (this.isDemoPhone(phone)) {
      if (!this.isDemoCode(code)) throw invalidOtp();
      this.logger.warn({ to: maskPhone(phone) }, 'Demo customer signed in with the demo code');
      return this.signIn(phone, now, meta);
    }
    const otp = await this.prisma.otpCode.findFirst({
      where: { phone, purpose: OtpPurpose.LOGIN, consumedAt: null, expiresAt: { gt: now } },
      orderBy: { createdAt: 'desc' },
    });
    if (!otp) throw invalidOtp();
    // Counting first, in one conditional update, keeps parallel guesses within the attempt limit.
    const counted = await this.prisma.otpCode.updateMany({
      where: { id: otp.id, consumedAt: null, attempts: { lt: OTP_MAX_ATTEMPTS } },
      data: { attempts: { increment: 1 } },
    });
    if (counted.count === 0) throw invalidOtp();
    if (!safeEqualHex(otp.codeHash, this.hmac(code))) {
      if (otp.attempts + 1 >= OTP_MAX_ATTEMPTS) {
        await this.prisma.otpCode.update({ where: { id: otp.id }, data: { consumedAt: now } });
      }
      throw invalidOtp();
    }
    const consumed = await this.prisma.otpCode.updateMany({
      where: { id: otp.id, consumedAt: null },
      data: { consumedAt: now },
    });
    if (consumed.count === 0) throw invalidOtp();
    return this.signIn(phone, now, meta);
  }

  /**
   * The demo number from DEMO_CUSTOMER_PHONE signs in with DEMO_CUSTOMER_CODE and never gets an SMS (development
   * and test only; the env schema refuses both in production).
   */
  private isDemoPhone(phone: string): boolean {
    const demo = this.config.get('DEMO_CUSTOMER_PHONE');
    return (
      !this.config.isProduction && Boolean(this.config.get('DEMO_CUSTOMER_CODE')) && phone === demo
    );
  }

  private isDemoCode(code: string): boolean {
    const expected = this.config.get('DEMO_CUSTOMER_CODE') ?? '';
    return safeEqualHex(this.hmac(code), this.hmac(expected));
  }

  private async signIn(phone: string, now: Date, meta: ClientMeta): Promise<CustomerSession> {
    const customer = await this.prisma.customer.upsert({
      where: { phone },
      create: { phone, lastLoginAt: now },
      update: { lastLoginAt: now },
    });
    if (customer.isBlocked || customer.deletedAt) throw invalidOtp();
    const session = await this.sessions.start(
      { type: RefreshSubject.CUSTOMER, customerId: customer.id },
      meta,
    );
    return {
      ...session,
      customer: { id: customer.id, phone: customer.phone, name: customer.name },
    };
  }
}
