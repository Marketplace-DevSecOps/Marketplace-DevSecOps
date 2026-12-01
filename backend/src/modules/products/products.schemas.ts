import { z } from 'zod';
import { paginationQueryShape } from '../../contracts/pagination.js';

/**
 * Zod schemas of the products module (API-05 to API-08). validate() makes each
 * top-level object strict: `sellerId`, `status`, `version` (on create), `id` or
 * any other unknown field is a 400 VALIDATION_ERROR.
 */

export const TITLE_MAX_LENGTH = 120;
export const DESCRIPTION_MAX_LENGTH = 5000;
export const SEARCH_TEXT_MAX_LENGTH = 100;
export const CURRENCIES = ['MAD'] as const;
export const PRODUCT_SORTS = ['newest', 'price_asc', 'price_desc'] as const;
export type ProductSort = (typeof PRODUCT_SORTS)[number];

/** Length in Unicode code points, the unit used by the limits (and by PostgreSQL varchar). */
function codePoints(value: string): number {
  return [...value].length;
}

/** Trimmed text of 1..max code points, never blank, without the given control characters. */
function boundedText(max: number, forbidden: RegExp) {
  return z
    .string()
    .max(max * 4)
    .trim()
    .min(1)
    .refine((value) => codePoints(value) <= max, { error: 'too long' })
    .refine((value) => !forbidden.test(value), { error: 'control characters are not allowed' });
}

/** Single line: no control character at all. */
export const title = boundedText(TITLE_MAX_LENGTH, /\p{Cc}/u);
/** Multi-line: tab, LF and CR allowed, other control characters refused. */
export const description = boundedText(DESCRIPTION_MAX_LENGTH, /[^\P{Cc}\t\n\r]/u);

/**
 * Canonical price string, exactly two decimals, 0.01 to 1000000.00. More (or
 * fewer) decimals are refused instead of rounded: DECIMAL(12,2) would round
 * silently. JSON numbers are refused too (float rounding).
 */
export const PRICE_PATTERN = /^(0|[1-9]\d{0,6})\.\d{2}$/;
const MIN_PRICE_CENTS = 1;
const MAX_PRICE_CENTS = 100_000_000;

/** Price in cents; exact because the pattern bounds the value to 10^9 cents. */
export function priceToCents(value: string): number {
  return Number(value.replace('.', ''));
}

export const price = z
  .string()
  .regex(PRICE_PATTERN)
  .refine((value) => {
    const cents = priceToCents(value);
    return cents >= MIN_PRICE_CENTS && cents <= MAX_PRICE_CENTS;
  }, { error: 'out of range' });

export const currency = z.enum(CURRENCIES);

/** UUID, normalized to lowercase (PostgreSQL returns ids in lowercase). */
export const id = z.uuid().transform((value) => value.toLowerCase());

export const productIdParams = z.object({ id });

/** API-07 POST body. The seller is always the session user. */
export const createProductBody = z.object({ title, description, price, currency, categoryId: id });
export type CreateProductInput = z.output<typeof createProductBody>;

/** API-08 PATCH body: the current version plus at least one editable field. */
export const updateProductBody = z
  .object({
    version: z.number().int().min(1).max(2_147_483_647),
    title: title.optional(),
    description: description.optional(),
    price: price.optional(),
    categoryId: id.optional(),
  })
  .refine(
    (body) =>
      body.title !== undefined ||
      body.description !== undefined ||
      body.price !== undefined ||
      body.categoryId !== undefined,
    { error: 'at least one field to update is required' },
  );
export type UpdateProductInput = z.output<typeof updateProductBody>;

/** Catalogue search text, shared by API-05 and the assistant's searchProducts tool. */
export const searchText = z
  .string()
  .max(SEARCH_TEXT_MAX_LENGTH * 4)
  .trim()
  .min(1)
  .refine((value) => codePoints(value) <= SEARCH_TEXT_MAX_LENGTH, { error: 'too long' })
  // PostgreSQL text cannot hold NUL (the query would fail with a 500); single line like a title.
  .refine((value) => !/\p{Cc}/u.test(value), { error: 'control characters are not allowed' });

/** API-05 query. Price bounds must satisfy minPrice <= maxPrice. */
export const searchProductsQuery = z
  .object({
    q: searchText.optional(),
    categoryId: id.optional(),
    minPrice: price.optional(),
    maxPrice: price.optional(),
    sort: z.enum(PRODUCT_SORTS).default('newest'),
    ...paginationQueryShape,
  })
  .refine(
    ({ minPrice, maxPrice }) =>
      minPrice === undefined || maxPrice === undefined || priceToCents(minPrice) <= priceToCents(maxPrice),
    { error: 'minPrice must not exceed maxPrice', path: ['minPrice'] },
  );
export type SearchProductsQuery = z.output<typeof searchProductsQuery>;

/** API-07 GET /users/me/products query: optional status filter. */
export const listOwnProductsQuery = z.object({
  status: z.enum(['ACTIVE', 'REMOVED']).optional(),
  ...paginationQueryShape,
});
export type ListOwnProductsQuery = z.output<typeof listOwnProductsQuery>;
