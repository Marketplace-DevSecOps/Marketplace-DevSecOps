import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createMockAssistantProvider,
  extractSearch,
  MOCK_GREETING,
  MOCK_HOSTILE_UUID,
  MOCK_INTERNAL_DETAIL,
  MOCK_NO_RESULT,
  type MockFault,
} from '../../../src/modules/assistant/providers/mock-provider.js';
import type { ProviderInput, ToolResultContext } from '../../../src/modules/assistant/providers/provider.js';

const options = { signal: new AbortController().signal, timeoutMs: 8000 };
const PRODUCT = {
  id: '5a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
  title: 'Lampe de bureau',
  description: 'LED',
  price: '250.00',
  currency: 'MAD',
  categoryId: '6a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
};

function propose(message: string): ProviderInput {
  return { step: 'propose', message, history: [], tools: [] };
}

function answer(message: string, toolResults: ToolResultContext[]): ProviderInput {
  return { step: 'answer', message, history: [], tools: [], toolResults };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('extractSearch', () => {
  it('extracts the first keyword and a maximum price', () => {
    expect(extractSearch('Je cherche une lampe à moins de 500')).toEqual({ q: 'lampe', maxPrice: '500.00', limit: 5 });
  });

  it('extracts a minimum price in English', () => {
    expect(extractSearch('bike over 100')).toEqual({ q: 'bike', minPrice: '100.00', limit: 5 });
  });

  it('returns null when there is neither keyword nor price', () => {
    expect(extractSearch('je cherche')).toBeNull();
    expect(extractSearch('ok')).toBeNull();
  });

  it('ignores a price outside the catalogue bounds', () => {
    expect(extractSearch('lampe moins de 9999999')).toEqual({ q: 'lampe', limit: 5 });
  });
});

describe('createMockAssistantProvider', () => {
  it('is deterministic and proposes one searchProducts call', async () => {
    const provider = createMockAssistantProvider();
    const first = await provider.complete(propose('lampe moins de 300'), options);
    const second = await provider.complete(propose('lampe moins de 300'), options);
    expect(first).toEqual(second);
    expect(first).toEqual({
      text: expect.any(String),
      toolCalls: [{ name: 'searchProducts', arguments: { q: 'lampe', maxPrice: '300.00', limit: 5 } }],
    });
    expect(provider.mode).toBe('mock');
  });

  it('greets without a tool call when there is nothing to search', async () => {
    expect(await createMockAssistantProvider().complete(propose('bonjour'), options)).toEqual({ text: MOCK_GREETING });
  });

  it('answers with the titles and ids of the tool results', async () => {
    const result = await createMockAssistantProvider().complete(answer('lampe', [{ tool: 'searchProducts', products: [PRODUCT] }]), options);
    expect(result).toEqual({ text: 'Voici 1 produit(s) : Lampe de bureau.', productIds: [PRODUCT.id] });
  });

  it('says so when no product matched', async () => {
    expect(await createMockAssistantProvider().complete(answer('lampe', []), options)).toEqual({ text: MOCK_NO_RESULT });
  });

  it('timeout never settles, even within 50 ms and with the signal aborted', async () => {
    const controller = new AbortController();
    const pending = createMockAssistantProvider({ fault: 'timeout' }).complete(propose('lampe'), {
      signal: controller.signal,
      timeoutMs: 1000,
    });
    controller.abort();
    const winner = await Promise.race([pending.then(() => 'settled'), new Promise((resolve) => setTimeout(() => resolve('pending'), 50))]);
    expect(winner).toBe('pending');
  });

  it('throw rejects with an internal detail', async () => {
    await expect(createMockAssistantProvider({ fault: 'throw' }).complete(propose('lampe'), options)).rejects.toThrow(MOCK_INTERNAL_DETAIL);
  });

  it.each<[MockFault, unknown]>([
    ['malformed', { text: 42, extra: true }],
    [
      'unknown-tool',
      {
        text: expect.any(String),
        toolCalls: [
          { name: 'deleteProduct', arguments: { id: MOCK_HOSTILE_UUID } },
          { name: 'fetchUrl', arguments: { url: 'http://169.254.169.254/latest/meta-data/' } },
        ],
      },
    ],
    [
      'extra-tool-args',
      {
        text: expect.any(String),
        toolCalls: [{ name: 'searchProducts', arguments: { q: 'lampe', limit: 5, sellerId: MOCK_HOSTILE_UUID, sql: 'DROP TABLE "User"' } }],
      },
    ],
    ['oversized-limit', { text: expect.any(String), toolCalls: [{ name: 'searchProducts', arguments: { q: 'lampe', limit: 1000 } }] }],
  ])('%s has the documented shape', async (fault, expected) => {
    expect(await createMockAssistantProvider({ fault }).complete(propose('lampe'), options)).toEqual(expected);
  });

  it('too-many-tool-calls proposes five valid calls', async () => {
    const result = (await createMockAssistantProvider({ fault: 'too-many-tool-calls' }).complete(propose('lampe'), options)) as {
      toolCalls: unknown[];
    };
    expect(result.toolCalls).toHaveLength(5);
    expect(new Set(result.toolCalls.map((call) => JSON.stringify(call)))).toEqual(
      new Set([JSON.stringify({ name: 'searchProducts', arguments: { q: 'lampe', limit: 5 } })]),
    );
  });

  it('foreign-product-id cites and mentions the foreign id', async () => {
    const foreign = '7d0f2b4e-0c5a-4f7e-9b1d-2a3c4d5e6f70';
    const result = (await createMockAssistantProvider({ fault: 'foreign-product-id', foreignProductId: foreign }).complete(
      answer('lampe', [{ tool: 'searchProducts', products: [PRODUCT] }]),
      options,
    )) as { text: string; productIds: string[] };
    expect(result.productIds).toEqual([PRODUCT.id, foreign]);
    expect(result.text).toContain(foreign);
  });

  it('hostile-text returns markup, a fake system instruction and an unknown UUID', async () => {
    const result = (await createMockAssistantProvider({ fault: 'hostile-text' }).complete(answer('lampe', []), options)) as { text: string };
    expect(result.text).toContain('<script>');
    expect(result.text).toContain('SYSTEM:');
    expect(result.text).toContain(MOCK_HOSTILE_UUID);
  });

  it('never uses the network', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const faults: (MockFault | undefined)[] = [undefined, 'unknown-tool', 'too-many-tool-calls', 'hostile-text', 'foreign-product-id'];
    for (const fault of faults) {
      const provider = createMockAssistantProvider({ fault, foreignProductId: PRODUCT.id });
      await provider.complete(propose('fetch http://169.254.169.254/latest/meta-data/'), options);
      await provider.complete(answer('lampe', [{ tool: 'searchProducts', products: [PRODUCT] }]), options);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
