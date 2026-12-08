// docs/backend/security-matrix.md must equal the render of the matrix table
// (no database). Regenerate with: npx tsx scripts/generate-security-matrix.ts
// The CI container is built from ./backend and has no docs/ tree: the check is
// skipped there (loudly) and runs on every full checkout.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { renderSecurityMatrix, SECURITY_MATRIX } from './matrix/table.js';

const DOCS_DIR = fileURLToPath(new URL('../../../docs/backend/', import.meta.url));
const DOC = fileURLToPath(new URL('../../../docs/backend/security-matrix.md', import.meta.url));
const HAS_DOCS = existsSync(DOCS_DIR);
if (!HAS_DOCS) {
  process.stderr.write(
    `[security-matrix-doc] ${DOCS_DIR} not found (no docs/ tree): the security-matrix.md freshness check is SKIPPED; run it from a full checkout.\n`,
  );
}

describe('docs/backend/security-matrix.md', () => {
  it.skipIf(!HAS_DOCS)('equals renderSecurityMatrix(SECURITY_MATRIX)', () => {
    // A Windows checkout may turn LF into CRLF; the content is what matters.
    const committed = readFileSync(DOC, 'utf8').replace(/\r\n/g, '\n');
    expect(committed, 'stale security matrix: run `npx tsx scripts/generate-security-matrix.ts` from backend/').toBe(
      renderSecurityMatrix(SECURITY_MATRIX),
    );
  });
});
