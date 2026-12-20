import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import type { z } from 'zod';

import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { AppConfig } from '../../config/app-config.js';
import type { AgentCheck, AgentModelConfig, ChatReply, ChatRequest } from './chatbot.interface.js';
import { agentCheckSchema, chatReplySchema } from './chatbot.schemas.js';

// Longer than the agent's own limit for the model (20 s), shorter than REQUEST_TIMEOUT_MS.
const TIMEOUT_MS = 25_000;

/** The Python service in the Mrittika_rag_agent repository. */
@Injectable()
export class ChatbotAgentClient {
  private readonly logger = new Logger(ChatbotAgentClient.name);

  constructor(private readonly config: AppConfig) {}

  get configured(): boolean {
    return this.config.get('CHATBOT_AGENT_URL') !== undefined;
  }

  chat(request: ChatRequest, llm: AgentModelConfig | null): Promise<ChatReply> {
    return this.post('chat', { ...request, llm }, chatReplySchema);
  }

  check(llm: AgentModelConfig): Promise<AgentCheck> {
    return this.post('check', { llm }, agentCheckSchema);
  }

  async healthy(): Promise<boolean> {
    try {
      const response = await fetch(`${this.config.get('CHATBOT_AGENT_URL') ?? ''}/health`, {
        signal: AbortSignal.timeout(5000),
        redirect: 'error',
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  private async post<T>(path: string, body: unknown, schema: z.ZodType<T>): Promise<T> {
    const url = this.config.get('CHATBOT_AGENT_URL');
    const token = this.config.get('CHATBOT_AGENT_TOKEN');
    if (!url || !token) throw this.unavailable();
    try {
      const response = await fetch(`${url}/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        redirect: 'error',
      });
      if (!response.ok) throw new Error(`status ${String(response.status)}`);
      return schema.parse(await response.json());
    } catch (error) {
      // The request body holds keys; only the error's own text is logged.
      this.logger.warn(
        `Chat agent /${path} failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      throw this.unavailable();
    }
  }

  private unavailable(): AppError {
    return new AppError(
      ErrorCode.SERVICE_UNAVAILABLE,
      'The chat assistant is not available right now',
      HttpStatus.SERVICE_UNAVAILABLE,
    );
  }
}
