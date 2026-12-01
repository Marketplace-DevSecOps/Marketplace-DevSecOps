import type { AxiosAdapter } from 'axios';
import { createAuthService } from './auth';
import { createCategoriesService } from './categories';
import type { ApiConfig } from './config';
import { createConversationsService } from './conversations';
import { createHttpClient } from './http';
import { createMessagesService } from './messages';
import { createMockAdapter } from './mock/adapter';
import { createProductsService } from './products';
import { createUsersService } from './users';
import type { SessionAccess } from './sessionTypes';

export function createServices(config: ApiConfig, dependencies: {
  accessToken?: () => string | null; now?: () => number; adapter?: AxiosAdapter; session?: SessionAccess;
} = {}) {
  const http = createHttpClient(config, {
    ...dependencies, adapter: dependencies.adapter ?? (config.mode === 'mock' ? createMockAdapter() : undefined),
  });
  return {
    mode: http.mode, auth: createAuthService(http), users: createUsersService(http),
    products: createProductsService(http), categories: createCategoriesService(http),
    conversations: createConversationsService(http), messages: createMessagesService(http),
  } as const;
}
export type ApiServices = ReturnType<typeof createServices>;
