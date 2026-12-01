import { Router } from 'express';
import type { PrismaClient } from '../generated/prisma/client.js';
import type { Config } from '../infrastructure/config.js';
import { createRequireAuth } from '../middlewares/requireAuth.js';
import { createAssistantLimiters, createInFlightGuard } from '../modules/assistant/assistant.quota.js';
import { createAssistantRouter, type AssistantOptions } from '../modules/assistant/assistant.routes.js';
import { createAssistantService } from '../modules/assistant/assistant.service.js';
import { resolveAssistantProvider } from '../modules/assistant/providers/registry.js';
import { createAuthRouter } from '../modules/auth/auth.routes.js';
import type { SessionEvents } from '../modules/auth/session-events.js';
import { createSessionsRepository } from '../modules/auth/sessions.repository.js';
import { createSessionsService } from '../modules/auth/sessions.service.js';
import { createAccessTokenService } from '../modules/auth/tokens.js';
import { createCategoriesRouter } from '../modules/categories/categories.routes.js';
import { createConversationsRouter } from '../modules/conversations/conversations.routes.js';
import { createHealthRouter } from '../modules/health/health.routes.js';
import { createMessagesRouter } from '../modules/messages/messages.routes.js';
import { createProductsRepository } from '../modules/products/products.repository.js';
import { createProductsRouter } from '../modules/products/products.routes.js';
import { createProductsService } from '../modules/products/products.service.js';
import { createUsersRouter } from '../modules/users/users.routes.js';
import type { Messaging } from './messaging.js';

export interface ApiDependencies {
  prisma: PrismaClient;
  config: Config;
  /** Session revocation hook, shared with the realtime module (Phase 5). */
  sessionEvents: SessionEvents;
  /** Conversation and message services, shared with the realtime module. */
  messaging: Messaging;
  /** Assistant overrides (tests only). */
  assistant?: AssistantOptions;
}

/** Router mounted at /api/v1. Feature modules register their routes here. */
export function createApiRouter({ prisma, config, sessionEvents, messaging, assistant = {} }: ApiDependencies): Router {
  const sessions = createSessionsService(createSessionsRepository(prisma), { events: sessionEvents });
  const tokens = createAccessTokenService(config);
  // One instance shared by every protected route (Phase 4+ modules reuse it).
  const requireAuth = createRequireAuth({ tokens, sessions });
  const router = Router();
  router.use(createHealthRouter());
  router.use(createAuthRouter({ prisma, config, sessions, tokens }));
  router.use(createUsersRouter(prisma, requireAuth));
  router.use(createCategoriesRouter(prisma));
  router.use(createProductsRouter(prisma, requireAuth));
  router.use(createConversationsRouter(messaging.conversations, requireAuth));
  router.use(createMessagesRouter(messaging, requireAuth));
  // API-12. Throws ConfigError when ASSISTANT_MODE=provider has no registered adapter.
  const assistantService = createAssistantService({
    provider: resolveAssistantProvider(config, assistant.provider),
    // Same public-visibility search as GET /products.
    products: assistant.products ?? createProductsService(createProductsRepository(prisma)),
    timeoutMs: assistant.timeoutMs ?? config.ASSISTANT_TIMEOUT_MS,
  });
  router.use(
    createAssistantRouter({
      requireAuth,
      service: assistantService,
      limiters: createAssistantLimiters(assistant.quota),
      inFlight: createInFlightGuard({
        ...(assistant.quota?.inFlightCeilingMs !== undefined ? { ceilingMs: assistant.quota.inFlightCeilingMs } : {}),
      }),
    }),
  );
  return router;
}
