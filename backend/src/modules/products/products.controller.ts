import type { RequestHandler } from 'express';
import { getValidated } from '../../middlewares/validate.js';
import { searchProductsQuery } from './products.schemas.js';
import type { ProductsService } from './products.service.js';

/** Owner views (status, version, removed listings) are personal: never cached. */
export const OWN_PRODUCTS_CACHE_CONTROL = 'no-store';
/**
 * Public catalogue reads: a removed listing must disappear at once, so caches
 * must revalidate every time (there is no validator, so this means no reuse).
 */
export const PUBLIC_PRODUCTS_CACHE_CONTROL = 'no-cache';

export const searchProductsSchemas = { query: searchProductsQuery };

export interface ProductsController {
  search: RequestHandler;
}

export function createProductsController(service: ProductsService): ProductsController {
  return {
    async search(req, res) {
      const { query } = getValidated(req, searchProductsSchemas);
      const page = await service.search(query);
      res.set('Cache-Control', PUBLIC_PRODUCTS_CACHE_CONTROL).json(page);
    },
  };
}
