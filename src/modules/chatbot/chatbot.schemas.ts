import { z } from 'zod';

import { moneySchema } from '../../common/dto/fields.js';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', 'host.docker.internal']);

/** https, or plain http to a model server on the same machine: a key is sent there with every request. */
const providerUrl = z
  .url({ protocol: /^https?$/ })
  .max(300)
  .refine(
    (value) => {
      if (!URL.canParse(value)) return false;
      const url = new URL(value);
      return (
        (url.protocol === 'https:' || LOCAL_HOSTS.has(url.hostname)) &&
        !url.username &&
        !url.password
      );
    },
    { error: 'must be an https URL (http only for localhost)' },
  )
  .meta({ example: 'https://api.openai.com/v1' });
const modelName = z.string().trim().min(1).max(200);
// Left out: keep the stored key. null: remove it.
const secretInput = z.string().trim().min(8).max(500).nullable().optional();

/** What is stored, keys aside. A stored value that no longer validates falls back to the defaults. */
export const chatbotConfigSchema = z.object({
  enabled: z.boolean(),
  baseUrl: providerUrl.nullable(),
  model: modelName.nullable(),
  embeddingBaseUrl: providerUrl.nullable(),
  embeddingModel: modelName.nullable(),
  langsmithProject: z.string().trim().min(1).max(100).nullable(),
  instructions: z.string().trim().min(1).max(2000).nullable(),
  dailyModelReplies: z.number().int().min(0).max(10_000),
});

export const chatbotSettingsWriteSchema = chatbotConfigSchema
  .extend({
    apiKey: secretInput,
    embeddingApiKey: secretInput,
    langsmithApiKey: secretInput,
  })
  .strict();

const keyHint = z.string().nullable().meta({
  description: 'Last characters of the stored key, or null while none is stored',
  example: '…a1B2',
});

export const chatbotSettingsSchema = chatbotConfigSchema.extend({
  apiKeyHint: keyHint,
  embeddingApiKeyHint: keyHint,
  langsmithApiKeyHint: keyHint,
  agentConfigured: z.boolean().meta({ description: 'CHATBOT_AGENT_URL is set on the server' }),
  canStoreKeys: z.boolean().meta({ description: 'SETTINGS_ENCRYPTION_KEY is set on the server' }),
});

const checkResult = z.enum([
  'ok',
  'not_configured',
  'invalid_key',
  'not_found',
  'rate_limited',
  'unreachable',
  'rejected',
]);

export const chatbotCheckSchema = z.object({
  agent: checkResult.extract(['ok', 'not_configured', 'unreachable']),
  model: checkResult,
  embeddings: checkResult,
});

/** The agent's answer to /check; null means the part works or is not configured. */
export const agentCheckSchema = z.object({
  model: checkResult.exclude(['ok', 'not_configured']).nullable(),
  embeddings: checkResult.exclude(['ok', 'not_configured']).nullable(),
});

export const chatRequestSchema = z
  .object({
    message: z.string().trim().min(1).max(500).meta({ example: '1000 taka er modde ki ki ache?' }),
    history: z
      .array(
        z
          .object({ role: z.enum(['user', 'assistant']), content: z.string().min(1).max(2000) })
          .strict(),
      )
      .max(10)
      .default([]),
    locale: z.enum(['bn', 'en']).default('bn'),
  })
  .strict();

export const chatReplySchema = z.object({
  reply: z.string().min(1),
  products: z.array(
    z.object({
      slug: z.string(),
      name: z.string(),
      price: moneySchema.nullable(),
      imageUrl: z.string().nullable(),
    }),
  ),
});

export const chatStatusSchema = z.object({ enabled: z.boolean() });
