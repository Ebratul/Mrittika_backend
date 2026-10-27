import { Injectable } from '@nestjs/common';

/** Source of "now" for token, OTP and lockout timing, so tests can move time without sleeping. */
@Injectable()
export class Clock {
  now(): Date {
    return new Date();
  }
}
