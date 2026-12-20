/** Fail closed until the required push CI succeeds on this exact staging revision. */
import { setTimeout as delay } from 'node:timers/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export function ciState(runs, { repository, sha, branch = 'staging' }) {
  if (!Array.isArray(runs)) throw new Error('Invalid CI response');
  const matching = runs.filter(run => run.head_sha === sha && run.head_branch === branch
    && run.event === 'push' && run.head_repository?.full_name === repository && Number.isSafeInteger(run.id));
  const latest = matching.sort((a, b) => b.id - a.id)[0];
  if (!latest || latest.status !== 'completed') return 'pending';
  return latest.conclusion === 'success' ? 'passed' : 'failed';
}

export async function waitForCi({ token, repository, sha, branch = 'staging', fetchImpl = fetch,
  pause = delay, now = Date.now, timeoutMs = 30 * 60 * 1000, pollMs = 10000 }) {
  if (!token || !/^[A-Za-z0-9][A-Za-z0-9_.-]*\/[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(repository ?? '') || !/^[a-f0-9]{40}$/.test(sha ?? '')) {
    throw new Error('Missing or invalid CI gate configuration');
  }
  const endpoint = new URL(`https://api.github.com/repos/${repository}/actions/workflows/ci.yml/runs`);
  endpoint.search = new URLSearchParams({ head_sha: sha, event: 'push', per_page: '30' }).toString();
  const deadline = now() + timeoutMs;
  while (now() < deadline) {
    let response, payload;
    try {
      response = await fetchImpl(endpoint, { headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(20000) });
      if (!response.ok) throw new Error('CI lookup rejected');
      payload = await response.json();
    } catch { throw new Error('Required CI could not be verified'); }
    const state = ciState(payload.workflow_runs, { repository, sha, branch });
    if (state === 'passed') return;
    if (state === 'failed') throw new Error('Required CI failed for this staging revision');
    await pause(pollMs);
  }
  throw new Error('Required CI did not complete before the deadline');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  waitForCi({ token: process.env.GITHUB_TOKEN, repository: process.env.GITHUB_REPOSITORY, sha: process.env.GITHUB_SHA })
    .then(() => process.stdout.write('Required push CI passed for the exact staging revision.\n'))
    .catch(error => { process.stderr.write(error.message + '\n'); process.exitCode = 1; });
}
