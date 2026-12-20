import type { RequestHandler } from 'express';
import { getAuth } from '../../middlewares/requireAuth.js';
import { getValidated } from '../../middlewares/validate.js';
import { createUploadUrlBody, productImageParams, productParams } from './media.schemas.js';
import type { ProductImagesService } from './media.service.js';

/** Upload slots carry signed fields and picture state is personal: never cached. */
export const IMAGE_CACHE_CONTROL = 'no-store';

export const confirmSchemas = { params: productImageParams };
export const deleteSchemas = { params: productImageParams };

export function createUploadUrlSchemas(maxBytes: number) {
  return { params: productParams, body: createUploadUrlBody(maxBytes) };
}

export interface ProductImagesController {
  uploadUrl: RequestHandler;
  confirm: RequestHandler;
  remove: RequestHandler;
}

export function createProductImagesController(service: ProductImagesService, maxBytes: number): ProductImagesController {
  const uploadUrlSchemas = createUploadUrlSchemas(maxBytes);
  return {
    async uploadUrl(req, res) {
      const { params, body } = getValidated(req, uploadUrlSchemas);
      const slot = await service.createUploadUrl(getAuth(req).userId, params.id, body);
      res.status(201).set('Cache-Control', IMAGE_CACHE_CONTROL).json(slot);
    },
    async confirm(req, res) {
      const { params } = getValidated(req, confirmSchemas);
      const image = await service.confirm(getAuth(req).userId, params.id, params.imageId);
      res.set('Cache-Control', IMAGE_CACHE_CONTROL).json(image);
    },
    async remove(req, res) {
      const { params } = getValidated(req, deleteSchemas);
      await service.remove(getAuth(req).userId, params.id, params.imageId);
      res.status(204).set('Cache-Control', IMAGE_CACHE_CONTROL).end();
    },
  };
}
