import { createServices } from '../services/serviceFactory';
import { createSessionController } from '../services/sessionController';
import { createSessionTransport } from '../services/sessionTransport';
import { createMockAdapter } from '../services/mock/adapter';
import { MOCK_PASSWORD, MOCK_USER } from '../services/mock/fixtures';
import { CLOCK, fixture } from './helpers/sessionFixture';

it('shares one mock registry between bare auth and private services through rotation and simulated logout', async () => {
  const config = { mode: 'mock' as const, baseURL: 'https://mock.example.invalid/api/v1', timeoutMs: 15000 };
  const adapter = createMockAdapter();
  const f = fixture();
  const auth = createSessionTransport({
    auth: createServices(config, { adapter }).auth, source: 'mock', now: () => CLOCK,
    readUser: (accessToken) => createServices(config, { adapter, accessToken: () => accessToken }).users.getMe(),
  });
  const session = createSessionController({ auth, store: f.store, source: 'mock', now: () => CLOCK });
  const api = createServices(config, { adapter, session });
  await session.restore();
  await session.login({ email: MOCK_USER.email, password: MOCK_PASSWORD });
  const first = f.stored();
  await expect(api.users.getMe()).resolves.toEqual(MOCK_USER);
  await Promise.all([session.refresh(), session.refresh()]);
  expect(f.stored()).not.toBe(first);
  await expect(api.users.getMe()).resolves.toEqual(MOCK_USER);
  await expect(session.logout()).resolves.toMatchObject({ revocation: 'simulated', storageCleared: true });
  expect(f.stored()).toBeNull();
  await expect(api.users.getMe()).rejects.toMatchObject({ kind: 'unauthorized' });
});
