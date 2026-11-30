import { AppError } from '../../middlewares/errors.js';
import type { ProductsRepository } from './products.repository.js';

/**
 * Business rules of listings, shared by REST and (Phase 6) the assistant's
 * catalogue tool. The seller id always comes from the session (req.auth),
 * never from the request.
 */
export interface ProductsService {
  /** 400 VALIDATION_ERROR on body.categoryId when the category is unknown or inactive. */
  assertCategoryUsable(categoryId: string): Promise<void>;
}

/** Same neutral detail for an unknown and an inactive category. */
export function invalidCategory(): AppError {
  return new AppError('VALIDATION_ERROR', {
    details: [{ location: 'body', path: 'categoryId', code: 'invalid_value', message: 'Invalid value.' }],
  });
}

export function createProductsService(repository: ProductsRepository): ProductsService {
  return {
    async assertCategoryUsable(categoryId) {
      if (!(await repository.isCategoryActive(categoryId))) throw invalidCategory();
    },
  };
}
