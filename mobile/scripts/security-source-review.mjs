import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve, relative, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const mobile = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repository = resolve(mobile, '..');
const files = [];
function collect(directory) {
  for (const item of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, item.name);
    if (item.isDirectory()) collect(path); else if (/\.[cm]?[jt]sx?$/.test(path)) files.push(path);
  }
}
collect(join(mobile, 'src')); collect(join(mobile, 'app')); collect(join(mobile, 'scripts'));
const findings = []; let parsedFiles = 0;
const secretPatterns = [/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/, /\bAKIA[0-9A-Z]{16}\b/, /\bgh[pousr]_[A-Za-z0-9]{30,}\b/,
  /\b(?:api[_-]?key|client[_-]?secret|password|accessToken|refreshToken)\s*[:=]\s*['"][^'"\s]{12,}['"]/i];
for (const path of files) {
  const text = readFileSync(path, 'utf8'); const file = relative(repository, path).replaceAll('\\', '/');
  const test = file.includes('/tests/') || file.endsWith('.test.mjs');
  const fixture = file.includes('/services/mock/');
  const scope = test ? 'test' : fixture ? 'fictitious_mock' : 'production_source';
  const add = (rule, pos, severity = 'review') => findings.push({ file, line: text.slice(0, pos).split('\n').length, rule, scope, severity });
  // Patterns produce candidates for human review, never a declaration of secret absence.
  for (const [i, line] of text.split('\n').entries()) if (secretPatterns.some(pattern => pattern.test(line))) {
    findings.push({ file, line: i + 1, rule: 'SECRET_LITERAL_CANDIDATE', scope, severity: scope === 'production_source' ? 'review' : 'fixture_review' });
  }
  if (file.includes('/scripts/')) continue;
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, path.endsWith('tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS); parsedFiles++;
  function visit(node) {
    if (!test && !fixture) {
      if (node.kind === ts.SyntaxKind.DebuggerStatement) add('DEBUGGER_STATEMENT', node.getStart(), 'block');
      if (ts.isCallExpression(node)) {
        const callee = node.expression.getText(source);
        if (/^console\./.test(callee)) add('PRODUCTION_CONSOLE', node.getStart(), 'block');
        if (/(?:AsyncStorage|localStorage|sessionStorage)\.(?:setItem|multiSet)/.test(callee)) add('ORDINARY_STORAGE_WRITE', node.getStart(), 'block');
        if (/^(?:eval|Function)$/.test(callee)) add('DYNAMIC_CODE', node.getStart(), 'block');
      }
      if (ts.isPropertyAssignment(node) && ((node.name.getText(source) === 'rejectUnauthorized' && node.initializer.kind === ts.SyntaxKind.FalseKeyword)
        || (node.name.getText(source) === 'NSAllowsArbitraryLoads' && node.initializer.kind === ts.SyntaxKind.TrueKeyword))) add('TLS_SETTING_REVIEW', node.getStart(), 'block');
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}
const config = JSON.parse(readFileSync(join(mobile, 'app.json'), 'utf8')).expo;
const configurationFiles = ['app.json', 'package.json', 'package-lock.json', 'tsconfig.json', 'jest.config.cjs'].map(name => join(mobile, name));
const proof = { schemaVersion: 1, generatedAt: new Date().toISOString(), scope: 'mobile source and declared configuration; no native execution',
  status: findings.some(f => f.severity === 'block') ? 'blocked' : 'manual_review_required', parsedFiles, findings,
  declaredPermissions: { android: config.android?.permissions ?? [], iosUsageKeys: Object.keys(config.ios?.infoPlist ?? {}).filter(key => key.endsWith('UsageDescription')),
    plugins: config.plugins, generatedManifestInspected: false },
  limits: ['Heuristic secret candidates, not Gitleaks', 'Targeted AST rules, not Semgrep or ESLint', 'No native storage, app binary, backup or certificate verification', 'No Git history scan'],
  sourceDigest: { algorithm: 'SHA-256', encoding: 'UTF-8 with CRLF normalized to LF', files: Object.fromEntries([...files, ...configurationFiles].sort((left, right) => left.localeCompare(right)).map(path => [relative(repository, path).replaceAll('\\', '/'), createHash('sha256').update(readFileSync(path, 'utf8').replace(/\r\n/g, '\n')).digest('hex')])) },
  redaction: 'Paths, line numbers, rules and hashes only; matched values and source lines are never written.' };
const output = join(repository, 'docs/anas/preuves/revue-securite-mobile-source.json'); mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, JSON.stringify(proof, null, 2) + '\n');
process.stdout.write(JSON.stringify({ status: proof.status, parsedFiles, candidates: findings.length, blocks: findings.filter(f => f.severity === 'block').length }) + '\n');
process.exitCode = findings.some(f => f.severity === 'block') ? 1 : 0;
