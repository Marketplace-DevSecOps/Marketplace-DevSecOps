import { Router } from 'express';
import type { PrismaClient } from '../generated/prisma/client.js';
import type { Config } from '../infrastructure/config.js';
import { createRequireAuth } from '../middlewares/requireAuth.js';
import { createAuthRouter } from '../modules/auth/auth.routes.js';
import type { SessionEvents } from '../modules/auth/session-events.js';
import { createSessionsRepository } from '../modules/auth/sessions.repository.js';
import { createSessionsService } from '../modules/auth/sessions.service.js';
import { createAccessTokenService } from '../modules/auth/tokens.js';
import { createCategoriesRouter } from '../modules/categories/categories.routes.js';
import { createConversationsRouter } from '../modules/conversations/conversations.routes.js';
import { createHealthRouter } from '../modules/health/health.routes.js';
import { createMessagesRouter } from '../modules/messages/messages.routes.js';
import { createProductsRouter } from '../modules/products/products.routes.js';
import { createUsersRouter } from '../modules/users/users.routes.js';
import type { Messaging } from './messaging.js';

export interface ApiDependencies {
  prisma: PrismaClient;
  config: Config;
  /** Session revocation hook, shared with the realtime module (Phase 5). */
  sessionEvents: SessionEvents;
  /** Conversation and message services, shared with the realtime module. */
  messaging: Messaging;
}

/** Router mounted at /api/v1. Feature modules register their routes here. */
export function createApiRouter({ prisma, config, sessionEvents, messaging }: ApiDependencies): Router {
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
  return router;
}
