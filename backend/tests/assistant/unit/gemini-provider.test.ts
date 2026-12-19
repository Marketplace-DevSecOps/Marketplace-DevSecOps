import { describe, expect, it, vi } from 'vitest';
import { ASSISTANT_SYSTEM_PROMPT, RETROMARKET_FUNCTIONAL_CONTEXT } from '../../../src/modules/assistant/prompts/runtime.js';
import { buildAugmentedPrompt, createGeminiAssistantProvider } from '../../../src/modules/assistant/providers/gemini-provider.js';
import type { ProviderInput } from '../../../src/modules/assistant/providers/provider.js';

const input: ProviderInput = {
  step: 'propose',
  message: 'Je cherche une lampe à moins de 500 MAD.',
  history: [{ role: 'assistant', content: 'Que cherchez-vous ?' }],
  tools: [{ name: 'searchProducts', description: 'catalogue public', parameters: { type: 'object' } }],
};

describe('Gemini assistant provider', () => {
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
