import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { ESLint } from '../backend/node_modules/eslint/lib/api.js';

const paths = readFileSync(0, 'utf8').split('\0');
for (const project of ['backend', 'web']) {
  const eslint = new ESLint({
    cwd: resolve(project),
    ...(project === 'web' && { overrideConfigFile: resolve('backend/eslint.web.mjs') }),
  });
  const formatter = await eslint.loadFormatter('stylish');
  for (const path of paths.filter(p => p.startsWith(project + '/') && /\.[cm]?[jt]sx?$/.test(p))) {
    const source = execFileSync('git', ['show', ':' + path], { encoding: 'utf8' });
    const results = await eslint.lintText(source, { filePath: resolve(path) });
    if (results.some(r => r.errorCount)) {
      process.stderr.write(formatter.format(results));
      process.exitCode = 1;
    }
  }
}
