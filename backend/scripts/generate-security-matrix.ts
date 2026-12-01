// Writes docs/backend/security-matrix.md from the security matrix table
// (backend/tests/security/matrix/table.ts). Run from backend/:
//   npx tsx scripts/generate-security-matrix.ts
// tests/security/security-matrix-doc.test.ts fails when the file is stale.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { renderSecurityMatrix, SECURITY_MATRIX } from '../tests/security/matrix/table.js';

const SECURITY_MATRIX_DOC = fileURLToPath(new URL('../../docs/backend/security-matrix.md', import.meta.url));

writeFileSync(SECURITY_MATRIX_DOC, renderSecurityMatrix(SECURITY_MATRIX), 'utf8');
process.stdout.write(`wrote ${SECURITY_MATRIX_DOC} (${String(SECURITY_MATRIX.length)} rows)\n`);
