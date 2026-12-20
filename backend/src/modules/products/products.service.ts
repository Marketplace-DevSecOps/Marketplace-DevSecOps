import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  toOwnProductDto,
  toProductDto,
  type OwnProductDto,
  type OwnProductRow,
  type ProductDto,
  type ProductRow,
} from '../../contracts/dto.js';
import { buildPage, decodeCursor, type Page } from '../../contracts/pagination.js';
import { AppError } from '../../middlewares/errors.js';
import type { MediaStorage } from '../media/media.storage.js';
import type { ProductsRepository, SearchPosition } from './products.repository.js';
import {
  PRICE_PATTERN,
  PRODUCT_SORTS,
  type CreateProductInput,
  type ListOwnProductsQuery,
  type ProductSort,
  type SearchProductsQuery,
  type UpdateProductInput,
} from './products.schemas.js';

/**
 * Business rules of listings, shared by REST and (Phase 6) the assistant's
 * catalogue tool. The seller id always comes from the session (req.auth),
 * never from the request.
 */
export interface ProductsService {
  /** API-05: public catalogue search, keyset-paginated. */
  search(query: SearchProductsQuery): Promise<Page<ProductDto>>;
  /** API-06: public detail; 404 NOT_FOUND for unknown, removed or inactive-category listings alike. */
  getPublic(productId: string): Promise<ProductDto>;
  /** API-07: the session user's listings, newest first, optionally filtered by status. */
  listOwn(sellerId: string, query: ListOwnProductsQuery): Promise<Page<OwnProductDto>>;
  /** API-07: publishes a listing for the session user; 400 on body.categoryId if unknown or inactive. */
  create(sellerId: string, input: CreateProductInput): Promise<OwnProductDto>;
  /**
   * API-08: edits the session user's active listing. 404 when it is unknown,
   * someone else's or removed; 409 when `version` is stale.
   */
  update(sellerId: string, productId: string, input: UpdateProductInput): Promise<OwnProductDto>;
  /** API-08: logical removal (status REMOVED). 404 when unknown, someone else's or already removed. */
  remove(sellerId: string, productId: string): Promise<void>;
}

/** Same neutral detail for an unknown and an inactive category. */
export function invalidCategory(): AppError {
  return new AppError('VALIDATION_ERROR', {
    details: [{ location: 'body', path: 'categoryId', code: 'invalid_value', message: 'Invalid value.' }],
  });
}

function invalidCursor(): AppError {
  return new AppError('VALIDATION_ERROR', {
    details: [{ location: 'query', path: 'cursor', code: 'invalid_value', message: 'Invalid value.' }],
  });
}

/**
 * Short digest of the route scope, sort and normalized filters. A cursor carries
 * it, so a cursor obtained for one search cannot be replayed with another sort
 * or other filters (the keyset condition would not match the order).
 */
export function cursorScope(scope: string, params: Record<string, string | undefined>): string {
  // Keep ordering independent of the server's default locale.
  const keys = Object.keys(params).sort((left, right) => left.localeCompare(right, 'en'));
  const canonical = JSON.stringify([scope, ...keys.map((key) => [key, params[key] ?? null])]);
  return createHash('sha256').update(canonical).digest('base64url').slice(0, 22);
}

/** Cursor content of a catalogue search page. */
const searchCursorSchema = z.strictObject({
  s: z.enum(PRODUCT_SORTS),
  f: z.string().length(22),
  k: z.string().max(40),
  id: z.uuid(),
});

function encodeSearchKey(sort: ProductSort, row: { createdAt: Date; price: { toFixed(digits: number): string } }): string {
  return sort === 'newest' ? row.createdAt.toISOString() : row.price.toFixed(2);
}

function decodeSearchKey(sort: ProductSort, key: string): Date | string {
  if (sort === 'newest') {
    if (!z.iso.datetime().safeParse(key).success) throw invalidCursor();
    return new Date(key);
  }
  if (!PRICE_PATTERN.test(key)) throw invalidCursor();
  return key;
}

/** Cursor content of an own-listings page (always newest first). */
const ownCursorSchema = z.strictObject({
  f: z.string().length(22),
  c: z.iso.datetime(),
  id: z.uuid(),
});

export function createProductsService(repository: ProductsRepository, media: MediaStorage | null = null): ProductsService {
  // Without picture storage products expose no images.
  const imageUrl = media === null ? undefined : (key: string) => media.publicUrl(key);
  const publicDto = (row: ProductRow) => toProductDto(row, imageUrl);
  const ownDto = (row: OwnProductRow) => toOwnProductDto(row, imageUrl);
  return {
    async search({ q, categoryId, minPrice, maxPrice, sort, cursor, limit }) {
      const scope = cursorScope('catalogue', { sort, q, categoryId, minPrice, maxPrice });
      let after: SearchPosition | undefined;
      if (cursor !== undefined) {
        const position = decodeCursor(cursor, searchCursorSchema);
        if (position.s !== sort || position.f !== scope) throw invalidCursor();
        after = { key: decodeSearchKey(sort, position.k), id: position.id };
      }
      const rows = await repository.searchPublic({ q, categoryId, minPrice, maxPrice, sort, after, take: limit + 1 });
      return buildPage(rows, limit, publicDto, (row) => ({
        s: sort,
        f: scope,
        k: encodeSearchKey(sort, row),
        id: row.id,
      }));
    },

    async getPublic(productId) {
      const row = await repository.findPublicById(productId);
      if (row === null) throw new AppError('NOT_FOUND');
      return publicDto(row);
    },

    async listOwn(sellerId, { status, cursor, limit }) {
      // Bound to the user too: a cursor is useless outside the listing that issued it.
      const scope = cursorScope('own', { sellerId, status });
      let after: { createdAt: Date; id: string } | undefined;
      if (cursor !== undefined) {
        const position = decodeCursor(cursor, ownCursorSchema);
        if (position.f !== scope) throw invalidCursor();
        after = { createdAt: new Date(position.c), id: position.id };
      }
      const rows = await repository.listOwn({ sellerId, status, after, take: limit + 1 });
      return buildPage(rows, limit, ownDto, (row) => ({
        f: scope,
        c: row.createdAt.toISOString(),
        id: row.id,
      }));
    },

    async create(sellerId, input) {
      const row = await repository.create({ ...input, sellerId });
      if (row === null) throw invalidCategory();
      return ownDto(row);
    },

    async update(sellerId, productId, { version, ...fields }) {
      const result = await repository.update({ productId, sellerId, version, fields });
      switch (result.outcome) {
        case 'updated':
          return ownDto(result.row);
        case 'not_found':
          throw new AppError('NOT_FOUND');
        case 'conflict':
          throw new AppError('CONFLICT');
        case 'invalid_category':
          throw invalidCategory();
      }
    },

    async remove(sellerId, productId) {
      if (!(await repository.remove(productId, sellerId))) throw new AppError('NOT_FOUND');
    },
  };
}
