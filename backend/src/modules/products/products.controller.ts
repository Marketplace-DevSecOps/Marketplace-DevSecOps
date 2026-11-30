import type { RequestHandler } from 'express';
import type { ProductsService } from './products.service.js';

/** Owner views (status, version, removed listings) are personal: never cached. */
export const OWN_PRODUCTS_CACHE_CONTROL = 'no-store';
/**
 * Public catalogue reads: a removed listing must disappear at once, so caches
 * must revalidate every time (there is no validator, so this means no reuse).
 */
export const PUBLIC_PRODUCTS_CACHE_CONTROL = 'no-cache';

/** Handlers are added per route (API-05 to API-08). */
export type ProductsController = Record<never, RequestHandler>;

export function createProductsController(_service: ProductsService): ProductsController {
  return {};
}
