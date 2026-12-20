import { z } from 'zod';

export const categoryIdSchema = z.uuid();
export const utcDateSchema = z.iso.datetime({ precision: 3 });
export const categorySchema = z.strictObject({ id: categoryIdSchema, label: z.string().trim().min(1).max(60) });
export const categoryListSchema = z.strictObject({ items: z.array(categorySchema).max(100) })
  .refine((value) => new Set(value.items.map((item) => item.id.toLowerCase())).size === value.items.length);
export const categoryList = ['Électronique', 'Maison', 'Sport', 'Livres', 'Mode'] as const;
export type Category = (typeof categoryList)[number];
export type ApiCategory = z.infer<typeof categorySchema>;

export const userSchema = z.strictObject({ id: z.uuid(), email: z.email().max(254), displayName: z.string().trim().min(1).max(50), role: z.string().min(1).max(32), createdAt: utcDateSchema });
export type User = z.infer<typeof userSchema> & { name: string };
export const loginResponseSchema = z.strictObject({ accessToken: z.string().min(1).max(4096), expiresIn: z.number().int().min(1).max(600), user: userSchema });
export const accessResponseSchema = z.strictObject({ accessToken: z.string().min(1).max(4096), expiresIn: z.number().int().min(1).max(600) });

const text = (limit: number) => z.string().max(limit * 2).trim().min(1).refine((value) => [...value].length <= limit);
export const registrationSchema = z.object({
  name: text(50).refine((value) => !/\p{Cc}/u.test(value), 'Nom invalide.'),
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  password: z.string().max(128).refine((value) => [...value].length >= 12, '12 caractères minimum.'),
  confirmation: z.string(),
}).refine((value) => value.password === value.confirmation, { path: ['confirmation'], message: 'Les mots de passe ne correspondent pas.' });
export const loginSchema = z.object({ email: z.string().trim().toLowerCase().pipe(z.email().max(254)), password: z.string().min(1).max(128) });
export const updateUserSchema = z.object({ name: text(50).refine((value) => !/\p{Cc}/u.test(value), 'Nom invalide.') });

export const priceSchema = z.string().regex(/^(0|[1-9]\d{0,6})\.\d{2}$/).refine((value) => {
  const [whole, fraction] = value.split('.'); return Number(whole) * 100 + Number(fraction) >= 1 && Number(whole) * 100 + Number(fraction) <= 100_000_000;
}, 'Prix compris entre 0,01 et 1 000 000,00 DH, avec deux décimales.');
export const productSchema = z.object({
  title: text(120).refine((value) => !/\p{Cc}/u.test(value), 'Titre invalide.'),
  description: text(5000).refine((value) => !/[^\P{Cc}\t\n\r]/u.test(value), 'Description invalide.'),
  category: z.string().trim().min(1).max(60),
  categoryId: categoryIdSchema.optional(),
  price: priceSchema,
});

export const sellerSchema = z.strictObject({ id: z.uuid(), displayName: text(50) });
export const productImageSchema = z.strictObject({ id: z.uuid(), url: z.string().max(2048), width: z.number().int().min(1), height: z.number().int().min(1) });
export type ProductImage = z.infer<typeof productImageSchema>;
export const productResponseSchema = z.strictObject({
  id: z.uuid(), title: text(120), description: text(5000), price: priceSchema, currency: z.literal('MAD'),
  categoryId: z.uuid(), seller: sellerSchema, images: z.array(productImageSchema).max(10).default([]), createdAt: utcDateSchema, updatedAt: utcDateSchema,
});
export const ownProductResponseSchema = productResponseSchema.extend({ status: z.enum(['ACTIVE', 'REMOVED']), version: z.number().int().min(1) });
export function pageSchema<T extends z.ZodType>(item: T) {
  return z.strictObject({ items: z.array(item).max(100), nextCursor: z.string().min(1).max(512).nullable() })
    .refine((page) => page.nextCursor === null || page.items.length > 0);
}
export const productPageSchema = pageSchema(productResponseSchema);
export const ownProductPageSchema = pageSchema(ownProductResponseSchema);

export const messageSchema = z.strictObject({
  id: z.uuid(), conversationId: z.uuid(), senderId: z.uuid(), body: text(2000), clientMessageId: z.uuid(),
  seq: z.number().int().min(1).max(2147483647), createdAt: utcDateSchema,
});
export type Message = z.infer<typeof messageSchema>;
export const conversationSchema = z.strictObject({
  id: z.uuid(), productId: z.uuid(), buyer: sellerSchema, seller: sellerSchema,
  lastMessageSeq: z.number().int().min(0).max(2147483647), lastMessage: messageSchema.nullable(),
  createdAt: utcDateSchema, updatedAt: utcDateSchema,
}).refine((conversation) => conversation.buyer.id !== conversation.seller.id
  && conversation.updatedAt >= conversation.createdAt
  && (conversation.lastMessage === null
    ? conversation.lastMessageSeq === 0
    : conversation.lastMessage.conversationId === conversation.id && conversation.lastMessage.seq === conversation.lastMessageSeq));
export type Conversation = z.infer<typeof conversationSchema>;
export const conversationPageSchema = pageSchema(conversationSchema);
export const messagePageSchema = pageSchema(messageSchema).refine(({ items }) =>
  items.every((message, index) => index === 0 || items[index - 1]!.seq < message.seq),
  'L’historique doit suivre une séquence strictement croissante.',
);
export type MessagePage = z.infer<typeof messagePageSchema>;
export const assistantResponseSchema = z.strictObject({ reply: text(4000), products: z.array(productResponseSchema).max(10), requestId: z.string().min(1).max(128), mode: z.enum(['mock', 'provider']) });

/** View model shared by demo data and the API mappers. */
export type Product = {
  id: string; title: string; description: string; price: string; currency: 'MAD'; category: string;
  seller: string; active: boolean; ownerId?: string; categoryId?: string; sellerId?: string; version?: number;
  status?: 'ACTIVE' | 'REMOVED'; images?: ProductImage[]; createdAt?: string; updatedAt?: string;
};
