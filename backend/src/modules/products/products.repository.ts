import type { OwnProductRow, ProductRow } from '../../contracts/dto.js';
import { Prisma, type PrismaClient, type ProductStatus } from '../../generated/prisma/client.js';
import { AppError } from '../../middlewares/errors.js';
import type { ProductSort } from './products.schemas.js';

/**
 * Data access of the products module. Every query states its owner/visibility
 * filter in its `where` (docs/backend/api-conventions.md, 404 policy) and selects
 * only the columns the DTO mappers need. No raw SQL takes request input: text,
 * price and id filters go through Prisma's parameterized query builder.
 */

/** Pictures of a listing: READY only, in display order. */
export const MAX_IMAGES_PER_PRODUCT = 5;
const READY_IMAGES = {
  where: { status: 'READY' },
  orderBy: [{ position: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
  take: MAX_IMAGES_PER_PRODUCT,
  select: { id: true, storageKey: true, width: true, height: true },
} satisfies Prisma.Product$imagesArgs;

/** Columns read for the public ProductDto. */
export const PRODUCT_SELECT = {
  id: true,
  title: true,
  description: true,
  price: true,
  currency: true,
  categoryId: true,
  createdAt: true,
  updatedAt: true,
  seller: { select: { id: true, displayName: true } },
  images: READY_IMAGES,
} as const;

/** Columns read for the owner OwnProductDto. */
export const OWN_PRODUCT_SELECT = { ...PRODUCT_SELECT, status: true, version: true } as const;

/**
 * Bound on the duration of one catalogue search (spec API-05). The search runs
 * in a transaction with `statement_timeout` set locally, and the transaction
 * itself has a slightly larger timeout. Either limit answers 503.
 */
export const SEARCH_STATEMENT_TIMEOUT_MS = 3000;
export const SEARCH_TRANSACTION_TIMEOUT_MS = 5000;

/** Public visibility: an ACTIVE listing in an active category. */
export const PUBLIC_PRODUCT_WHERE = { status: 'ACTIVE', category: { isActive: true } } as const satisfies Prisma.ProductWhereInput;

/** Position after the last row of the previous page: sort key and id (tie-breaker). */
export interface SearchPosition {
  /** createdAt as a Date for `newest`, price as a canonical string for the price sorts. */
  key: Date | string;
  id: string;
}

export interface PublicSearch {
  q?: string | undefined;
  categoryId?: string | undefined;
  minPrice?: string | undefined;
  maxPrice?: string | undefined;
  sort: ProductSort;
  after?: SearchPosition | undefined;
  take: number;
}

export interface OwnListing {
  sellerId: string;
  status?: ProductStatus | undefined;
  /** createdAt and id of the last row of the previous page. */
  after?: { createdAt: Date; id: string } | undefined;
  take: number;
}

export interface NewProduct {
  sellerId: string;
  title: string;
  description: string;
  price: string;
  currency: string;
  categoryId: string;
}

export interface ProductsRepository {
  /** One page of public listings in the order of `sort`, after `after` when given. */
  searchPublic(search: PublicSearch): Promise<ProductRow[]>;
  /** A publicly visible listing; null when unknown, removed or in an inactive category. */
  findPublicById(productId: string): Promise<ProductRow | null>;
  /** The seller's own listings (any status unless filtered), newest first. */
  listOwn(listing: OwnListing): Promise<OwnProductRow[]>;
  /** Creates the listing when its category exists and is active; null otherwise. */
  create(product: NewProduct): Promise<OwnProductRow | null>;
  /**
   * Updates an ACTIVE listing of `sellerId` whose version is `version`, in one
   * conditional statement, and increments the version.
   */
  update(change: ProductChange): Promise<UpdateResult>;
  /** Logical removal of an ACTIVE listing of `sellerId`; false when there is none. */
  remove(productId: string, sellerId: string): Promise<boolean>;
}

export interface ProductChange {
  productId: string;
  sellerId: string;
  version: number;
  fields: { title?: string; description?: string; price?: string; categoryId?: string };
}

export type UpdateResult =
  | { outcome: 'updated'; row: OwnProductRow }
  /** Unknown, someone else's, or removed: indistinguishable on purpose. */
  | { outcome: 'not_found' }
  /** The caller's active listing, but at another version. */
  | { outcome: 'conflict' }
  | { outcome: 'invalid_category' };

/** Rows a seller may still edit or remove. ADMIN gets no exception. */
function editableBy(productId: string, sellerId: string) {
  return { id: productId, sellerId, status: 'ACTIVE' } as const satisfies Prisma.ProductWhereInput;
}

/** Makes `%`, `_` and `\` literal in a LIKE pattern (Prisma `contains` does not escape them). */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

const ORDER_BY: Record<ProductSort, Prisma.ProductOrderByWithRelationInput[]> = {
  newest: [{ createdAt: 'desc' }, { id: 'desc' }],
  price_asc: [{ price: 'asc' }, { id: 'asc' }],
  price_desc: [{ price: 'desc' }, { id: 'desc' }],
};

/** Keyset condition "strictly after `after`" consistent with ORDER_BY[sort]. */
function afterPosition(sort: ProductSort, { key, id }: SearchPosition): Prisma.ProductWhereInput {
  if (sort === 'newest') {
    if (!(key instanceof Date)) throw new Error('newest position needs a createdAt key');
    return { OR: [{ createdAt: { lt: key } }, { createdAt: key, id: { lt: id } }] };
  }
  if (typeof key !== 'string') throw new Error('price position needs a price key');
  return sort === 'price_asc'
    ? { OR: [{ price: { gt: key } }, { price: key, id: { gt: id } }] }
    : { OR: [{ price: { lt: key } }, { price: key, id: { lt: id } }] };
}

function searchWhere({ q, categoryId, minPrice, maxPrice, sort, after }: PublicSearch): Prisma.ProductWhereInput {
  const and: Prisma.ProductWhereInput[] = [PUBLIC_PRODUCT_WHERE];
  if (categoryId !== undefined) and.push({ categoryId });
  if (minPrice !== undefined) and.push({ price: { gte: minPrice } });
  if (maxPrice !== undefined) and.push({ price: { lte: maxPrice } });
  if (q !== undefined) {
    const pattern = escapeLike(q);
    and.push({
      OR: [
        { title: { contains: pattern, mode: 'insensitive' } },
        { description: { contains: pattern, mode: 'insensitive' } },
      ],
    });
  }
  if (after !== undefined) and.push(afterPosition(sort, after));
  return { AND: and };
}

/** Statement cancelled by statement_timeout (57014) or interactive transaction timeout (P2028). */
export function isQueryTimeout(err: unknown): boolean {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError)) return false;
  if (err.code === 'P2028') return true;
  const meta = err.meta as { driverAdapterError?: { cause?: { originalCode?: string } } } | undefined;
  return meta?.driverAdapterError?.cause?.originalCode === '57014';
}

/** Search time bounds; production uses the defaults, tests shorten them to force a timeout. */
export interface SearchTimeouts {
  statementTimeoutMs?: number;
  transactionTimeoutMs?: number;
}

export function createProductsRepository(
  prisma: PrismaClient,
  {
    statementTimeoutMs = SEARCH_STATEMENT_TIMEOUT_MS,
    transactionTimeoutMs = SEARCH_TRANSACTION_TIMEOUT_MS,
  }: SearchTimeouts = {},
): ProductsRepository {
  return {
    async searchPublic(search) {
      try {
        return await prisma.$transaction(
          async (tx) => {
            // set_config(..., true) is SET LOCAL: it ends with this transaction.
            await tx.$queryRaw`SELECT set_config('statement_timeout', ${String(statementTimeoutMs)}, true)`;
            return tx.product.findMany({
              where: searchWhere(search),
              select: PRODUCT_SELECT,
              orderBy: ORDER_BY[search.sort],
              take: search.take,
            });
          },
          { timeout: transactionTimeoutMs },
        );
      } catch (err) {
        if (isQueryTimeout(err)) throw new AppError('SERVICE_UNAVAILABLE');
        throw err;
      }
    },
    findPublicById(productId) {
      return prisma.product.findFirst({ where: { id: productId, ...PUBLIC_PRODUCT_WHERE }, select: PRODUCT_SELECT });
    },
    listOwn({ sellerId, status, after, take }) {
      const and: Prisma.ProductWhereInput[] = [{ sellerId }];
      if (status !== undefined) and.push({ status });
      if (after !== undefined) {
        and.push({ OR: [{ createdAt: { lt: after.createdAt } }, { createdAt: after.createdAt, id: { lt: after.id } }] });
      }
      return prisma.product.findMany({
        where: { AND: and },
        select: OWN_PRODUCT_SELECT,
        orderBy: ORDER_BY.newest,
        take,
      });
    },
    create({ categoryId, ...fields }) {
      // Category check and insert in one transaction, so the listing is never
      // created against a category the check did not see.
      return prisma.$transaction(async (tx) => {
        const category = await tx.category.findFirst({ where: { id: categoryId, isActive: true }, select: { id: true } });
        if (category === null) return null;
        return tx.product.create({ data: { ...fields, categoryId }, select: OWN_PRODUCT_SELECT });
      });
    },
    update({ productId, sellerId, version, fields }) {
      return prisma.$transaction(async (tx): Promise<UpdateResult> => {
        if (fields.categoryId !== undefined) {
          const category = await tx.category.findFirst({
            where: { id: fields.categoryId, isActive: true },
            select: { id: true },
          });
          if (category === null) return { outcome: 'invalid_category' };
        }
        // Owner, status and version are all in the WHERE of a single UPDATE:
        // concurrent edits at the same version cannot both succeed.
        const { count } = await tx.product.updateMany({
          where: { ...editableBy(productId, sellerId), version },
          data: { ...fields, version: { increment: 1 } },
        });
        if (count === 0) {
          // Only the caller's own active listing can reveal a version conflict.
          const own = await tx.product.findFirst({ where: editableBy(productId, sellerId), select: { id: true } });
          return own === null ? { outcome: 'not_found' } : { outcome: 'conflict' };
        }
        const row = await tx.product.findFirstOrThrow({ where: { id: productId, sellerId }, select: OWN_PRODUCT_SELECT });
        return { outcome: 'updated', row };
      });
    },
    async remove(productId, sellerId) {
      // Status change only: conversations keep pointing at the listing (no cascade).
      const { count } = await prisma.product.updateMany({
        where: editableBy(productId, sellerId),
        data: { status: 'REMOVED', version: { increment: 1 } },
      });
      return count === 1;
    },
  };
}
