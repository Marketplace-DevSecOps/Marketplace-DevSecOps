import { currentUserSchema, updateUserInput, type CurrentUserDto } from '../../schemas/api';
import type { createUsersService } from '../../services/users';
import { ApiError, type ServiceMode } from '../../services/errors';

export type ProfileServices = ReturnType<typeof createUsersService>;
type Identity = Pick<CurrentUserDto, 'id' | 'email'>;
export type ProfileSnapshot = Readonly<{
  profile: CurrentUserDto | null; draft: string; initialized: boolean;
  phase: 'loading' | 'idle' | 'saving'; readError: ApiError | null; mutationError: ApiError | null;
  fieldError?: string; saved: boolean;
}>;
const initial = (): ProfileSnapshot => ({ profile: null, draft: '', initialized: false,
  phase: 'loading', readError: null, mutationError: null, saved: false });
export function createProfileController(users: ProfileServices, identity: Identity, source: ServiceMode, now = Date.now) {
  let state = initial();
  let active = true;
  let started = false;
  let epoch = 0;
  let cooldown: ApiError | null = null;
  let flight: { kind: 'read' | 'save'; abort: AbortController; promise: Promise<void> } | null = null;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<ProfileSnapshot>) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  function checked(value: unknown, expectedName?: string) {
    const parsed = currentUserSchema.safeParse(value);
    if (!parsed.success || parsed.data.id.toLowerCase() !== identity.id.toLowerCase()
      || parsed.data.email !== identity.email || (expectedName !== undefined && parsed.data.displayName !== expectedName)) {
      throw new ApiError('invalid_response', { source });
    }
    return parsed.data;
  }
  function request(kind: 'read' | 'save'): Promise<void> {
    if (!active) return Promise.resolve();
    if (flight) return flight.promise;
    if (cooldown && (cooldown.retryAt ?? 0) > now()) return Promise.resolve();
    cooldown = null;
    const body = updateUserInput.safeParse({ displayName: state.draft });
    const saveBody = body.success ? body.data : undefined;
    if (kind === 'save' && (!state.profile || !saveBody)) {
      if (state.profile) publish({ fieldError: 'Indiquez un nom de 1 à 50 caractères, sans caractère de contrôle.', saved: false });
      return Promise.resolve();
    }
    const generation = ++epoch;
    const preserveDraft = state.initialized;
    const abort = new AbortController();
    const promise = Promise.resolve().then(async () => {
      try {
        if (abort.signal.aborted) return;
        const value = kind === 'read' ? await users.getMe({ signal: abort.signal })
          : await users.updateMe(saveBody!, { signal: abort.signal });
        if (!active || epoch !== generation) return;
        const profile = checked(value, kind === 'save' ? saveBody!.displayName : undefined);
        publish({ profile, initialized: true, phase: 'idle', readError: null,
          draft: kind === 'save' || !preserveDraft ? profile.displayName : state.draft,
          ...(kind === 'save' ? { mutationError: null, fieldError: undefined, saved: true } : {}) });
      } catch (error: unknown) {
        if (!active || epoch !== generation) return;
        const value = error instanceof ApiError ? error : new ApiError('network', { source });
        if ((value.retryAt ?? 0) > now()) cooldown = value;
        const denied = ['unauthorized', 'forbidden', 'invalid_response'].includes(value.kind);
        publish(kind === 'read' ? { phase: 'idle', readError: value, ...(denied ? { profile: null } : {}) }
          : { phase: 'idle', mutationError: value, saved: false,
            fieldError: value.fields.some((field) => field.location === 'body' && field.path === 'displayName')
              ? 'Ce nom public a été refusé par le serveur.' : undefined });
      } finally { if (epoch === generation) flight = null; }
    });
    flight = { kind, abort, promise };
    publish({ phase: kind === 'read' ? 'loading' : 'saving', saved: false,
      ...(kind === 'read' ? { readError: null } : { mutationError: null, fieldError: undefined }) });
    return promise;
  }
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    start() {
      active = true;
      if (started) return flight?.promise ?? Promise.resolve();
      started = true;
      return request('read');
    },
    reload: () => request('read'),
    save: () => request('save'),
    edit(draft: string) {
      if (active && flight?.kind !== 'save') publish({ draft, fieldError: undefined, saved: false });
    },
    pause() {
      active = false; started = false; epoch++;
      flight?.abort.abort(); flight = null;
      publish({ phase: 'idle', ...(state.phase === 'saving' ? { mutationError: new ApiError('cancelled', { source }), saved: false } : {}) });
    },
    stop() {
      active = false; started = false; epoch++;
      flight?.abort.abort(); flight = null; cooldown = null;
      state = { ...initial(), phase: 'idle' };
      listeners.forEach((listener) => listener());
    },
  };
}
