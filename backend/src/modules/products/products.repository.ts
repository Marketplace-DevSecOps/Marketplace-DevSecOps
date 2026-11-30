import type { PrismaClient } from '../../generated/prisma/client.js';

/**
 * Data access of the products module. Every query states its owner/visibility
 * filter in its `where` (docs/backend/api-conventions.md, 404 policy) and selects
 * only the columns the DTO mappers need.
 */

/** Columns read for the public ProductDto. */
export const PRODUCT_SELECT = {
  id: true,
  title: true,
  description: true,
  price: true,
  currency: true,
  categoryId: true,
  createdAt: true,
  updatedAt: true,
  seller: { select: { id: true, displayName: true } },
} as const;

/** Columns read for the owner OwnProductDto. */
export const OWN_PRODUCT_SELECT = { ...PRODUCT_SELECT, status: true, version: true } as const;

export interface ProductsRepository {
  /** True when the category exists and is active (listings may only use those). */
  isCategoryActive(categoryId: string): Promise<boolean>;
}

export function createProductsRepository(prisma: PrismaClient): ProductsRepository {
  return {
    async isCategoryActive(categoryId) {
      const row = await prisma.category.findFirst({ where: { id: categoryId, isActive: true }, select: { id: true } });
      return row !== null;
    },
  };
}
