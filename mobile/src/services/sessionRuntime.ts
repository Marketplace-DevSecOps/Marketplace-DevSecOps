import { readApiConfig } from './config';
import { createMockAdapter } from './mock/adapter';
import { createServices } from './serviceFactory';
import { createSecureRefreshStore } from './secureStorage';
import { createSessionController } from './sessionController';

function createRuntime() {
  const config = readApiConfig();
  const adapter = config.mode === 'mock' ? createMockAdapter() : undefined;
  // Bare auth transport: no 401 interceptor or implicit refresh recursion.
  const auth = createServices(config, { adapter }).auth;
  const session = createSessionController({ auth, store: createSecureRefreshStore(config), source: config.mode });
  const services = createServices(config, { adapter, session });
  return { session, services };
}
let runtime: ReturnType<typeof createRuntime> | undefined;
export function getSessionRuntime() { return runtime ??= createRuntime(); }
