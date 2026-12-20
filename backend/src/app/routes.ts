import { Router } from 'express';
import type { Logger } from 'pino';
import type { PrismaClient } from '../generated/prisma/client.js';
import type { Config } from '../infrastructure/config.js';
import { createAbuseLimiters, type QuotaLimits } from '../middlewares/quotas.js';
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
import { createProductImagesRouter } from '../modules/media/media.routes.js';
import { createMediaStorage } from '../modules/media/media.factory.js';
import type { MediaStorage } from '../modules/media/media.storage.js';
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
  /** Limits of the abuse quotas (tests only); defaults to DEFAULT_QUOTA_LIMITS. */
  quotas?: Partial<QuotaLimits>;
  /** Picture storage; defaults to the one configured by MEDIA_BUCKET, null disables pictures (tests). */
  media?: MediaStorage | null;
  /** App logger, for security events raised outside a request logger (refresh-token reuse). */
  logger?: Logger;
}

/** Router mounted at /api/v1. Feature modules register their routes here. */
export function createApiRouter({
  prisma,
  config,
  sessionEvents,
  messaging,
  assistant = {},
  quotas = {},
  media = createMediaStorage(config),
  logger,
}: ApiDependencies): Router {
  const sessions = createSessionsService(createSessionsRepository(prisma), {
    events: sessionEvents,
    ...(logger ? { logger } : {}),
  });
  const tokens = createAccessTokenService(config);
  // One instance shared by every protected route (Phase 4+ modules reuse it).
  const requireAuth = createRequireAuth({ tokens, sessions });
  // One store per app: registration, listings, conversations and public search.
  const abuse = createAbuseLimiters(quotas, config.QUOTA_MULTIPLIER);
  const router = Router();
  router.use(createHealthRouter());
  router.use(createAuthRouter({ prisma, config, sessions, tokens, registerLimiter: abuse.register }));
  router.use(createUsersRouter(prisma, requireAuth));
  router.use(createCategoriesRouter(prisma));
  router.use(createProductsRouter(prisma, requireAuth, abuse, media));
  router.use(createProductImagesRouter(prisma, requireAuth, abuse, media, config.MEDIA_MAX_BYTES));
  router.use(createConversationsRouter(messaging.conversations, requireAuth, abuse.conversationOpen));
  router.use(createMessagesRouter(messaging, requireAuth));
  // API-12. In provider mode, the Gemini adapter reads its key from the backend environment.
  const assistantService = createAssistantService({
    provider: resolveAssistantProvider(config, assistant.provider),
    // Same public-visibility search as GET /products.
    products: assistant.products ?? createProductsService(createProductsRepository(prisma), media),
    timeoutMs: assistant.timeoutMs ?? config.ASSISTANT_TIMEOUT_MS,
  });
  router.use(
    createAssistantRouter({
      requireAuth,
      service: assistantService,
      limiters: createAssistantLimiters({ multiplier: config.QUOTA_MULTIPLIER, ...assistant.quota }),
      inFlight: createInFlightGuard({
        ...(assistant.quota?.inFlightCeilingMs !== undefined ? { ceilingMs: assistant.quota.inFlightCeilingMs } : {}),
      }),
    }),
  );
  return router;
}
