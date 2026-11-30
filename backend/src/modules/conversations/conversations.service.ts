import { toConversationDto, type ConversationDto } from '../../contracts/dto.js';
import { AppError } from '../../middlewares/errors.js';
import type { ConversationsRepository } from './conversations.repository.js';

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
  };
}
