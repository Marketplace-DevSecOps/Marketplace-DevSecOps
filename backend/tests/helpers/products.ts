// Request helpers and expectations shared by the products (API-05 to API-08) tests.
import type { Express } from 'express';
import request from 'supertest';
import { mobileLogin, registerUser, type RegisteredUser } from './auth.js';

/** A well-formed UUID v4 that no fixture ever uses. */
export const UNKNOWN_ID = '7d0f2b4e-0c5a-4f7e-9b1d-2a3c4d5e6f70';

/** Exact keys of the public ProductDto. */
export const PRODUCT_DTO_KEYS = ['categoryId', 'createdAt', 'currency', 'description', 'id', 'images', 'price', 'seller', 'title', 'updatedAt'];
/** Exact keys of the owner OwnProductDto. */
export const OWN_PRODUCT_DTO_KEYS = [...PRODUCT_DTO_KEYS, 'status', 'version'].sort((left, right) =>
  left.localeCompare(right, 'en'),
);

export interface Member {
  user: RegisteredUser & { password: string };
  accessToken: string;
  /** Authorization header of the member's mobile session. */
  auth: { Authorization: string };
}

/** Registers a fresh account and opens a mobile session for it. */
export async function signIn(app: Express, displayName?: string): Promise<Member> {
  const user = await registerUser(app, displayName === undefined ? {} : { displayName });
  const { accessToken } = await mobileLogin(app, user.email);
  return { user, accessToken, auth: { Authorization: `Bearer ${accessToken}` } };
}

/** A valid POST /products body; `overrides` replace or add fields. */
export function productBody(categoryId: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { title: 'Vélo de ville', description: 'Bon état, révisé.', price: '1250.00', currency: 'MAD', categoryId, ...overrides };
}

/** The error object of a response without its per-request correlation id. */
export function neutralError(res: request.Response): unknown {
  const error = { ...(res.body.error as Record<string, unknown>) };
  delete error.correlationId;
  return error;
}

/**
 * Follows nextCursor from the first page to the last with the same query and
 * headers, and returns the ids in the order received plus the number of pages.
 */
export async function collectPages(
  app: Express,
  path: string,
  query: Record<string, string | number>,
  headers: Record<string, string> = {},
): Promise<{ ids: string[]; pages: number }> {
  const ids: string[] = [];
  let cursor: string | null = null;
  let pages = 0;
  do {
    const res: request.Response = await request(app)
      .get(path)
      .set(headers)
      .query({ ...query, ...(cursor === null ? {} : { cursor }) });
    if (res.status !== 200) throw new Error(`page ${String(pages + 1)} answered ${String(res.status)}`);
    const items = res.body.items as { id: string }[];
    if (Number(query.limit) > 0 && items.length > Number(query.limit)) throw new Error('page larger than limit');
    if (items.length === 0 && res.body.nextCursor !== null) throw new Error('empty page with a next cursor');
    ids.push(...items.map((item) => item.id));
    cursor = res.body.nextCursor as string | null;
    pages += 1;
    if (pages > 1000) throw new Error('pagination does not terminate');
  } while (cursor !== null);
  return { ids, pages };
}
