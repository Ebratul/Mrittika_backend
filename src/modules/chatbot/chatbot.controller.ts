import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';

import { Public } from '../../common/decorators/public.decorator.js';
import { ApiErrors } from '../auth/api-docs.js';
import type { ChatReply, ChatRequest, ChatStatus } from './chatbot.interface.js';
import { chatReplySchema, chatRequestSchema, chatStatusSchema } from './chatbot.schemas.js';
import { ChatbotService } from './chatbot.service.js';

@ApiTags('chat')
@Public()
@Controller('chat')
export class ChatbotController {
  constructor(private readonly chatbot: ChatbotService) {}

  @Get()
  @ApiOperation({ summary: 'Whether the website shows the chat' })
  @ApiOkResponse({ description: 'Chat status', standardSchema: chatStatusSchema })
  status(): Promise<ChatStatus> {
    return this.chatbot.status();
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Ask the menu assistant',
    description:
      'Answers from the live menu and site pages. Nothing is stored: the caller sends the earlier turns.',
  })
  @ApiOkResponse({ description: 'Reply and the dishes it names', standardSchema: chatReplySchema })
  @ApiErrors(
    [400, 'VALIDATION_FAILED'],
    [429, 'TOO_MANY_REQUESTS'],
    [503, 'SERVICE_UNAVAILABLE: switched off or not reachable'],
  )
  reply(
    @Body({ schema: chatRequestSchema }) body: ChatRequest,
    @Req() request: Request,
  ): Promise<ChatReply> {
    return this.chatbot.reply(body, request.ip ?? null);
  }
}
