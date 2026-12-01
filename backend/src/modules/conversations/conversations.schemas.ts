import { z } from 'zod';
import { paginationQueryShape } from '../../contracts/pagination.js';
import { id } from '../products/products.schemas.js';

/**
 * Request schemas of the conversations module (API-09). validate() makes the
 * top-level objects strict: `buyerId`, `sellerId` or `participants` in the body
 * are refused, both parties come from the session and the product.
 */

export const openConversationBody = z.object({ productId: id });
export type OpenConversationInput = z.output<typeof openConversationBody>;

export const listConversationsQuery = z.object({ ...paginationQueryShape });
export type ListConversationsQuery = z.output<typeof listConversationsQuery>;

export const conversationIdParams = z.object({ id });
