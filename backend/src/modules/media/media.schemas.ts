import { z } from 'zod';
import { id } from '../products/products.schemas.js';
import { MEDIA_CONTENT_TYPES } from './media.storage.js';

/**
 * Zod schemas of the product picture routes. validate() makes each top-level
 * object strict: a `key`, `storageKey`, `url` or any other field is a 400.
 */
export const productImageParams = z.object({ id, imageId: id });
export const productParams = z.object({ id });

/** Upload slot request; the size ceiling comes from MEDIA_MAX_BYTES. */
export function createUploadUrlBody(maxBytes: number) {
  return z.object({
    contentType: z.enum(MEDIA_CONTENT_TYPES),
    sizeBytes: z.number().int().min(1).max(maxBytes),
  });
}
