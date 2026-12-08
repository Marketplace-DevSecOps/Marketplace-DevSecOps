import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, mkdirSync, mkdtempSync, copyFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demoPolicy } from './demo-policy.mjs';

const mobile = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repository = resolve(mobile, '..'); const require = createRequire(import.meta.url);
const expoRoot = dirname(require.resolve('expo/package.json')); const expoRequire = createRequire(join(expoRoot, 'package.json'));
const parsed = expoRequire('@expo/env').parseProjectEnv(mobile, { mode: 'development', silent: true });
const env = { ...parsed.env, ...process.env }; const policy = demoPolicy(env);
const flags = new Set(process.argv.slice(2));
if ([...flags].some(flag => !['--install', '--metro', '--network'].includes(flag))) throw new Error('Unknown preflight option');
const sdkCandidates = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT,
  process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Android/Sdk'),
  process.env.USERPROFILE && join(process.env.USERPROFILE, 'AppData/Local/Android/Sdk')].filter(Boolean);
const sdk = sdkCandidates.find(path => existsSync(path)) ?? sdkCandidates[0] ?? join(mobile, '.expo/sdk-not-found');
const rnVersions = readFileSync(join(mobile, 'node_modules/react-native/gradle/libs.versions.toml'), 'utf8');
const version = key => rnVersions.match(new RegExp('^' + key + ' = "([^"\\r\\n]+)"', 'm'))?.[1] ?? null;
const required = { platform: version('compileSdk'), buildTools: version('buildTools'), ndk: version('ndkVersion') };
const run = (command, args, options = {}) => spawnSync(command, args, { cwd: mobile, encoding: 'utf8', windowsHide: true, timeout: 15000, ...options });
const adb = join(sdk, 'platform-tools/adb.exe'); const emulator = join(sdk, 'emulator/emulator.exe');
const devices = existsSync(adb) ? run(adb, ['devices', '-l']) : null;
const avds = existsSync(emulator) ? run(emulator, ['-list-avds']) : null;
const native = { os: process.platform, sdkDetected: existsSync(sdk), required,
  platformPresent: existsSync(join(sdk, 'platforms/android-' + required.platform)),
  buildToolsPresent: existsSync(join(sdk, 'build-tools/' + required.buildTools)),
  ndkPresent: existsSync(join(sdk, 'ndk/' + required.ndk)),
  devices: devices?.status === 0 ? devices.stdout.split(/\r?\n/).filter(line => /^\S+\s+device(?:\s|$)/.test(line)).length : null,
  avds: avds?.status === 0 ? avds.stdout.split(/\r?\n/).filter(Boolean).length : null,
  deviceInspectionExit: devices?.status ?? null, avdInspectionExit: avds?.status ?? null,
  javaHomeSet: !!process.env.JAVA_HOME, nativeBuildExecuted: false };
const lockBefore = readFileSync(join(mobile, 'package-lock.json'));
const lock = JSON.parse(lockBefore); const manifest = JSON.parse(readFileSync(join(mobile, 'package.json'), 'utf8'));
const direct = { ...manifest.dependencies, ...manifest.devDependencies };
const directModulesMatchLock = Object.keys(direct).every(name => {
  try { return JSON.parse(readFileSync(join(mobile, 'node_modules', name, 'package.json'), 'utf8')).version === lock.packages['node_modules/' + name]?.version; }
  catch { return false; }
});
const directDeclarationsMatchLock = ['dependencies', 'devDependencies', 'engines'].every(key =>
  JSON.stringify(manifest[key]) === JSON.stringify(lock.packages[''][key]));
const proof = { schemaVersion: 1, generatedAt: new Date().toISOString(), node: process.version,
  demoType: 'Local Metro + Expo Go; development only', native,
  configuration: { mode: policy.mode, issues: policy.issues, apiConfigured: !!env.EXPO_PUBLIC_API_URL,
    socketSharesApiOrigin: !!policy.socketOrigin, socketPath: policy.socketPath,
    publicKeysOnly: !policy.issues.includes('UNAPPROVED_PUBLIC_KEY'), releaseBuild: false },
  dependencies: { lockPresent: true, directDeclarationsMatchLock, directModulesMatchLock, npmCiExecuted: false, installedInIsolation: false, lockUnchanged: null },
  metro: { executed: false, statusEndpoint: false, androidManifestServed: false, cleanup: null },
  network: { executed: false, from: 'Windows host only', deviceNetworkTested: false },
  notExecuted: ['Native app/build', 'SecureStore on device', 'Actual device UI journey', 'Store/cloud publication'],
  redaction: 'No credentials, environment values, device serial numbers, IP addresses, raw logs or API payloads retained.' };
mkdirSync(join(mobile, '.expo'), { recursive: true });
if (flags.has('--install')) {
  // Keep a second package manifest outside Metro/Jest's project tree.
  const directory = mkdtempSync(join(tmpdir(), 'marketplace-demo-dependencies-'));
  copyFileSync(join(mobile, 'package.json'), join(directory, 'package.json'));
  copyFileSync(join(mobile, 'package-lock.json'), join(directory, 'package-lock.json'));
  if (process.env.npm_execpath) {
    process.stdout.write('Verify npm ci in disposable directory\n');
    const result = run(process.execPath, [process.env.npm_execpath, 'ci', '--ignore-scripts', '--no-audit', '--no-fund', '--fetch-retries=0', '--fetch-timeout=10000'],
      { cwd: directory, timeout: 90000, maxBuffer: 2 * 1024 * 1024 });
    Object.assign(proof.dependencies, { npmCiExecuted: true, exitCode: result.status, installedInIsolation: result.status === 0,
      scriptsIgnored: true, timedOut: result.error?.code === 'ETIMEDOUT',
      failureCode: result.status === 0 ? null : result.error?.code === 'ETIMEDOUT' ? 'ETIMEDOUT'
        : (result.stderr ?? '').match(/\b(?:EPERM|EACCES|ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENETUNREACH|EUSAGE)\b/)?.[0] ?? 'UNCLASSIFIED' });
  }
  proof.dependencies.lockUnchanged = lockBefore.equals(readFileSync(join(mobile, 'package-lock.json')));
  // Disposable package files contain no secrets. No recursive removal or shared module edits.
}
if (flags.has('--metro')) {
  process.stdout.write('Check local Metro host (no device)\n');
  const listener = createServer(); await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
  const port = listener.address().port; await new Promise(resolve => listener.close(resolve));
  // Expo SDK 58 treats --offline as a host choice; do not combine --localhost.
  const child = spawn(process.execPath, [join(expoRoot, 'bin/cli'), 'start', '--go', '--offline', '--port', String(port)],
    { cwd: mobile, env: { ...process.env, NODE_ENV: 'development', CI: '1', EXPO_OFFLINE: '1', EXPO_NO_TELEMETRY: '1', EXPO_NO_DOTENV: '1', EXPO_PUBLIC_API_MODE: 'mock' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let startupOutput = ''; const collect = chunk => { startupOutput = (startupOutput + chunk.toString()).slice(-16000); };
  child.stdout.on('data', collect); child.stderr.on('data', collect);
  let spawnFailed = false; child.on('error', () => { spawnFailed = true; }); proof.metro.executed = true;
  try {
    const deadline = Date.now() + 60000;
    while (Date.now() < deadline && child.exitCode === null && !spawnFailed) {
      try {
        const status = await fetch('http://localhost:' + port + '/status', { signal: AbortSignal.timeout(1000) });
        proof.metro.statusEndpoint = status.ok && (await status.text()).includes('packager-status:running');
        if (proof.metro.statusEndpoint) {
          const result = await fetch('http://localhost:' + port + '/', { headers: { 'expo-platform': 'android', accept: 'application/expo+json' }, signal: AbortSignal.timeout(15000) });
          const manifest = result.ok ? await result.json() : null;
          proof.metro.androidManifestServed = !!manifest?.launchAsset?.url; break;
        }
      } catch { /* Bounded readiness wait; never retain raw transport errors. */ }
      await new Promise(resolve => setTimeout(resolve, 300));
    }
  } finally {
    proof.metro.startupCode = startupOutput.match(/\b(?:EACCES|EPERM|EADDRINUSE|ENOSPC|ENOTFOUND|MODULE_NOT_FOUND)\b/)?.[0] ?? null;
    if (child.exitCode !== null || spawnFailed) proof.metro.cleanup = true;
    else {
      // Metro's workers belong to this Node host. Stop only our own child and
      // require its exit; taskkill /T can stall in restricted Windows sessions.
      const exited = new Promise(resolve => child.once('exit', () => resolve(true)));
      const signalled = child.kill('SIGTERM');
      proof.metro.cleanup = signalled && await Promise.race([exited,
        new Promise(resolve => { const timer = setTimeout(() => resolve(false), 2000); timer.unref(); })]);
      if (!proof.metro.cleanup) { child.stdout.destroy(); child.stderr.destroy(); child.unref(); }
    }
  }
}
if (flags.has('--network')) {
  if (policy.mode !== 'real' || policy.issues.length) proof.network.reason = 'valid_real_configuration_required';
  else {
    proof.network.executed = true;
    try {
      const url = env.EXPO_PUBLIC_API_URL.replace(/\/$/, '');
      const rest = await fetch(url + '/categories', { signal: AbortSignal.timeout(5000), redirect: 'error' });
      proof.network.apiStatus = rest.status;
      const wireUrl = new URL('/socket.io/?EIO=4&transport=polling', policy.socketOrigin);
      const response = await fetch(wireUrl, { signal: AbortSignal.timeout(5000), redirect: 'error' });
      const raw = await response.text(); const opened = response.ok && raw.startsWith('0{') ? JSON.parse(raw.slice(1)) : null;
      proof.network.engineIoOpen = !!opened?.sid; proof.network.authenticatedSocketValidated = false;
      if (opened?.sid) {
        // Engine.IO v4 session ids are 20-character base64url values. Reject
        // unexpected server data before using it in a request URL.
        if (typeof opened.sid !== 'string' || !/^[A-Za-z0-9_-]{20}$/.test(opened.sid)) {
          throw new Error('Invalid Engine.IO session id');
        }
        const closeUrl = new URL('/socket.io/', policy.socketOrigin);
        closeUrl.searchParams.set('EIO', '4');
        closeUrl.searchParams.set('transport', 'polling');
        closeUrl.searchParams.set('sid', opened.sid);
        await fetch(closeUrl, { method: 'POST', body: '1', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(5000) });
      }
    } catch { proof.network.reason = 'network_or_certificate_error'; }
  }
}
proof.packageLockSha256 = createHash('sha256').update(lockBefore).digest('hex');
proof.dependencies.lockUnchanged = lockBefore.equals(readFileSync(join(mobile, 'package-lock.json')));
const output = join(repository, 'docs/anas/preuves/demo-mobile-preflight.json'); mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, JSON.stringify(proof, null, 2) + '\n');
process.stdout.write(JSON.stringify({ nativeBuild: 'not_executed', devices: native.devices, npmCi: proof.dependencies.installedInIsolation, metro: proof.metro }) + '\n');
process.exitCode = !directDeclarationsMatchLock || !directModulesMatchLock || (flags.has('--install') && !proof.dependencies.installedInIsolation) || (flags.has('--metro') && (!proof.metro.statusEndpoint || !proof.metro.androidManifestServed || !proof.metro.cleanup)) || policy.issues.length ? 1 : 0;
