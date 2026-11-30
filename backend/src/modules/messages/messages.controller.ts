import type { RequestHandler } from 'express';
import type { Messaging } from '../../app/messaging.js';
import { getAuth } from '../../middlewares/requireAuth.js';
import { getValidated } from '../../middlewares/validate.js';
import { conversationIdParams } from '../conversations/conversations.schemas.js';
import { listMessagesQuery } from './messages.schemas.js';

/** Messages are private to the two participants: never cached. */
export const MESSAGES_CACHE_CONTROL = 'no-store';

export const listMessagesSchemas = { params: conversationIdParams, query: listMessagesQuery };

export interface MessagesController {
  list: RequestHandler;
}

export function createMessagesController(messaging: Messaging): MessagesController {
  return {
    async list(req, res) {
      const { params, query } = getValidated(req, listMessagesSchemas);
      const page = await messaging.messages.list(getAuth(req).userId, params.id, query);
      res.set('Cache-Control', MESSAGES_CACHE_CONTROL).json(page);
    },
  };
}
