import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { createSecureRefreshStore, SecureStorageError } from '../services/secureStorage';

jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 6,
  isAvailableAsync: jest.fn(), getItemAsync: jest.fn(), setItemAsync: jest.fn(), deleteItemAsync: jest.fn(),
}));
const native = jest.mocked(SecureStore);
const config = { mode: 'real' as const, baseURL: 'https://api.example.invalid/api/v1', timeoutMs: 15000 };

beforeEach(() => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  native.isAvailableAsync.mockReset().mockResolvedValue(true);
  native.getItemAsync.mockReset().mockResolvedValue(null);
  native.setItemAsync.mockReset().mockResolvedValue(undefined);
  native.deleteItemAsync.mockReset().mockResolvedValue(undefined);
});

it('stores only refresh proof plus public audience metadata, using device-only native accessibility', async () => {
  const store = createSecureRefreshStore(config);
  await store.write('test-refresh-only');
  const [key, value, options] = native.setItemAsync.mock.calls[0]!;
  expect(key).toBe('marketplace.refresh.real.v1');
  expect(JSON.parse(value)).toEqual({ version: 1, audience: config.baseURL, refreshToken: 'test-refresh-only' });
  expect(value).not.toContain('accessToken');
  expect(value).not.toContain('email');
  expect(options?.keychainAccessible).toBe(SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY);
  native.getItemAsync.mockResolvedValue(value);
  await expect(store.read()).resolves.toBe('test-refresh-only');
  await store.clear();
  expect(native.deleteItemAsync).toHaveBeenCalledWith(key, options);
});

it('isolates mock and real refresh keys', async () => {
  await createSecureRefreshStore({ ...config, mode: 'mock' }).write('mock-refresh');
  expect(native.setItemAsync.mock.calls[0]![0]).toBe('marketplace.refresh.mock.v1');
});

it.each(['malformed', '{"version":1,"audience":"https://other.invalid/api/v1","refreshToken":"test-proof"}'])(
  'refuses malformed or differently scoped records without returning their token', async (value) => {
    native.getItemAsync.mockResolvedValue(value);
    await expect(createSecureRefreshStore(config).read()).rejects.toBeInstanceOf(SecureStorageError);
  },
);

it('fails closed on unsupported platforms, unavailable native storage, and native I/O failures', async () => {
  jest.replaceProperty(Platform, 'OS', 'web');
  await expect(createSecureRefreshStore(config).write('test-proof')).rejects.toBeInstanceOf(SecureStorageError);
  expect(native.setItemAsync).not.toHaveBeenCalled();
  jest.replaceProperty(Platform, 'OS', 'android');
  native.isAvailableAsync.mockResolvedValue(false);
  await expect(createSecureRefreshStore(config).read()).rejects.toBeInstanceOf(SecureStorageError);
  native.isAvailableAsync.mockResolvedValue(true);
  native.deleteItemAsync.mockRejectedValue(new Error('native secret should not escape'));
  const error = await createSecureRefreshStore(config).clear().catch((reason: unknown) => reason);
  expect(error).toBeInstanceOf(SecureStorageError);
  expect(JSON.stringify(error)).not.toContain('secret');
});
