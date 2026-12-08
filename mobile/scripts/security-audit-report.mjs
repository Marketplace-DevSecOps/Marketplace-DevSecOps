import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const mobile = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(mobile, '../docs/anas/preuves/revue-securite-mobile-audit.json');
let data; let exitCode = null;
try {
  const input = process.argv.indexOf('--input');
  if (input >= 0) data = JSON.parse(readFileSync(resolve(mobile, process.argv[input + 1]), 'utf8').replace(/^\uFEFF/, ''));
  else {
    if (!process.env.npm_execpath) throw new Error('Run through npm');
    const result = spawnSync(process.execPath, [process.env.npm_execpath, 'audit', '--json', '--fetch-retries=0', '--fetch-timeout=20000'],
      { cwd: mobile, encoding: 'utf8', timeout: 60000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 });
    exitCode = result.status; data = JSON.parse(result.stdout);
  }
} catch { data = null; }
const usable = data?.metadata?.vulnerabilities && !data.error;
const proof = { generatedAt: new Date().toISOString(), tool: 'npm audit', exitCode,
  status: !usable ? 'blocked' : data.metadata.vulnerabilities.total ? 'alerts' : 'passed',
  counts: usable ? data.metadata.vulnerabilities : null,
  alerts: usable ? Object.entries(data.vulnerabilities ?? {}).map(([name, v]) => ({ name, severity: v.severity,
    direct: v.isDirect, range: v.range, fixAvailable: v.fixAvailable,
    advisories: v.via.filter(item => typeof item !== 'string').map(item => ({ url: item.url, range: item.range })) })) : [],
  limits: ['Dated npm database query, not a guarantee of absence of unknown vulnerabilities', 'No native dependency or binary scan'],
  redaction: 'No registry credentials, environment, raw command output or local paths included.' };
mkdirSync(dirname(output), { recursive: true }); writeFileSync(output, JSON.stringify(proof, null, 2) + '\n');
process.stdout.write(JSON.stringify({ status: proof.status, counts: proof.counts }) + '\n');
process.exitCode = proof.status === 'passed' ? 0 : 1;
