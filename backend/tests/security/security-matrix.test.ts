// Runs every row of the visitor/A/B/C/admin security matrix (Phase 7, H7) on
// one live HTTP + Socket.IO server. See tests/security/matrix/table.ts and the
// generated docs/backend/security-matrix.md.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { InMemoryMediaStorage } from '../../src/modules/media/media.fake.js';
import { mobileLogin, registerUser } from '../helpers/auth.js';
import { openConversationId, publishProduct, sendMessage } from '../helpers/messaging.js';
import type { Member } from '../helpers/products.js';
import { ack, connectSocket, startTestServer, type TestServer } from '../helpers/realtime.js';
import { createCategory, createTestPrisma, truncateAll } from '../helpers/testDb.js';
import { ACTORS, SECURITY_MATRIX, STATUS_CODES, type Actor, type Leak, type MatrixRow, type Target } from './matrix/table.js';

const prisma = createTestPrisma();
const ERROR_KEYS = ['code', 'correlationId', 'message'];
const PRIVATE_TEXT = `Rendez-vous privé ${randomUUID()}`;
const EMAIL_A = `seller-a-${randomUUID()}@example.test`;

let server: TestServer;
let members: Record<Exclude<Actor, 'visitor'>, Member>;
let ids: Record<Exclude<Target, 'me'>, string>;

async function member(displayName: string, email?: string): Promise<Member> {
  const user = await registerUser(server.app, { displayName, ...(email === undefined ? {} : { email }) });
  const { accessToken } = await mobileLogin(server.app, user.email);
  return { user, accessToken, auth: { Authorization: `Bearer ${accessToken}` } };
}

function idOf(target: Target): string {
  if (target === 'me') throw new Error('target "me" has no id');
  return ids[target];
}

function leakValue(leak: Leak): string {
  switch (leak) {
    case 'emailA':
      return EMAIL_A;
    case 'PR':
      return ids.PR;
    case 'AB':
      return ids.AB;
    case 'messageAB':
      return PRIVATE_TEXT;
  }
}

function expectNoLeak(row: MatrixRow, exposed: string): void {
  for (const leak of row.leakCheck) {
    expect(exposed, `${row.id} leaks ${leak}`).not.toContain(leakValue(leak));
  }
}

async function bodyFor(row: MatrixRow): Promise<object | undefined> {
  switch (row.action) {
    case 'PATCH /products/{id}': {
      const { version } = await prisma.product.findUniqueOrThrow({ where: { id: idOf(row.target) }, select: { version: true } });
      return { version, title: `Matrice ${row.actor}` };
    }
    case 'POST /products/{id}/images/upload-url':
      return { contentType: 'image/png', sizeBytes: 1000 };
    case 'PATCH /users/me':
      return { displayName: `Matrice ${row.actor}` };
    case 'POST /conversations':
      return { productId: idOf(row.target) };
    case 'POST /conversations/{id}/messages':
      return { clientMessageId: randomUUID(), body: `Matrice ${row.actor}` };
    case 'POST /assistant/chat':
      return { message: 'Je cherche une lampe' };
    default:
      return undefined;
  }
}

async function runHttp(row: MatrixRow): Promise<void> {
  const [method = '', template = ''] = row.action.split(' ');
  const path = `/api/v1${template.replace('{id}', () => idOf(row.target))}`;
  const agent = request(server.app);
  let req: request.Test;
  switch (method) {
    case 'GET':
      req = agent.get(path);
      break;
    case 'POST':
      req = agent.post(path);
      break;
    case 'PATCH':
      req = agent.patch(path);
      break;
    case 'DELETE':
      req = agent.delete(path);
      break;
    default:
      throw new Error(`unknown method in ${row.action}`);
  }
  if (row.actor !== 'visitor') req = req.set(members[row.actor].auth);
  const body = await bodyFor(row);
  const res = await (body === undefined ? req : req.send(body));

  expect(res.status, row.id).toBe(row.expected);
  if (res.status >= 400) {
    expect(Object.keys(res.body as object)).toEqual(['error']);
    expect(Object.keys(res.body.error as object).sort()).toEqual(ERROR_KEYS);
    expect(res.body.error.code).toBe(STATUS_CODES[res.status]);
  }
  expectNoLeak(row, JSON.stringify({ body: res.body as unknown, headers: res.headers }));
}

async function runSocket(row: MatrixRow): Promise<void> {
  if (row.actor === 'visitor') {
    const refused = await connectSocket(server.url, undefined).then(
      () => {
        throw new Error('the handshake was accepted');
      },
      (err: unknown) => err as Error & { data?: { error?: Record<string, unknown> } },
    );
    const error = refused.data?.error;
    expect(Object.keys(error ?? {}).sort()).toEqual(ERROR_KEYS);
    expect(error?.code).toBe(row.expected);
    expectNoLeak(row, JSON.stringify(refused.data));
    return;
  }
  const socket = await connectSocket(server.url, members[row.actor].accessToken);
  try {
    if (row.action === 'handshake') {
      expect(socket.connected).toBe(true);
      expect(row.expected).toBe('ok');
      return;
    }
    const result =
      row.action === 'conversation:join'
        ? await ack(socket, 'conversation:join', { conversationId: idOf(row.target) })
        : await ack(socket, 'message:send', {
            conversationId: idOf(row.target),
            clientMessageId: randomUUID(),
            body: `Matrice socket ${row.actor}`,
          });
    if (row.expected === 'ok') {
      expect(result.ok, row.id).toBe(true);
    } else {
      expect(result.ok, row.id).toBe(false);
      if (!result.ok) {
        expect(Object.keys(result.error).sort()).toEqual(ERROR_KEYS);
        expect(result.error.code).toBe(row.expected);
      }
    }
    expectNoLeak(row, JSON.stringify(result));
  } finally {
    socket.disconnect();
  }
}

beforeAll(async () => {
  await prisma.$connect();
  await truncateAll(prisma);
  server = await startTestServer({ prisma, media: new InMemoryMediaStorage() });
  const a = await member('Vendeur A', EMAIL_A);
  const b = await member('Acheteur B');
  const c = await member('Tiers C');
  const admin = await member('Admin');
  await prisma.user.update({ where: { id: admin.user.id }, data: { role: 'ADMIN' } });
  members = { A: a, B: b, C: c, admin };

  const category = await createCategory(prisma);
  const PA = await publishProduct(server.app, a, category.id, { title: 'Lampe matrice A' });
  const PR = await publishProduct(server.app, a, category.id, { title: 'Lampe retirée A' });
  const PD = await publishProduct(server.app, a, category.id, { title: 'Lampe à retirer A' });
  expect((await request(server.app).delete(`/api/v1/products/${PR}`).set(a.auth)).status).toBe(204);
  const AB = await openConversationId(server.app, b, PA);
  expect((await sendMessage(server.app, b, AB, { clientMessageId: randomUUID(), body: PRIVATE_TEXT })).status).toBe(201);
  ids = { PA, PR, PD, AB };
});

afterAll(async () => {
  await server.close();
  await truncateAll(prisma);
  await prisma.$disconnect();
});

describe('security matrix visitor/A/B/C/admin (Phase 7)', { timeout: 20_000 }, () => {
  it('covers every actor for every action, and gives admin exactly the answers of C', () => {
    const groups = new Map<string, MatrixRow[]>();
    for (const row of SECURITY_MATRIX) {
      const key = `${row.transport} ${row.action} ${row.target}`;
      groups.set(key, [...(groups.get(key) ?? []), row]);
    }
    for (const [key, rows] of groups) {
      expect(rows.map((row) => row.actor), key).toEqual([...ACTORS]);
      const answer = (actor: Actor) => rows.find((row) => row.actor === actor)?.expected;
      expect(answer('admin'), key).toEqual(answer('C'));
    }
    expect(new Set(SECURITY_MATRIX.map((row) => row.id)).size).toBe(SECURITY_MATRIX.length);
  });

  it.each(SECURITY_MATRIX.map((row) => [row.id, row] as const))('%s', async (_id, row) => {
    await (row.transport === 'http' ? runHttp(row) : runSocket(row));
  });

  it('left PA active and A still sees PR and PD as removed in its own listings', async () => {
    const own = await request(server.app).get('/api/v1/users/me/products').set(members.A.auth).query({ limit: 100 });
    const byId = new Map((own.body.items as { id: string; status: string }[]).map((item) => [item.id, item.status]));
    expect(byId.get(ids.PA)).toBe('ACTIVE');
    expect(byId.get(ids.PR)).toBe('REMOVED');
    expect(byId.get(ids.PD)).toBe('REMOVED');
  });
});
