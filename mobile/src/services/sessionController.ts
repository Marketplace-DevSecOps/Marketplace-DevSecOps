import { mobileSessionSchema, type CurrentUserDto, type MobileSessionDto } from '../schemas/api';
import { ApiError, type ServiceMode } from './errors';
import { SecureStorageError } from './secureStorage';
import type { NormalizedSessionAuth } from './sessionTransport';
import type {
  LogoutResult, RefreshTokenStore, RequestCredential, Revocation, SessionAccess,
  SessionNotice, SessionScope, SessionSnapshot,
} from './sessionTypes';

type Auth = NormalizedSessionAuth;
type Login = Parameters<Auth['login']>[0];
type Active = { dto: MobileSessionDto; revision: number };
export interface SessionController extends SessionAccess {
  getSnapshot(): SessionSnapshot;
  subscribe(listener: () => void): () => void;
  restore(): Promise<void>;
  login(credentials: Login): Promise<void>;
  refresh(): Promise<void>;
  logout(): Promise<LogoutResult>;
  registerPrivateCleanup(cleanup: () => void): () => void;
  ensureFresh(): Promise<void>;
}

export function createSessionController({ auth, store, source = 'real', now = Date.now, storageTimeoutMs = 10000 }: {
  auth: Auth; store: RefreshTokenStore; source?: ServiceMode; now?: () => number; storageTimeoutMs?: number;
}): SessionController {
  let generation = 0;
  let revision = 0;
  let active: Active | null = null;
  let scopeController = new AbortController();
  let snapshot: SessionSnapshot = { status: 'restoring', generation, user: null };
  const listeners = new Set<() => void>();
  const cleanups = new Set<() => void>();
  let storageTail: Promise<unknown> = Promise.resolve();
  let restoreFlight: { generation: number; promise: Promise<void> } | null = null;
  let refreshFlight: { generation: number; promise: Promise<void> } | null = null;
  let dirtyStorage = false;

  const changed = () => new ApiError('cancelled', { code: 'SESSION_CHANGED', source });
  const unauthorized = () => new ApiError('unauthorized', { code: 'UNAUTHORIZED', source });
  function emit(status: SessionSnapshot['status'], user: CurrentUserDto | null = null, notice?: SessionNotice) {
    snapshot = { status, generation, user: user ? { ...user } : null, ...(notice ? { notice } : {}) };
    for (const listener of listeners) {
      try { listener(); } catch { /* One observer must not interrupt security cleanup. */ }
    }
  }
  function serial<T>(operation: () => Promise<T>): Promise<T> {
    const result = storageTail.then(operation);
    storageTail = result.catch(() => undefined);
    // Keep the native queue tied to the REAL completion, even after the caller times out.
    // A late write must finish before a logout delete or the next account's write.
    const startedAt = Date.now();
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new SecureStorageError()), storageTimeoutMs);
      result.then(value => { clearTimeout(timer);
        if (Date.now() - startedAt >= storageTimeoutMs) reject(new SecureStorageError()); else resolve(value);
      }, error => { clearTimeout(timer); reject(error); });
    });
  }
  function assertCurrent(scope: Pick<SessionScope, 'generation'>) {
    if (scope.generation !== generation) throw changed();
  }
  function invalidate(status: SessionSnapshot['status'], notice?: SessionNotice): boolean {
    generation++;
    active = null;
    scopeController.abort();
    scopeController = new AbortController();
    // Publish the empty session synchronously, before waiting for native I/O or HTTP.
    emit(status, null, notice);
    let complete = true;
    for (const cleanup of cleanups) {
      try { cleanup(); } catch { complete = false; }
    }
    return complete;
  }
  // Queue deletes immediately at the boundary, never after waiting for a network response.
  function clearStorage(): Promise<boolean> {
    dirtyStorage = true;
    return serial(async () => {
      try { await store.clear(); dirtyStorage = false; return true; }
      catch { dirtyStorage = true; return false; }
    }).catch(() => { dirtyStorage = true; return false; });
  }
  async function revoke(refreshToken: string | null): Promise<Revocation> {
    if (!refreshToken) return 'not_requested';
    try {
      await auth.logout({ refreshToken });
      return source === 'mock' ? 'simulated' : 'confirmed';
    } catch { return 'unconfirmed'; }
  }
  function warnPreviousSession() {
    // A warning may be published; never reinstall the obsolete user or change current credentials.
    emit(snapshot.status, snapshot.user, { ...snapshot.notice, reason: 'previous_session' });
  }
  async function discardProof(proof: string | null) {
    if (await revoke(proof) === 'unconfirmed') warnPreviousSession();
  }
  function reason(error: unknown): SessionNotice['reason'] {
    if (error instanceof SecureStorageError) return 'storage';
    if (error instanceof ApiError && error.code === 'PRIVATE_CLEANUP_FAILED') return 'cleanup';
    if (error instanceof ApiError && error.kind === 'configuration') return 'configuration';
    if (error instanceof ApiError && error.code === 'SESSION_EXPIRED') return 'expired';
    if (error instanceof ApiError && ['unauthorized', 'invalid_response'].includes(error.kind)) return 'invalid';
    return 'unavailable';
  }
  async function endFailed(expected: number, error: unknown, proof: string | null) {
    if (expected !== generation) { await discardProof(proof); return; }
    const cleanupComplete = invalidate(reason(error) === 'storage' ? 'error' : 'anonymous', { reason: reason(error) });
    const ended = generation;
    const clearing = clearStorage();
    // A lost refresh response must never result in replaying the same refresh.
    const revoking = revoke(proof);
    const [storageCleared, revocation] = await Promise.all([clearing, revoking]);
    if (ended === generation) emit(storageCleared ? 'anonymous' : 'error', null, {
      reason: storageCleared ? reason(error) : 'storage',
      logout: { source, revocation, storageCleared, privateCleanupComplete: cleanupComplete },
    });
  }
  function checked(value: unknown, old?: MobileSessionDto): MobileSessionDto {
    const parsed = mobileSessionSchema.safeParse(value);
    if (!parsed.success) throw new ApiError('invalid_response', { source });
    const dto = parsed.data;
    if (Date.parse(dto.accessTokenExpiresAt) <= now() || Date.parse(dto.refreshTokenExpiresAt) <= now()) {
      throw new ApiError('unauthorized', { code: 'SESSION_EXPIRED', source });
    }
    if (old && (dto.user.id !== old.user.id || dto.refreshToken === old.refreshToken
      || Date.parse(dto.refreshTokenExpiresAt) > Date.parse(old.refreshTokenExpiresAt))) {
      throw new ApiError('invalid_response', { source });
    }
    return dto;
  }
  async function install(value: MobileSessionDto, expected: number, old?: MobileSessionDto) {
    const dto = checked(value, old);
    assertCurrent({ generation: expected });
    await serial(async () => {
      assertCurrent({ generation: expected });
      try { await store.write(dto.refreshToken); }
      catch { dirtyStorage = true; throw new SecureStorageError(); }
    });
    assertCurrent({ generation: expected });
    active = { dto, revision: ++revision };
    emit('authenticated', dto.user);
  }
  function requestCredential(expected: SessionScope): RequestCredential {
    assertCurrent(expected);
    if (!active || Date.parse(active.dto.accessTokenExpiresAt) <= now()) throw unauthorized();
    return { ...expected, accessToken: active.dto.accessToken, revision: active.revision,
      expiresAt: Date.parse(active.dto.accessTokenExpiresAt) };
  }

  const controller: SessionController = {
    getSnapshot: () => snapshot,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    scope: () => ({ generation, signal: scopeController.signal }),
    assertCurrent,
    registerPrivateCleanup(cleanup) { cleanups.add(cleanup); return () => { cleanups.delete(cleanup); }; },
    restore() {
      if (snapshot.status !== 'restoring' && snapshot.status !== 'error' && !dirtyStorage) return Promise.resolve();
      if (restoreFlight?.generation === generation) return restoreFlight.promise;
      const expected = generation;
      emit('restoring');
      const promise = (async () => {
        let proof: string | null = null;
        try {
          if (dirtyStorage && !(await clearStorage())) throw new SecureStorageError();
          assertCurrent({ generation: expected });
          proof = await serial(async () => {
            try { return await store.read(); } catch { throw new SecureStorageError(); }
          });
          assertCurrent({ generation: expected });
          if (!proof) { emit('anonymous'); return; }
          const dto = await auth.refresh({ refreshToken: proof });
          const received = mobileSessionSchema.safeParse(dto);
          if (received.success) proof = received.data.refreshToken;
          await install(dto, expected);
        } catch (error) {
          await endFailed(expected, error, proof);
        }
      })();
      restoreFlight = { generation: expected, promise };
      void promise.finally(() => { if (restoreFlight?.promise === promise) restoreFlight = null; });
      return promise;
    },
    async login(credentials) {
      const oldProof = active?.dto.refreshToken ?? null;
      const cleanupComplete = invalidate('signingIn');
      const expected = generation;
      const clearing = clearStorage();
      // Revocation of the preceding account is independent of the new login.
      const revoking = revoke(oldProof);
      let receivedProof: string | null = null;
      try {
        if (!(await clearing)) throw new SecureStorageError();
        assertCurrent({ generation: expected });
        if (!cleanupComplete) throw new ApiError('configuration', { code: 'PRIVATE_CLEANUP_FAILED', source });
        const dto = await auth.login(credentials);
        const received = mobileSessionSchema.safeParse(dto);
        if (received.success) receivedProof = received.data.refreshToken;
        if (!received.success || received.data.user.email !== credentials.email.trim().toLowerCase()) {
          throw new ApiError('invalid_response', { source });
        }
        await install(dto, expected);
        const revocation = await revoking;
        if (revocation === 'unconfirmed') {
          if (expected === generation) emit('authenticated', active!.dto.user, {
            reason: 'previous_session', logout: { source, revocation, storageCleared: true, privateCleanupComplete: true },
          });
          else warnPreviousSession();
        }
      } catch (error) {
        await endFailed(expected, error, receivedProof);
        if (await revoking === 'unconfirmed') warnPreviousSession();
        throw error instanceof ApiError || error instanceof SecureStorageError
          ? error : new ApiError('network', { source });
      }
    },
    refresh() {
      if (refreshFlight?.generation === generation) return refreshFlight.promise;
      if (!active) return Promise.reject(unauthorized());
      const expected = generation;
      const old = active.dto;
      let proof = old.refreshToken;
      emit('refreshing', old.user);
      const promise = (async () => {
        try {
          if (Date.parse(old.refreshTokenExpiresAt) <= now()) {
            throw new ApiError('unauthorized', { code: 'SESSION_EXPIRED', source });
          }
          const dto = await auth.refresh({ refreshToken: old.refreshToken }, { refreshTokenExpiresAt: old.refreshTokenExpiresAt });
          const received = mobileSessionSchema.safeParse(dto);
          if (received.success) proof = received.data.refreshToken;
          await install(dto, expected, old);
        } catch (error) {
          await endFailed(expected, error, proof);
          throw error instanceof ApiError || error instanceof SecureStorageError
            ? error : new ApiError('network', { source });
        }
      })();
      refreshFlight = { generation: expected, promise };
      void promise.then(
        () => { if (refreshFlight?.promise === promise) refreshFlight = null; },
        () => { if (refreshFlight?.promise === promise) refreshFlight = null; },
      );
      return promise;
    },
    async authorize(scope) {
      assertCurrent(scope);
      if (restoreFlight?.generation === generation) await restoreFlight.promise;
      assertCurrent(scope);
      if (!active) throw unauthorized();
      if (refreshFlight?.generation === generation || Date.parse(active.dto.accessTokenExpiresAt) <= now()) {
        await controller.refresh();
      }
      return requestCredential(scope);
    },
    async renew(credential) {
      assertCurrent(credential);
      if (!active) throw unauthorized();
      // A late 401 for an older access token uses the already-rotated token.
      if (credential.revision === active.revision) await controller.refresh();
      return requestCredential(credential);
    },
    async rejectUnauthorized(credential) {
      if (credential.generation !== generation || credential.revision !== active?.revision) return;
      await endFailed(generation, unauthorized(), active.dto.refreshToken);
    },
    async ensureFresh() {
      if (active && Date.parse(active.dto.accessTokenExpiresAt) <= now()) await controller.refresh();
    },
    async logout() {
      const proof = active?.dto.refreshToken ?? null;
      const unknownProof = !proof && (dirtyStorage || snapshot.status === 'restoring' || snapshot.status === 'signingIn');
      const privateCleanupComplete = invalidate('anonymous', { reason: 'logout' });
      const expected = generation;
      const clearing = clearStorage();
      const revoking = unknownProof ? Promise.resolve('unconfirmed' as const) : revoke(proof);
      const [storageCleared, revocation] = await Promise.all([clearing, revoking]);
      const result: LogoutResult = { source, storageCleared, revocation, privateCleanupComplete };
      if (expected === generation) emit('anonymous', null, { reason: 'logout', logout: result });
      return result;
    },
  };
  return controller;
}
