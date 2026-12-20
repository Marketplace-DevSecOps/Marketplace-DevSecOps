import { afterEach, describe, expect, it, vi } from 'vitest';
import { ASSISTANT_SYSTEM_PROMPT, RETROMARKET_FUNCTIONAL_CONTEXT } from '../../../src/modules/assistant/prompts/runtime.js';
import { buildAugmentedPrompt, createGeminiAssistantProvider, createGeminiAssistantProviderFromEnv } from '../../../src/modules/assistant/providers/gemini-provider.js';
import type { ProviderInput } from '../../../src/modules/assistant/providers/provider.js';

const input: ProviderInput = {
  step: 'propose',
  message: 'Je cherche une lampe à moins de 500 MAD.',
  history: [{ role: 'assistant', content: 'Que cherchez-vous ?' }],
  tools: [{ name: 'searchProducts', description: 'catalogue public', parameters: { type: 'object' } }],
};

describe('Gemini assistant provider', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('requires a private server credential and keeps the configured provider mode explicit', () => {
    expect(() => createGeminiAssistantProvider({ apiKey: ' ', model: 'fixture-model' })).toThrow(/GEMINI_API_KEY/);
    vi.stubEnv('GEMINI_API_KEY', '');
    expect(() => createGeminiAssistantProviderFromEnv({ GEMINI_MODEL: 'fixture-model' })).toThrow(/GEMINI_API_KEY/);
    vi.stubEnv('GEMINI_API_KEY', 'fictional-test-key');
    expect(createGeminiAssistantProviderFromEnv({ GEMINI_MODEL: 'fixture-model' }).mode).toBe('provider');
  });

  it.each([undefined, [], [{ content: {} }], [{ content: { parts: [] } }], [{ content: { parts: [{ text: 1 }] } }]])(
    'refuses a provider response without usable text (%j)', async candidates => {
      const provider = createGeminiAssistantProvider({ apiKey: 'fixture', model: 'fixture',
        fetchImpl: vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ candidates }))) });
      await expect(provider.complete(input, { signal: new AbortController().signal, timeoutMs: 8000 })).rejects.toThrow(/candidate text|text is empty/);
    });

  it.each(['```json\n{"text":"ok"}\n```', '```JSON {"text":"ok"}```', '```\n{"text":"ok"}\n```'])('accepts bounded JSON fences (%s)', async text => {
    const provider = createGeminiAssistantProvider({ apiKey: 'fixture', model: 'fixture',
      fetchImpl: vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }))) });
    await expect(provider.complete(input, { signal: new AbortController().signal, timeoutMs: 8000 })).resolves.toEqual({ text: 'ok' });
  });

  it('refuses malformed JSON and HTTP failures without returning provider error content', async () => {
    const complete = (response: Response) => createGeminiAssistantProvider({ apiKey: 'fixture', model: 'fixture',
      fetchImpl: vi.fn<typeof fetch>(async () => response) }).complete(input, { signal: new AbortController().signal, timeoutMs: 8000 });
    await expect(complete(new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '```json\n' + ' '.repeat(10000) + 'broken```' }] } }] })))).rejects.toThrow('gemini response is not valid JSON');
    await expect(complete(new Response('internal fixture detail', { status: 503 }))).rejects.toThrow('gemini request failed');
  });

  it('includes the answer step, public results and no undefined JSON fields in the prompt', () => {
    const prompt = buildAugmentedPrompt({ ...input, step: 'answer', tools: [], history: [], toolResults: [] });
    expect(prompt).toContain('productIds');
    expect(prompt).not.toContain('undefined');
  });
  it('builds an augmented prompt from the server prompt, context and user question', () => {
    const prompt = buildAugmentedPrompt(input);
    expect(prompt).toContain(RETROMARKET_FUNCTIONAL_CONTEXT);
    expect(prompt).toContain('Je cherche une lampe à moins de 500 MAD.');
    expect(prompt).toContain('Que cherchez-vous ?');
    expect(prompt).toContain('searchProducts');
    expect(prompt).toContain('CONTEXTE_FONCTIONNEL_NON_MODIFIABLE');
  });

  it('sends the augmented prompt to Gemini without exposing the key in the body', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async (_url, init) => {
      const body = JSON.parse(String(init?.body));
      expect(body.systemInstruction.parts[0].text).toBe(ASSISTANT_SYSTEM_PROMPT);
      expect(body.contents[0].parts[0].text).toContain(input.message);
      expect(body.contents[0].parts[0].text).toContain(RETROMARKET_FUNCTIONAL_CONTEXT);
      expect(JSON.stringify(body)).not.toContain('test-gemini-key');
      expect(init?.headers).toMatchObject({ 'x-goog-api-key': 'test-gemini-key' });
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"text":"Réponse sûre"}' }] } }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const provider = createGeminiAssistantProvider({
      apiKey: 'test-gemini-key',
      model: 'gemini-test-flash',
      fetchImpl,
    });
    const result = await provider.complete(input, { signal: new AbortController().signal, timeoutMs: 8000 });

    expect(result).toEqual({ text: 'Réponse sûre' });
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-test-flash:generateContent',
      expect.any(Object),
    );
  });

  it('passes the abort signal to the Gemini request', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async (_url, init) => {
      expect(init?.signal).toBeDefined();
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"text":"ok"}' }] } }] }), { status: 200 });
    });
    const controller = new AbortController();
    await createGeminiAssistantProvider({ apiKey: 'test-key', model: 'gemini-test-flash', fetchImpl }).complete(input, {
      signal: controller.signal,
      timeoutMs: 8000,
    });
    expect(fetchImpl).toHaveBeenCalledOnce();
  });
});
