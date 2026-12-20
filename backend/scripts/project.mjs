/** Dependency-free project entry points. No cloud publication or private values in output. */
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const repository = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const envLines = values => Object.entries(values).map(([key, value]) => {
  if (!/^[A-Z_]+$/.test(key) || /[\r\n\0']/.test(String(value))) throw new Error('Unsupported local configuration');
  return `${key}='${value}'`;
}).join('\n') + '\n';

/** Create missing local files only. Existing private configuration is preserved. */
export function configureLocal(root = repository) {
  const created = [], preserved = [];
  const put = (path, values) => {
    const target = join(root, path);
    if (existsSync(target)) { preserved.push(path); return; }
    writeFileSync(target, '# Local development only. Never commit this file.\n' + envLines(values), { flag: 'wx', mode: 0o600 });
    created.push(path);
  };
  put('.env', { POSTGRES_USER: 'marketplace', POSTGRES_PASSWORD: randomBytes(32).toString('hex'),
    POSTGRES_DB: 'marketplace_dev', POSTGRES_TEST_DB: 'marketplace_test', POSTGRES_PORT: '5432', POSTGRES_TEST_PORT: '5433',
    JWT_ACCESS_SECRET: randomBytes(48).toString('hex') });
  const local = parseEnv(readFileSync(join(root, '.env'), 'utf8'));
  const names = ['POSTGRES_USER', 'POSTGRES_PASSWORD', 'POSTGRES_DB', 'POSTGRES_TEST_DB', 'POSTGRES_PORT', 'POSTGRES_TEST_PORT', 'JWT_ACCESS_SECRET'];
  if (names.some(name => !local[name])) throw new Error('Existing root .env is incomplete; check variable names in .env.example');
  const credential = value => encodeURIComponent(value).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16));
  const database = (port, name) => `postgresql://${credential(local.POSTGRES_USER)}:${credential(local.POSTGRES_PASSWORD)}@127.0.0.1:${port}/${credential(name)}`;
  put('backend/.env', { ...Object.fromEntries(names.map(name => [name, local[name]])), NODE_ENV: 'development', PORT: '3000', LOG_LEVEL: 'info',
    CORS_ORIGINS: 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:8081,http://127.0.0.1:8081', TRUST_PROXY: 'false',
    DATABASE_URL: database(local.POSTGRES_PORT, local.POSTGRES_DB), DATABASE_URL_MIGRATE: database(local.POSTGRES_PORT, local.POSTGRES_DB),
    DATABASE_URL_TEST: database(local.POSTGRES_TEST_PORT, local.POSTGRES_TEST_DB), ASSISTANT_MODE: 'mock' });
  put('web/.env.local', { VITE_API_BASE_URL: 'http://localhost:3000/api/v1', VITE_DEMO_MODE: 'false', VITE_ALLOW_LOCAL_HTTP: 'true' });
  put('mobile/.env.local', { EXPO_PUBLIC_API_MODE: 'real', EXPO_PUBLIC_API_URL: 'http://localhost:3000/api/v1',
    EXPO_PUBLIC_ALLOW_LOCAL_HTTP: 'true', EXPO_PUBLIC_API_TIMEOUT_MS: '15000' });
  return { created, preserved, apiMode: 'real', assistantProvider: 'mock', scope: 'local development only' };
}

function run(file, args, cwd = repository, extraEnv = {}) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(file, args, { cwd, windowsHide: true, shell: false, stdio: 'inherit', env: { ...process.env, ...extraEnv } });
    child.once('error', () => reject(new Error('Command could not start')));
    child.once('exit', code => code === 0 ? resolveRun() : reject(new Error('Command failed; see the preceding check')));
  });
}
const node = (folder, relative, args = [], env = {}) => run(process.execPath, [relative, ...args], join(repository, folder), env);
const npm = (folder, args) => {
  if (!process.env.npm_execpath) throw new Error('Run this command through npm from the repository root');
  return run(process.execPath, [process.env.npm_execpath, ...args], join(repository, folder));
};
async function check() {
  for (const folder of ['backend', 'mobile']) await npm(folder, ['run', 'typecheck']);
  await npm('backend', ['run', 'build']);
  await node('backend', 'node_modules/vitest/vitest.mjs', ['run', '--config', 'vitest.unit.config.ts']);
  await run(process.execPath, ['--test', '.github/scripts/wait-for-ci.test.mjs']);
  await npm('web', ['run', 'build']); await npm('web', ['test']);
  await npm('mobile', ['test', '--', '--watch=false']);
}
async function main(command) {
  if (command === 'configure') { process.stdout.write(JSON.stringify(configureLocal()) + '\n'); return; }
  if (command === 'install') {
    for (const folder of ['backend', 'web', 'mobile']) await npm(folder, ['ci', ...(folder === 'backend' ? [] : ['--ignore-scripts'])]);
    return;
  }
  if (command === 'check') return check();
  if (command === 'dev' || command === 'stack') {
    process.stdout.write(JSON.stringify(configureLocal()) + '\n');
    await run('docker', ['compose', 'config', '--quiet']);
    await run('docker', ['compose', 'build', ...(command === 'stack' ? ['backend', 'web', 'mobile'] : ['backend'])]);
    await run('docker', ['compose', 'up', '-d', '--wait', 'db-dev', 'db-test']);
    await run('docker', ['compose', 'run', '--rm', '--no-deps', 'backend', 'npm', 'run', 'db:migrate:deploy']);
    await run('docker', ['compose', 'run', '--rm', '--no-deps', 'backend', 'npm', 'run', 'db:init:categories']);
    await run('docker', ['compose', 'up', '-d', '--wait', ...(command === 'stack' ? ['backend', 'web', 'mobile'] : ['backend'])]);
    if (command === 'stack') return;
    // API lives in Docker; both host clients use its single loopback endpoint.
    const clients = [
      spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', 'localhost'], { cwd: join(repository, 'web'), stdio: 'inherit', windowsHide: true }),
      spawn(process.execPath, ['node_modules/expo/bin/cli', 'start', '--localhost', '--port', '8081'], { cwd: join(repository, 'mobile'), stdio: 'inherit', windowsHide: true,
        env: { ...process.env, EXPO_NO_TELEMETRY: '1', EXPO_NO_TELEMETRY_DETACH: '1' } }),
    ];
    const stop = () => { for (const client of clients) client.kill(); };
    process.once('SIGINT', stop); process.once('SIGTERM', stop);
    try { await Promise.all(clients.map(child => new Promise((ok, no) => { child.once('error', no); child.once('exit', code => code === 0 ? ok() : no(new Error('Development client stopped'))); }))); }
    finally { stop(); process.off('SIGINT', stop); process.off('SIGTERM', stop); }
    return;
  }
  throw new Error('Use npm run setup, configure:local, dev, stack:up or npm test');
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv[2]).catch(error => { process.stderr.write(error.message + '\n'); process.exitCode = 1; });
}
