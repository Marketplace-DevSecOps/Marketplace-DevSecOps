import { readApiConfig } from './config';
import { createMockAdapter } from './mock/adapter';
import { createServices } from './serviceFactory';
import { createSecureRefreshStore } from './secureStorage';
import { createSessionController } from './sessionController';
import { createSessionTransport } from './sessionTransport';

function createRuntime() {
  const config = readApiConfig();
  const adapter = config.mode === 'mock' ? createMockAdapter() : undefined;
  // Bare auth transport: no 401 interceptor or implicit refresh recursion.
  const auth = createSessionTransport({
    auth: createServices(config, { adapter }).auth, source: config.mode,
    readUser: (accessToken) => createServices(config, { adapter, accessToken: () => accessToken }).users.getMe(),
  });
  const session = createSessionController({ auth, store: createSecureRefreshStore(config), source: config.mode });
  const services = createServices(config, { adapter, session });
  return { session, services };
}
let runtime: ReturnType<typeof createRuntime> | undefined;
export function getSessionRuntime() { return runtime ??= createRuntime(); }
