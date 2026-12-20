import type { Category, Conversation, Message, Product, ProductImage, User } from '../generated/prisma/client.js';

/**
 * DTO mappers: the only way a database row reaches a response.
 *
 * Rules (docs/backend/api-conventions.md):
 * - Every field is copied by name (allowlist). Rows are never spread, so a column
 *   added to the schema later is not exposed until a mapper lists it.
 * - Prices are sent as a decimal string with exactly two digits plus an ISO 4217
 *   currency, never as a JSON number (no float rounding).
 * - Dates are ISO 8601 strings in UTC.
 */

type Decimal = Product['price'];

/** Serializes a money amount as a string with two decimals, e.g. "1250.00". */
export function serializePrice(price: Decimal): string {
  return price.toFixed(2);
}

export interface CategoryDto {
  id: string;
  label: string;
}

export function toCategoryDto(row: Pick<Category, 'id' | 'label'>): CategoryDto {
  return { id: row.id, label: row.label };
}

/** Public view of a seller: no email, role, status or password hash. */
export interface PublicSellerDto {
  id: string;
  displayName: string;
}

export function toPublicSellerDto(row: Pick<User, 'id' | 'displayName'>): PublicSellerDto {
  return { id: row.id, displayName: row.displayName };
}

/** The signed-in user's own account (register, /users/me, sessions). Never the password hash or status. */
export interface CurrentUserDto {
  id: string;
  email: string;
  displayName: string;
  role: User['role'];
  createdAt: string;
}

export function toCurrentUserDto(row: Pick<User, 'id' | 'email' | 'displayName' | 'role' | 'createdAt'>): CurrentUserDto {
  return {
    id: row.id,
    email: row.email,
    displayName: row.displayName,
    role: row.role,
    createdAt: row.createdAt.toISOString(),
  };
}

/** READY picture of a listing; url is the public CDN address of the re-encoded WebP. */
export interface ProductImageDto {
  id: string;
  url: string;
  width: number;
  height: number;
}

export type ProductImageRow = Pick<ProductImage, 'id' | 'storageKey' | 'width' | 'height'>;

/** Builds the public URL of a storage key; absent when pictures are not configured. */
export type ImageUrlBuilder = (storageKey: string) => string;

export function toProductImageDto(row: ProductImageRow, imageUrl: ImageUrlBuilder): ProductImageDto | null {
  // READY rows always carry their dimensions; a row without them is not shown.
  if (row.width === null || row.height === null) return null;
  return { id: row.id, url: imageUrl(row.storageKey), width: row.width, height: row.height };
}

function toImageDtos(rows: readonly ProductImageRow[], imageUrl: ImageUrlBuilder | undefined): ProductImageDto[] {
  if (imageUrl === undefined) return [];
  return rows.flatMap((row) => {
    const dto = toProductImageDto(row, imageUrl);
    return dto === null ? [] : [dto];
  });
}

/** Public view of an active product listing. */
export interface ProductDto {
  id: string;
  title: string;
  description: string;
  price: string;
  currency: string;
  categoryId: string;
  seller: PublicSellerDto;
  /** READY pictures in display order; empty when none or when picture storage is not configured. */
  images: ProductImageDto[];
  createdAt: string;
  updatedAt: string;
}

export type ProductRow = Pick<
  Product,
  'id' | 'title' | 'description' | 'price' | 'currency' | 'categoryId' | 'createdAt' | 'updatedAt'
> & { seller: Pick<User, 'id' | 'displayName'>; images: ProductImageRow[] };

export function toProductDto(row: ProductRow, imageUrl?: ImageUrlBuilder): ProductDto {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    price: serializePrice(row.price),
    currency: row.currency,
    categoryId: row.categoryId,
    seller: toPublicSellerDto(row.seller),
    images: toImageDtos(row.images, imageUrl),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Seller's own view of a listing (owner routes only): the public fields plus
 * `status` (a REMOVED listing stays visible to its seller) and `version`
 * (needed to send a PATCH).
 */
export interface OwnProductDto extends ProductDto {
  status: Product['status'];
  version: number;
}

export type OwnProductRow = ProductRow & Pick<Product, 'status' | 'version'>;

export function toOwnProductDto(row: OwnProductRow, imageUrl?: ImageUrlBuilder): OwnProductDto {
  // A removed listing keeps its pictures hidden, like the listing itself.
  const dto = toProductDto(row, row.status === 'REMOVED' ? undefined : imageUrl);
  return { ...dto, status: row.status, version: row.version };
}

/**
 * API-12 response. `reply` is plain text (clients render it as text, never as
 * HTML); `products` are public listings the searchProducts tool returned in
 * this turn; `requestId` equals the X-Request-Id header.
 */
export interface AssistantChatDto {
  reply: string;
  products: ProductDto[];
  requestId: string;
  mode: 'mock' | 'provider';
}

/** A message of a conversation, shown to its two participants only. */
export interface MessageDto {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  clientMessageId: string;
  seq: number;
  createdAt: string;
}

export type MessageRow = Pick<Message, 'id' | 'conversationId' | 'senderId' | 'body' | 'clientMessageId' | 'seq' | 'createdAt'>;

export function toMessageDto(row: MessageRow): MessageDto {
  return {
    id: row.id,
    conversationId: row.conversationId,
    senderId: row.senderId,
    body: row.body,
    clientMessageId: row.clientMessageId,
    seq: row.seq,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * A conversation as its two participants see it (Anas's mobile contract):
 * both parties by public identity, and the last message or null.
 */
export interface ConversationDto {
  id: string;
  productId: string;
  buyer: PublicSellerDto;
  seller: PublicSellerDto;
  lastMessageSeq: number;
  lastMessage: MessageDto | null;
  createdAt: string;
  updatedAt: string;
}

export type ConversationRow = Pick<Conversation, 'id' | 'productId' | 'lastMessageSeq' | 'createdAt' | 'updatedAt'> & {
  buyer: Pick<User, 'id' | 'displayName'>;
  seller: Pick<User, 'id' | 'displayName'>;
  /** At most one row: the message with the highest seq. */
  messages: MessageRow[];
};

export function toConversationDto(row: ConversationRow): ConversationDto {
  const last = row.messages[0] ?? null;
  return {
    id: row.id,
    productId: row.productId,
    buyer: toPublicSellerDto(row.buyer),
    seller: toPublicSellerDto(row.seller),
    // Derived from the loaded message so the pair always agrees, even if a
    // message committed between the conversation read and the relation read.
    lastMessageSeq: last ? last.seq : row.lastMessageSeq,
    lastMessage: last ? toMessageDto(last) : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
