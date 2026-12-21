import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';

const paths = readFileSync(0, 'utf8').split('\0');
for (const project of ['backend', 'web']) {
  const staged = paths.filter(p => p.startsWith(project + '/') && /\.[cm]?[jt]sx?$/.test(p));
  if (!staged.length) continue;
  const { ESLint } = createRequire(resolve(project, 'package.json'))('eslint');
  const eslint = new ESLint({ cwd: resolve(project) });
  const formatter = await eslint.loadFormatter('stylish');
  for (const path of staged) {
    const source = execFileSync('git', ['show', ':' + path], { encoding: 'utf8' });
    const results = await eslint.lintText(source, { filePath: resolve(path) });
    if (results.some(r => r.errorCount)) {
      process.stderr.write(formatter.format(results));
      process.exitCode = 1;
    }
  }
}
