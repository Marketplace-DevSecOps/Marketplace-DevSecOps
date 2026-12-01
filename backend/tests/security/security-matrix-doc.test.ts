// docs/backend/security-matrix.md must equal the render of the matrix table
// (no database). Regenerate with: npx tsx scripts/generate-security-matrix.ts
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { renderSecurityMatrix, SECURITY_MATRIX } from './matrix/table.js';

const DOC = fileURLToPath(new URL('../../../docs/backend/security-matrix.md', import.meta.url));

describe('docs/backend/security-matrix.md', () => {
  it('equals renderSecurityMatrix(SECURITY_MATRIX)', () => {
    // A Windows checkout may turn LF into CRLF; the content is what matters.
    const committed = readFileSync(DOC, 'utf8').replace(/\r\n/g, '\n');
    expect(committed, 'stale security matrix: run `npx tsx scripts/generate-security-matrix.ts` from backend/').toBe(
      renderSecurityMatrix(SECURITY_MATRIX),
    );
  });
});
