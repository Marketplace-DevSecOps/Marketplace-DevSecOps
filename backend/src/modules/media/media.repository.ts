import type { Prisma, PrismaClient, ProductImage } from '../../generated/prisma/client.js';
import { MAX_IMAGES_PER_PRODUCT } from '../products/products.repository.js';

/**
 * Data access of the product pictures. Every query states the owner filter
 * (the product's seller, ACTIVE listing) in its `where`: an unknown product, someone
 * else's and a removed one are indistinguishable.
 */
/** A PENDING row older than this no longer counts toward the limit and cannot be confirmed. */
export const PENDING_FRESH_MS = 15 * 60_000;

export type ImageRecord = Pick<
  ProductImage,
  'id' | 'productId' | 'storageKey' | 'status' | 'sizeBytes' | 'width' | 'height' | 'createdAt'
>;

const IMAGE_SELECT = {
  id: true,
  productId: true,
  storageKey: true,
  status: true,
  sizeBytes: true,
  width: true,
  height: true,
  createdAt: true,
} as const satisfies Prisma.ProductImageSelect;

export interface NewImage {
  id: string;
  productId: string;
  sellerId: string;
  storageKey: string;
  contentType: string;
  sizeBytes: number;
  now: Date;
}

export type ReserveResult = { outcome: 'reserved' } | { outcome: 'not_found' } | { outcome: 'limit' };

export interface ReadyImage {
  sizeBytes: number;
  width: number;
  height: number;
}

export interface ProductImagesRepository {
  /**
   * Creates a PENDING row when the seller's active product has fewer than
   * MAX_IMAGES_PER_PRODUCT READY or fresh PENDING pictures. The product row is locked, so
   * concurrent reservations for one product are serialized and cannot exceed the limit.
   */
  reserve(image: NewImage): Promise<ReserveResult>;
  /** The picture, when it belongs to the seller's active product. */
  findOwned(productId: string, imageId: string, sellerId: string): Promise<ImageRecord | null>;
  /** PENDING to READY; returns the READY row, or null when the row is gone. Idempotent. */
  markReady(imageId: string, productId: string, ready: ReadyImage): Promise<ImageRecord | null>;
  remove(imageId: string, productId: string): Promise<void>;
}

export function createProductImagesRepository(prisma: PrismaClient): ProductImagesRepository {
  return {
    reserve({ id, productId, sellerId, storageKey, contentType, sizeBytes, now }) {
      const cutoff = new Date(now.getTime() - PENDING_FRESH_MS);
      return prisma.$transaction(async (tx): Promise<ReserveResult> => {
        const locked = await tx.$queryRaw<{ id: string }[]>`
          SELECT "id" FROM "Product"
          WHERE "id" = ${productId}::uuid AND "sellerId" = ${sellerId}::uuid AND "status" = 'ACTIVE'
          FOR UPDATE`;
        if (locked.length === 0) return { outcome: 'not_found' };
        // Abandoned slots: their raw objects expire with the bucket lifecycle.
        await tx.productImage.deleteMany({ where: { productId, status: 'PENDING', createdAt: { lt: cutoff } } });
        const rows = await tx.productImage.findMany({ where: { productId }, select: { position: true } });
        if (rows.length >= MAX_IMAGES_PER_PRODUCT) return { outcome: 'limit' };
        const position = rows.reduce((max, row) => Math.max(max, row.position + 1), 0);
        await tx.productImage.create({
          data: { id, productId, storageKey, contentType, sizeBytes, position },
        });
        return { outcome: 'reserved' };
      });
    },
    findOwned(productId, imageId, sellerId) {
      return prisma.productImage.findFirst({
        where: { id: imageId, productId, product: { sellerId, status: 'ACTIVE' } },
        select: IMAGE_SELECT,
      });
    },
    async markReady(imageId, productId, { sizeBytes, width, height }) {
      await prisma.productImage.updateMany({
        where: { id: imageId, productId, status: 'PENDING' },
        data: { status: 'READY', contentType: 'image/webp', sizeBytes, width, height },
      });
      return prisma.productImage.findFirst({ where: { id: imageId, productId, status: 'READY' }, select: IMAGE_SELECT });
    },
    async remove(imageId, productId) {
      await prisma.productImage.deleteMany({ where: { id: imageId, productId } });
    },
  };
}
