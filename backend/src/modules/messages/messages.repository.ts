import type { MessageRow } from '../../contracts/dto.js';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { isRecordNotFound, isTransactionTimeout, isUniqueViolation } from '../../infrastructure/prismaErrors.js';
import { AppError } from '../../middlewares/errors.js';
import { MESSAGE_SELECT } from '../conversations/conversations.repository.js';
import { MAX_SEQ } from './messages.schemas.js';

/**
 * Data access of the messages module. Every read of a conversation states the
 * participant filter in its `where`; the sender always comes from the session.
 */

export interface SendRecord {
  senderId: string;
  conversationId: string;
  clientMessageId: string;
  /** Already normalized. */
  body: string;
}

export type SendResult =
  /** `replay`: the same sender already sent this key with the same body in this conversation. */
  | { outcome: 'created' | 'replay'; row: MessageRow }
  /** Unknown conversation or the sender is not a participant: indistinguishable on purpose. */
  | { outcome: 'not_found' }
  /** The key was already used by this sender with another body or in another conversation. */
  | { outcome: 'conflict' }
  /** The conversation reached MAX_SEQ. */
  | { outcome: 'exhausted' };

export interface MessagesRepository {
  /** Stores a message with the next seq of its conversation, or returns the earlier one for the same key. */
  send(record: SendRecord): Promise<SendResult>;
  /** Messages with seq > afterSeq, seq ASC; empty unless `userId` takes part in the conversation. */
  listAfter(listing: MessageListing): Promise<MessageRow[]>;
}

export interface MessageListing {
  userId: string;
  conversationId: string;
  afterSeq: number;
  take: number;
}

/** Same key: a replay only when conversation and body are identical. */
function classify(existing: MessageRow, { conversationId, body }: SendRecord): SendResult {
  return existing.conversationId === conversationId && existing.body === body
    ? { outcome: 'replay', row: existing }
    : { outcome: 'conflict' };
}

export function createMessagesRepository(prisma: PrismaClient): MessagesRepository {
  return {
    async send(record) {
      const { senderId, conversationId, clientMessageId, body } = record;
      try {
        return await prisma.$transaction(async (tx): Promise<SendResult> => {
          // Participant check first, before any lookup that could reveal content.
          const conversation = await tx.conversation.findFirst({
            where: { id: conversationId, participants: { some: { userId: senderId } } },
            select: { lastMessageSeq: true },
          });
          if (conversation === null) return { outcome: 'not_found' };

          const existing = await tx.message.findUnique({
            where: { senderId_clientMessageId: { senderId, clientMessageId } },
            select: MESSAGE_SELECT,
          });
          if (existing !== null) return classify(existing, record);

          if (conversation.lastMessageSeq >= MAX_SEQ) return { outcome: 'exhausted' };

          // One UPDATE ... RETURNING: the row lock serializes concurrent sends of
          // the conversation, so they get consecutive numbers. @updatedAt moves
          // the conversation to the top of the inbox.
          let seq: number;
          try {
            ({ lastMessageSeq: seq } = await tx.conversation.update({
              where: { id: conversationId, lastMessageSeq: { lt: MAX_SEQ } },
              data: { lastMessageSeq: { increment: 1 } },
              select: { lastMessageSeq: true },
            }));
          } catch (err) {
            // The counter reached the bound concurrently.
            if (isRecordNotFound(err)) return { outcome: 'exhausted' };
            throw err;
          }

          const row = await tx.message.create({
            data: { conversationId, senderId, clientMessageId, body, seq },
            select: MESSAGE_SELECT,
          });
          return { outcome: 'created', row };
        });
      } catch (err) {
        if (isUniqueViolation(err)) {
          // An identical concurrent send committed first (the rollback returned
          // the counter). A (conversationId, seq) violation cannot happen under
          // the row lock: if it does, the re-read misses and it stays a 500.
          const existing = await prisma.message.findUnique({
            where: { senderId_clientMessageId: { senderId, clientMessageId } },
            select: MESSAGE_SELECT,
          });
          if (existing === null) throw err;
          return classify(existing, record);
        }
        if (isTransactionTimeout(err)) throw new AppError('SERVICE_UNAVAILABLE');
        throw err;
      }
    },
    listAfter({ userId, conversationId, afterSeq, take }) {
      return prisma.message.findMany({
        where: { conversationId, seq: { gt: afterSeq }, conversation: { participants: { some: { userId } } } },
        orderBy: { seq: 'asc' },
        select: MESSAGE_SELECT,
        take,
      });
    },
  };
}
