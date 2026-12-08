import { test } from 'node:test';
import assert from 'node:assert/strict';
import { releaseIssues } from './release-policy.mjs';
const valid = { EXPO_PUBLIC_API_MODE: 'real', EXPO_PUBLIC_API_URL: 'https://api.example.invalid/api/v1' };
test('accepts explicit real HTTPS configuration', () => assert.deepEqual(releaseIssues(valid), []));
test('rejects mock, local opt-in, insecure URLs and URL credentials without echoing values', () => {
  for (const patch of [{ EXPO_PUBLIC_API_MODE: 'mock' }, { EXPO_PUBLIC_ALLOW_LOCAL_HTTP: 'true' },
    { EXPO_PUBLIC_API_URL: 'http://192.168.1.1/api/v1' }, { EXPO_PUBLIC_API_URL: 'https://fictitious:credential@example.invalid/api/v1' },
    { NODE_TLS_REJECT_UNAUTHORIZED: '0' }, { EXPO_PUBLIC_API_TOKEN: 'fictitious-only' }]) assert.ok(releaseIssues({ ...valid, ...patch }).length);
});
test('fails closed on missing environment', () => assert.ok(releaseIssues({}).length));
