import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoPolicy } from './demo-policy.mjs';
test('real mode requires configuration and keeps the socket on the API origin', () => {
  assert.ok(demoPolicy({}).issues.length);
  const p = demoPolicy({ EXPO_PUBLIC_API_URL: 'https://demo.example.invalid/api/v1' });
  assert.deepEqual(p.issues, []); assert.equal(p.socketOrigin, 'https://demo.example.invalid'); assert.equal(p.socketPath, '/socket.io');
});
test('development HTTP requires local host and explicit opt-in', () => {
  assert.ok(demoPolicy({ EXPO_PUBLIC_API_URL: 'http://10.0.2.2:3000/api/v1' }).issues.length);
  assert.deepEqual(demoPolicy({ EXPO_PUBLIC_API_URL: 'http://10.0.2.2:3000/api/v1', EXPO_PUBLIC_ALLOW_LOCAL_HTTP: 'true' }).issues, []);
  assert.ok(demoPolicy({ EXPO_PUBLIC_API_URL: 'http://example.invalid/api/v1', EXPO_PUBLIC_ALLOW_LOCAL_HTTP: 'true' }).issues.length);
});
test('public unknown/secret keys, URL credentials, query and TLS bypass fail without returning values', () => {
  for (const patch of [{ EXPO_PUBLIC_API_TOKEN: 'fictitious-only' }, { NODE_TLS_REJECT_UNAUTHORIZED: '0' },
    { EXPO_PUBLIC_API_URL: 'https://fictitious:credential@example.invalid/api/v1' }, { EXPO_PUBLIC_API_URL: 'https://example.invalid/api/v1?token=fictitious' }])
    assert.ok(demoPolicy({ EXPO_PUBLIC_API_URL: 'https://example.invalid/api/v1', ...patch }).issues.length);
});
test('mock stays explicitly a development-only simulation with no socket origin', () => {
  const p = demoPolicy({ EXPO_PUBLIC_API_MODE: 'mock' }); assert.deepEqual(p.issues, []); assert.equal(p.socketOrigin, null); assert.equal(p.releaseBuild, false);
});
