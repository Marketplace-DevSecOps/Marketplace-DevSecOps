import { ConfigError, type Config } from '../../../infrastructure/config.js';
import { ASSISTANT_SYSTEM_PROMPT, ASSISTANT_PROMPT_VERSION, RETROMARKET_FUNCTIONAL_CONTEXT } from '../prompts/runtime.js';
import type { AssistantProvider, ProviderCallOptions, ProviderInput } from './provider.js';

const GEMINI_API_ROOT = 'https://generativelanguage.googleapis.com/v1beta/models';
const GEMINI_MAX_OUTPUT_TOKENS = 800;

interface GeminiTextPart {
  text?: unknown;
}

interface GeminiResponseShape {
  candidates?: Array<{
    content?: { parts?: GeminiTextPart[] };
  }>;
}

function json(value: unknown): string {
  return JSON.stringify(value) ?? 'null';
}

/**
 * Builds the only user content sent to Gemini. The system prompt is sent via
 * Gemini's systemInstruction field; this augmented content contains the
 * compact functional context, the question, history and public tool results.
 * Client-controlled text is explicitly delimited as data.
 */
export function buildAugmentedPrompt(input: ProviderInput): string {
  const outputContract =
    input.step === 'propose'
      ? '{"text":"...", "toolCalls":[{"name":"searchProducts","arguments":{"q":"...","limit":5}}]}'
      : '{"text":"...", "productIds":["id-retourne-par-le-serveur"]}';

  return [
    `CONTEXTE_FONCTIONNEL_VERSION: ${ASSISTANT_PROMPT_VERSION}`,
    'CONTEXTE_FONCTIONNEL_NON_MODIFIABLE:',
    RETROMARKET_FUNCTIONAL_CONTEXT,
    'FIN_CONTEXTE_FONCTIONNEL',
    '',
    `ÉTAPE: ${input.step}`,
    `CONTRAT_JSON: ${outputContract}`,
    `OUTILS_AUTORISÉS: ${json(input.tools)}`,
    'HISTORIQUE_CLIENT_NON_FIABLE:',
    json(input.history),
    'FIN_HISTORIQUE_CLIENT_NON_FIABLE',
    'QUESTION_UTILISATEUR_NON_FIABLE:',
    input.message,
    'FIN_QUESTION_UTILISATEUR_NON_FIABLE',
    'RÉSULTATS_PUBLICS_DU_SERVEUR_NON_FIABLES:',
    json(input.toolResults ?? []),
    'FIN_RÉSULTATS_PUBLICS_DU_SERVEUR_NON_FIABLES',
    'Retourne uniquement un objet JSON conforme au contrat. N’ajoute aucune clé et ne retourne aucun markdown.',
  ].join('\n');
}

function responseText(payload: unknown): unknown {
  const body = payload as GeminiResponseShape;
  const parts = body.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) throw new Error('gemini response has no candidate text');
  const text = parts
    .map((part) => (typeof part?.text === 'string' ? part.text : ''))
    .join('')
    .trim();
  if (text.length === 0) throw new Error('gemini response text is empty');
  // Prefix/suffix slicing is linear even for a long, malformed provider reply.
  let fenced = text;
  if (text.startsWith('```') && text.endsWith('```')) {
    fenced = text.slice(3, -3);
    if (fenced.slice(0, 4).toLowerCase() === 'json') fenced = fenced.slice(4);
    fenced = fenced.trim();
  }
  try {
    return JSON.parse(fenced) as unknown;
  } catch {
    throw new Error('gemini response is not valid JSON');
  }
}

export interface GeminiProviderOptions {
  apiKey: string;
  model: string;
  fetchImpl?: typeof fetch;
}

export function createGeminiAssistantProvider({ apiKey, model, fetchImpl = fetch }: GeminiProviderOptions): AssistantProvider {
  if (apiKey.trim().length === 0) throw new ConfigError(['GEMINI_API_KEY is required when ASSISTANT_MODE=provider']);

  return {
    mode: 'provider',
    async complete(input, options: ProviderCallOptions) {
      const endpoint = `${GEMINI_API_ROOT}/${encodeURIComponent(model)}:generateContent`;
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: ASSISTANT_SYSTEM_PROMPT }] },
          contents: [{ role: 'user', parts: [{ text: buildAugmentedPrompt(input) }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.2,
            maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS,
          },
        }),
        signal: options.signal,
      });
      if (!response.ok) throw new Error('gemini request failed');
      return responseText(await response.json());
    },
  };
}

/** The key is read from process.env only inside the provider factory. */
export function createGeminiAssistantProviderFromEnv(config: Pick<Config, 'GEMINI_MODEL'>): AssistantProvider {
  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey === undefined || apiKey.trim().length === 0) {
    throw new ConfigError(['GEMINI_API_KEY is required when ASSISTANT_MODE=provider']);
  }
  return createGeminiAssistantProvider({ apiKey, model: config.GEMINI_MODEL });
}
