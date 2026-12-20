import { HttpStatus, Injectable } from '@nestjs/common';

import { throttleTracker } from '../../common/auth/login-backoff.js';
import { hmacSha256Hex } from '../../common/crypto/crypto.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { AppConfig } from '../../config/app-config.js';
import { RateWindowService } from '../../redis/rate-window.service.js';
import type { ChatbotCheck, ChatReply, ChatRequest, ChatStatus } from './chatbot.interface.js';
import { ChatbotAgentClient } from './chatbot-agent.client.js';
import { ChatbotSettingsService } from './chatbot-settings.service.js';

const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;
const MESSAGES_PER_CLIENT_PER_HOUR = 60;

@Injectable()
export class ChatbotService {
  constructor(
    private readonly settings: ChatbotSettingsService,
    private readonly agent: ChatbotAgentClient,
    private readonly windows: RateWindowService,
    private readonly config: AppConfig,
  ) {}

  async status(): Promise<ChatStatus> {
    if (!this.agent.configured) return { enabled: false };
    return { enabled: (await this.settings.forAgent()).enabled };
  }

  async reply(request: ChatRequest, ip: string | null): Promise<ChatReply> {
    const { enabled, dailyModelReplies, llm } = await this.settings.forAgent();
    if (!enabled || !this.agent.configured) {
      throw new AppError(
        ErrorCode.SERVICE_UNAVAILABLE,
        'The chat assistant is switched off',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    const client = hmacSha256Hex(this.config.get('OTP_PEPPER'), `client:${throttleTracker(ip)}`);
    const hit = await this.windows.tryHit(
      `chat:client:${client}`,
      HOUR_MS,
      MESSAGES_PER_CLIENT_PER_HOUR,
    );
    if (!hit.allowed) {
      throw new AppError(
        ErrorCode.TOO_MANY_REQUESTS,
        'Too many messages; try again later',
        HttpStatus.TOO_MANY_REQUESTS,
        undefined,
        { 'Retry-After': String(Math.max(1, Math.ceil(hit.waitMs / 1000))) },
      );
    }
    // Over the day's budget the agent still answers, from its built-in rules and at no cost.
    const paid =
      llm !== null &&
      dailyModelReplies > 0 &&
      (await this.windows.tryHit('chat:model', DAY_MS, dailyModelReplies)).allowed;
    return this.agent.chat(request, paid ? llm : null);
  }

  /** Tries the saved settings against the real providers. */
  async check(): Promise<ChatbotCheck> {
    const off = { model: 'not_configured', embeddings: 'not_configured' } as const;
    if (!this.agent.configured) return { agent: 'not_configured', ...off };
    const { llm } = await this.settings.forAgent();
    if (!llm) return { agent: (await this.agent.healthy()) ? 'ok' : 'unreachable', ...off };
    // Another embedding provider needs a key of its own.
    const embeds =
      llm.embeddingModel !== null &&
      (llm.embeddingApiKey !== null || llm.embeddingBaseUrl === null);
    try {
      const result = await this.agent.check(llm);
      return {
        agent: 'ok',
        model: result.model ?? 'ok',
        embeddings: embeds ? (result.embeddings ?? 'ok') : 'not_configured',
      };
    } catch {
      return { agent: 'unreachable', ...off };
    }
  }
}
