import type { RequestHandler } from 'express';
import type { Messaging } from '../../app/messaging.js';
import { getAuth } from '../../middlewares/requireAuth.js';
import { getValidated } from '../../middlewares/validate.js';
import { conversationIdParams } from '../conversations/conversations.schemas.js';
import { MessagingRateLimitError } from '../realtime/messaging.socket.js';
import { listMessagesQuery, sendMessageBody } from './messages.schemas.js';

/** Messages are private to the two participants: never cached. */
export const MESSAGES_CACHE_CONTROL = 'no-store';

export const listMessagesSchemas = { params: conversationIdParams, query: listMessagesQuery };
export const sendMessageSchemas = { params: conversationIdParams, body: sendMessageBody };

export interface MessagesController {
  list: RequestHandler;
  send: RequestHandler;
}

export function createMessagesController(messaging: Messaging): MessagesController {
  return {
    async list(req, res) {
      const { params, query } = getValidated(req, listMessagesSchemas);
      const page = await messaging.messages.list(getAuth(req).userId, params.id, query);
      res.set('Cache-Control', MESSAGES_CACHE_CONTROL).json(page);
    },
    async send(req, res) {
      const { params, body } = getValidated(req, sendMessageSchemas);
      // The sender is always the session user.
      const senderId = getAuth(req).userId;
      // Participant first: a third party gets the unknown-id 404, not a 429,
      // and consumes no quota.
      await messaging.conversations.requireParticipant(senderId, params.id);
      try {
        messaging.quota.consumeUser(senderId);
        messaging.quota.consumeConversation(params.id);
      } catch (err) {
        if (err instanceof MessagingRateLimitError) res.set('Retry-After', String(err.retryAfterSeconds));
        throw err;
      }
      const receipt = await messaging.messages.send({ senderId, conversationId: params.id, ...body });
      // Committed: the realtime layer broadcasts it. Replays are not re-broadcast.
      if (receipt.created) messaging.events.emitCommitted(receipt);
      res
        .status(receipt.created ? 201 : 200)
        .set('Cache-Control', MESSAGES_CACHE_CONTROL)
        .json(receipt.message);
    },
  };
}
