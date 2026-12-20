import { Router, type RequestHandler } from 'express';
import type { PrismaClient } from '../../generated/prisma/client.js';
import type { AbuseLimiters } from '../../middlewares/quotas.js';
import { validate } from '../../middlewares/validate.js';
import {
  createProductsController,
  createProductSchemas,
  listOwnProductsSchemas,
  productIdSchemas,
  searchProductsSchemas,
  updateProductSchemas,
} from './products.controller.js';
import type { MediaStorage } from '../media/media.storage.js';
import { createProductsRepository } from './products.repository.js';
import { createProductsService } from './products.service.js';

/**
 * API-05 to API-08: public catalogue and the seller's own listings.
 * On protected routes requireAuth runs before validation. Quotas (src/middlewares/quotas.ts)
 * run before validation, after requireAuth on protected routes.
 */
export function createProductsRouter(
  prisma: PrismaClient,
  requireAuth: RequestHandler,
  quotas: Pick<AbuseLimiters, 'productSearch' | 'productCreate' | 'productUpdate'>,
  media: MediaStorage | null = null,
): Router {
  const controller = createProductsController(createProductsService(createProductsRepository(prisma), media));
  const router = Router();
  router.get('/products', quotas.productSearch, validate(searchProductsSchemas), controller.search);
  router.post('/products', requireAuth, quotas.productCreate, validate(createProductSchemas), controller.create);
  router.get('/products/:id', validate(productIdSchemas), controller.getById);
  router.patch('/products/:id', requireAuth, quotas.productUpdate, validate(updateProductSchemas), controller.update);
  router.delete('/products/:id', requireAuth, validate(productIdSchemas), controller.remove);
  router.get('/users/me/products', requireAuth, validate(listOwnProductsSchemas), controller.listOwn);
  return router;
}
