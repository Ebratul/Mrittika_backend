import type { z } from 'zod';

import type {
  agentCheckSchema,
  chatbotCheckSchema,
  chatbotConfigSchema,
  chatbotSettingsSchema,
  chatbotSettingsWriteSchema,
  chatReplySchema,
  chatRequestSchema,
  chatStatusSchema,
} from './chatbot.schemas.js';

export type ChatbotConfig = z.output<typeof chatbotConfigSchema>;
export type ChatbotSettingsWrite = z.output<typeof chatbotSettingsWriteSchema>;
export type ChatbotSettingsDto = z.output<typeof chatbotSettingsSchema>;
export type ChatbotCheck = z.output<typeof chatbotCheckSchema>;
export type AgentCheck = z.output<typeof agentCheckSchema>;
export type ChatRequest = z.output<typeof chatRequestSchema>;
export type ChatReply = z.output<typeof chatReplySchema>;
export type ChatStatus = z.output<typeof chatStatusSchema>;

export const CHATBOT_KEYS = ['apiKey', 'embeddingApiKey', 'langsmithApiKey'] as const;
export type ChatbotKey = (typeof CHATBOT_KEYS)[number];
export type ChatbotKeys = Partial<Record<ChatbotKey, string>>;

/** Model access sent to the agent with each request; the agent stores none of it. */
export interface AgentModelConfig {
  apiKey: string;
  baseUrl: string | null;
  model: string;
  embeddingApiKey: string | null;
  embeddingBaseUrl: string | null;
  embeddingModel: string | null;
  langsmithApiKey: string | null;
  langsmithProject: string | null;
  instructions: string | null;
}
