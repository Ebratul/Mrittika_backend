import { Module } from '@nestjs/common';

import { ChatbotController } from './chatbot.controller.js';
import { ChatbotService } from './chatbot.service.js';
import { ChatbotAdminController } from './chatbot-admin.controller.js';
import { ChatbotAgentClient } from './chatbot-agent.client.js';
import { ChatbotSettingsService } from './chatbot-settings.service.js';

@Module({
  controllers: [ChatbotController, ChatbotAdminController],
  providers: [ChatbotService, ChatbotSettingsService, ChatbotAgentClient],
})
export class ChatbotModule {}
