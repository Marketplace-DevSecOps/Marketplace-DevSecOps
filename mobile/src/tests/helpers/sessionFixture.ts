import type { CurrentUserDto, MobileSessionDto } from '../../schemas/api';
import { createSessionController } from '../../services/sessionController';
import type { RefreshTokenStore } from '../../services/sessionTypes';

export const CLOCK = Date.UTC(2026, 10, 29, 12);
export const USER_A: CurrentUserDto = {
  id: '11111111-1111-4111-8111-111111111111', email: 'a@example.invalid', displayName: 'Compte fictif A',
};
export const USER_B: CurrentUserDto = {
  id: '22222222-2222-4222-8222-222222222222', email: 'b@example.invalid', displayName: 'Compte fictif B',
};
export const LOGIN_A = { email: USER_A.email, password: 'Fictitious-password-A' };
export const LOGIN_B = { email: USER_B.email, password: 'Fictitious-password-B' };
export function dto(user = USER_A, revision = 1): MobileSessionDto {
  return {
    user: { ...user }, tokenType: 'Bearer', accessToken: 'test-access-' + user.id + '-' + revision,
    refreshToken: 'test-refresh-' + user.id + '-' + revision,
    accessTokenExpiresAt: new Date(CLOCK + 600_000).toISOString(),
    refreshTokenExpiresAt: new Date(CLOCK + 7 * 86400_000).toISOString(),
  };
}
export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
export async function until(predicate: () => boolean) {
  for (let i = 0; i < 100; i++) {
    if (predicate()) return;
    await Promise.resolve();
  }
  throw new Error('Expected asynchronous operation did not start');
}
export function fixture() {
  let stored: string | null = null;
  let clock = CLOCK;
  const store = {
    read: jest.fn(async () => stored),
    write: jest.fn(async (value: string) => { stored = value; }),
    clear: jest.fn(async () => { stored = null; }),
  } satisfies RefreshTokenStore;
  const auth = {
    login: jest.fn(async (credentials: typeof LOGIN_A) => dto(credentials.email === USER_B.email ? USER_B : USER_A)),
    refresh: jest.fn(async (_body: { refreshToken: string }) => dto(USER_A, 2)),
    logout: jest.fn(async (_body: { refreshToken: string }) => undefined),
  };
  const service = createSessionController({ auth, store, source: 'mock', now: () => clock });
  return { service, store, auth, stored: () => stored,
    seed: (value: string | null) => { stored = value; },
    advance: (ms: number) => { clock += ms; } };
}
