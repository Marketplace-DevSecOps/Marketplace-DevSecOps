import { createProfileController, type ProfileServices } from '../features/profile/profileController';
import { ApiError } from '../services/errors';
import { updateUserInput, type CurrentUserDto } from '../schemas/api';
import { deferred, until, USER_A, USER_B } from './helpers/sessionFixture';

const services = () => ({
  getMe: jest.fn<ReturnType<ProfileServices['getMe']>, Parameters<ProfileServices['getMe']>>().mockResolvedValue(USER_A),
  updateMe: jest.fn<ReturnType<ProfileServices['updateMe']>, Parameters<ProfileServices['updateMe']>>().mockResolvedValue(USER_A),
});

it('reads only the current identity and saves a canonical allowlisted body once', async () => {
  const api = services(); const pending = deferred<CurrentUserDto>();
  api.updateMe.mockReturnValueOnce(pending.promise);
  const model = createProfileController(api, USER_A, 'mock');
  await model.start(); model.edit(' Nouveau fictif ');
  const first = model.save(); expect(model.save()).toBe(first);
  await until(() => api.updateMe.mock.calls.length === 1);
  expect(api.updateMe.mock.calls[0]![0]).toEqual({ displayName: 'Nouveau fictif' });
  pending.resolve({ ...USER_A, displayName: 'Nouveau fictif' }); await first;
  expect(model.getSnapshot()).toMatchObject({ draft: 'Nouveau fictif', saved: true });
});

it.each(['', '  ', 'a'.repeat(51), 'Nom\u0000invalide'])('rejects an invalid public name %p without a mutation', async (draft) => {
  const api = services(); const model = createProfileController(api, USER_A, 'mock');
  await model.start(); model.edit(draft); await model.save();
  expect(api.updateMe).not.toHaveBeenCalled();
  expect(model.getSnapshot()).toMatchObject({ draft, saved: false, fieldError: expect.any(String) });
});

it.each(['role', 'ownerId', 'email', 'id', 'status', 'createdAt'])('forbids injecting the server field %s', (field) => {
  expect(updateUserInput.safeParse({ displayName: 'Nom fictif', [field]: 'arbitrary' }).success).toBe(false);
});

it.each(['network', 'timeout', 'server', 'forbidden', 'invalid_response'] as const)(
  'keeps the exact non-sensitive draft on %s without claiming or repeating a mutation', async (kind) => {
    const api = services(); api.updateMe.mockRejectedValue(new ApiError(kind));
    const model = createProfileController(api, USER_A, 'real');
    await model.start(); model.edit(' Saisie fictive '); await model.save();
    expect(model.getSnapshot()).toMatchObject({ draft: ' Saisie fictive ', saved: false, mutationError: { kind } });
    await model.reload();
    expect(model.getSnapshot().draft).toBe(' Saisie fictive ');
    expect(api.updateMe).toHaveBeenCalledTimes(1);
  },
);

it('does not confirm a save whose response still contains the old name or another identity', async () => {
  const api = services(); const model = createProfileController(api, USER_A, 'mock');
  await model.start(); model.edit('Nouveau'); await model.save();
  expect(model.getSnapshot()).toMatchObject({ saved: false, mutationError: { kind: 'invalid_response' } });
  api.updateMe.mockResolvedValue(USER_B); await model.save();
  expect(model.getSnapshot().profile).toEqual(USER_A);
  expect(model.getSnapshot().draft).toBe('Nouveau');
});

it('rejects a successful read belonging to another account', async () => {
  const api = services(); api.getMe.mockResolvedValue(USER_A);
  const model = createProfileController(api, USER_B, 'mock'); await model.start();
  expect(model.getSnapshot()).toMatchObject({ profile: null, readError: { kind: 'invalid_response' } });
});

it.each(['read', 'save'] as const)('clears all private state and ignores a late %s after cleanup', async (operation) => {
  const late = deferred<CurrentUserDto>();
  const api = services();
  const model = createProfileController(api, USER_A, 'mock');
  let pending: Promise<void>;
  if (operation === 'read') { api.getMe.mockReturnValueOnce(late.promise); pending = model.start(); }
  else { await model.start(); model.edit('Brouillon A'); api.updateMe.mockReturnValueOnce(late.promise); pending = model.save(); }
  await until(() => operation === 'read' ? api.getMe.mock.calls.length === 1 : api.updateMe.mock.calls.length === 1);
  const call = operation === 'read' ? api.getMe.mock.calls[0]![0] : api.updateMe.mock.calls[0]![1];
  model.stop();
  expect(call!.signal!.aborted).toBe(true);
  late.resolve({ ...USER_A, displayName: 'Brouillon A' }); await pending;
  expect(model.getSnapshot()).toMatchObject({ profile: null, draft: '', saved: false });
});

it('honors server deadlines for both explicit saving and reloading', async () => {
  let clock = 0; const api = services();
  api.updateMe.mockRejectedValueOnce(new ApiError('rate_limited', { retryAt: 5000 }));
  const model = createProfileController(api, USER_A, 'mock', () => clock);
  await model.start(); model.edit('Nouveau'); await model.save(); await model.reload(); await model.save();
  expect(api.getMe).toHaveBeenCalledTimes(1); expect(api.updateMe).toHaveBeenCalledTimes(1);
  clock = 5000; await model.reload(); expect(api.getMe).toHaveBeenCalledTimes(2);
});

