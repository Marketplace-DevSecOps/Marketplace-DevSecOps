import { Router, type RequestHandler } from 'express';
import { validate } from '../../middlewares/validate.js';
import type { ProductsService } from '../products/products.service.js';
import { chatSchemas, createAssistantController } from './assistant.controller.js';
import type { AssistantLimiters, AssistantQuotaOptions } from './assistant.quota.js';
import type { AssistantService } from './assistant.service.js';
import type { AssistantProvider } from './providers/provider.js';

/** Overrides for tests only; production uses the configuration. */
export interface AssistantOptions {
  /** Provider instance; its mode must match ASSISTANT_MODE. */
  provider?: AssistantProvider;
  /** Turn deadline, bypassing the ASSISTANT_TIMEOUT_MS bounds. */
  timeoutMs?: number;
  quota?: AssistantQuotaOptions;
  /** Catalogue search used by the searchProducts tool. */
  products?: Pick<ProductsService, 'search'>;
}

export interface AssistantRouterDependencies {
  requireAuth: RequestHandler;
  service: AssistantService;
  limiters: AssistantLimiters;
  inFlight: RequestHandler;
}

/**
 * API-12. Order: IP quota (unauthenticated floods count), session, user quota
 * (invalid bodies count), strict body, one turn in flight per user, handler.
 */
export function createAssistantRouter({ requireAuth, service, limiters, inFlight }: AssistantRouterDependencies): Router {
  const controller = createAssistantController(service);
  const router = Router();
  router.post('/assistant/chat', limiters.perIp, requireAuth, limiters.perUser, validate(chatSchemas), inFlight, controller.chat);
  return router;
}
