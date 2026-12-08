import { getSessionRuntime } from './sessionRuntime';
import type { SessionController } from './sessionController';
import type { SessionSnapshot } from './sessionTypes';
export { createSessionController } from './sessionController';
export type { SessionController as SessionService } from './sessionController';
export type { SessionSnapshot, LogoutResult } from './sessionTypes';

const unavailable: SessionSnapshot = { status: 'error', generation: 0, user: null, notice: { reason: 'configuration' } };
// Lazy facade keeps import and public rendering free of network calls.
export const sessionService: SessionController = {
  getSnapshot() { try { return getSessionRuntime().session.getSnapshot(); } catch { return unavailable; } },
  subscribe(listener) { try { return getSessionRuntime().session.subscribe(listener); } catch { return () => undefined; } },
  scope: () => getSessionRuntime().session.scope(),
  assertCurrent: (scope) => getSessionRuntime().session.assertCurrent(scope),
  authorize: (scope) => getSessionRuntime().session.authorize(scope),
  renew: (credential) => getSessionRuntime().session.renew(credential),
  rejectUnauthorized: (credential) => getSessionRuntime().session.rejectUnauthorized(credential),
  restore: async () => { await getSessionRuntime().session.restore(); },
  login: async (credentials) => { await getSessionRuntime().session.login(credentials); },
  logout: async () => getSessionRuntime().session.logout(),
  refresh: async () => { await getSessionRuntime().session.refresh(); },
  ensureFresh: async () => { await getSessionRuntime().session.ensureFresh(); },
  registerPrivateCleanup: (cleanup) => getSessionRuntime().session.registerPrivateCleanup(cleanup),
};
