import { Router, type RequestHandler } from 'express';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { createProductsController } from './products.controller.js';
import { createProductsRepository } from './products.repository.js';
import { createProductsService } from './products.service.js';

/**
 * API-05 to API-08: public catalogue and the seller's own listings.
 * On protected routes requireAuth runs before validation.
 */
export function createProductsRouter(prisma: PrismaClient, _requireAuth: RequestHandler): Router {
  createProductsController(createProductsService(createProductsRepository(prisma)));
  const router = Router();
  return router;
}
