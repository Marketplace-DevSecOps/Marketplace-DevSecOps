import { Router, type RequestHandler } from 'express';
import type { PrismaClient } from '../../generated/prisma/client.js';
import type { AbuseLimiters } from '../../middlewares/quotas.js';
import { validate } from '../../middlewares/validate.js';
import {
  confirmSchemas,
  createProductImagesController,
  createUploadUrlSchemas,
  deleteSchemas,
} from './media.controller.js';
import { createProductImagesRepository } from './media.repository.js';
import { createProductImagesService } from './media.service.js';
import type { MediaStorage } from './media.storage.js';

/**
 * Product pictures (owner only). requireAuth runs first, then the quota, then validation.
 * Without picture storage (MEDIA_BUCKET unset) the service answers 503.
 */
export function createProductImagesRouter(
  prisma: PrismaClient,
  requireAuth: RequestHandler,
  quotas: Pick<AbuseLimiters, 'productImage'>,
  media: MediaStorage | null,
  maxBytes: number,
): Router {
  const controller = createProductImagesController(
    createProductImagesService(createProductImagesRepository(prisma), media, maxBytes),
    maxBytes,
  );
  const router = Router();
  router.post(
    '/products/:id/images/upload-url',
    requireAuth,
    quotas.productImage,
    validate(createUploadUrlSchemas(maxBytes)),
    controller.uploadUrl,
  );
  router.post(
    '/products/:id/images/:imageId/confirm',
    requireAuth,
    quotas.productImage,
    validate(confirmSchemas),
    controller.confirm,
  );
  router.delete('/products/:id/images/:imageId', requireAuth, quotas.productImage, validate(deleteSchemas), controller.remove);
  return router;
}
