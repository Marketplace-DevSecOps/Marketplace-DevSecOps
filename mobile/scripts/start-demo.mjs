import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demoPolicy } from './demo-policy.mjs';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const expoRoot = dirname(require.resolve('expo/package.json'));
const expoRequire = createRequire(resolve(expoRoot, 'package.json'));
const { parseProjectEnv } = expoRequire('@expo/env');
const args = process.argv.slice(2);
if (args.some(arg => !['--mock', '--localhost', '--web', '--max-workers=2'].includes(arg))) throw new Error('Unsupported demonstration option');
const parsed = parseProjectEnv(root, { mode: 'development', silent: true });
const env = { ...parsed.env, ...process.env, NODE_ENV: 'development', EXPO_NO_TELEMETRY: '1' };
if (args.includes('--mock')) env.EXPO_PUBLIC_API_MODE = 'mock';
const policy = demoPolicy(env);
if (policy.issues.length) {
  process.stderr.write(JSON.stringify({ status: 'blocked', issues: policy.issues }) + '\n'); process.exitCode = 1;
} else {
  process.stdout.write(policy.mode === 'mock' ? 'DEMONSTRATION FICTIVE : pas de serveur Socket.IO simule par ce mode.\n' : 'DEMONSTRATION REELLE : verifier API et reseau du telephone avant le parcours.\n');
  const child = spawn(process.execPath, [resolve(expoRoot, 'bin/cli'), 'start', '--go', args.includes('--localhost') ? '--localhost' : '--lan',
    ...(args.includes('--web') ? ['--web'] : []), ...(args.includes('--max-workers=2') ? ['--max-workers', '2'] : [])], { cwd: root, env, stdio: 'inherit', windowsHide: true });
  process.on('SIGINT', () => child.kill('SIGINT')); process.on('SIGTERM', () => child.kill('SIGTERM'));
  child.once('error', () => { process.stderr.write('Metro start failed.\n'); process.exitCode = 1; });
  child.once('exit', code => { process.exitCode = code ?? 1; });
}
