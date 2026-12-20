import { z } from 'zod';
import { ApiError, type ServiceMode } from '../services/errors';

export const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
export const utcDate = z.iso.datetime({ precision: 3 });
function text(max: number) {
  return z.string().max(max * 2).refine((value) => {
    const count = [...value].length;
    return count >= 1 && count <= max && value.trim().length > 0;
  });
}
export const priceSchema = z.string().regex(/^(0|[1-9]\d{0,6})\.\d{2}$/).refine((value) => {
  const cents = priceCents(value);
  return cents >= 1 && cents <= 100_000_000;
});
export function priceCents(value: string): number {
  const [whole, fractional] = value.split('.');
  return Number(whole) * 100 + Number(fractional);
}
const cursor = z.string().min(1).max(512).regex(/^[A-Za-z0-9_-]+$/);
export const paginationQuery = z.strictObject({
  limit: z.number().int().min(1).max(100).optional(), cursor: cursor.optional(),
});
export const publicSellerSchema = z.strictObject({ id: uuid, displayName: text(50) });
export const categorySchema = z.strictObject({ id: uuid, label: text(60) });
// Backend CategoryList is a bounded reference list, not Page<CategoryDto>.
export const categoryListSchema = z.strictObject({ items: z.array(categorySchema).max(100) })
  .refine(({ items }) => new Set(items.map((item) => item.id.toLowerCase())).size === items.length);
export const productImageSchema = z.strictObject({
  id: uuid, url: z.string().min(1).max(2048),
  width: z.number().int().min(1).max(20000), height: z.number().int().min(1).max(20000),
});
export const productSchema = z.strictObject({
  id: uuid, title: text(120), description: text(5000), price: priceSchema,
  currency: z.literal('MAD'), categoryId: uuid, seller: publicSellerSchema,
  images: z.array(productImageSchema).max(20).default([]),
  createdAt: utcDate, updatedAt: utcDate,
}).refine((product) => product.updatedAt >= product.createdAt);
// Keep only the identity used by the UI; backend role/createdAt and additive fields are stripped.
export const currentUserSchema = z.object({
  id: uuid, email: z.email().max(254), displayName: text(50),
});
export const mobileSessionSchema = z.strictObject({
  user: currentUserSchema, tokenType: z.literal('Bearer'),
  accessToken: z.string().min(1).max(4096).regex(/^[^\s\u0000-\u001f\u007f]+$/),
  refreshToken: z.string().min(1).max(4096).regex(/^[^\s\u0000-\u001f\u007f]+$/),
  accessTokenExpiresAt: utcDate, refreshTokenExpiresAt: utcDate,
}).refine((session) => session.refreshTokenExpiresAt > session.accessTokenExpiresAt);
// Wire contract verified against backend auth.controller.ts at f765bff.
export const mobileTokensSchema = z.object({
  accessToken: z.string().min(1).max(4096).regex(/^[^\s\u0000-\u001f\u007f]+$/),
  expiresIn: z.number().int().min(1).max(600),
  refreshToken: z.string().min(1).max(256).regex(/^[A-Za-z0-9_-]+$/),
});
export const mobileLoginSchema = mobileTokensSchema.extend({ user: currentUserSchema });
const messageText = text(2000).refine((value) => !value.includes('\u0000') && !/[\uD800-\uDFFF]/u.test(value) && value === value.replace(/\r\n?/g, '\n').trim());
export const messageSchema = z.strictObject({
  id: uuid, conversationId: uuid, senderId: uuid, body: messageText,
  clientMessageId: uuid, seq: z.number().int().min(1).max(2147483647), createdAt: utcDate,
});
export const assistantResponseSchema = z.strictObject({
  reply: text(4000), products: z.array(productSchema).max(10),
  requestId: z.string().min(1).max(128), mode: z.enum(['mock', 'provider']),
});
export const conversationSchema = z.strictObject({
  id: uuid, productId: uuid, buyer: publicSellerSchema, seller: publicSellerSchema,
  lastMessageSeq: z.number().int().min(0).max(2147483647), lastMessage: messageSchema.nullable(),
  createdAt: utcDate, updatedAt: utcDate,
}).refine((conversation) => {
  const message = conversation.lastMessage;
  return conversation.buyer.id !== conversation.seller.id && conversation.updatedAt >= conversation.createdAt
    && (message === null ? conversation.lastMessageSeq === 0
      : message.conversationId === conversation.id && message.seq === conversation.lastMessageSeq);
});
// Server toConversationDto at 840f861 now uses the participant/message contract above.
export type ConversationWire = z.infer<typeof conversationSchema>;
export function pageSchema<T extends z.ZodType>(item: T) {
  return z.strictObject({ items: z.array(item).max(100), nextCursor: cursor.nullable() })
    .refine((page) => page.nextCursor === null || page.items.length > 0);
}
const emailInput = z.string().max(320).trim().toLowerCase().pipe(z.email().max(254));
const passwordInput = z.string().max(256).refine((value) => [...value].length >= 12 && [...value].length <= 128);
export const authDisplayName = z.string().max(200).trim().min(1)
  .refine((value) => [...value].length <= 50 && !/\p{Cc}/u.test(value));
export const registerInput = z.strictObject({ email: emailInput, displayName: authDisplayName, password: passwordInput });
export const registrationFormInput = registerInput.extend({ confirmation: z.string() })
  .refine((value) => value.password === value.confirmation, { path: ['confirmation'] });
export const loginInput = z.strictObject({
  email: z.string().max(320).trim().toLowerCase().pipe(z.string().min(1).max(254)),
  password: z.string().max(256).min(1).refine((value) => [...value].length <= 128),
});
export const refreshInput = z.strictObject({ refreshToken: mobileTokensSchema.shape.refreshToken });
export const updateUserInput = z.strictObject({ displayName: authDisplayName });
export const productsQuery = paginationQuery.extend({
  q: z.string().trim().pipe(text(100)).optional(), categoryId: uuid.optional(),
  minPrice: priceSchema.optional(), maxPrice: priceSchema.optional(),
  sort: z.enum(['newest', 'price_asc', 'price_desc']).optional(),
}).refine((query) => query.minPrice === undefined || query.maxPrice === undefined
  || priceCents(query.minPrice) <= priceCents(query.maxPrice), { path: ['maxPrice'] });
export const messagesQuery = paginationQuery.extend({
  afterSeq: z.number().int().min(0).max(2147483647).optional(),
}).refine((query) => query.cursor === undefined || query.afterSeq === undefined);
export const createConversationInput = z.strictObject({ productId: uuid });
export const sendMessageInput = z.strictObject({
  clientMessageId: uuid,
  body: z.string().max(8000).transform((value) => value.replace(/\r\n?/g, '\n').trim()).pipe(messageText),
});
export const emptyResponse = z.union([z.literal(''), z.undefined()]).transform(() => undefined);

export function input<T extends z.ZodType>(schema: T, value: unknown, source: ServiceMode): z.output<T> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new ApiError('validation', { code: 'VALIDATION_ERROR', source });
  return parsed.data;
}
export type CategoryDto = z.infer<typeof categorySchema>;
export type ProductImageDto = z.infer<typeof productImageSchema>;
export type ProductDto = z.infer<typeof productSchema>;
export type CurrentUserDto = z.infer<typeof currentUserSchema>;
export type MobileSessionDto = z.infer<typeof mobileSessionSchema>;
export type MobileTokensDto = z.infer<typeof mobileTokensSchema>;
export type ConversationDto = z.infer<typeof conversationSchema>;
export type MessageDto = z.infer<typeof messageSchema>;
export type AssistantResponseDto = z.infer<typeof assistantResponseSchema>;
export type Page<T> = { items: T[]; nextCursor: string | null };
export type PaginationQuery = z.input<typeof paginationQuery>;
export type ProductsQuery = z.input<typeof productsQuery>;
export type MessagesQuery = z.input<typeof messagesQuery>;
