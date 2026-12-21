import { conversationSchema, type ConversationWire } from '../../schemas/api';
import { ApiError, type ServiceMode } from '../../services/errors';

export type ConversationView = {
  id: string; productId: string; role: 'BUYER' | 'SELLER'; counterpart: { id: string; displayName: string };
  preview: string; lastMessageAt?: string; lastMessageSeq: number;
};
export function conversationView(raw: ConversationWire, userId: string, source: ServiceMode): ConversationView {
  const failure = () => new ApiError('invalid_response', { source });
  const parsed = conversationSchema.safeParse(raw);
  if (!parsed.success) throw failure();
  const c = parsed.data;
  if (c.buyer.id.toLowerCase() === c.seller.id.toLowerCase()) throw failure();
  const buyer = c.buyer.id.toLowerCase() === userId.toLowerCase();
  if (!buyer && c.seller.id.toLowerCase() !== userId.toLowerCase()) throw failure();
  if (c.lastMessage && ![c.buyer.id.toLowerCase(), c.seller.id.toLowerCase()].includes(c.lastMessage.senderId.toLowerCase())) throw failure();
  const text = c.lastMessage?.body;
  return { id: c.id, productId: c.productId, role: buyer ? 'BUYER' : 'SELLER',
    counterpart: buyer ? c.seller : c.buyer, lastMessageSeq: c.lastMessageSeq,
    ...(c.lastMessage ? { lastMessageAt: c.lastMessage.createdAt } : {}),
    preview: text ? [...text].slice(0, 160).join('') + ([...text].length > 160 ? '…' : '') : 'Aucun message.' };
}
