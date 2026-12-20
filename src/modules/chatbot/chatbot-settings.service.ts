import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';

import { openSecret, sealSecret } from '../../common/crypto/secret-box.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { AppConfig } from '../../config/app-config.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditContext } from '../audit/audit-context.js';
import {
  type AgentModelConfig,
  CHATBOT_KEYS,
  type ChatbotConfig,
  type ChatbotKey,
  type ChatbotKeys,
  type ChatbotSettingsDto,
  type ChatbotSettingsWrite,
} from './chatbot.interface.js';
import { chatbotConfigSchema } from './chatbot.schemas.js';

// A SiteSetting row outside the settings registry: GET /admin/site-settings lists the registry, and this row
// holds sealed keys.
const SETTING_KEY = 'chatbot';

const DEFAULTS: ChatbotConfig = {
  enabled: true,
  baseUrl: null,
  model: null,
  embeddingBaseUrl: null,
  embeddingModel: null,
  langsmithProject: null,
  instructions: null,
  dailyModelReplies: 500,
};

const sealedSchema = z.partialRecord(z.enum(CHATBOT_KEYS), z.string());

interface Stored {
  config: ChatbotConfig;
  sealed: z.output<typeof sealedSchema>;
}

const hint = (key: string | undefined) => (key ? `…${key.slice(-4)}` : null);

/** Every host a stored key is sent to under `config`. LangSmith's address is fixed. */
function destinations(key: ChatbotKey, config: ChatbotConfig): string {
  if (key === 'apiKey') return config.baseUrl ?? '';
  if (key === 'embeddingApiKey') return config.embeddingBaseUrl ?? config.baseUrl ?? '';
  return '';
}

@Injectable()
export class ChatbotSettingsService {
  private readonly logger = new Logger(ChatbotSettingsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditContext,
    private readonly config: AppConfig,
  ) {}

  private async load(): Promise<Stored> {
    const row = await this.prisma.siteSetting.findUnique({ where: { key: SETTING_KEY } });
    const value = z.looseObject({ sealed: z.unknown() }).safeParse(row?.value);
    if (!value.success) return { config: DEFAULTS, sealed: {} };
    const config = chatbotConfigSchema.safeParse({ ...DEFAULTS, ...value.data });
    const sealed = sealedSchema.safeParse(value.data.sealed);
    return {
      config: config.success ? config.data : DEFAULTS,
      sealed: sealed.success ? sealed.data : {},
    };
  }

  private open(sealed: Stored['sealed']): ChatbotKeys {
    const secret = this.config.get('SETTINGS_ENCRYPTION_KEY');
    if (!secret) return {};
    const keys: ChatbotKeys = {};
    for (const name of CHATBOT_KEYS) {
      const box = sealed[name];
      if (!box) continue;
      const value = openSecret(secret, name, box);
      if (value === null)
        this.logger.warn(`Stored chatbot ${name} cannot be opened; enter it again`);
      else keys[name] = value;
    }
    return keys;
  }

  private toDto(config: ChatbotConfig, keys: ChatbotKeys): ChatbotSettingsDto {
    return {
      ...config,
      apiKeyHint: hint(keys.apiKey),
      embeddingApiKeyHint: hint(keys.embeddingApiKey),
      langsmithApiKeyHint: hint(keys.langsmithApiKey),
      agentConfigured: this.config.get('CHATBOT_AGENT_URL') !== undefined,
      canStoreKeys: this.config.get('SETTINGS_ENCRYPTION_KEY') !== undefined,
    };
  }

  async get(): Promise<ChatbotSettingsDto> {
    const { config, sealed } = await this.load();
    return this.toDto(config, this.open(sealed));
  }

  async save(body: ChatbotSettingsWrite): Promise<ChatbotSettingsDto> {
    const current = await this.load();
    const config = chatbotConfigSchema.parse(body);
    const secret = this.config.get('SETTINGS_ENCRYPTION_KEY');
    const sealed = Object.fromEntries(
      Object.entries(current.sealed).filter(([name]) => body[name as ChatbotKey] !== null),
    ) as Stored['sealed'];
    for (const name of CHATBOT_KEYS) {
      const value = body[name];
      if (value) {
        if (!secret) {
          throw new AppError(
            ErrorCode.SERVICE_UNAVAILABLE,
            'Set SETTINGS_ENCRYPTION_KEY on the server to store API keys',
            HttpStatus.SERVICE_UNAVAILABLE,
          );
        }
        sealed[name] = sealSecret(secret, name, value);
      } else if (
        sealed[name] &&
        destinations(name, config) !== destinations(name, current.config)
      ) {
        // Otherwise anyone who can edit the address could have the stored key sent to a server of theirs.
        throw new AppError(
          ErrorCode.UNPROCESSABLE,
          'Enter the API key again when its address changes',
          HttpStatus.UNPROCESSABLE_ENTITY,
          [{ path: name, message: 'enter the key again' }],
        );
      }
    }
    this.audit.setBefore(this.toDto(current.config, this.open(current.sealed)));
    this.audit.setEntityId(SETTING_KEY);
    const value = { ...config, sealed };
    await this.prisma.siteSetting.upsert({
      where: { key: SETTING_KEY },
      create: { key: SETTING_KEY, value },
      update: { value },
    });
    return this.toDto(config, this.open(sealed));
  }

  /** What the agent needs, or a null model while no key and model name are set. */
  async forAgent(): Promise<{
    enabled: boolean;
    dailyModelReplies: number;
    llm: AgentModelConfig | null;
  }> {
    const { config, sealed } = await this.load();
    const { enabled, dailyModelReplies, model } = config;
    const keys = this.open(sealed);
    if (!keys.apiKey || !model) return { enabled, dailyModelReplies, llm: null };
    return {
      enabled,
      dailyModelReplies,
      llm: {
        apiKey: keys.apiKey,
        baseUrl: config.baseUrl,
        model,
        embeddingApiKey: keys.embeddingApiKey ?? null,
        embeddingBaseUrl: config.embeddingBaseUrl,
        embeddingModel: config.embeddingModel,
        langsmithApiKey: keys.langsmithApiKey ?? null,
        langsmithProject: config.langsmithProject,
        instructions: config.instructions,
      },
    };
  }
}
