/** Real shared backend + actual mobile services/controllers on an isolated local
 * PostgreSQL cluster. --browser also exercises the compiled Web UI when available.
 * Native mobile UI and native storage are never claimed by this runner.
 * Run from the repository: node backend/scripts/validate-mobile-local.mjs
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync, realpathSync, readdirSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tsImport } from 'tsx/esm/api';
import pg from 'pg';
import { runBrowserIntegration } from './browser-integration.mjs';

const backend = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repository = resolve(backend, '..');
const flags = process.argv.slice(2);
if (flags.some(flag => !['--serve', '--team', '--browser'].includes(flag))) throw new Error('Only --serve, --team and --browser are supported');
if (flags.includes('--browser') && !flags.includes('--team')) flags.push('--team');
const pgBin = process.env.MARKETPLACE_PG_BIN || (process.platform === 'win32' ? 'C:/Program Files/PostgreSQL/18/bin' : '/usr/lib/postgresql/16/bin');
const executable = name => join(pgBin, name + (process.platform === 'win32' ? '.exe' : ''));
const stamp = new Date().toISOString().replaceAll(/[:.]/g, '-');
const output = join(process.env.MARKETPLACE_VALIDATION_REPORT_DIR || join(repository, 'docs/anas/preuves'), 'integration-mobile-locale-' + stamp + '.json');
const sourceFiles = ['backend/scripts/validate-mobile-local.mjs', 'backend/scripts/init-local-categories.ts', 'mobile/src/services/serviceFactory.ts',
  'mobile/src/services/http.ts', 'mobile/src/services/sessionController.ts', 'mobile/src/services/sessionTransport.ts',
  'mobile/src/services/realtime/realtimeManager.ts', 'mobile/src/features/messages/conversationController.ts'];
if (flags.includes('--team')) sourceFiles.push('web/src/services/api.ts', 'web/src/services/realtime.ts',
  'web/src/services/messageHistory.ts', 'web/integration/shared-backend.test.ts');
if (flags.includes('--browser')) sourceFiles.push('backend/scripts/browser-integration.mjs', 'backend/tests/helpers/realtime.ts',
  'web/src/app/App.tsx', 'web/server.mjs', 'web/vite.config.ts', 'web/playwright.integration.config.ts', 'web/integration/browser/shared-project.spec.ts');
const hash = file => createHash('sha256').update(readFileSync(join(repository, file))).digest('hex');
const sourceSha256 = Object.fromEntries(sourceFiles.map(file => [file, hash(file)]));
const proof = { schemaVersion: 1, startedAt: new Date().toISOString(), finishedAt: '', status: 'blocked',
  runtime: 'Real local PostgreSQL, shared backend, actual mobile REST/session/socket/history code',
  nativeMobileValidated: false, realWebUiValidated: false, secureStoreNativeValidated: false,
  storage: 'Injected memory store only', offlineLogoutMethod: 'Planned: injected client transport failure, followed by real cleanup revocation',
  postgresVersion: null, cases: [], backendCampaigns: null, cleanup: [], blocker: null,
  redaction: 'No passwords, tokens, account identifiers, message contents, device identifiers, raw assertions or connection URLs retained.' };
let temporary, pgStarted = false, prisma, server;
const disposers = [];
let stage = 'PostgreSQL prerequisites';
function command(file, args, env = process.env, backgroundServer = false) {
  process.stdout.write(stage + '\n');
  // pg_ctl starts a long-lived child. On Windows it must not inherit the pipe
  // used to collect this command's output, otherwise spawnSync waits for EOF.
  const r = spawnSync(file, args, { cwd: backend, env, encoding: 'utf8', windowsHide: true, shell: false,
    stdio: backgroundServer ? 'ignore' : 'pipe', timeout: 240000 });
  if (r.error || r.status !== 0) throw new Error(r.error?.code === 'ETIMEDOUT' ? 'local_command_timeout' : 'local_command_failed');
  return r.stdout ?? '';
}
const wait = async predicate => {
  const end = Date.now() + 15000;
  while (!predicate()) { if (Date.now() >= end) throw new Error('state_deadline'); await new Promise(r => setTimeout(r, 20)); }
};
async function check(id, operation) {
  stage = id;
  try { await operation(); proof.cases.push({ id, status: 'passed' }); }
  catch { proof.cases.push({ id, status: 'failed' }); throw new Error('assertion_failed'); }
}
try {
  if (!existsSync(executable('initdb'))) throw new Error('local_postgres_binary_missing');
  proof.postgresVersion = command(executable('postgres'), ['--version']).match(/\d+(?:\.\d+)+/)?.[0] ?? null;
  temporary = mkdtempSync(join(tmpdir(), 'marketplace-anas-validation-'));
  const data = join(temporary, 'data'), passwordFile = join(temporary, 'password');
  const password = randomBytes(32).toString('hex');
  const env = { ...process.env, PGPASSWORD: password, PGCONNECT_TIMEOUT: '5', NODE_ENV: 'test' };
  writeFileSync(passwordFile, password, { mode: 0o600 });
  stage = 'Initialize isolated PostgreSQL';
  try { command(executable('initdb'), ['-D', data, '-U', 'marketplace', '--pwfile=' + passwordFile,
    '--auth-host=scram-sha-256', '--auth-local=scram-sha-256', '--encoding=UTF8', '--locale=C'], env); }
  finally { rmSync(passwordFile, { force: true }); }
  const reservation = createServer();
  await new Promise((ok, no) => { reservation.once('error', no); reservation.listen(0, '127.0.0.1', ok); });
  const port = reservation.address().port;
  await new Promise(ok => reservation.close(ok));
  stage = 'Start isolated PostgreSQL';
  pgStarted = true;
  // All clients use loopback TCP. Linux packages may default Unix sockets to a
  // system-owned directory, unlike Windows; this private cluster needs none.
  command(executable('pg_ctl'), ['-D', data, '-l', join(temporary, 'postgres.log'), '-w', '-t', '20',
    '-o', '-h 127.0.0.1 -p ' + port + ' -c unix_socket_directories= -c log_statement=none -c log_min_error_statement=panic -c log_min_messages=panic', 'start'], env, true);
  stage = 'Create isolated test database';
  command(executable('createdb'), ['-h', '127.0.0.1', '-p', String(port), '-U', 'marketplace', 'marketplace_anas_test'], env);
  env.DATABASE_URL_TEST = 'postgresql://marketplace:' + password + '@127.0.0.1:' + port + '/marketplace_anas_test';
  env.DATABASE_URL = 'postgresql://marketplace:' + password + '@127.0.0.1:' + port + '/unused_dev';
  process.env.DATABASE_URL = env.DATABASE_URL; process.env.DATABASE_URL_TEST = env.DATABASE_URL_TEST;
  stage = 'Connect and migrate isolated PostgreSQL';
  const { assertSafeTestDatabaseUrl } = await tsImport(pathToFileURL(join(backend, 'tests/helpers/testDbGuard.ts')).href, import.meta.url);
  assertSafeTestDatabaseUrl(env.DATABASE_URL_TEST);
  const connection = new pg.Client({ connectionString: env.DATABASE_URL_TEST, connectionTimeoutMillis: 5000, query_timeout: 10000 });
  try {
    await connection.connect(); await connection.query('SELECT 1');
    const migrations = join(backend, 'prisma/migrations');
    for (const folder of readdirSync(migrations).sort()) {
      const sql = join(migrations, folder, 'migration.sql');
      if (existsSync(sql)) await connection.query(readFileSync(sql, 'utf8'));
    }
  } finally { await connection.end(); }
  stage = 'Real backend security and protocol campaigns';
  const rawPath = join(temporary, 'campaign.raw.json');
  command(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', '--config', 'vitest.mobile-real.config.ts', 'tests/security/messaging-campaign.test.ts',
    'tests/integration/messaging-interop.test.ts', '--reporter=json', '--outputFile=' + rawPath], env);
  const raw = JSON.parse(readFileSync(rawPath, 'utf8'));
  proof.backendCampaigns = { passed: raw.numPassedTests, failed: raw.numFailedTests,
    cases: raw.testResults.flatMap(f => f.assertionResults.map(t => ({ id: t.fullName.match(/(?:SEC|INT)-MSG-\d+/)?.[0], status: t.status }))) };
  assert.equal(proof.backendCampaigns.passed, 27); assert.equal(proof.backendCampaigns.failed, 0);
  rmSync(rawPath);
  const load = relative => tsImport(pathToFileURL(join(repository, relative)).href, import.meta.url);
  const { createTestPrisma, createCategory, createProduct, truncateAll } = await load('backend/tests/helpers/testDb.ts');
  const { startTestServer } = await load('backend/tests/helpers/realtime.ts');
  const { createServices } = await load('mobile/src/services/serviceFactory.ts');
  const { createSessionTransport } = await load('mobile/src/services/sessionTransport.ts');
  const { createSessionController } = await load('mobile/src/services/sessionController.ts');
  const { createRealtimeManager } = await load('mobile/src/services/realtime/realtimeManager.ts');
  const { createSocketTransport } = await load('mobile/src/services/realtime/socketTransport.ts');
  const { createConversationController } = await load('mobile/src/features/messages/conversationController.ts');
  const { ApiError } = await load('mobile/src/services/errors.ts');
  const { initializeLocalCategories } = await load('backend/scripts/init-local-categories.ts');
  prisma = createTestPrisma(); await prisma.$connect(); await truncateAll(prisma);
  await check('PROJECT-BOOTSTRAP-01', async () => {
    const target = { NODE_ENV: 'test', DATABASE_URL: env.DATABASE_URL_TEST };
    await initializeLocalCategories(prisma, target); await initializeLocalCategories(prisma, target);
    assert.equal(await prisma.category.count(), 3);
    const category = await prisma.category.findFirst();
    await prisma.category.update({ where: { id: category.id }, data: { isActive: false } });
    await initializeLocalCategories(prisma, target);
    assert.equal((await prisma.category.findUnique({ where: { id: category.id } })).isActive, false);
    await prisma.category.update({ where: { id: category.id }, data: { isActive: true } });
    assert.equal(await prisma.user.count(), 0);
  });
  let browserPort;
  if (flags.includes('--browser')) {
    const reservation = createServer();
    await new Promise((ok, no) => { reservation.once('error', no); reservation.listen(0, '127.0.0.1', ok); });
    browserPort = reservation.address().port;
    await new Promise(ok => reservation.close(ok));
  }
  server = await startTestServer({ prisma, browserOrigins: browserPort ? [`http://localhost:${browserPort}`] : [] });
  const config = { mode: 'real', baseURL: server.url + '/api/v1', timeoutMs: 10000 };
  const bare = createServices(config); const passwordInput = randomBytes(24).toString('hex');
  const accounts = [], sessions = [];
  for (const label of ['A', 'B', 'C']) {
    accounts.push(await bare.auth.register({ displayName: 'Fictitious ' + label, email: label.toLowerCase() + '@example.test', password: passwordInput }));
  }
  function client(index, store = memoryStore()) {
    let refreshes = 0;
    const auth = createSessionTransport({ auth: bare.auth, source: 'real',
      readUser: token => createServices(config, { accessToken: () => token }).users.getMe() });
    const session = createSessionController({ auth: { ...auth, refresh: (...args) => { refreshes++; return auth.refresh(...args); } }, store });
    const api = createServices(config, { session });
    const result = { session, api, store, refreshes: () => refreshes,
      login: () => session.login({ email: accounts[index].email, password: passwordInput }) };
    sessions.push(result); return result;
  }
  let a = client(0); const b = client(1), c = client(2);
  await check('MOBILE-REAL-01', async () => {
    await Promise.all([a.login(), b.login(), c.login()]);
    assert.equal((await a.api.users.getMe()).id, accounts[0].id);
    const previous = await a.store.read();
    await Promise.all([a.session.refresh(), a.session.refresh(), a.session.refresh()]);
    assert.equal(a.refreshes(), 1); assert.notEqual(await a.store.read(), previous);
  });
  await check('MOBILE-REAL-02', async () => {
    // A new JS controller and the same injected store simulate a cold start.
    const restored = client(0, a.store);
    assert.equal(restored.session.getSnapshot().user, null); await restored.session.restore();
    assert.equal(restored.session.getSnapshot().user.id, accounts[0].id); a = restored;
  });
  let conversation, productId;
  await check('MOBILE-REAL-03', async () => {
    const category = await createCategory(prisma);
    const product = await createProduct(prisma, { sellerId: accounts[1].id, categoryId: category.id }, { price: '120.50' });
    productId = product.id;
    assert.equal((await a.api.products.get(product.id)).price, '120.50');
    assert.equal((await a.api.products.list({ categoryId: category.id, limit: 1 })).items[0].id, product.id);
    assert.ok((await a.api.categories.list()).items.some(item => item.id === category.id));
    assert.equal((await a.api.users.updateMe({ displayName: 'Updated fictitious A' })).displayName, 'Updated fictitious A');
    const opened = await Promise.all([a.api.conversations.create({ productId: product.id }), a.api.conversations.create({ productId: product.id })]);
    assert.equal(opened[0].id, opened[1].id); conversation = opened[0].id;
    assert.equal((await c.api.conversations.list()).items.length, 0);
    await assert.rejects(c.api.messages.list(conversation), e => e.kind === 'not_found');
  });
  const managers = [a, b, c].map(item => {
    const manager = createRealtimeManager({ session: item.session, configuration: () => config, createSocket: createSocketTransport });
    disposers.push(manager.acquire()); disposers.push(manager.watchConversation(conversation)); return manager;
  });
  const [ma, mb, mc] = managers;
  let controller;
  await check('MOBILE-REAL-04', async () => {
    await wait(() => ma.getSnapshot().joinedConversationId === conversation && mb.getSnapshot().joinedConversationId === conversation);
    await wait(() => mc.getSnapshot().status === 'error');
    controller = createConversationController({ conversationId: conversation, userId: accounts[0].id, source: 'real', manager: ma,
      createId: randomUUID, load: (query, signal) => a.api.messages.list(conversation, query, { signal }),
      send: (body, signal) => ma.sendMessage(conversation, body, { signal }) });
    disposers.push(a.session.registerPrivateCleanup(() => controller.dispose())); disposers.push(controller.acquireFocus());
    await wait(() => controller.getSnapshot().synchronized);
    controller.setDraft('Fictitious mobile message'); await controller.submit();
    await mb.sendMessage(conversation, { clientMessageId: randomUUID(), body: 'Fictitious other client' });
    await wait(() => controller.getSnapshot().contiguousSeq === 2);
    const key = randomUUID(), body = 'Fictitious idempotent REST';
    const first = await a.api.messages.send(conversation, { clientMessageId: key, body });
    const repeated = await a.api.messages.send(conversation, { clientMessageId: key, body });
    assert.deepEqual(repeated, first);
    await assert.rejects(a.api.messages.send(conversation, { clientMessageId: key, body: body + ' changed' }), e => e.kind === 'conflict');
  });
  await check('MOBILE-REAL-05', async () => {
    await wait(() => controller.getSnapshot().contiguousSeq === 3);
    ma.setForeground(false);
    for (let i = 0; i < 22; i++) await mb.sendMessage(conversation, { clientMessageId: randomUUID(), body: 'Fictitious gap ' + i });
    ma.setForeground(true);
    await wait(() => controller.getSnapshot().synchronized && controller.getSnapshot().contiguousSeq === 25);
    const canonical = (await a.api.messages.list(conversation, { afterSeq: 0, limit: 100 })).items;
    assert.deepEqual(controller.getSnapshot().messages, canonical);
    assert.deepEqual(canonical.map(m => m.seq), Array.from({ length: 25 }, (_, i) => i + 1));
    assert.equal(new Set(canonical.map(m => m.id)).size, 25);
    const persisted = await prisma.message.findMany({ where: { conversationId: conversation }, orderBy: { seq: 'asc' } });
    assert.deepEqual(persisted.map(m => m.id), canonical.map(m => m.id));
  });
  if (flags.includes('--team')) await check('TEAM-RUN', async () => {
    const raw = join(temporary, 'web-campaign.raw.json');
    const web = join(repository, 'web');
    if (!existsSync(join(web, 'node_modules/vitest/vitest.mjs'))) throw new Error('Web test dependencies missing');
    // Asynchronous child: the backend lives in this event loop and must keep serving.
    let diagnostic = '';
    const status = await new Promise(resolve => {
      const child = spawn(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', '--config',
        'vitest.integration.config.ts', '--reporter=json', '--outputFile=' + raw], {
        cwd: web, windowsHide: true, shell: false, stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000,
        env: { ...env, VITE_API_BASE_URL: config.baseURL, VITE_ALLOW_LOCAL_HTTP: 'true',
          TEAM_TEST_PASSWORD: passwordInput, TEAM_TEST_A_EMAIL: accounts[0].email,
          TEAM_TEST_B_EMAIL: accounts[1].email, TEAM_TEST_C_EMAIL: accounts[2].email,
          TEAM_TEST_PRODUCT_ID: productId, TEAM_TEST_CONVERSATION_ID: conversation },
      });
      const collect = chunk => { if (diagnostic.length < 20000) diagnostic += chunk.toString(); };
      child.stdout.on('data', collect); child.stderr.on('data', collect);
      child.once('error', () => resolve(-1)); child.once('close', code => resolve(code));
    });
    if (existsSync(raw)) {
      const result = JSON.parse(readFileSync(raw, 'utf8'));
      diagnostic += result.testResults.map(file => [file.message ?? '', ...file.assertionResults.flatMap(test => test.failureMessages ?? [])].join('\n')).join('\n');
      proof.webServiceCampaign = { passed: result.numPassedTests, failed: result.numFailedTests,
        transport: 'Actual Web services under Node with an in-memory cookie adapter; no browser UI or native cookie validation',
        assistantProvider: 'mock only; no external paid provider called',
        cases: result.testResults.flatMap(file => file.assertionResults.map(test => ({
          id: test.fullName.match(/TEAM-REAL-\d+/)?.[0], status: test.status,
        }))) };
      rmSync(raw);
    }
    if (status !== 0) {
      // Console diagnostics are redacted too; never retain child request data.
      const safe = diagnostic.replaceAll(passwordInput, '[REDACTED]')
        .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, '[DATABASE]')
        .replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]')
        .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[EMAIL]')
        .replace(/[A-Za-z0-9_-]{32,}(?:\.[A-Za-z0-9_-]+)*/g, '[REDACTED]');
      process.stdout.write(safe.slice(-6000) + '\n');
    }
    assert.equal(status, 0); assert.equal(proof.webServiceCampaign?.passed, 6);
    assert.equal(proof.webServiceCampaign?.failed, 0);
  });
  await check('MOBILE-REAL-06', async () => {
    const old = await a.session.authorize(a.session.scope());
    assert.equal((await a.session.logout()).revocation, 'confirmed');
    assert.equal(controller.getSnapshot().messages.length, 0); assert.equal(ma.getSnapshot().joinedConversationId, null);
    await assert.rejects(createServices(config, { accessToken: () => old.accessToken }).users.getMe(), e => e.kind === 'unauthorized');
    await a.session.login({ email: accounts[1].email, password: passwordInput });
    assert.equal((await a.api.users.getMe()).id, accounts[1].id); assert.equal(controller.getSnapshot().messages.length, 0);
  });
  await check('MOBILE-REAL-07', async () => {
    const store = memoryStore(); let savedProof;
    const auth = createSessionTransport({ auth: bare.auth, source: 'real', readUser: token => createServices(config, { accessToken: () => token }).users.getMe() });
    const session = createSessionController({ store, auth: { ...auth, logout: async () => { throw new ApiError('network'); } } });
    await session.login({ email: accounts[0].email, password: passwordInput }); savedProof = await store.read();
    const result = await session.logout(); assert.equal(result.revocation, 'unconfirmed');
    assert.equal(session.getSnapshot().user, null); assert.equal(await store.read(), null);
    // The injection above does not assert offline radio behavior. Revoke the real session now.
    await bare.auth.logout({ refreshToken: savedProof });
  });
  if (flags.includes('--browser')) await check('BROWSER-RUN', async () => {
    process.stdout.write('Run actual compiled Web and mobile service browser campaign\n');
    proof.browserCampaign = await runBrowserIntegration({ repository, temporary, apiURL: config.baseURL, port: browserPort,
      accounts, password: passwordInput, productId, conversationId: conversation, env });
    proof.realWebUiValidated = proof.browserCampaign.status === 'passed';
    assert.equal(proof.browserCampaign.status, 'passed');
  });
  for (const item of sessions) if (item.session.getSnapshot().user) await item.session.logout();
  proof.status = 'passed';
  if (flags.includes('--serve')) {
    process.stdout.write('Isolated test API: ' + config.baseURL + '\n');
    process.stdout.write('Register new fictitious accounts through the interfaces. No credentials are printed. Ctrl+C cleans up this cluster.\n');
    await new Promise(done => {
      const stop = () => { process.off('SIGINT', stop); process.off('SIGTERM', stop); done(); };
      process.once('SIGINT', stop); process.once('SIGTERM', stop);
    });
  }
} catch (error) {
  proof.status = proof.cases.some(item => item.status === 'failed') ? 'failed' : 'blocked';
  const safeCodes = new Set(['local_command_timeout', 'local_command_failed', 'state_deadline', 'assertion_failed', 'local_postgres_binary_missing']);
  proof.blocker = { stage, code: safeCodes.has(error.message) ? error.message : 'local_validation_failed' };
  if (typeof error.code === 'string' && /^[A-Z0-9_]{3,40}$/.test(error.code)) proof.blocker.diagnosticCode = error.code;
} finally {
  for (const dispose of disposers.reverse()) { try { dispose(); } catch { proof.cleanup.push({ resource: 'client', success: false }); } }
  if (server) { try { await server.close(); } catch { proof.cleanup.push({ resource: 'server', success: false }); } }
  if (prisma) { try { await prisma.$disconnect(); } catch { proof.cleanup.push({ resource: 'prisma', success: false }); } }
  let stopped = !pgStarted;
  if (pgStarted) {
    try { command(executable('pg_ctl'), ['-D', join(temporary, 'data'), '-m', 'immediate', '-w', '-t', '20', 'stop'], process.env, true); stopped = true; }
    catch { stopped = false; }
    proof.cleanup.push({ resource: 'isolated_postgres', success: stopped });
  }
  if (temporary && stopped) {
    const target = realpathSync(temporary), parent = realpathSync(tmpdir());
    if (target.startsWith(parent + sep) && basename(target).startsWith('marketplace-anas-validation-')) {
      try { rmSync(target, { recursive: true, force: true }); proof.cleanup.push({ resource: 'private_temp_files', success: true }); }
      catch { proof.cleanup.push({ resource: 'private_temp_files', success: false }); }
    } else proof.cleanup.push({ resource: 'private_temp_files', success: false });
  }
  if (proof.cleanup.some(item => !item.success)) proof.status = 'failed';
  proof.finishedAt = new Date().toISOString();
  proof.sourceSha256 = sourceSha256;
  proof.sourceChangedDuringRun = sourceFiles.some(file => hash(file) !== sourceSha256[file]);
  if (proof.sourceChangedDuringRun && proof.status === 'passed') {
    proof.status = 'failed'; proof.blocker = { stage: 'Source verification', code: 'source_changed_during_run' };
  }
  mkdirSync(dirname(output), { recursive: true }); writeFileSync(output, JSON.stringify(proof, null, 2) + '\n');
  process.stdout.write(JSON.stringify({ status: proof.status, casesPassed: proof.cases.filter(item => item.status === 'passed').length,
    blocker: proof.blocker, report: process.env.MARKETPLACE_VALIDATION_REPORT_DIR ? basename(output) : 'docs/anas/preuves/' + basename(output) }) + '\n');
  process.exitCode = proof.status === 'passed' ? 0 : 1;
}

function memoryStore() {
  let token = null;
  return { read: async () => token, write: async value => { token = value; }, clear: async () => { token = null; } };
}
