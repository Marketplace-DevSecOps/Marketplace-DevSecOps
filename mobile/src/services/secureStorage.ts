import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { z } from 'zod';
import type { RefreshTokenStore } from './sessionTypes';
import type { ApiConfig } from './config';

export class SecureStorageError extends Error {
  readonly name = 'SecureStorageError';
  constructor() { super('Le stockage sécurisé est inaccessible.'); }
}
const record = z.strictObject({
  version: z.literal(1), audience: z.string().max(2048),
  refreshToken: z.string().min(1).max(4096),
});

export function createSecureRefreshStore(config: ApiConfig): RefreshTokenStore {
  const key = 'marketplace.refresh.' + config.mode + '.v1';
  const options: SecureStore.SecureStoreOptions = {
    keychainService: 'secure-marketplace.auth.v1',
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  };
  async function available() {
    if (Platform.OS === 'web' || !(await SecureStore.isAvailableAsync())) throw new SecureStorageError();
  }
  return {
    async read() {
      try {
        await available();
        const value = await SecureStore.getItemAsync(key, options);
        if (value === null) return null;
        const parsed = record.safeParse(JSON.parse(value));
        if (!parsed.success || parsed.data.audience !== config.baseURL) throw new SecureStorageError();
        return parsed.data.refreshToken;
      } catch { throw new SecureStorageError(); }
    },
    async write(refreshToken) {
      try {
        await available();
        const value = record.parse({ version: 1, audience: config.baseURL, refreshToken });
        await SecureStore.setItemAsync(key, JSON.stringify(value), options);
      } catch { throw new SecureStorageError(); }
    },
    async clear() {
      try {
        await available();
        await SecureStore.deleteItemAsync(key, options);
      } catch { throw new SecureStorageError(); }
    },
  };
}
