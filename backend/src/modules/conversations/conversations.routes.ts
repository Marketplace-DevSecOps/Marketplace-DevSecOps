import { Router, type RequestHandler } from 'express';
import { validate } from '../../middlewares/validate.js';
import {
  createConversationsController,
  listConversationsSchemas,
  openConversationSchemas,
} from './conversations.controller.js';
import type { ConversationsService } from './conversations.service.js';

/**
 * API-09: open a conversation about a listing and list the session user's
 * conversations. requireAuth runs before validation; the open quota
 * (src/middlewares/quotas.ts) runs between the two.
 */
export function createConversationsRouter(
  service: ConversationsService,
  requireAuth: RequestHandler,
  conversationOpen: RequestHandler,
): Router {
  const controller = createConversationsController(service);
  const router = Router();
  router.post('/conversations', requireAuth, conversationOpen, validate(openConversationSchemas), controller.open);
  router.get('/conversations', requireAuth, validate(listConversationsSchemas), controller.list);
  return router;
}
