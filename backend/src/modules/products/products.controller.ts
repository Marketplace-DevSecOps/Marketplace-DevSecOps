import type { RequestHandler } from 'express';
import { getValidated } from '../../middlewares/validate.js';
import { productIdParams, searchProductsQuery } from './products.schemas.js';
import type { ProductsService } from './products.service.js';

/** Owner views (status, version, removed listings) are personal: never cached. */
export const OWN_PRODUCTS_CACHE_CONTROL = 'no-store';
/**
 * Public catalogue reads: a removed listing must disappear at once, so caches
 * must revalidate every time (there is no validator, so this means no reuse).
 */
export const PUBLIC_PRODUCTS_CACHE_CONTROL = 'no-cache';

export const searchProductsSchemas = { query: searchProductsQuery };
export const productIdSchemas = { params: productIdParams };

export interface ProductsController {
  search: RequestHandler;
  getById: RequestHandler;
}

export function createProductsController(service: ProductsService): ProductsController {
  return {
    async search(req, res) {
      const { query } = getValidated(req, searchProductsSchemas);
      const page = await service.search(query);
      res.set('Cache-Control', PUBLIC_PRODUCTS_CACHE_CONTROL).json(page);
    },
    async getById(req, res) {
      const { params } = getValidated(req, productIdSchemas);
      const product = await service.getPublic(params.id);
      res.set('Cache-Control', PUBLIC_PRODUCTS_CACHE_CONTROL).json(product);
    },
  };
}
