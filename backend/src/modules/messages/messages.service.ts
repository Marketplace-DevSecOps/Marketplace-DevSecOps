import { z } from 'zod';
import { toMessageDto, type MessageDto } from '../../contracts/dto.js';
import { buildPage, decodeCursor, type Page } from '../../contracts/pagination.js';
import { AppError } from '../../middlewares/errors.js';
import type { ConversationsService } from '../conversations/conversations.service.js';
import { id } from '../products/products.schemas.js';
import { cursorScope } from '../products/products.service.js';
import type { CommittedMessage } from '../realtime/messaging.socket.js';
import type { MessagesRepository } from './messages.repository.js';
import { MAX_SEQ, sendMessageBody, type ListMessagesQuery } from './messages.schemas.js';

export interface SendMessageCommand {
  /** Always the session user, never the payload. */
  senderId: string;
  conversationId: string;
  clientMessageId: string;
  body: string;
}

/** Re-validation of every send, whatever the transport already checked. */
const sendCommandSchema = sendMessageBody.extend({ senderId: id, conversationId: id });

/** Cursor content of a history page: seq of the last message returned. */
const historyCursorSchema = z.strictObject({
  f: z.string().length(22),
  s: z.number().int().min(1).max(MAX_SEQ),
});

/** Same neutral detail as the products cursors. */
function invalidCursor(): AppError {
  return new AppError('VALIDATION_ERROR', {
    details: [{ location: 'query', path: 'cursor', code: 'invalid_value', message: 'Invalid value.' }],
  });
}

/**
 * Business rules of messages, shared by REST and Socket.IO. The service never
 * logs the body and never emits events: each transport publishes after commit.
 */
export interface MessagesService {
  /**
   * Stores a message with the next seq of its conversation. Resolves after the
   * transaction committed; `created: false` for an idempotent replay (same
   * sender, key, conversation and body). 404 NOT_FOUND for an unknown
   * conversation or a third party alike; 409 CONFLICT for a key reused with
   * another body or conversation, or a conversation at MAX_SEQ.
   */
  send(command: SendMessageCommand): Promise<CommittedMessage>;
  /**
   * API-10: history of a conversation, seq ASC, after `afterSeq` (default 0)
   * or after the position of `cursor`. 404 NOT_FOUND as for send.
   */
  list(userId: string, conversationId: string, query: ListMessagesQuery): Promise<Page<MessageDto>>;
}

export function createMessagesService(
  repository: MessagesRepository,
  conversations: Pick<ConversationsService, 'requireParticipant'>,
): MessagesService {
  return {
    async send(command) {
      // Normalizing twice is idempotent, so inputs from the socket layer pass unchanged.
      const parsed = sendCommandSchema.safeParse(command);
      if (!parsed.success) throw new AppError('VALIDATION_ERROR');
      const result = await repository.send(parsed.data);
      switch (result.outcome) {
        case 'created':
        case 'replay':
          return { message: toMessageDto(result.row), created: result.outcome === 'created' };
        case 'not_found':
          throw new AppError('NOT_FOUND');
        case 'conflict':
        case 'exhausted':
          throw new AppError('CONFLICT');
      }
    },

    async list(userId, conversationId, { cursor, afterSeq, limit }) {
      // Checked on every page, cursor or not: 404 alike for unknown and third party.
      await conversations.requireParticipant(userId, conversationId);
      // Bound to the conversation: a cursor of another listing is refused.
      const scope = cursorScope('messages', { conversationId });
      let start = afterSeq ?? 0;
      if (cursor !== undefined) {
        const position = decodeCursor(cursor, historyCursorSchema);
        if (position.f !== scope) throw invalidCursor();
        start = position.s;
      }
      const rows = await repository.listAfter({ userId, conversationId, afterSeq: start, take: limit + 1 });
      return buildPage(rows, limit, toMessageDto, (row) => ({ f: scope, s: row.seq }));
    },
  };
}
