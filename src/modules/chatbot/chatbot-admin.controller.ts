import { Body, Controller, Get, HttpCode, HttpStatus, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { Permissions } from '../../common/auth/decorators.js';
import { Permission } from '../../common/auth/permissions.js';
import { AuditAction, AuditEntity } from '../audit/audit-actions.js';
import { Audited } from '../audit/audited.decorator.js';
import { ApiErrors } from '../auth/api-docs.js';
import type {
  ChatbotCheck,
  ChatbotSettingsDto,
  ChatbotSettingsWrite,
} from './chatbot.interface.js';
import {
  chatbotCheckSchema,
  chatbotSettingsSchema,
  chatbotSettingsWriteSchema,
} from './chatbot.schemas.js';
import { ChatbotService } from './chatbot.service.js';
import { ChatbotSettingsService } from './chatbot-settings.service.js';

@ApiTags('admin: settings')
@ApiBearerAuth('staff')
@Permissions(Permission.SettingsManage)
@ApiErrors([401, 'UNAUTHORIZED'], [403, 'FORBIDDEN'])
@Controller('admin/chatbot')
export class ChatbotAdminController {
  constructor(
    private readonly settings: ChatbotSettingsService,
    private readonly chatbot: ChatbotService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Chatbot settings; keys only as a hint of their last characters' })
  @ApiOkResponse({ description: 'Chatbot settings', standardSchema: chatbotSettingsSchema })
  get(): Promise<ChatbotSettingsDto> {
    return this.settings.get();
  }

  @Put()
  @Audited(AuditAction.SettingUpdate, AuditEntity.SiteSetting)
  @ApiOperation({
    summary: 'Replace the chatbot settings',
    description:
      'A key that is left out stays as it is, null removes it. A key must be sent again when the address it goes to changes.',
  })
  @ApiOkResponse({ description: 'Chatbot settings', standardSchema: chatbotSettingsSchema })
  @ApiErrors(
    [400, 'VALIDATION_FAILED'],
    [422, 'UNPROCESSABLE: the address changed and the key was not sent again'],
    [503, 'SERVICE_UNAVAILABLE: the server has no SETTINGS_ENCRYPTION_KEY'],
  )
  save(
    @Body({ schema: chatbotSettingsWriteSchema }) body: ChatbotSettingsWrite,
  ): Promise<ChatbotSettingsDto> {
    return this.settings.save(body);
  }

  @Post('check')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Try the saved keys and models with one small request each' })
  @ApiOkResponse({ description: 'Result per part', standardSchema: chatbotCheckSchema })
  check(): Promise<ChatbotCheck> {
    return this.chatbot.check();
  }
}
