// Request helpers and expectations shared by the conversations and messages
// (API-09 to API-11) tests.
import type { Express } from 'express';
import request from 'supertest';
import { z } from 'zod';
import { productBody, type Member } from './products.js';

/** Exact keys of ConversationDto (Anas's mobile contract). */
export const CONVERSATION_DTO_KEYS = [
  'buyer',
  'createdAt',
  'id',
  'lastMessage',
  'lastMessageSeq',
  'productId',
  'seller',
  'updatedAt',
];
/** Exact keys of MessageDto. */
export const MESSAGE_DTO_KEYS = ['body', 'clientMessageId', 'conversationId', 'createdAt', 'id', 'senderId', 'seq'];

// --- Replica of the mobile wire schemas --------------------------------------
// Field-by-field copy of messageSchema and conversationSchema in
// mobile/src/schemas/api.ts (Anas). The mobile app parses every response with
// them; a DTO that fails here fails on the phone. Keep in sync with that file.

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
const utcDate = z.iso.datetime({ precision: 3 });
function text(max: number) {
  return z
    .string()
    .max(max * 2)
    .refine((value) => {
      const count = [...value].length;
      return count >= 1 && count <= max && value.trim().length > 0;
    });
}
const publicSellerSchema = z.strictObject({ id: uuid, displayName: text(50) });

export const mobileMessageSchema = z.strictObject({
  id: uuid,
  conversationId: uuid,
  senderId: uuid,
  body: text(2000),
  clientMessageId: uuid,
  seq: z.number().int().min(1).max(2147483647),
  createdAt: utcDate,
});

export const mobileConversationSchema = z
  .strictObject({
    id: uuid,
    productId: uuid,
    buyer: publicSellerSchema,
    seller: publicSellerSchema,
    lastMessageSeq: z.number().int().min(0).max(2147483647),
    lastMessage: mobileMessageSchema.nullable(),
    createdAt: utcDate,
    updatedAt: utcDate,
  })
  .refine((conversation) => {
    const message = conversation.lastMessage;
    return (
      conversation.buyer.id !== conversation.seller.id &&
      conversation.updatedAt >= conversation.createdAt &&
      (message === null
        ? conversation.lastMessageSeq === 0
        : message.conversationId === conversation.id && message.seq === conversation.lastMessageSeq)
    );
  });

// --- Requests -----------------------------------------------------------------

/** POST /conversations as `member`. */
export function openConversation(app: Express, member: Member, productId: string) {
  return request(app).post('/api/v1/conversations').set(member.auth).send({ productId });
}

/** GET /conversations as `member`. */
export function listConversations(app: Express, member: Member, query: Record<string, string | number> = {}) {
  return request(app).get('/api/v1/conversations').set(member.auth).query(query);
}

/** Publishes an active listing for `seller` through POST /products; returns its id. */
export async function publishProduct(
  app: Express,
  seller: Member,
  categoryId: string,
  overrides: Record<string, unknown> = {},
): Promise<string> {
  const res = await request(app).post('/api/v1/products').set(seller.auth).send(productBody(categoryId, overrides));
  if (res.status !== 201) throw new Error(`publish failed with ${String(res.status)}`);
  return res.body.id as string;
}
