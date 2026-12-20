import { randomUUID } from 'node:crypto';
import { toProductImageDto, type ProductImageDto } from '../../contracts/dto.js';
import { AppError } from '../../middlewares/errors.js';
import { InvalidImageError, processImage } from './media.pipeline.js';
import { PENDING_FRESH_MS, type ImageRecord, type ProductImagesRepository } from './media.repository.js';
import {
  publicKey,
  UPLOAD_URL_TTL_SECONDS,
  uploadKey,
  type MediaContentType,
  type MediaStorage,
  type UploadSlot,
} from './media.storage.js';

/**
 * Product pictures: the browser uploads the raw file straight to the private bucket with a
 * presigned POST, then asks the API to confirm. The API never fetches a client-supplied
 * URL; it reads only keys it generated. The seller id always comes from the session, and
 * an unknown product, someone else's and a removed one are all 404.
 */
export interface UploadUrlResult {
  imageId: string;
  upload: UploadSlot;
  expiresInSeconds: number;
}

export interface ProductImagesService {
  /** 404 not found/not owner/removed; 409 CONFLICT when the product already has the maximum number of pictures. */
  createUploadUrl(
    sellerId: string,
    productId: string,
    input: { contentType: MediaContentType; sizeBytes: number },
  ): Promise<UploadUrlResult>;
  /** Validates and re-encodes the upload; 400 VALIDATION_ERROR (upload deleted) when it is not an acceptable image. */
  confirm(sellerId: string, productId: string, imageId: string): Promise<ProductImageDto>;
  remove(sellerId: string, productId: string, imageId: string): Promise<void>;
}

function invalidImage(): AppError {
  return new AppError('VALIDATION_ERROR', {
    details: [{ location: 'params', path: 'imageId', code: 'invalid_value', message: 'Invalid value.' }],
  });
}

export function createProductImagesService(
  repository: ProductImagesRepository,
  media: MediaStorage | null,
  maxBytes: number,
  now: () => Date = () => new Date(),
): ProductImagesService {
  function storage(): MediaStorage {
    if (media === null) throw new AppError('SERVICE_UNAVAILABLE');
    return media;
  }
  function toDto(store: MediaStorage, row: ImageRecord): ProductImageDto {
    const dto = toProductImageDto(row, (key) => store.publicUrl(key));
    if (dto === null) throw new Error('READY picture without dimensions');
    return dto;
  }

  return {
    async createUploadUrl(sellerId, productId, { contentType, sizeBytes }) {
      const store = storage();
      const imageId = randomUUID();
      const reserved = await repository.reserve({
        id: imageId,
        productId,
        sellerId,
        storageKey: publicKey(productId, imageId),
        contentType,
        sizeBytes,
        now: now(),
      });
      if (reserved.outcome === 'not_found') throw new AppError('NOT_FOUND');
      if (reserved.outcome === 'limit') throw new AppError('CONFLICT');
      try {
        const upload = await store.createUploadSlot({
          key: uploadKey(productId, imageId),
          contentType,
          maxBytes,
          expiresInSeconds: UPLOAD_URL_TTL_SECONDS,
        });
        return { imageId, upload, expiresInSeconds: UPLOAD_URL_TTL_SECONDS };
      } catch (error) {
        await repository.remove(imageId, productId);
        throw error;
      }
    },

    async confirm(sellerId, productId, imageId) {
      const store = storage();
      const row = await repository.findOwned(productId, imageId, sellerId);
      if (row === null) throw new AppError('NOT_FOUND');
      if (row.status === 'READY') return toDto(store, row);

      const rawKey = uploadKey(productId, imageId);
      const reject = async (): Promise<never> => {
        await store.deleteObject(rawKey);
        await repository.remove(imageId, productId);
        throw invalidImage();
      };
      if (row.createdAt.getTime() < now().getTime() - PENDING_FRESH_MS) {
        await store.deleteObject(rawKey);
        await repository.remove(imageId, productId);
        throw new AppError('NOT_FOUND');
      }

      const info = await store.head(rawKey);
      if (info === null || info.sizeBytes < 1 || info.sizeBytes > maxBytes) return reject();
      const raw = await store.getObject(rawKey, maxBytes);
      if (raw.byteLength > maxBytes) return reject();
      let processed;
      try {
        processed = await processImage(raw);
      } catch (error) {
        if (error instanceof InvalidImageError) return reject();
        throw error;
      }

      await store.putObject(row.storageKey, processed.body, 'image/webp');
      const ready = await repository.markReady(imageId, productId, {
        sizeBytes: processed.body.byteLength,
        width: processed.width,
        height: processed.height,
      });
      if (ready === null) {
        // The picture was deleted while it was processed.
        await store.deleteObject(row.storageKey);
        await store.deleteObject(rawKey);
        throw new AppError('NOT_FOUND');
      }
      await store.deleteObject(rawKey);
      return toDto(store, ready);
    },

    async remove(sellerId, productId, imageId) {
      const store = storage();
      const row = await repository.findOwned(productId, imageId, sellerId);
      if (row === null) throw new AppError('NOT_FOUND');
      // Objects first: a failure leaves the row, so the delete can be retried.
      await store.deleteObject(row.storageKey);
      await store.deleteObject(uploadKey(productId, imageId));
      await repository.remove(imageId, productId);
    },
  };
}
