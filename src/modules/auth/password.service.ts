import { Injectable, type OnModuleInit } from '@nestjs/common';
import argon2 from 'argon2';

import { ARGON2_OPTIONS } from '../../common/auth/argon2-options.js';
import { randomToken } from '../../common/crypto/crypto.js';

@Injectable()
export class PasswordService implements OnModuleInit {
  // Verified against for unknown emails, so a miss costs the same time as a wrong password.
  private dummyHash: Promise<string> | undefined;

  // Computed at startup so the first unknown-email sign-in costs no more than any other.
  async onModuleInit(): Promise<void> {
    this.dummyHash ??= this.hash(randomToken());
    await this.dummyHash;
  }

  hash(password: string): Promise<string> {
    return argon2.hash(password, ARGON2_OPTIONS);
  }

  async verify(hash: string, password: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, password);
    } catch {
      return false;
    }
  }

  async verifyAgainstDummy(password: string): Promise<false> {
    this.dummyHash ??= this.hash(randomToken());
    await this.verify(await this.dummyHash, password);
    return false;
  }
}
