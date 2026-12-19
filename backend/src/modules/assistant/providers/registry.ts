import { ConfigError, type Config } from '../../../infrastructure/config.js';
import { createMockAssistantProvider } from './mock-provider.js';
import { createGeminiAssistantProviderFromEnv } from './gemini-provider.js';
import type { AssistantProvider } from './provider.js';

/** The only configuration keys a remote provider adapter receives. */
export type AssistantProviderConfig = Readonly<Pick<Config, 'NODE_ENV' | 'ASSISTANT_MODE' | 'ASSISTANT_TIMEOUT_MS' | 'GEMINI_MODEL'>>;

/**
 * Copies the assistant settings into a new frozen object, so the adapter never
 * sees secrets such as JWT_ACCESS_SECRET or DATABASE_URL (a type-level Pick
 * alone would not strip them at runtime).
 */
export function assistantProviderConfig(config: Config): AssistantProviderConfig {
  return Object.freeze({
    NODE_ENV: config.NODE_ENV,
    ASSISTANT_MODE: config.ASSISTANT_MODE,
    ASSISTANT_TIMEOUT_MS: config.ASSISTANT_TIMEOUT_MS,
    GEMINI_MODEL: config.GEMINI_MODEL,
  });
}

/** Builds the remote provider adapter from the assistant settings (reads its own API key from process.env). */
export type RemoteProviderFactory = (config: AssistantProviderConfig) => AssistantProvider;

/** Native Gemini adapter; it reads GEMINI_API_KEY only inside its factory. */
const REMOTE_PROVIDER_FACTORY: RemoteProviderFactory = (config) =>
  createGeminiAssistantProviderFromEnv({ GEMINI_MODEL: config.GEMINI_MODEL });

/**
 * Picks the provider for ASSISTANT_MODE. An injected provider (tests) wins,
 * but its mode must match the configuration so the `mode` returned to clients
 * stays honest.
 */
export function resolveAssistantProvider(
  config: Config,
  injected?: AssistantProvider,
  remoteFactory: RemoteProviderFactory | null = REMOTE_PROVIDER_FACTORY,
): AssistantProvider {
  if (injected !== undefined) {
    if (injected.mode !== config.ASSISTANT_MODE) {
      throw new ConfigError(['ASSISTANT_MODE does not match the mode of the injected assistant provider']);
    }
    return injected;
  }
  if (config.ASSISTANT_MODE === 'mock') return createMockAssistantProvider();
  if (remoteFactory === null) throw new ConfigError(['ASSISTANT_MODE=provider requires a registered remote provider adapter']);
  const provider = remoteFactory(assistantProviderConfig(config));
  if (provider.mode !== 'provider') {
    throw new ConfigError(['ASSISTANT_MODE=provider requires an adapter whose mode is provider']);
  }
  return provider;
}
