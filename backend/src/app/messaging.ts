import type { Logger } from 'pino';
import type { PrismaClient } from '../generated/prisma/client.js';
import { createConversationsRepository } from '../modules/conversations/conversations.repository.js';
import { createConversationsService, type ConversationsService } from '../modules/conversations/conversations.service.js';
import { createMessageEvents, type MessageEvents } from '../modules/messages/message-events.js';
import { createMessagesRepository } from '../modules/messages/messages.repository.js';
import { createMessageQuota, type MessageQuota, type MessageQuotaOptions } from '../modules/messages/messages.quota.js';
import { createMessagesService, type MessagesService } from '../modules/messages/messages.service.js';

/**
 * Messaging services shared by REST and Socket.IO. Built once at bootstrap and
 * injected into createApp and the realtime layer, so both transports apply the
 * same rules on the same state (quota store and message events included).
 */
export interface Messaging {
  conversations: ConversationsService;
  messages: MessagesService;
  /** Send quotas, consumed by both transports. */
  quota: MessageQuota;
  /** REST creations, broadcast by the realtime layer. */
  events: MessageEvents;
}

export interface MessagingOptions {
  /** Error logger of the message events listeners. */
  logger?: Pick<Logger, 'error'>;
  /** Quota limits and clock, for tests. */
  quota?: MessageQuotaOptions;
}

export function createMessaging(prisma: PrismaClient, { logger, quota }: MessagingOptions = {}): Messaging {
  const conversations = createConversationsService(createConversationsRepository(prisma));
  return {
    conversations,
    messages: createMessagesService(createMessagesRepository(prisma), conversations),
    quota: createMessageQuota(quota),
    events: createMessageEvents(logger ? { logger } : {}),
  };
}
