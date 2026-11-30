import type { RequestHandler } from 'express';
import { getAuth } from '../../middlewares/requireAuth.js';
import { getValidated } from '../../middlewares/validate.js';
import { listConversationsQuery, openConversationBody } from './conversations.schemas.js';
import type { ConversationsService } from './conversations.service.js';

/** Conversations are private to their two participants: never cached. */
export const CONVERSATIONS_CACHE_CONTROL = 'no-store';

export const openConversationSchemas = { body: openConversationBody };
export const listConversationsSchemas = { query: listConversationsQuery };

export interface ConversationsController {
  open: RequestHandler;
  list: RequestHandler;
}

export function createConversationsController(service: ConversationsService): ConversationsController {
  return {
    async open(req, res) {
      const { body } = getValidated(req, openConversationSchemas);
      // The buyer is always the session user.
      const { conversation, created } = await service.open(getAuth(req).userId, body.productId);
      res
        .status(created ? 201 : 200)
        .set('Cache-Control', CONVERSATIONS_CACHE_CONTROL)
        .json(conversation);
    },
    async list(req, res) {
      const { query } = getValidated(req, listConversationsSchemas);
      const page = await service.list(getAuth(req).userId, query);
      res.set('Cache-Control', CONVERSATIONS_CACHE_CONTROL).json(page);
    },
  };
}
