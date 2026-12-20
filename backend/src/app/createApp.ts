import express, { type Express, type Router } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import type { PrismaClient } from '../generated/prisma/client.js';
import type { Config } from '../infrastructure/config.js';
import { getPrisma } from '../infrastructure/prisma.js';
import { correlationId } from '../middlewares/correlationId.js';
import { cors } from '../middlewares/cors.js';
import { errorHandler, notFoundHandler } from '../middlewares/errors.js';
import type { QuotaLimits } from '../middlewares/quotas.js';
import { requireJsonBody } from '../middlewares/requireJsonBody.js';
import type { MediaStorage } from '../modules/media/media.storage.js';
import type { AssistantOptions } from '../modules/assistant/assistant.routes.js';
import { createSessionEvents, type SessionEvents } from '../modules/auth/session-events.js';
import { createMessaging, type Messaging } from './messaging.js';
import { createApiRouter } from './routes.js';

export interface AppOptions {
  config: Config;
  logger: Logger;
  /** Database client; defaults to the process-wide client for the configured environment. */
  prisma?: PrismaClient;
  /** Hook to register extra routes on the /api/v1 router (used by tests only). */
  extendApiRouter?: (router: Router) => void;
  /** Session revocation events; Phase 5 realtime subscribes to the same instance. */
  sessionEvents?: SessionEvents;
  /** Conversation and message services; the realtime layer receives the same instance. */
  messaging?: Messaging;
  /** Assistant provider, deadline, quotas and catalogue search overrides (used by tests only). */
  assistant?: AssistantOptions;
  /** Picture storage override (tests); omitted: built from MEDIA_BUCKET, null: pictures disabled. */
  media?: MediaStorage | null;
  /** Limits of the registration, listing, conversation and search quotas (used by tests only). */
  quotas?: Partial<QuotaLimits>;
}

/** Builds the Express application without listening, so tests can drive it with Supertest. */
export function createApp({
  config,
  logger,
  prisma = getPrisma(config),
  extendApiRouter,
  sessionEvents = createSessionEvents({ logger }),
  messaging = createMessaging(prisma, { logger, quota: { multiplier: config.QUOTA_MULTIPLIER } }),
  assistant,
  media,
  quotas,
}: AppOptions): Express {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', config.TRUST_PROXY);

  // 1. Correlation id (accepted from X-Request-Id if safe, otherwise generated).
  app.use(correlationId());

  // 2. Structured request logs; sensitive headers and fields are redacted by the logger.
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as express.Request).correlationId,
      customLogLevel: (_req, res, err) => {
        if (err !== undefined || res.statusCode >= 500) return 'error';
        if (res.statusCode >= 400) return 'warn';
        return 'info';
      },
    }),
  );

  // 3. Security headers and CORS allowlist. JSON API: the CSP allows nothing to
  // load, frame or submit; HSTS only in production (served behind TLS there).
  // Other Helmet defaults are kept (nosniff, CORP same-origin, …).
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'none'"],
          formAction: ["'none'"],
        },
      },
      xFrameOptions: { action: 'deny' },
      strictTransportSecurity: config.NODE_ENV === 'production' ? { maxAge: 31_536_000, includeSubDomains: true } : false,
      referrerPolicy: { policy: 'no-referrer' },
    }),
  );
  app.use(cors(config.CORS_ORIGINS));

  // 4. JSON-only bodies (415 otherwise), then the body size limit.
  app.use(requireJsonBody());
  app.use(express.json({ limit: config.BODY_LIMIT, strict: true }));

  // 5. Rate limiting: route-level (login, registration, listing, conversation, search, messaging and assistant quotas).
  // 6. Authentication: route-level middleware added with the auth module.
  // 7. Validation (Zod) and authorization: route-level middleware per endpoint.

  // 8. Versioned API router.
  const apiRouter = createApiRouter({
    prisma,
    config,
    sessionEvents,
    messaging,
    logger,
    ...(assistant ? { assistant } : {}),
    ...(media !== undefined ? { media } : {}),
    ...(quotas ? { quotas } : {}),
  });
  extendApiRouter?.(apiRouter);
  app.use('/api/v1', apiRouter);

  // 9. Unknown routes, then central error handler.
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
