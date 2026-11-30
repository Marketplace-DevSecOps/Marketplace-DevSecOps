import { Router, type RequestHandler } from 'express';
import type { Messaging } from '../../app/messaging.js';
import { serializedBodyLimit } from '../../middlewares/serializedBodyLimit.js';
import { validate } from '../../middlewares/validate.js';
import { createMessagesController, listMessagesSchemas, sendMessageSchemas } from './messages.controller.js';
import { MESSAGE_ENVELOPE_MAX_BYTES } from './messages.schemas.js';

/**
 * API-10 and API-11: history and REST send of a conversation, for its two
 * participants only. requireAuth runs before the envelope check and validation.
 */
export function createMessagesRouter(messaging: Messaging, requireAuth: RequestHandler): Router {
  const controller = createMessagesController(messaging);
  const router = Router();
  router.get('/conversations/:id/messages', requireAuth, validate(listMessagesSchemas), controller.list);
  router.post(
    '/conversations/:id/messages',
    requireAuth,
    serializedBodyLimit(MESSAGE_ENVELOPE_MAX_BYTES),
    validate(sendMessageSchemas),
    controller.send,
  );
  return router;
}
