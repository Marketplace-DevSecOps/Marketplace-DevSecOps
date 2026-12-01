import { z } from 'zod';
import { toConversationDto, type ConversationDto } from '../../contracts/dto.js';
import { buildPage, decodeCursor, type Page } from '../../contracts/pagination.js';
import { AppError } from '../../middlewares/errors.js';
import { cursorScope } from '../products/products.service.js';
import type { ConversationsRepository } from './conversations.repository.js';
import type { ListConversationsQuery } from './conversations.schemas.js';

/** Cursor content of a conversations page (updatedAt DESC, id DESC). */
const listCursorSchema = z.strictObject({
  f: z.string().length(22),
  u: z.iso.datetime(),
  id: z.uuid(),
});

/** Same neutral detail as the products cursors. */
function invalidCursor(): AppError {
  return new AppError('VALIDATION_ERROR', {
    details: [{ location: 'query', path: 'cursor', code: 'invalid_value', message: 'Invalid value.' }],
  });
}

/**
 * Business rules of conversations, shared by REST and Socket.IO. The buyer
 * always comes from the session; the seller from the product.
 */
export interface ConversationsService {
  /**
   * API-09: the session user's conversation about a public listing, created on
   * first contact. 404 for an unknown, removed or inactive-category listing
   * alike; 403 when the user is its seller.
   */
  open(buyerId: string, productId: string): Promise<{ conversation: ConversationDto; created: boolean }>;
  /**
   * Authorization of every conversation-scoped action (history, send, socket
   * join). 404 NOT_FOUND alike for an unknown conversation and a third party;
   * ADMIN gets no exception.
   */
  requireParticipant(userId: string, conversationId: string): Promise<{ lastMessageSeq: number }>;
  /** API-09: the session user's conversations, most recently updated first, keyset-paginated. */
  list(userId: string, query: ListConversationsQuery): Promise<Page<ConversationDto>>;
}

export function createConversationsService(repository: ConversationsRepository): ConversationsService {
  return {
    async open(buyerId, productId) {
      const result = await repository.open(buyerId, productId);
      switch (result.outcome) {
        case 'created':
        case 'existing':
          return { conversation: toConversationDto(result.row), created: result.outcome === 'created' };
        case 'not_found':
          throw new AppError('NOT_FOUND');
        case 'own_product':
          throw new AppError('FORBIDDEN');
      }
    },

    async requireParticipant(userId, conversationId) {
      const state = await repository.findParticipantState(userId, conversationId);
      if (state === null) throw new AppError('NOT_FOUND');
      return { lastMessageSeq: state.lastMessageSeq };
    },

    async list(userId, { cursor, limit }) {
      // Bound to the user: a cursor replayed by someone else is refused.
      const scope = cursorScope('conversations', { userId });
      let after: { updatedAt: Date; id: string } | undefined;
      if (cursor !== undefined) {
        const position = decodeCursor(cursor, listCursorSchema);
        if (position.f !== scope) throw invalidCursor();
        after = { updatedAt: new Date(position.u), id: position.id };
      }
      const rows = await repository.listForParticipant({ userId, after, take: limit + 1 });
      return buildPage(rows, limit, toConversationDto, (row) => ({
        f: scope,
        u: row.updatedAt.toISOString(),
        id: row.id,
      }));
    },
  };
}
