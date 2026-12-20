import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { normalizeLcov } from './normalize-coverage.mjs';

test('coverage paths identify the correct application across Docker, Linux and Windows', t => {
  const root = mkdtempSync(join(tmpdir(), 'marketplace-lcov-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const files = ['backend/src/index.ts', 'mobile/src/index.ts', 'web/src/index.ts',
    'mobile/src/tests/helper.ts', '.github/scripts/wait-for-ci.mjs'];
  for (const file of files) {
    mkdirSync(join(root, file, '..'), { recursive: true });
    writeFileSync(join(root, file), 'fixture');
  }
  const report = source => `TN:\nSF:${source}\nDA:1,2\nLF:1\nLH:1\nend_of_record\n`;
  for (const [component, source] of [['backend', '/app/src/index.ts'], ['mobile', 'src/index.ts'],
    ['web', '/home/runner/work/project/project/web/src/index.ts'], ['web', 'web/src/index.ts'],
    ['mobile', 'C:\\project\\mobile\\src\\index.ts']]) {
    assert.match(normalizeLcov(report(source), component, root), new RegExp(`SF:${component}/src/index.ts\\nDA:1,2`));
  }
  assert.match(normalizeLcov(report('C:\\project\\.github\\scripts\\wait-for-ci.mjs'), 'ops', root), /SF:\.github\/scripts\/wait-for-ci.mjs/);
  assert.equal(normalizeLcov(report('src/tests/helper.ts'), 'mobile', root), '');
  assert.equal(normalizeLcov(report('/app/src/generated/prisma/client.ts'), 'backend', root), '');
  assert.throws(() => normalizeLcov(report('missing.ts'), 'web', root), /does not exist/);
  assert.throws(() => normalizeLcov(report('../backend/src/index.ts'), 'web', root), /does not exist/);
  assert.throws(() => normalizeLcov('DA:1,1\nend_of_record', 'web', root), /no source/);
  assert.throws(() => normalizeLcov('', 'unknown', root), /Unknown/);
});
