import { Router, type RequestHandler } from 'express';
import type { Messaging } from '../../app/messaging.js';
import { validate } from '../../middlewares/validate.js';
import { createMessagesController, listMessagesSchemas } from './messages.controller.js';

/**
 * API-10: history of a conversation, for its two participants only.
 * requireAuth runs before validation.
 */
export function createMessagesRouter(messaging: Messaging, requireAuth: RequestHandler): Router {
  const controller = createMessagesController(messaging);
  const router = Router();
  router.get('/conversations/:id/messages', requireAuth, validate(listMessagesSchemas), controller.list);
  return router;
}
