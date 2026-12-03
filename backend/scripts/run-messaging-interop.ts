/** Run from the repository: node backend/scripts/run-messaging-interop.ts
 * Docker permission is required. Never uses or resets an existing database.
 * Uses the shared backend Dockerfile and PostgreSQL 16 on a private test network.
 */
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const backend = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repository = resolve(backend, '..');
const proofDirectory = join(repository, 'docs', 'anas', 'preuves');
const proofPath = join(proofDirectory, 'interoperabilite-serveur.json');
const suffix = randomBytes(5).toString('hex');
const resource = 'marketplace-anas-interop-' + suffix;
const network = resource + '-net'; const database = resource + '-db'; const image = resource + ':test';
const postgresPassword = process.env.POSTGRES_PASSWORD;
if (!postgresPassword) throw new Error('POSTGRES_PASSWORD is required to run the messaging interop campaign');
const dockerBinary = '/usr/bin/docker';
const trustedPath = '/usr/sbin:/usr/bin:/sbin:/bin';
const environment = { ...process.env, PATH: trustedPath, POSTGRES_PASSWORD: postgresPassword, NODE_ENV: 'test',
  DATABASE_URL: `postgresql://marketplace:${encodeURIComponent(postgresPassword)}@db-dev:5432/marketplace_dev`,
  DATABASE_URL_TEST: `postgresql://marketplace:${encodeURIComponent(postgresPassword)}@db-test:5432/marketplace_interop_test` };
const sourceFiles = ['backend/package-lock.json', 'backend/src/modules/realtime/messaging.socket.ts',
  'backend/src/modules/messages/messages.schemas.ts', 'backend/src/modules/messages/messages.quota.ts',
  'backend/src/modules/messages/messages.service.ts', 'backend/src/modules/auth/auth.routes.ts',
  'backend/tests/helpers/auth.ts', 'backend/tests/helpers/realtime.ts', 'backend/tests/fixtures/messaging-wire.json',
  'backend/tests/helpers/interopClient.ts', 'backend/tests/helpers/messaging.ts',
  'backend/tests/integration/messaging-interop.test.ts', 'backend/scripts/run-messaging-interop.ts'];
const proof = {
  schemaVersion: 1, startedAt: new Date().toISOString(), finishedAt: '', status: 'blocked',
  serverExecuted: false, realWebUiValidated: false, nativeMobileValidated: false,
  runtime: 'Docker shared backend + PostgreSQL 16; protocol probes, no service doubles, no Web UI',
  node: process.version, postgresVersion: null as string | null,
  configuredExpectedLimits: { bodyCodePoints: 2000, envelopeBytes: 8192, userPerMinute: 30, conversationPerMinute: 40 },
  sourceSha256: Object.fromEntries(sourceFiles.map(file => [file, createHash('sha256').update(readFileSync(join(repository, file))).digest('hex')])),
  checks: [] as { stage: string; exitCode: number | null }[],
  cases: [] as { id: string; variant: number; status: string; durationMs: number }[],
  counts: { passed: 0, failed: 0, pending: 0 },
  blocker: null as { stage: string; code: string } | null,
  cleanup: [] as { resource: string; success: boolean }[],
  redaction: 'No tokens, credentials, accounts, message content, raw assertions or command output are retained.',
};
let temporary: string | null = null; let built = false; let networkCreated = false; let databaseCreated = false;
function run(stage: string, args: string[], record = true) {
  process.stdout.write(stage + '\n');
  const result = spawnSync(dockerBinary, args, { cwd: backend, env: environment, encoding: 'utf8', windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
  if (record) proof.checks.push({ stage, exitCode: result.status });
  return result;
}
function requireSuccess(stage: string, args: string[]) {
  const result = run(stage, args);
  if (result.status !== 0) {
    const code = /permission denied|access is denied/i.test(result.stderr ?? '') ? 'docker_access_denied'
      : result.error ? 'docker_unavailable' : 'command_failed';
    throw Object.assign(new Error('Campaign stopped'), { stage, code });
  }
  return result;
}
try {
  requireSuccess('Docker preflight', ['info', '--format', '{{.ServerVersion}}']);
  temporary = mkdtempSync(join(tmpdir(), resource + '-'));
  const rawPath = join(temporary, 'results.raw.json');
  requireSuccess('Build shared backend', ['build', '-f', join(backend, 'dockerfile'), '-t', image, backend]); built = true;
  requireSuccess('Check backend types', ['run', '--rm', image, 'npm', 'run', 'typecheck']);
  requireSuccess('Check protocol probe files', ['run', '--rm', image, 'node', 'node_modules/eslint/bin/eslint.js',
    'tests/helpers/interopClient.ts', 'tests/realtime/interop-client.test.ts', 'tests/integration/messaging-interop.test.ts', 'scripts/run-messaging-interop.ts']);
  requireSuccess('Create private test network', ['network', 'create', '--internal', network]); networkCreated = true;
  // No host port and no development service. Database data is temporary.
  requireSuccess('Start isolated PostgreSQL', ['run', '-d', '--name', database, '--network', network, '--network-alias', 'db-test',
    '--env', 'POSTGRES_USER=marketplace', '--env', 'POSTGRES_PASSWORD', '--env', 'POSTGRES_DB=marketplace_interop_test',
    '--tmpfs', '/var/lib/postgresql/data', 'postgres:16-alpine']); databaseCreated = true;
  let ready = false;
  for (let attempt = 0; attempt < 40; attempt++) {
    const check = run('Wait for test database', ['exec', database, 'pg_isready', '-U', 'marketplace', '-d', 'marketplace_interop_test'], false);
    if (check.status === 0) { ready = true; break; }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  if (!ready) throw Object.assign(new Error('Campaign stopped'), { stage: 'Database readiness', code: 'database_unavailable' });
  const version = requireSuccess('Read PostgreSQL version', ['exec', database, 'psql', '-U', 'marketplace', '-d', 'marketplace_interop_test', '-Atc', 'SHOW server_version']);
  proof.postgresVersion = version.stdout.match(/^\d+(?:\.\d+){0,2}/m)?.[0] ?? null;
  const result = run('Run real protocol probe campaign', ['run', '--rm', '--network', network, '--env', 'NODE_ENV', '--env', 'DATABASE_URL', '--env', 'DATABASE_URL_TEST',
    '--mount', 'type=bind,source=' + temporary + ',target=/evidence', image, 'npm', 'test', '--',
    'tests/integration/messaging-interop.test.ts', '--reporter=json', '--outputFile=/evidence/results.raw.json']);
  if (!existsSync(rawPath)) throw Object.assign(new Error('Campaign stopped'), { stage: 'Run real protocol probe campaign', code: 'no_test_report' });
  const raw = JSON.parse(readFileSync(rawPath, 'utf8')) as { testResults?: { assertionResults?: { fullName?: string; status?: string; duration?: number }[] }[] };
  const variants = new Map<string, number>();
  for (const file of raw.testResults ?? []) for (const test of file.assertionResults ?? []) {
    const id = test.fullName?.match(/INT-MSG-\d{2}/)?.[0]; if (!id) continue;
    const variant = (variants.get(id) ?? 0) + 1; variants.set(id, variant);
    const status = test.status === 'passed' ? 'passed' : test.status === 'failed' ? 'failed' : 'pending';
    proof.cases.push({ id, variant, status, durationMs: typeof test.duration === 'number' && Number.isFinite(test.duration) ? test.duration : 0 });
    proof.counts[status]++;
  }
  proof.serverExecuted = proof.cases.length > 0;
  const complete = proof.cases.length === 8 && Array.from({ length: 8 }, (_, i) => 'INT-MSG-' + String(i + 1).padStart(2, '0')).every(id => variants.has(id));
  proof.status = result.status === 0 && complete && proof.counts.failed === 0 && proof.counts.pending === 0 ? 'passed' : 'failed';
  if (!complete) proof.blocker = { stage: 'Campaign coverage', code: 'incomplete_test_report' };
} catch (error) {
  const failure = error as { stage?: unknown; code?: unknown };
  proof.status = proof.serverExecuted ? 'failed' : 'blocked';
  proof.blocker = { stage: typeof failure.stage === 'string' ? failure.stage : 'Campaign setup',
    code: typeof failure.code === 'string' && /^[a-z_]+$/.test(failure.code) ? failure.code : 'setup_failed' };
} finally {
  // Names are generated by this run; never prune shared resources or touch existing databases.
  if (databaseCreated) proof.cleanup.push({ resource: 'temporary_database_container', success: run('Remove temporary database', ['rm', '-f', database], false).status === 0 });
  if (networkCreated) proof.cleanup.push({ resource: 'temporary_network', success: run('Remove temporary network', ['network', 'rm', network], false).status === 0 });
  if (built) proof.cleanup.push({ resource: 'temporary_image', success: run('Remove temporary image', ['image', 'rm', image], false).status === 0 });
  if (temporary) {
    // Delete individual raw files only. The generated directory is kept empty.
    const rawPath = join(temporary, 'results.raw.json'); if (existsSync(rawPath)) rmSync(rawPath);
  }
  proof.finishedAt = new Date().toISOString(); mkdirSync(proofDirectory, { recursive: true });
  if (proof.cleanup.some(item => !item.success)) {
    proof.status = 'failed'; proof.blocker = { stage: 'Resource cleanup', code: 'cleanup_failed' };
  }
  writeFileSync(proofPath, JSON.stringify(proof, null, 2) + '\n');
  process.stdout.write('Interop protocol campaign: ' + proof.status.toUpperCase() + '. Sanitized report: docs/anas/preuves/interoperabilite-serveur.json\n');
  process.exitCode = proof.status === 'passed' ? 0 : proof.status === 'blocked' ? 2 : 1;
}
