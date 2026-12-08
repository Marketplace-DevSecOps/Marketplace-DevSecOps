// Request helper and catalogue fixture shared by the assistant (API-12) tests.
import type { Express } from 'express';
import request from 'supertest';
import { vi } from 'vitest';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { createMockAssistantProvider, type MockProviderOptions } from '../../src/modules/assistant/providers/mock-provider.js';
import type { AssistantProvider, ProviderInput } from '../../src/modules/assistant/providers/provider.js';
import { createProductsRepository } from '../../src/modules/products/products.repository.js';
import { createProductsService, type ProductsService } from '../../src/modules/products/products.service.js';
import type { Member } from './products.js';
import { createCategory, createProduct, createUser } from './testDb.js';

export const CHAT_PATH = '/api/v1/assistant/chat';
/** Quotas high enough that only the quota tests ever see a 429. */
export const NO_QUOTA = { perUser: 10_000, perIp: 10_000 };
export const PRIVATE_EMAIL_C = 'c-private-buyer@example.test';
export const PRIVATE_EMAIL_SELLER = 'seller-a-private@example.test';

/** POST /assistant/chat as `member` (or without a session when undefined). */
export function chat(app: Express, member: Member | undefined, body: unknown): request.Test {
  const req = request(app).post(CHAT_PATH);
  return member === undefined ? req.send(body as object) : req.set(member.auth).send(body as object);
}

export interface Catalogue {
  seller: { id: string; email: string };
  userC: { id: string; email: string };
  /** ACTIVE listing in an active category: the only public one. */
  lamp: { id: string };
  /** REMOVED listing. */
  removed: { id: string };
  /** ACTIVE listing in an inactive category. */
  archived: { id: string };
}

/** Seller A with one public "Lampe de bureau", a removed and an inactive-category lamp, and user C. */
export async function seedCatalogue(prisma: PrismaClient): Promise<Catalogue> {
  const seller = await createUser(prisma, { email: PRIVATE_EMAIL_SELLER });
  const userC = await createUser(prisma, { email: PRIVATE_EMAIL_C, displayName: 'Utilisateur C' });
  const active = await createCategory(prisma);
  const inactive = await createCategory(prisma, { isActive: false });
  const lamp = await createProduct(prisma, { sellerId: seller.id, categoryId: active.id }, { title: 'Lampe de bureau', price: '250.00' });
  const removed = await createProduct(prisma, { sellerId: seller.id, categoryId: active.id }, { title: 'Lampe retirée', status: 'REMOVED' });
  const archived = await createProduct(prisma, { sellerId: seller.id, categoryId: inactive.id }, { title: 'Lampe archivée' });
  return { seller, userC, lamp, removed, archived };
}

/** The real catalogue search, wrapped in a spy to count tool executions. */
export function spiedSearch(prisma: PrismaClient) {
  const service = createProductsService(createProductsRepository(prisma));
  return vi.fn<ProductsService['search']>((query) => service.search(query));
}

/** The mock provider, recording a copy of every input it receives. */
export function recordingMock(options: MockProviderOptions = {}): { provider: AssistantProvider; inputs: ProviderInput[] } {
  const mock = createMockAssistantProvider(options);
  const inputs: ProviderInput[] = [];
  return {
    inputs,
    provider: {
      mode: mock.mode,
      complete(input, callOptions) {
        inputs.push(structuredClone(input));
        return mock.complete(input, callOptions);
      },
    },
  };
}
