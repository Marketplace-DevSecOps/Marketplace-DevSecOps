import type { ConversationRow } from '../../contracts/dto.js';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { isTransactionTimeout, isUniqueViolation } from '../../infrastructure/prismaErrors.js';
import { AppError } from '../../middlewares/errors.js';
import { PUBLIC_PRODUCT_WHERE } from '../products/products.repository.js';

/**
 * Data access of the conversations module. Every read of a conversation states
 * the participant filter in its `where`; the seller always comes from the
 * product row, never from the request.
 */

/** Columns read for MessageDto. */
export const MESSAGE_SELECT = {
  id: true,
  conversationId: true,
  senderId: true,
  body: true,
  clientMessageId: true,
  seq: true,
  createdAt: true,
} as const;

/** Columns read for ConversationDto, with the last message only. */
export const CONVERSATION_SELECT = {
  id: true,
  productId: true,
  lastMessageSeq: true,
  createdAt: true,
  updatedAt: true,
  buyer: { select: { id: true, displayName: true } },
  seller: { select: { id: true, displayName: true } },
  messages: { orderBy: { seq: 'desc' }, take: 1, select: MESSAGE_SELECT },
} as const;

export type OpenResult =
  | { outcome: 'created' | 'existing'; row: ConversationRow }
  /** Unknown, removed or in an inactive category: indistinguishable on purpose. */
  | { outcome: 'not_found' }
  /** The buyer is the seller of the listing. */
  | { outcome: 'own_product' };

export interface ConversationsRepository {
  /** Returns the conversation of `buyerId` about `productId`, creating it with both participants if needed. */
  open(buyerId: string, productId: string): Promise<OpenResult>;
  /** The conversation counter when `userId` is one of its participants; null otherwise. */
  findParticipantState(userId: string, conversationId: string): Promise<{ lastMessageSeq: number } | null>;
  /** The conversations `userId` takes part in, most recently updated first. */
  listForParticipant(listing: ParticipantListing): Promise<ConversationRow[]>;
}

export interface ParticipantListing {
  userId: string;
  /** updatedAt and id of the last row of the previous page. */
  after?: { updatedAt: Date; id: string } | undefined;
  take: number;
}

export function createConversationsRepository(prisma: PrismaClient): ConversationsRepository {
  return {
    async open(buyerId, productId) {
      try {
        return await prisma.$transaction(async (tx): Promise<OpenResult> => {
          // Visibility first: a removed listing answers not_found even when a
          // conversation about it already exists.
          const product = await tx.product.findFirst({
            where: { id: productId, ...PUBLIC_PRODUCT_WHERE },
            select: { sellerId: true },
          });
          if (product === null) return { outcome: 'not_found' };
          const { sellerId } = product;
          if (sellerId === buyerId) return { outcome: 'own_product' };

          const existing = await tx.conversation.findUnique({
            where: { productId_buyerId_sellerId: { productId, buyerId, sellerId } },
            select: CONVERSATION_SELECT,
          });
          if (existing !== null) return { outcome: 'existing', row: existing };

          // Nested write: the conversation and both participant rows commit together.
          const now = new Date();
          const row = await tx.conversation.create({
            data: {
              productId,
              buyerId,
              sellerId,
              createdAt: now,
              updatedAt: now,
              participants: {
                create: [
                  { userId: buyerId, role: 'BUYER' },
                  { userId: sellerId, role: 'SELLER' },
                ],
              },
            },
            select: CONVERSATION_SELECT,
          });
          return { outcome: 'created', row };
        });
      } catch (err) {
        if (isUniqueViolation(err)) {
          // A concurrent request committed the same conversation first.
          const row = await prisma.conversation.findFirst({ where: { productId, buyerId }, select: CONVERSATION_SELECT });
          if (row === null) throw err;
          return { outcome: 'existing', row };
        }
        if (isTransactionTimeout(err)) throw new AppError('SERVICE_UNAVAILABLE');
        throw err;
      }
    },
    findParticipantState(userId, conversationId) {
      return prisma.conversation.findFirst({
        where: { id: conversationId, participants: { some: { userId } } },
        select: { lastMessageSeq: true },
      });
    },
    listForParticipant({ userId, after, take }) {
      return prisma.conversation.findMany({
        where: {
          AND: [
            { participants: { some: { userId } } },
            after
              ? { OR: [{ updatedAt: { lt: after.updatedAt } }, { updatedAt: after.updatedAt, id: { lt: after.id } }] }
              : {},
          ],
        },
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        select: CONVERSATION_SELECT,
        take,
      });
    },
  };
}
