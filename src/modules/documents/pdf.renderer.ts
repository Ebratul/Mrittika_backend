import { HttpStatus, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { type Browser, chromium } from 'playwright-core';

import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { AppConfig } from '../../config/app-config.js';

// A document that has not rendered by then is stuck (missing font, crashed tab); the request gets a 503.
const RENDER_TIMEOUT_MS = 15_000;
const MAX_PARALLEL_RENDERS = 2;
const MAX_WAITING_RENDERS = 20;

function unavailable(message: string): AppError {
  return new AppError(ErrorCode.PDF_UNAVAILABLE, message, HttpStatus.SERVICE_UNAVAILABLE);
}

/**
 * HTML → PDF through headless Chromium (ADR 0010), because Chromium's HarfBuzz shaping gets Bangla conjuncts
 * right. One browser is started on first use and shared; each document gets its own page with JavaScript off
 * and no network, since templates are self-contained.
 */
@Injectable()
export class PdfRenderer implements OnApplicationShutdown {
  private browser: Promise<Browser> | null = null;
  private active = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(private readonly config: AppConfig) {}

  private launch(): Promise<Browser> {
    this.browser ??= chromium
      .launch({
        executablePath: this.config.get('CHROMIUM_PATH'),
        args: ['--disable-dev-shm-usage'],
      })
      .then((browser) => {
        // A crashed or killed browser is started again on the next document instead of failing them all.
        browser.on('disconnected', () => {
          this.browser = null;
        });
        return browser;
      })
      .catch((error: unknown) => {
        this.browser = null;
        throw error;
      });
    return this.browser;
  }

  /** Each tab costs tens of megabytes; documents beyond the limit wait their turn. */
  private async slot(): Promise<() => void> {
    if (this.active >= MAX_PARALLEL_RENDERS) {
      // Beyond this many waiting, more requests only hold memory; ask the caller to come back.
      if (this.waiting.length >= MAX_WAITING_RENDERS)
        throw unavailable('Too many documents at once; try again shortly');
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    }
    this.active += 1;
    return () => {
      this.active -= 1;
      this.waiting.shift()?.();
    };
  }

  async render(html: string): Promise<Buffer> {
    if (this.config.get('PDF_RENDERER') === 'disabled')
      throw unavailable('PDF documents are switched off');
    const release = await this.slot();
    try {
      const browser = await this.launch();
      const context = await browser.newContext({ javaScriptEnabled: false, offline: true });
      try {
        const page = await context.newPage();
        page.setDefaultTimeout(RENDER_TIMEOUT_MS);
        await page.setContent(html, { waitUntil: 'load' });
        await page.evaluate(() => document.fonts.ready).catch(() => undefined);
        return await page.pdf({ preferCSSPageSize: true, printBackground: true });
      } finally {
        await context.close().catch(() => undefined);
      }
    } catch {
      throw unavailable('The document could not be rendered; try again');
    } finally {
      release();
    }
  }

  async onApplicationShutdown(): Promise<void> {
    const browser = await this.browser?.catch(() => null);
    await browser?.close();
  }
}
