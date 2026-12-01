import type { Server as HttpServer } from 'node:http';
import type { Messaging } from '../../app/messaging.js';
import type { PrismaClient } from '../../generated/prisma/client.js';
import type { Config } from '../../infrastructure/config.js';
import type { SessionEvents } from '../auth/session-events.js';
import { createSessionsRepository } from '../auth/sessions.repository.js';
import { createSessionsService } from '../auth/sessions.service.js';
import { createAccessTokenService } from '../auth/tokens.js';
import { attachMessagingSocket } from './messaging.socket.js';

export interface RealtimeDependencies {
  config: Pick<Config, 'CORS_ORIGINS' | 'JWT_ACCESS_SECRET' | 'JWT_ISSUER' | 'JWT_AUDIENCE'>;
  prisma: PrismaClient;
  /** The instance given to createApp, so logout and refresh reuse end live sockets. */
  sessionEvents: SessionEvents;
  /** The instance given to createApp, so both transports share services, quota and events. */
  messaging: Messaging;
}

export type Realtime = ReturnType<typeof attachMessagingSocket>;

/**
 * Mounts Anas's Socket.IO layer (messaging.socket.ts, used unchanged) on the HTTP
 * server with the shared messaging services. Handshake, origins, rooms, per-recipient
 * checks, limits and revocation are enforced by that layer; this file only wires it.
 */
export function createRealtime(httpServer: HttpServer, { config, prisma, sessionEvents, messaging }: RealtimeDependencies): Realtime {
  const tokens = createAccessTokenService(config);
  const sessions = createSessionsService(createSessionsRepository(prisma), { events: sessionEvents });
  const transport = attachMessagingSocket(httpServer, {
    tokens,
    sessions,
    sessionEvents,
    allowedOrigins: config.CORS_ORIGINS,
    messaging: {
      requireParticipant: (userId, conversationId) => messaging.conversations.requireParticipant(userId, conversationId),
      consumeSendAttempt: async (userId) => {
        messaging.quota.consumeUser(userId);
      },
      // Anas's port has no conversation id in consumeSendAttempt: the per-conversation budget is taken here.
      send: async (input) => {
        messaging.quota.consumeConversation(input.conversationId);
        return messaging.messages.send(input);
      },
    },
  });
  // REST creations are broadcast here; socket creations are published by the transport itself.
  const unsubscribe = messaging.events.onCommitted((receipt) => transport.publishCommitted(receipt));
  return {
    io: transport.io,
    publishCommitted: transport.publishCommitted,
    async close() {
      unsubscribe();
      await transport.close();
    },
  };
}
