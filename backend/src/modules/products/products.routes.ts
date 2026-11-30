import { Router, type RequestHandler } from 'express';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { validate } from '../../middlewares/validate.js';
import {
  createProductsController,
  createProductSchemas,
  listOwnProductsSchemas,
  productIdSchemas,
  searchProductsSchemas,
} from './products.controller.js';
import { createProductsRepository } from './products.repository.js';
import { createProductsService } from './products.service.js';

/**
 * API-05 to API-08: public catalogue and the seller's own listings.
 * On protected routes requireAuth runs before validation.
 */
export function createProductsRouter(prisma: PrismaClient, requireAuth: RequestHandler): Router {
  const controller = createProductsController(createProductsService(createProductsRepository(prisma)));
  const router = Router();
  router.get('/products', validate(searchProductsSchemas), controller.search);
  router.post('/products', requireAuth, validate(createProductSchemas), controller.create);
  router.get('/products/:id', validate(productIdSchemas), controller.getById);
  router.get('/users/me/products', requireAuth, validate(listOwnProductsSchemas), controller.listOwn);
  return router;
}
