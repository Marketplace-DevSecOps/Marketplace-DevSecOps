import type { Logger } from 'pino';
import type { PrismaClient } from '../generated/prisma/client.js';
import { createConversationsRepository } from '../modules/conversations/conversations.repository.js';
import { createConversationsService, type ConversationsService } from '../modules/conversations/conversations.service.js';
import { createMessagesRepository } from '../modules/messages/messages.repository.js';
import { createMessagesService, type MessagesService } from '../modules/messages/messages.service.js';

/**
 * Messaging services shared by REST and Socket.IO. Built once at bootstrap and
 * injected into createApp and the realtime layer, so both transports apply the
 * same rules on the same state.
 */
export interface Messaging {
  conversations: ConversationsService;
  messages: MessagesService;
}

export interface MessagingOptions {
  /** Error logger for the message events added with the send path. */
  logger?: Pick<Logger, 'error'>;
}

export function createMessaging(prisma: PrismaClient, _options: MessagingOptions = {}): Messaging {
  const conversations = createConversationsService(createConversationsRepository(prisma));
  return {
    conversations,
    messages: createMessagesService(createMessagesRepository(prisma), conversations),
  };
}
