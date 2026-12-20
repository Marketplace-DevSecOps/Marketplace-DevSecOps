// Security matrix visitor/A/B/C/admin (Phase 7, H7): one row per action,
// target and actor. Expected values come from the BOLA suites
// (products-bola, conversations-bola, messages-bola, realtime-auth) and
// tests/integration/conversations.test.ts; this table adds no new rule.
// security-matrix.test.ts runs every row; docs/backend/security-matrix.md is
// renderSecurityMatrix(SECURITY_MATRIX), written by
// scripts/generate-security-matrix.ts and checked by security-matrix-doc.test.ts.

export type Actor = 'visitor' | 'A' | 'B' | 'C' | 'admin';
export const ACTORS: readonly Actor[] = ['visitor', 'A', 'B', 'C', 'admin'];

/**
 * PA: A's active listing. PR: A's removed listing. PD: A's active listing that
 * the DELETE row of A removes (kept apart so PA stays active for every row).
 * AB: the conversation of B about PA. me: the caller's own scope (no id in the path).
 */
export type Target = 'PA' | 'PR' | 'PD' | 'AB' | 'me';

/** Values a client must never read in a response or acknowledgement of that actor. */
export type Leak = 'emailA' | 'PR' | 'AB' | 'messageAB';

/** HTTP: the status code. Socket.IO: 'ok' or the error code of the refusal. */
export type Expected = number | 'ok' | 'UNAUTHORIZED' | 'NOT_FOUND';

export interface MatrixRow {
  id: string;
  transport: 'http' | 'socket';
  action: string;
  target: Target;
  actor: Actor;
  expected: Expected;
  leakCheck: readonly Leak[];
}

/** Error code of each refusal status used in the matrix (neutral body). */
export const STATUS_CODES: Readonly<Record<number, string>> = {
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
};

/** A owns PA, PR, PD and takes part in AB; B takes part in AB; C and admin own nothing of A's. */
const LEAKS: Readonly<Record<Actor, readonly Leak[]>> = {
  visitor: ['emailA', 'PR', 'AB', 'messageAB'],
  A: [],
  B: ['emailA', 'PR'],
  C: ['emailA', 'PR', 'AB', 'messageAB'],
  admin: ['emailA', 'PR', 'AB', 'messageAB'],
};

interface Spec {
  transport: MatrixRow['transport'];
  action: string;
  target: Target;
  expected: Readonly<Record<Actor, Expected>>;
}

const SPECS: readonly Spec[] = [
  { transport: 'http', action: 'GET /products/{id}', target: 'PA', expected: { visitor: 200, A: 200, B: 200, C: 200, admin: 200 } },
  { transport: 'http', action: 'GET /products/{id}', target: 'PR', expected: { visitor: 404, A: 404, B: 404, C: 404, admin: 404 } },
  { transport: 'http', action: 'PATCH /products/{id}', target: 'PA', expected: { visitor: 401, A: 200, B: 404, C: 404, admin: 404 } },
  { transport: 'http', action: 'PATCH /products/{id}', target: 'PR', expected: { visitor: 401, A: 404, B: 404, C: 404, admin: 404 } },
  { transport: 'http', action: 'DELETE /products/{id}', target: 'PD', expected: { visitor: 401, A: 204, B: 404, C: 404, admin: 404 } },
  { transport: 'http', action: 'DELETE /products/{id}', target: 'PR', expected: { visitor: 401, A: 404, B: 404, C: 404, admin: 404 } },
  { transport: 'http', action: 'POST /products/{id}/images/upload-url', target: 'PA', expected: { visitor: 401, A: 201, B: 404, C: 404, admin: 404 } },
  { transport: 'http', action: 'POST /products/{id}/images/upload-url', target: 'PR', expected: { visitor: 401, A: 404, B: 404, C: 404, admin: 404 } },
  { transport: 'http', action: 'GET /users/me/products', target: 'me', expected: { visitor: 401, A: 200, B: 200, C: 200, admin: 200 } },
  { transport: 'http', action: 'GET /users/me', target: 'me', expected: { visitor: 401, A: 200, B: 200, C: 200, admin: 200 } },
  { transport: 'http', action: 'PATCH /users/me', target: 'me', expected: { visitor: 401, A: 200, B: 200, C: 200, admin: 200 } },
  // A cannot open a conversation about its own listing; B re-opens AB (200); C and admin open their own (201).
  { transport: 'http', action: 'POST /conversations', target: 'PA', expected: { visitor: 401, A: 403, B: 200, C: 201, admin: 201 } },
  { transport: 'http', action: 'POST /conversations', target: 'PR', expected: { visitor: 401, A: 404, B: 404, C: 404, admin: 404 } },
  { transport: 'http', action: 'GET /conversations', target: 'me', expected: { visitor: 401, A: 200, B: 200, C: 200, admin: 200 } },
  {
    transport: 'http',
    action: 'GET /conversations/{id}/messages',
    target: 'AB',
    expected: { visitor: 401, A: 200, B: 200, C: 404, admin: 404 },
  },
  {
    transport: 'http',
    action: 'POST /conversations/{id}/messages',
    target: 'AB',
    expected: { visitor: 401, A: 201, B: 201, C: 404, admin: 404 },
  },
  { transport: 'http', action: 'POST /assistant/chat', target: 'me', expected: { visitor: 401, A: 200, B: 200, C: 200, admin: 200 } },
  // A visitor has no token: the handshake is refused, so it never reaches join or send.
  { transport: 'socket', action: 'handshake', target: 'me', expected: { visitor: 'UNAUTHORIZED', A: 'ok', B: 'ok', C: 'ok', admin: 'ok' } },
  {
    transport: 'socket',
    action: 'conversation:join',
    target: 'AB',
    expected: { visitor: 'UNAUTHORIZED', A: 'ok', B: 'ok', C: 'NOT_FOUND', admin: 'NOT_FOUND' },
  },
  {
    transport: 'socket',
    action: 'message:send',
    target: 'AB',
    expected: { visitor: 'UNAUTHORIZED', A: 'ok', B: 'ok', C: 'NOT_FOUND', admin: 'NOT_FOUND' },
  },
];

export const SECURITY_MATRIX: readonly MatrixRow[] = SPECS.flatMap((spec) =>
  ACTORS.map((actor) => ({
    id: `${spec.transport} ${spec.action} ${spec.target} as ${actor}`,
    transport: spec.transport,
    action: spec.action,
    target: spec.target,
    actor,
    expected: spec.expected[actor],
    leakCheck: LEAKS[actor],
  })),
);

function cell(expected: Expected): string {
  if (typeof expected === 'number') {
    const code = STATUS_CODES[expected];
    return code === undefined ? String(expected) : `${String(expected)} ${code}`;
  }
  return expected;
}

/** Markdown of docs/backend/security-matrix.md: one line per action and target, one column per actor. */
export function renderSecurityMatrix(rows: readonly MatrixRow[]): string {
  const lines: string[] = [
    '# Security matrix: visitor, A, B, C, admin',
    '',
    '<!-- Generated by `npx tsx scripts/generate-security-matrix.ts` (from backend/) out of',
    '     backend/tests/security/matrix/table.ts. Do not edit by hand. -->',
    '',
    'Each cell is the answer the API gives to that actor, proved by `backend/tests/security/security-matrix.test.ts`',
    '(one test per cell, on a live HTTP + Socket.IO server and the test database). The doc test',
    '`backend/tests/security/security-matrix-doc.test.ts` fails when this file differs from the table.',
    'Spec: [Khanfaf_ELKHANFAF.md](../responsibilities/Khanfaf_ELKHANFAF.md) §9 (security tests: visitor/A/B/C/admin',
    'matrix, BOLA/IDOR on every route with an id) and §13 (acceptance criteria). Paths are relative to `/api/v1`.',
    '',
    'Actors:',
    '',
    '- **visitor**: no token (HTTP) and no `auth.accessToken` (Socket.IO).',
    '- **A**: seller, owner of PA, PR and PD, participant of AB.',
    '- **B**: buyer, participant of AB.',
    '- **C**: signed-in third party.',
    '- **admin**: signed-in user whose role is `ADMIN`. The role grants no implicit access: admin gets the same answers as C.',
    '',
    'Targets:',
    '',
    "- **PA**: A's active listing. **PR**: A's removed listing. **PD**: another active listing of A, removed by A's",
    '  `DELETE` row (so PA stays active for the other rows).',
    '- **AB**: the conversation of B with A about PA (holds a message of B).',
    "- **me**: the caller's own scope (no id in the path).",
    '',
    '| Transport | Action | Target | visitor | A | B | C | admin |',
    '|---|---|---|---|---|---|---|---|',
  ];
  const groups = new Map<string, MatrixRow[]>();
  for (const row of rows) {
    const key = `${row.transport}|${row.action}|${row.target}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  for (const group of groups.values()) {
    const [first] = group;
    if (first === undefined) continue;
    const cells = ACTORS.map((actor) => {
      const row = group.find((candidate) => candidate.actor === actor);
      return row === undefined ? 'n/a' : cell(row.expected);
    });
    const transport = first.transport === 'http' ? 'HTTP' : 'Socket.IO';
    lines.push(`| ${transport} | \`${first.action}\` | ${first.target} | ${cells.join(' | ')} |`);
  }
  lines.push(
    '',
    'HTTP cells give the status and, for a refusal, the error code of the neutral body',
    '`{ error: { code, message, correlationId } }`. Socket.IO cells give `ok` or the code of the refused handshake',
    '(`connect_error`) or acknowledgement. The BOLA suites (`products-bola`, `conversations-bola`, `messages-bola`,',
    '`realtime-auth`) also prove that a 404 for a resource of someone else equals the 404 for an unknown id.',
    '',
    'Leak checks: besides the expected answer, every response (body and headers) and acknowledgement of the actor must not contain:',
    '',
    '| Actor | Must not contain |',
    '|---|---|',
  );
  const leakNames: Record<Leak, string> = {
    emailA: "A's email",
    PR: 'the id of PR',
    AB: 'the id of AB',
    messageAB: 'the text of the message in AB',
  };
  for (const actor of ACTORS) {
    const leaks = rows.find((row) => row.actor === actor)?.leakCheck ?? [];
    lines.push(`| ${actor} | ${leaks.length === 0 ? 'nothing (owner and participant)' : leaks.map((leak) => leakNames[leak]).join(', ')} |`);
  }
  lines.push('');
  return lines.join('\n');
}
