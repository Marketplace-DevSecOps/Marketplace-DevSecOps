# Data dictionary

Spec reference: `docs/responsibilities/Khanfaf_ELKHANFAF.md` section 3.2 (models) and section 4 (endpoints and exposure).

Sources of truth, which this document must match:

- Schema: `backend/prisma/schema.prisma`
- Migration (types, indexes, foreign keys, CHECK constraints): `backend/prisma/migrations/20261124171536_init/migration.sql`
- DTO mappers: `backend/src/contracts/dto.ts`
- Response schemas: `backend/src/contracts/openapi.yaml` (`components.schemas`)

Any change to a model, a constraint or a DTO updates this file in the same commit.

## Classification

| Class | Meaning | Handling |
|---|---|---|
| **public** | May be returned to an anonymous caller, for example on an active listing. | Exposed only through a DTO mapper that lists the field by name. |
| **private** | Visible only to the owner or a conversation participant, or used by the server only. | Exposed only in owner/participant DTOs, after a query filtered by owner or participant. Not returned to other users (404 policy, see `api-conventions.md`). |
| **secret** | Credential material. | Exposed by no DTO, never logged, read only by the auth code that verifies it. |

A field's class can depend on the row state: the fields of a `Product` marked public are public only while `status = ACTIVE`. A `REMOVED` listing is private to its seller.

## DTOs

| DTO | Status | Mapper / OpenAPI schema | Fields |
|---|---|---|---|
| `CategoryDto` | implemented | `toCategoryDto` / `Category` | `id`, `label` |
| `PublicSellerDto` | implemented | `toPublicSellerDto` / `PublicSeller` | `id`, `displayName` |
| `ProductDto` | implemented | `toProductDto` / `Product` | `id`, `title`, `description`, `price`, `currency`, `categoryId`, `seller` (PublicSellerDto), `images` (ProductImageDto[], READY only, at most 5), `createdAt`, `updatedAt` |
| `ProductImageDto` | implemented | `toProductImageDto` / `ProductImage` | `id`, `url` (`<MEDIA_PUBLIC_BASE_URL>/media/<productId>/<imageId>.webp`), `width`, `height` |
| `OwnProductDto` | implemented | `toOwnProductDto` / `OwnProduct` | ProductDto fields + `status`, `version` |
| `CurrentUserDto` | implemented | `toCurrentUserDto` / `CurrentUser` | `id`, `email`, `displayName`, `role`, `createdAt` |
| `ConversationDto` | implemented | `toConversationDto` / `Conversation` | `id`, `productId`, `buyer` (PublicSellerDto), `seller` (PublicSellerDto), `lastMessageSeq`, `lastMessage` (MessageDto or `null`), `createdAt`, `updatedAt` |
| `MessageDto` | implemented | `toMessageDto` / `Message` | `id`, `conversationId`, `senderId`, `body`, `clientMessageId`, `seq`, `createdAt` |
| `AssistantChatDto` | implemented | built in `assistant.controller.ts` / `AssistantChatResponse` | `reply` (plain text), `products` (ProductDto[], ≤ 10), `requestId`, `mode` (`mock` \| `provider`) |

Listing exposure (API-05 to API-08):

- `ProductDto` (public): `GET /products`, `GET /products/:id`. Only rows with `status = ACTIVE` whose category has `isActive = true`. The category is referenced by `categoryId` only (the label comes from `GET /categories`); this is the shape the mobile app validates strictly.
- `OwnProductDto` (owner): `POST /products`, `PATCH /products/:id`, `GET /users/me/products`, always after a query filtered by `sellerId = session user`. Includes `REMOVED` listings and listings in inactive categories.
- `images` lists the `READY` pictures of the listing by `position`. A `PENDING` picture, its `storageKey`, `contentType`, `sizeBytes` and the raw upload key never appear in a DTO. It is `[]` when picture storage is not configured and for a `REMOVED` listing in the owner view.
- Neither DTO contains `sellerId` as a field (only `seller.id`), the seller's email, role or status, or any `Category` column other than its id.

Conversation exposure (API-09 to API-11):

- `ConversationDto` and `MessageDto` (participants): `POST /conversations`, `GET /conversations`, `GET` and `POST /conversations/:id/messages`, the Socket.IO acks of `message:send` and the `message:created` event (`docs/backend/realtime-contract.md`). Always after a query filtered by participant (`participants: { some: { userId: session user } }`); a third party, an `ADMIN` included, gets the unknown-id 404 and never sees a DTO.
- `lastMessage` is the message with the highest `seq`, read in the same query as the conversation, and `lastMessageSeq` is derived from it, so `lastMessage` is `null` exactly when `lastMessageSeq` is 0. It is visible to the two participants only (proved by `backend/tests/security/conversations-exposure.test.ts`).
- Neither DTO contains `buyerId` or `sellerId` as a field (only `buyer.id`, `seller.id`), any email, role or status, the participant rows (`role`, `lastReadSeq`) or any `Product` column other than its id.

Assistant exposure (API-12, `docs/backend/assistant-integration.md`):

- `AssistantChatDto.products` are `ProductDto` rows returned by `ProductsService.search` (same public visibility as `GET /products`) in the same turn.
- The provider receives only the user's `message`, the client's bounded `history` and, per listing, `id`, `title`, `description` (first 500 code points), `price`, `currency`, `categoryId`. Never the seller (id or name), user ids, emails, tokens, conversations or messages.
- Nothing is persisted: no table stores assistant turns, and the logs hold counts and lengths only.

Token responses (`AccessToken`, `MobileTokens`, `WebSession`, `MobileSession`) carry the access token and, on mobile, the raw refresh token issued to the session owner. They never carry `Session.refreshTokenHash` or any other `Session` column.

Serialization: prices are strings with exactly two decimals (`serializePrice`), dates are ISO 8601 UTC strings.

## Conventions shared by all models

- `id`: `UUID`, primary key, random UUID v4 generated by Prisma (`@default(uuid())`). Opaque, never a permission.
- `createdAt`: `TIMESTAMPTZ(3)`, `NOT NULL DEFAULT CURRENT_TIMESTAMP`.
- `updatedAt`: `TIMESTAMPTZ(3)`, `NOT NULL`, set by Prisma on every write (`@updatedAt`); no database default.
- Every foreign key is `ON DELETE RESTRICT ON UPDATE RESTRICT`: deleting a parent that still has children fails instead of cascading.
- `VARCHAR(n)` caps mirror the Zod limits, so the database refuses oversized data if validation is bypassed.

## Enums

| Enum | Values | Used by |
|---|---|---|
| `Role` | `USER`, `ADMIN` | `User.role` |
| `UserStatus` | `ACTIVE`, `DISABLED` | `User.status` |
| `ProductStatus` | `ACTIVE`, `REMOVED` | `Product.status` |
| `ProductImageStatus` | `PENDING`, `READY` | `ProductImage.status` |
| `ParticipantRole` | `BUYER`, `SELLER` | `ConversationParticipant.role` |

## User

Account of a person using the marketplace.

| Field | Type | Constraints | Class | Exposed by |
|---|---|---|---|---|
| `id` | `UUID` | PK | public | `PublicSellerDto.id` (also as `ProductDto.seller.id`, `ConversationDto.buyer.id`, `ConversationDto.seller.id`, `MessageDto.senderId`), `CurrentUserDto.id` |
| `email` | `VARCHAR(254)` | `NOT NULL`, unique (`User_email_key`); CHECK `User_email_normalized_check`: `email = lower(btrim(email)) AND email <> ''` | private | `CurrentUserDto` only. Never in a public or seller view. |
| `displayName` | `VARCHAR(50)` | `NOT NULL`; CHECK `User_displayName_not_blank_check`: `btrim(displayName) <> ''` | public | `PublicSellerDto` (also as `ConversationDto.buyer`/`seller`), `CurrentUserDto` |
| `passwordHash` | `VARCHAR(255)` | `NOT NULL`. Argon2id encoded hash. | **secret** | none |
| `role` | `Role` | `NOT NULL DEFAULT 'USER'`. Set by the server only, never read from a request body. | private | `CurrentUserDto` only |
| `status` | `UserStatus` | `NOT NULL DEFAULT 'ACTIVE'` | private | none (checked by the auth service; a `DISABLED` account cannot log in) |
| `createdAt` | `TIMESTAMPTZ(3)` | see conventions | private | `CurrentUserDto` |
| `updatedAt` | `TIMESTAMPTZ(3)` | see conventions | private | none |

Relations: `Session.userId`, `Product.sellerId`, `Conversation.buyerId`, `Conversation.sellerId`, `ConversationParticipant.userId`, `Message.senderId`.

## Session

One row per refresh token. Rotation creates a new row in the same family and marks the previous one used; presenting a used token again revokes the whole family. No `Session` column is exposed by any DTO.

| Field | Type | Constraints | Class | Exposed by |
|---|---|---|---|---|
| `id` | `UUID` | PK | private | none (carried inside the signed access token as a claim, not in a DTO) |
| `userId` | `UUID` | `NOT NULL`, FK `Session_userId_fkey` → `User.id` | private | none |
| `refreshTokenHash` | `VARCHAR(128)` | `NOT NULL`, unique (`Session_refreshTokenHash_key`). Digest of the opaque refresh token; the token itself is never stored. | **secret** | none |
| `familyId` | `UUID` | `NOT NULL`. Shared by all sessions rotated from one login. | private | none |
| `expiresAt` | `TIMESTAMPTZ(3)` | `NOT NULL` | private | none |
| `revokedAt` | `TIMESTAMPTZ(3)` | nullable | private | none |
| `usedAt` | `TIMESTAMPTZ(3)` | nullable. Set when the token is rotated; a later presentation is a reuse. | private | none |
| `replacedById` | `UUID` | nullable, unique (`Session_replacedById_key`), FK `Session_replacedById_fkey` → `Session.id` | private | none |
| `createdAt` | `TIMESTAMPTZ(3)` | see conventions | private | none |
| `updatedAt` | `TIMESTAMPTZ(3)` | see conventions | private | none |

Indexes: `Session_userId_expiresAt_idx (userId, expiresAt)`, `Session_familyId_idx (familyId)`, `Session_expiresAt_idx (expiresAt)`.

## Category

Reference list of listing categories (seeded, not user-created).

| Field | Type | Constraints | Class | Exposed by |
|---|---|---|---|---|
| `id` | `UUID` | PK | public | `CategoryDto.id`, `ProductDto.categoryId` |
| `label` | `VARCHAR(60)` | `NOT NULL`, unique (`Category_label_key`); CHECK `Category_label_not_blank_check`: `btrim(label) <> ''` | public | `CategoryDto.label` |
| `isActive` | `BOOLEAN` | `NOT NULL DEFAULT true` | private | none (used as a filter: `GET /categories` returns active categories only; listings in an inactive category leave the public catalogue; `POST`/`PATCH /products` accept active categories only) |
| `createdAt` | `TIMESTAMPTZ(3)` | see conventions | private | none |
| `updatedAt` | `TIMESTAMPTZ(3)` | see conventions | private | none |

## Product

A listing. "Annonce" and "produit" are the same entity.

| Field | Type | Constraints | Class | Exposed by |
|---|---|---|---|---|
| `id` | `UUID` | PK | public | `ProductDto.id`, `OwnProductDto.id`, `ConversationDto.productId` |
| `sellerId` | `UUID` | `NOT NULL`, FK `Product_sellerId_fkey` → `User.id`. Taken from the session at creation; never modifiable. | public | as `ProductDto.seller.id` (via `PublicSellerDto`) |
| `categoryId` | `UUID` | `NOT NULL`, FK `Product_categoryId_fkey` → `Category.id` | public | `ProductDto.categoryId`, `OwnProductDto.categoryId` |
| `title` | `VARCHAR(120)` | `NOT NULL`; CHECK `Product_title_not_blank_check`: `btrim(title) <> ''` | public | `ProductDto`, `OwnProductDto` |
| `description` | `VARCHAR(5000)` | `NOT NULL`; CHECK `Product_description_not_blank_check`: `btrim(description) <> ''` | public | `ProductDto`, `OwnProductDto` |
| `price` | `DECIMAL(12,2)` | `NOT NULL`; CHECK `Product_price_range_check`: `price > 0 AND price <= 1000000.00`. Exactly two decimals; inputs with more are rejected, not rounded. | public | `ProductDto.price`, `OwnProductDto.price` (string, two decimals) |
| `currency` | `CHAR(3)` | `NOT NULL DEFAULT 'MAD'`; CHECK `Product_currency_allowlist_check`: `currency ~ '^[A-Z]{3}$' AND currency IN ('MAD')` | public | `ProductDto.currency`, `OwnProductDto.currency` |
| `status` | `ProductStatus` | `NOT NULL DEFAULT 'ACTIVE'`. `DELETE` sets `REMOVED` (logical removal). | private | `OwnProductDto.status` only. Public routes return `ACTIVE` rows in active categories only. |
| `version` | `INTEGER` | `NOT NULL DEFAULT 1`; CHECK `Product_version_positive_check`: `version >= 1`. Optimistic concurrency: `PATCH` must send the current value. | private | `OwnProductDto.version` only |
| `createdAt` | `TIMESTAMPTZ(3)` | see conventions | public | `ProductDto`, `OwnProductDto` |
| `updatedAt` | `TIMESTAMPTZ(3)` | see conventions | public | `ProductDto`, `OwnProductDto` |

Indexes: `Product_status_categoryId_createdAt_idx (status, categoryId, createdAt)`, `Product_status_createdAt_idx (status, createdAt)`, `Product_sellerId_idx (sellerId)`.

## ProductImage

A picture of a listing. The raw file is uploaded by the browser to a private bucket (`uploads/<productId>/<imageId>`, expires after one day); the API re-encodes it to WebP (max 1600 px, metadata stripped) at `media/<productId>/<imageId>.webp`, served by CloudFront. At most 5 rows per product (`PENDING` younger than 15 minutes or `READY`), counted under a row lock on the product.

| Column | Type | Constraints | Class | Exposed as |
|---|---|---|---|---|
| `id` | `UUID` | PK | public | `ProductImageDto.id` |
| `productId` | `UUID` | `NOT NULL`, FK → `Product.id` (`ON DELETE RESTRICT`) | private | none (the image is nested in `ProductDto.images`) |
| `storageKey` | `VARCHAR(200)` | `NOT NULL`, UNIQUE. Object key of the re-encoded file. | private | only inside `ProductImageDto.url` |
| `status` | `ProductImageStatus` | `NOT NULL DEFAULT 'PENDING'` | private | none (only `READY` rows are exposed) |
| `contentType` | `VARCHAR(50)` | `NOT NULL`; CHECK in `image/jpeg`, `image/png`, `image/webp` (declared type while `PENDING`, `image/webp` once `READY`) | private | none |
| `sizeBytes` | `INTEGER` | `NOT NULL`; CHECK `> 0` | private | none |
| `width`, `height` | `INTEGER` | nullable until `READY`; CHECK `> 0` | public | `ProductImageDto.width`, `ProductImageDto.height` |
| `position` | `INTEGER` | `NOT NULL DEFAULT 0`; CHECK `>= 0` | private | order of `ProductDto.images` |
| `createdAt`, `updatedAt` | `TIMESTAMPTZ(3)` | see conventions | private | none |

Index: `ProductImage_productId_status_position_idx (productId, status, position)`.

## Conversation

A buyer's thread with the seller about one listing. All fields are private to the two participants.

| Field | Type | Constraints | Class | Exposed by |
|---|---|---|---|---|
| `id` | `UUID` | PK | private | `ConversationDto.id`, `MessageDto.conversationId` |
| `productId` | `UUID` | `NOT NULL`, FK `Conversation_productId_fkey` → `Product.id` | private | `ConversationDto.productId` |
| `buyerId` | `UUID` | `NOT NULL`, FK `Conversation_buyerId_fkey` → `User.id`. Taken from the session. | private | not as a field; as `ConversationDto.buyer.id` (participants only) |
| `sellerId` | `UUID` | `NOT NULL`, FK `Conversation_sellerId_fkey` → `User.id`. Derived from the product, never from the request. | private | not as a field; as `ConversationDto.seller.id` (participants only) |
| `lastMessageSeq` | `INTEGER` | `NOT NULL DEFAULT 0`; CHECK `Conversation_lastMessageSeq_nonnegative_check`: `lastMessageSeq >= 0`. Incremented in the message transaction (bounded by 2147483647). | private | `ConversationDto.lastMessageSeq` (derived from the loaded last message when there is one), `conversation:join` ack |
| `createdAt` | `TIMESTAMPTZ(3)` | see conventions | private | `ConversationDto` |
| `updatedAt` | `TIMESTAMPTZ(3)` | see conventions | private | `ConversationDto` |

Table constraints: CHECK `Conversation_buyer_not_seller_check`: `buyerId <> sellerId`; unique `Conversation_productId_buyerId_sellerId_key (productId, buyerId, sellerId)`.

Indexes: `Conversation_buyerId_idx (buyerId)`, `Conversation_sellerId_idx (sellerId)`.

## ConversationParticipant

Exactly one `BUYER` and one `SELLER` row per conversation; no arbitrary additions. Used for participant checks on REST and Socket.IO.

| Field | Type | Constraints | Class | Exposed by |
|---|---|---|---|---|
| `id` | `UUID` | PK | private | none |
| `conversationId` | `UUID` | `NOT NULL`, FK `ConversationParticipant_conversationId_fkey` → `Conversation.id` | private | none (as `ConversationDto.id`) |
| `userId` | `UUID` | `NOT NULL`, FK `ConversationParticipant_userId_fkey` → `User.id` | private | none directly |
| `role` | `ParticipantRole` | `NOT NULL` | private | none (participant checks only; the roles appear as `ConversationDto.buyer`/`seller`) |
| `lastReadSeq` | `INTEGER` | nullable; CHECK `ConversationParticipant_lastReadSeq_nonnegative_check`: `lastReadSeq IS NULL OR lastReadSeq >= 0`. Optional read cursor. | private | none |
| `createdAt` | `TIMESTAMPTZ(3)` | see conventions (no `updatedAt` column) | private | none |

Table constraints: unique `ConversationParticipant_conversationId_userId_key (conversationId, userId)`, unique `ConversationParticipant_conversationId_role_key (conversationId, role)`.

Index: `ConversationParticipant_userId_idx (userId)`.

## Message

A message in a conversation. Private to the two participants. An `ADMIN` role gives no access to messages.

| Field | Type | Constraints | Class | Exposed by |
|---|---|---|---|---|
| `id` | `UUID` | PK | private | `MessageDto.id` (also in `ConversationDto.lastMessage`) |
| `conversationId` | `UUID` | `NOT NULL`, FK `Message_conversationId_fkey` → `Conversation.id` | private | `MessageDto.conversationId` (also in `ConversationDto.lastMessage`) |
| `senderId` | `UUID` | `NOT NULL`, FK `Message_senderId_fkey` → `User.id`. Taken from the session, never from the payload. | private | `MessageDto.senderId` (also in `ConversationDto.lastMessage`) |
| `body` | `VARCHAR(2000)` | `NOT NULL`; CHECK `Message_body_not_blank_check`: `btrim(body) <> ''`. Stored normalized (CRLF/CR → LF, trimmed, 1..2000 code points, no U+0000). Never logged. | private | `MessageDto.body` (also in `ConversationDto.lastMessage`) |
| `clientMessageId` | `VARCHAR(64)` | `NOT NULL`; CHECK `Message_clientMessageId_not_blank_check`: `btrim(clientMessageId) <> ''`. Idempotency key scoped to the sender; UUID v4, stored lowercased. | private | `MessageDto.clientMessageId` (also in `ConversationDto.lastMessage`) |
| `seq` | `INTEGER` | `NOT NULL`; CHECK `Message_seq_positive_check`: `seq > 0`. Allocated from `Conversation.lastMessageSeq` in the insert transaction (gap-free). | private | `MessageDto.seq` (also in `ConversationDto.lastMessage`) |
| `createdAt` | `TIMESTAMPTZ(3)` | see conventions (server time; no `updatedAt` column, messages are not edited) | private | `MessageDto.createdAt` (also in `ConversationDto.lastMessage`) |

Table constraints: unique `Message_senderId_clientMessageId_key (senderId, clientMessageId)`, unique `Message_conversationId_seq_key (conversationId, seq)`. The second unique index also serves `(conversationId, seq)` range scans for history pagination.

## Secret fields summary

| Field | Stored as | Exposed by | Logged |
|---|---|---|---|
| `User.passwordHash` | Argon2id encoded hash | no DTO | never (redacted key `passwordHash`) |
| `Session.refreshTokenHash` | digest of the refresh token | no DTO | never (key contains `token`, redacted) |

The plaintext password and the plaintext refresh token are never stored. They exist only in request bodies (`writeOnly` in OpenAPI), the refresh cookie and the mobile token responses.

Log redaction (`backend/src/infrastructure/logger.ts`): a field is redacted at any depth when its name, lowercased and with `-`/`_` removed, contains one of `SECRET_KEY_FRAGMENTS`: `password`, `token`, `secret`, `cookie`, `authorization`, `csrf`, `jwt`, `apikey` (so `passwordHash`, `newPassword`, `refreshTokenHash`, `refresh_token`, `csrfToken`, `set-cookie` are covered). There are no exemptions: non-secret keys such as `tokenType` are redacted too (deliberate over-redaction). `sessionId`, `userId` and `familyId` stay visible for correlation. In addition, `REDACT_PATHS` removes the `authorization`, `cookie` and `x-csrf-token` request headers and the `set-cookie` response header. Message bodies are kept out of logs by not logging request bodies, not by redaction.
