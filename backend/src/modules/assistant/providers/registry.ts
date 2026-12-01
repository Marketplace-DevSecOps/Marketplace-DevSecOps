import { ConfigError, type Config } from '../../../infrastructure/config.js';
import { createMockAssistantProvider } from './mock-provider.js';
import type { AssistantProvider } from './provider.js';

/** Builds the remote provider adapter from the configuration (reads its own env, e.g. an API key). */
export type RemoteProviderFactory = (config: Config) => AssistantProvider;

/**
 * Abdelilah registers his remote adapter here (see docs/backend/assistant-integration.md).
 * While it is null, ASSISTANT_MODE=provider is refused at startup.
 */
const REMOTE_PROVIDER_FACTORY: RemoteProviderFactory | null = null;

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
  if (remoteFactory === null) {
    throw new ConfigError(['ASSISTANT_MODE=provider requires a registered remote provider adapter (none in this build); use mock']);
  }
  const provider = remoteFactory(config);
  if (provider.mode !== 'provider') {
    throw new ConfigError(['ASSISTANT_MODE=provider requires an adapter whose mode is provider']);
  }
  return provider;
}
