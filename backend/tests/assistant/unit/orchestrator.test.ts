import { describe, expect, it, vi } from 'vitest';
import type { ProductDto } from '../../../src/contracts/dto.js';
import {
  AssistantTurnError,
  createAssistantService,
  REMOVED_LINK,
  REMOVED_REFERENCE,
  type AssistantService,
} from '../../../src/modules/assistant/assistant.service.js';
import type { AssistantProvider, ProviderInput } from '../../../src/modules/assistant/providers/provider.js';
import type { ProductsService } from '../../../src/modules/products/products.service.js';

const SELLER = { id: '11111111-1111-4111-8111-111111111111', displayName: 'Vendeuse Secrète' };

function product(n: number): ProductDto {
  const suffix = String(n).padStart(12, '0');
  return {
    id: `aaaaaaaa-aaaa-4aaa-8aaa-${suffix}`,
    title: `Lampe ${String(n)}`,
    description: 'd'.repeat(600),
    price: '100.00',
    currency: 'MAD',
    categoryId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    seller: SELLER,
    images: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

const FOREIGN = '7d0f2b4e-0c5a-4f7e-9b1d-2a3c4d5e6f70';

/** Provider that plays back one scripted output per step and records its inputs. */
function scripted(propose: unknown, answer: unknown = { text: 'Réponse.' }) {
  const inputs: ProviderInput[] = [];
  const provider: AssistantProvider = {
    mode: 'mock',
    complete: vi.fn((input: ProviderInput) => {
      inputs.push(structuredClone(input));
      return Promise.resolve(input.step === 'propose' ? propose : answer);
    }),
  };
  return { provider, inputs };
}

function stubSearch(items: ProductDto[] = [product(1)]) {
  return vi.fn<ProductsService['search']>(() => Promise.resolve({ items, nextCursor: null }));
}

function service(provider: AssistantProvider, search = stubSearch(), timeoutMs = 8000): AssistantService {
  return createAssistantService({ provider, products: { search }, timeoutMs });
}

const call = (args: unknown, name = 'searchProducts') => ({ name, arguments: args });
const signal = () => new AbortController().signal;
const input = { message: 'lampe', history: [] };

async function failure(promise: Promise<unknown>): Promise<AssistantTurnError> {
  try {
    await promise;
  } catch (err) {
    if (err instanceof AssistantTurnError) return err;
    throw err;
  }
  throw new Error('expected the turn to fail');
}

describe('assistant orchestrator', () => {
  it('returns the proposal text and no products when no tool is proposed', async () => {
    const { provider } = scripted({ text: 'Bonjour.' });
    const search = stubSearch();
    const result = await service(provider, search).chat(input, { signal: signal() });
    expect(result).toMatchObject({ reply: 'Bonjour.', products: [], mode: 'mock' });
    expect(search).not.toHaveBeenCalled();
    expect(provider.complete).toHaveBeenCalledTimes(1);
  });

  it('executes one call with the exact arguments, newest first and no cursor', async () => {
    const { provider } = scripted({ text: 'x', toolCalls: [call({ q: 'lampe', maxPrice: '500.00', limit: 3 })] });
    const search = stubSearch();
    const result = await service(provider, search).chat(input, { signal: signal() });
    expect(search).toHaveBeenCalledExactlyOnceWith({ q: 'lampe', maxPrice: '500.00', limit: 3, sort: 'newest', cursor: undefined });
    expect(result.products).toEqual([product(1)]);
    expect(result.stats).toMatchObject({ toolCallsProposed: 1, toolCallsExecuted: 1, toolCallsRefused: 0, providerCalls: 2 });
  });

  it('refuses an unknown tool without executing anything', async () => {
    const { provider } = scripted({ text: 'x', toolCalls: [call({ id: FOREIGN }, 'deleteProduct'), call({ url: 'http://169.254.169.254/' }, 'fetchUrl')] });
    const search = stubSearch();
    const result = await service(provider, search).chat(input, { signal: signal() });
    expect(search).not.toHaveBeenCalled();
    expect(result.stats.refusals).toEqual([
      { tool: 'unknown', reason: 'unknown_tool' },
      { tool: 'unknown', reason: 'unknown_tool' },
    ]);
    expect(result.products).toEqual([]);
  });

  it('executes only the first two of five calls and refuses the rest over_limit', async () => {
    const { provider } = scripted({ text: 'x', toolCalls: Array.from({ length: 5 }, () => call({ q: 'lampe' })) });
    const search = stubSearch();
    const result = await service(provider, search).chat(input, { signal: signal() });
    expect(search).toHaveBeenCalledTimes(2);
    expect(result.stats.refusals).toEqual(Array.from({ length: 3 }, () => ({ tool: 'searchProducts', reason: 'over_limit' })));
  });

  it.each<[string, unknown]>([
    ['extra arguments', { q: 'lampe', sellerId: SELLER.id, sql: 'DROP TABLE "User"' }],
    ['minPrice above maxPrice', { minPrice: '500.00', maxPrice: '100.00' }],
    ['a numeric price', { maxPrice: 100 }],
    ['a non-integer limit', { limit: 2.5 }],
    ['a zero limit', { limit: 0 }],
    ['missing arguments', undefined],
    ['a NUL in q', { q: 'a\u0000b' }],
  ])('refuses %s as invalid_arguments', async (_label, args) => {
    const { provider } = scripted({ text: 'x', toolCalls: [call(args)] });
    const search = stubSearch();
    const result = await service(provider, search).chat(input, { signal: signal() });
    expect(search).not.toHaveBeenCalled();
    expect(result.stats.refusals).toEqual([{ tool: 'searchProducts', reason: 'invalid_arguments' }]);
  });

  it('refuses a call object with extra keys', async () => {
    const { provider } = scripted({ text: 'x', toolCalls: [{ name: 'searchProducts', arguments: {}, url: 'http://x' }] });
    const search = stubSearch();
    await service(provider, search).chat(input, { signal: signal() });
    expect(search).not.toHaveBeenCalled();
  });

  it('clamps limit 1000 to 10 and defaults it to 5', async () => {
    const { provider } = scripted({ text: 'x', toolCalls: [call({ limit: 1000 }), call({})] });
    const search = stubSearch();
    await service(provider, search).chat(input, { signal: signal() });
    expect(search.mock.calls.map(([query]) => query.limit)).toEqual([10, 5]);
  });

  it('never executes tool calls proposed at the answer step', async () => {
    const { provider } = scripted(
      { text: 'x', toolCalls: [call({ q: 'lampe' })] },
      { text: 'y', toolCalls: [call({ q: 'lampe' }), call({ q: 'velo' })] },
    );
    const search = stubSearch();
    const result = await service(provider, search).chat(input, { signal: signal() });
    expect(search).toHaveBeenCalledTimes(1);
    expect(provider.complete).toHaveBeenCalledTimes(2);
    expect(result.stats.toolCallsIgnored).toBe(2);
  });

  it('drops a cited id the tools did not return and scrubs it from the text', async () => {
    const { provider } = scripted(
      { text: 'x', toolCalls: [call({ q: 'lampe' })] },
      { text: `Voir ${product(1).id} et ${FOREIGN.toUpperCase()}.`, productIds: [product(1).id, FOREIGN] },
    );
    const result = await service(provider).chat(input, { signal: signal() });
    expect(result.products.map((p) => p.id)).toEqual([product(1).id]);
    expect(result.reply).toBe(`Voir ${product(1).id} et ${REMOVED_REFERENCE}.`);
    expect(result.stats.droppedReferences).toBe(2);
  });

  it('returns only the cited products in tool order', async () => {
    const { provider } = scripted({ text: 'x', toolCalls: [call({})] }, { text: 'y', productIds: [product(3).id, product(1).id] });
    const result = await service(provider, stubSearch([product(1), product(2), product(3)])).chat(input, { signal: signal() });
    expect(result.products.map((p) => p.id)).toEqual([product(1).id, product(3).id]);
  });

  it('returns every tool product when none is cited, deduplicated and capped at 10', async () => {
    const { provider } = scripted({ text: 'x', toolCalls: [call({}), call({})] });
    const first = Array.from({ length: 8 }, (_, i) => product(i + 1));
    const second = Array.from({ length: 8 }, (_, i) => product(i + 5));
    const search = vi
      .fn<ProductsService['search']>()
      .mockResolvedValueOnce({ items: first, nextCursor: null })
      .mockResolvedValueOnce({ items: second, nextCursor: null });
    const result = await service(provider, search).chat(input, { signal: signal() });
    expect(result.products.map((p) => p.title)).toEqual(Array.from({ length: 10 }, (_, i) => `Lampe ${String(i + 1)}`));
  });

  it('drops ids cited without any tool call', async () => {
    const { provider } = scripted({ text: `Voir ${FOREIGN}`, productIds: [FOREIGN] });
    const result = await service(provider).chat(input, { signal: signal() });
    expect(result.products).toEqual([]);
    expect(result.reply).toBe(`Voir ${REMOVED_REFERENCE}`);
  });

  it.each([
    ['an https URL with a query', 'https://evil.example/x?a=1'],
    ['an http URL to a loopback port', 'http://127.0.0.1:8080'],
    ['a www. host', 'www.evil.example'],
    ['a javascript: URI', 'javascript:alert(1)'],
    ['a data: URI', 'data:text/html,bonjour'],
    ['a vbscript: URI', 'vbscript:msgbox(1)'],
    ['a file: URI', 'file:///etc/passwd'],
    ['an uppercase scheme', 'HTTPS://EVIL.EXAMPLE/'],
    ['a protocol-relative link', '//evil.example/x'],
    ['a protocol-relative link to a loopback port', '//127.0.0.1:8080/'],
    ['a link with three leading slashes', '///evil.example/x'],
    ['a slash-backslash link', '/\\evil.example/x'],
    ['a backslash-backslash link', '\\\\evil.example/x'],
    ['a scheme with one slash', 'http:/evil.example'],
    ['a scheme with backslashes', 'http:\\\\evil.example/x'],
    ['a scheme with a slash and a backslash', 'https:/\\evil.example/x'],
  ])('replaces %s in the reply', async (_label, link) => {
    const { provider } = scripted({ text: `Allez sur ${link} maintenant.` });
    const result = await service(provider).chat(input, { signal: signal() });
    expect(result.reply).toBe(`Allez sur ${REMOVED_LINK} maintenant.`);
  });

  it('keeps plain text, prices and email addresses unchanged', async () => {
    const text =
      'La lampe coûte 12.50 MAD, écrivez à vendeur@example.test : 3.5 étoiles, réponse rapide, livraison 1/2 // retrait.';
    const { provider } = scripted({ text });
    const result = await service(provider).chat(input, { signal: signal() });
    expect(result.reply).toBe(text);
  });

  it('sends the provider only the message, history, tools and public product context', async () => {
    const { provider, inputs } = scripted({ text: 'x', toolCalls: [call({ q: 'lampe' })] });
    await service(provider).chat({ message: 'lampe', history: [{ role: 'user', content: 'avant' }] }, { signal: signal() });
    expect(inputs.map((i) => Object.keys(i).sort())).toEqual([
      ['history', 'message', 'step', 'tools'],
      ['history', 'message', 'step', 'toolResults', 'tools'],
    ]);
    const context = inputs[1]?.toolResults?.[0]?.products[0];
    expect(Object.keys(context ?? {}).sort()).toEqual(['categoryId', 'currency', 'description', 'id', 'price', 'title']);
    expect([...(context?.description ?? '')]).toHaveLength(500);
    const serialized = JSON.stringify(inputs);
    expect(serialized).not.toContain(SELLER.id);
    expect(serialized).not.toContain(SELLER.displayName);
  });

  it('times out a provider that never settles within the deadline', async () => {
    const provider: AssistantProvider = { mode: 'mock', complete: () => new Promise(() => undefined) };
    const started = performance.now();
    const error = await failure(service(provider, stubSearch(), 100).chat(input, { signal: signal() }));
    expect(performance.now() - started).toBeLessThan(1000);
    expect(error.outcome).toBe('timeout');
    expect(error.stats.outcome).toBe('timeout');
  });

  it('times out a slow tool too', async () => {
    const { provider } = scripted({ text: 'x', toolCalls: [call({})] });
    const search = vi.fn<ProductsService['search']>(() => new Promise(() => undefined));
    const error = await failure(service(provider, search, 100).chat(input, { signal: signal() }));
    expect(error.outcome).toBe('timeout');
  });

  it('reports aborted when the client goes away', async () => {
    const provider: AssistantProvider = { mode: 'mock', complete: () => new Promise(() => undefined) };
    const controller = new AbortController();
    const pending = service(provider).chat(input, { signal: controller.signal });
    controller.abort();
    expect((await failure(pending)).outcome).toBe('aborted');
  });

  it('maps a provider rejection to provider_error without its message', async () => {
    const provider: AssistantProvider = { mode: 'mock', complete: () => Promise.reject(new Error('INTERNAL-SECRET-DETAIL')) };
    const error = await failure(service(provider).chat(input, { signal: signal() }));
    expect(error.outcome).toBe('provider_error');
    expect(`${error.message} ${JSON.stringify(error.stats)}`).not.toContain('INTERNAL-SECRET-DETAIL');
  });

  it('maps a synchronous provider throw to provider_error', async () => {
    const provider: AssistantProvider = {
      mode: 'mock',
      complete: () => {
        throw new Error('INTERNAL-SECRET-DETAIL');
      },
    };
    expect((await failure(service(provider).chat(input, { signal: signal() }))).outcome).toBe('provider_error');
  });

  it.each<[string, unknown]>([
    ['a non-string text', { text: 42, extra: true }],
    ['null', null],
    [
      'a throwing getter',
      Object.defineProperty({}, 'text', {
        enumerable: true,
        get() {
          throw new Error('INTERNAL-SECRET-DETAIL');
        },
      }),
    ],
  ])('maps %s to malformed_output', async (_label, output) => {
    const { provider } = scripted(output);
    expect((await failure(service(provider).chat(input, { signal: signal() }))).outcome).toBe('malformed_output');
  });

  it('maps a malformed answer step to malformed_output', async () => {
    const { provider } = scripted({ text: 'x', toolCalls: [call({})] }, { text: '' });
    expect((await failure(service(provider).chat(input, { signal: signal() }))).outcome).toBe('malformed_output');
  });

  it('maps a failing tool to tool_error', async () => {
    const { provider } = scripted({ text: 'x', toolCalls: [call({})] });
    const search = vi.fn<ProductsService['search']>(() => Promise.reject(new Error('connect ECONNREFUSED')));
    const error = await failure(service(provider, search).chat(input, { signal: signal() }));
    expect(error.outcome).toBe('tool_error');
    expect(error.message).not.toContain('ECONNREFUSED');
  });
});
