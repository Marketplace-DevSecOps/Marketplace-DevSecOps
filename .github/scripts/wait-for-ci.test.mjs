import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ciState, waitForCi } from './wait-for-ci.mjs';

const configuration = { repository: 'Marketplace-DevSecOps/Marketplace-DevSecOps', sha: 'a'.repeat(40) };
const successful = { id: 1, head_sha: configuration.sha, head_branch: 'staging', event: 'push',
  head_repository: { full_name: configuration.repository }, status: 'completed', conclusion: 'success' };
test('accepts only a successful CI of the exact revision, repository, branch and push event', () => {
  assert.equal(ciState([successful], configuration), 'passed');
  for (const change of [{ head_sha: 'b'.repeat(40) }, { head_branch: 'develop' }, { event: 'pull_request' },
    { head_repository: { full_name: 'another/repository' } }]) assert.equal(ciState([{ ...successful, ...change }], configuration), 'pending');
});
test('a newer failed rerun cannot inherit an earlier successful result', () => {
  assert.equal(ciState([successful, { ...successful, id: 2, conclusion: 'failure' }], configuration), 'failed');
  assert.equal(ciState([{ ...successful, status: 'in_progress' }], configuration), 'pending');
  assert.equal(ciState([{ ...successful, conclusion: 'cancelled' }], configuration), 'failed');
});
test('waits for a pending CI and then allows the exact successful revision', async () => {
  let calls = 0, clock = 0;
  await waitForCi({ ...configuration, token: 'fixture-credential', now: () => clock,
    pause: async () => { clock += 1000; }, timeoutMs: 3000,
    fetchImpl: async url => { assert.equal(url.origin, 'https://api.github.com'); calls++;
      return new Response(JSON.stringify({ workflow_runs: [{ ...successful, status: calls === 1 ? 'in_progress' : 'completed' }] })); } });
  assert.equal(calls, 2);
});
test('fails closed on missing CI, unavailable API or a failed check', async () => {
  let clock = 0;
  const base = { ...configuration, token: 'fixture-credential', now: () => clock,
    pause: async () => { clock += 1000; }, timeoutMs: 1000 };
  await assert.rejects(waitForCi({ ...base, fetchImpl: async () => new Response(JSON.stringify({ workflow_runs: [] })) }), /deadline/);
  clock = 0;
  await assert.rejects(waitForCi({ ...base, fetchImpl: async () => new Response('', { status: 403 }) }), /could not be verified/);
  await assert.rejects(waitForCi({ ...base, fetchImpl: async () => new Response(JSON.stringify({ workflow_runs: [{ ...successful, conclusion: 'failure' }] })) }), /Required CI failed/);
});

test('rejects malformed configuration and responses without permitting deployment', async () => {
  assert.throws(() => ciState(null, configuration), /Invalid CI response/);
  for (const invalid of [{ token: '' }, { repository: '../private' }, { sha: 'not-a-revision' }]) {
    await assert.rejects(waitForCi({ ...configuration, token: 'fixture-credential', ...invalid }), /configuration/);
  }
  await assert.rejects(waitForCi({ ...configuration, token: 'fixture-credential', fetchImpl: async () => {
    throw new Error('Fictional network error');
  } }), /could not be verified/);
});
