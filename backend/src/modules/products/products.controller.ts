import type { RequestHandler } from 'express';
import { getAuth } from '../../middlewares/requireAuth.js';
import { getValidated } from '../../middlewares/validate.js';
import {
  createProductBody,
  listOwnProductsQuery,
  productIdParams,
  searchProductsQuery,
  updateProductBody,
} from './products.schemas.js';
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
export const listOwnProductsSchemas = { query: listOwnProductsQuery };
export const createProductSchemas = { body: createProductBody };
export const updateProductSchemas = { params: productIdParams, body: updateProductBody };

export interface ProductsController {
  search: RequestHandler;
  getById: RequestHandler;
  listOwn: RequestHandler;
  create: RequestHandler;
  update: RequestHandler;
  remove: RequestHandler;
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
    async listOwn(req, res) {
      const { query } = getValidated(req, listOwnProductsSchemas);
      const page = await service.listOwn(getAuth(req).userId, query);
      res.set('Cache-Control', OWN_PRODUCTS_CACHE_CONTROL).json(page);
    },
    async create(req, res) {
      const { body } = getValidated(req, createProductSchemas);
      const product = await service.create(getAuth(req).userId, body);
      res
        .status(201)
        .set('Cache-Control', OWN_PRODUCTS_CACHE_CONTROL)
        .location(`/api/v1/products/${product.id}`)
        .json(product);
    },
    async update(req, res) {
      const { params, body } = getValidated(req, updateProductSchemas);
      const product = await service.update(getAuth(req).userId, params.id, body);
      res.set('Cache-Control', OWN_PRODUCTS_CACHE_CONTROL).json(product);
    },
    async remove(req, res) {
      const { params } = getValidated(req, productIdSchemas);
      await service.remove(getAuth(req).userId, params.id);
      res.status(204).set('Cache-Control', OWN_PRODUCTS_CACHE_CONTROL).end();
    },
  };
}
