import { toMessageDto } from '../../contracts/dto.js';
import { AppError } from '../../middlewares/errors.js';
import { id } from '../products/products.schemas.js';
import type { CommittedMessage } from '../realtime/messaging.socket.js';
import type { MessagesRepository } from './messages.repository.js';
import { sendMessageBody } from './messages.schemas.js';

export interface SendMessageCommand {
  /** Always the session user, never the payload. */
  senderId: string;
  conversationId: string;
  clientMessageId: string;
  body: string;
}

/** Re-validation of every send, whatever the transport already checked. */
const sendCommandSchema = sendMessageBody.extend({ senderId: id, conversationId: id });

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
}

export function createMessagesService(repository: MessagesRepository): MessagesService {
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
  };
}
