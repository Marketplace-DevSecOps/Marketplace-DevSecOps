import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const testFile = /(?:^|\/)(?:tests?|__tests__)\/|\.(?:test|spec)\.[^/]+$|(?:^|\/)test_[^/]+\.py$/i;

export function normalizeLcov(text, component, base = root) {
  if (!['backend', 'mobile', 'web', 'ops'].includes(component)) throw new Error('Unknown coverage component');
  return text.split('end_of_record').filter(record => record.trim()).map(record => {
    const match = /^SF:(.+)$/m.exec(record);
    if (!match) throw new Error('Coverage record has no source file');
    let source = match[1].trim().replaceAll('\\', '/');
    if (component === 'ops') {
      const marker = source.indexOf('.github/');
      if (marker >= 0) source = source.slice(marker);
    } else {
      const marker = source.lastIndexOf(`/${component}/`);
      if (marker >= 0) source = source.slice(marker + 1);
      else if (source.startsWith('/app/')) source = `${component}/${source.slice(5)}`;
      else if (!source.startsWith(`${component}/`)) source = `${component}/${source}`;
    }
    // Prisma output is already excluded from Sonar and is absent in the scan job.
    if (source.startsWith('backend/src/generated/')) return '';
    if (source.split('/').includes('..') || !existsSync(resolve(base, source))) {
      throw new Error('Coverage source does not exist in this checkout');
    }
    if (testFile.test(source)) return '';
    return record.replace(/^SF:.+$/m, `SF:${source}`).trim() + '\nend_of_record\n';
  }).join('');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const component of ['backend', 'mobile', 'web', 'ops']) {
    const path = resolve(root, component === 'ops' ? 'coverage/ops/lcov.info' : `${component}/coverage/lcov.info`);
    writeFileSync(path, normalizeLcov(readFileSync(path, 'utf8'), component));
  }
}
