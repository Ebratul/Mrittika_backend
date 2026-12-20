import { HttpStatus, Injectable, Logger } from '@nestjs/common';

import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { AppConfig } from '../../config/app-config.js';
import type { BkashReply, BkashState } from './payment.interface.js';
import { bkashReplySchema } from './payment.schemas.js';

const OK = '0000';
const TIMEOUT_MS = 10_000;
// bKash's tokens last an hour and it limits how often one may be requested.
const TOKEN_MARGIN_MS = 5 * 60_000;

/** bKash tokenized checkout v1.2.0-beta, the "checkout URL" flow without agreements. */
@Injectable()
export class BkashClient {
  private readonly logger = new Logger(BkashClient.name);
  private token: { value: Promise<string>; expiresAt: number } | null = null;

  constructor(private readonly config: AppConfig) {}

  get configured(): boolean {
    return this.config.get('BKASH_APP_KEY') !== undefined;
  }

  get demo(): boolean {
    return this.config.get('BKASH_BASE_URL').includes('sandbox');
  }

  async create(input: {
    amount: string;
    invoice: string;
    reference: string;
    callbackUrl: string;
  }): Promise<{ paymentId: string; url: string }> {
    const reply = await this.call('create', {
      mode: '0011',
      intent: 'sale',
      currency: 'BDT',
      amount: input.amount,
      merchantInvoiceNumber: input.invoice,
      payerReference: input.reference,
      callbackURL: input.callbackUrl,
    });
    if (reply?.statusCode !== OK || !reply.paymentID || !reply.bkashURL) {
      this.logger.warn(`bKash create refused: ${describe(reply)}`);
      throw unavailable();
    }
    return { paymentId: reply.paymentID, url: reply.bkashURL };
  }

  /**
   * Takes the money the customer approved, then says what became of it. Any answer but a clear success is
   * checked with the status call: a timeout or "already completed" may still have moved money.
   */
  async execute(paymentId: string): Promise<BkashState | null> {
    const state = completed(await this.call('execute', { paymentID: paymentId }));
    return state ?? this.status(paymentId);
  }

  async status(paymentId: string): Promise<BkashState | null> {
    const reply = await this.call('payment/status', { paymentID: paymentId });
    if (reply?.statusCode !== OK) return null;
    return completed(reply) ?? { completed: false };
  }

  /** null when bKash did not answer. */
  private async call(path: string, body: object): Promise<BkashReply | null> {
    try {
      const token = await this.authorize();
      return await this.post(path, { Authorization: token, 'X-App-Key': this.key() }, body);
    } catch (error) {
      this.logger.warn(
        `bKash ${path} failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      return null;
    }
  }

  private key(): string {
    return this.config.get('BKASH_APP_KEY') ?? '';
  }

  private authorize(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now()) return this.token.value;
    const entry = { value: this.grant(), expiresAt: Date.now() + 3_600_000 - TOKEN_MARGIN_MS };
    this.token = entry;
    entry.value.catch(() => {
      if (this.token === entry) this.token = null;
    });
    return entry.value;
  }

  private async grant(): Promise<string> {
    const reply = await this.post(
      'token/grant',
      {
        username: this.config.get('BKASH_USERNAME') ?? '',
        password: this.config.get('BKASH_PASSWORD') ?? '',
      },
      { app_key: this.key(), app_secret: this.config.get('BKASH_APP_SECRET') },
    );
    if (reply.statusCode !== OK || !reply.id_token) {
      throw new Error(`no token: ${describe(reply)}`);
    }
    return reply.id_token;
  }

  private async post(
    path: string,
    headers: Record<string, string>,
    body: object,
  ): Promise<BkashReply> {
    const response = await fetch(
      `${this.config.get('BKASH_BASE_URL')}/tokenized/checkout/${path}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        redirect: 'error',
      },
    );
    // A refused token would otherwise be reused until it expires.
    if (response.status === 401 || response.status === 403) this.token = null;
    if (!response.ok) throw new Error(`status ${String(response.status)}`);
    return bkashReplySchema.parse(await response.json());
  }
}

function completed(reply: BkashReply | null): BkashState | null {
  if (reply?.statusCode !== OK || reply.transactionStatus !== 'Completed') return null;
  if (!reply.trxID || !reply.amount || reply.currency !== 'BDT') return null;
  return { completed: true, trxId: reply.trxID, amount: reply.amount };
}

function describe(reply: BkashReply | null): string {
  return reply ? `${reply.statusCode ?? '-'} ${reply.statusMessage ?? ''}`.trim() : 'no answer';
}

export function unavailable(): AppError {
  return new AppError(
    ErrorCode.SERVICE_UNAVAILABLE,
    'bKash payment is not available right now',
    HttpStatus.SERVICE_UNAVAILABLE,
  );
}
