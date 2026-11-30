import { categoryListSchema } from '../schemas/api';
import type { HttpClient, RequestOptions } from './http';

export function createCategoriesService(http: HttpClient) {
  return {
    async list(options: RequestOptions = {}) {
      return http.request({
        method: 'GET', path: '/categories', statuses: [200],
        schema: categoryListSchema, signal: options.signal,
      });
    },
  };
}
