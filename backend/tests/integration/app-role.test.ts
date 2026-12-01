// Least-privilege application role (spec section 7, docs/backend/db-roles.md):
// prisma/sql/app-role.sql applied to the test database, then
// - marketplace_app can read and write rows but every DDL, TRUNCATE, access to
//   _prisma_migrations, temporary table and schema creation fails with 42501;
// - re-applying the script is idempotent;
// - a representative REST, Socket.IO and assistant flow works as marketplace_app.
// Fixtures and truncateAll keep using the owner client: TRUNCATE is denied to
// the app role by design, so the whole suite cannot run as that role (D13).
import { randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { applyAppRoleSql, appRoleUrl, APP_ROLE } from '../helpers/appRole.js';
import { CHAT_PATH } from '../helpers/assistant.js';
import { mobileLogin, registerUser, webCookieRequest, webLogin, setCookies } from '../helpers/auth.js';
import { listConversations, listMessages, openConversationId, publishProduct, sendMessage } from '../helpers/messaging.js';
import { signIn } from '../helpers/products.js';
import { ack, connectSocket, startTestServer, waitForEvent, type TestServer } from '../helpers/realtime.js';
import { buildTestApp } from '../helpers/testApp.js';
import { createCategory, createTestPrisma, testDatabaseUrl, truncateAll } from '../helpers/testDb.js';

const OWNER_URL = testDatabaseUrl();
const PASSWORD = randomBytes(24).toString('hex');
const APP_URL = appRoleUrl(OWNER_URL, PASSWORD);

/** Owner client: fixtures, truncation and assertions. */
const prisma = createTestPrisma();
/** The API's client, connected as marketplace_app. */
const appPrisma = createTestPrisma(APP_URL);

async function withClient<T>(url: string, run: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

/** 'ok', or the SQLSTATE the statement failed with. */
async function outcome(client: pg.Client, sql: string): Promise<string> {
  try {
    await client.query(sql);
    return 'ok';
  } catch (err) {
    return (err as { code?: string }).code ?? 'unknown';
  }
}

function tableGrants(client: pg.Client) {
  return client
    .query<{ table_name: string; privilege_type: string }>(
      `SELECT table_name, privilege_type FROM information_schema.role_table_grants
       WHERE grantee = $1 ORDER BY table_name, privilege_type`,
      [APP_ROLE],
    )
    .then((res) => res.rows);
}

beforeAll(async () => {
  await applyAppRoleSql(OWNER_URL, PASSWORD);
  await prisma.$connect();
});

beforeEach(async () => {
  await truncateAll(prisma);
});

afterAll(async () => {
  await truncateAll(prisma);
  await appPrisma.$disconnect();
  await prisma.$disconnect();
});

describe('app-role.sql', () => {
  it('creates a login role with every elevated attribute off', async () => {
    const [role] = await withClient(OWNER_URL, async (client) =>
      (
        await client.query(
          `SELECT rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls, rolinherit
           FROM pg_roles WHERE rolname = $1`,
          [APP_ROLE],
        )
      ).rows,
    );
    expect(role).toEqual({
      rolcanlogin: true,
      rolsuper: false,
      rolcreatedb: false,
      rolcreaterole: false,
      rolreplication: false,
      rolbypassrls: false,
      rolinherit: false,
    });
  });

  it('is idempotent: a second run succeeds and leaves the same grants', async () => {
    const before = await withClient(OWNER_URL, tableGrants);
    await applyAppRoleSql(OWNER_URL, PASSWORD);
    const after = await withClient(OWNER_URL, tableGrants);
    expect(after).toEqual(before);
    expect(new Set(after.map((grant) => grant.privilege_type))).toEqual(new Set(['DELETE', 'INSERT', 'SELECT', 'UPDATE']));
    expect(after.map((grant) => grant.table_name)).not.toContain('_prisma_migrations');
    expect(after.map((grant) => grant.table_name)).toContain('Message');
  });
});

describe('as marketplace_app', () => {
  it('runs SELECT, INSERT, UPDATE and DELETE on application tables', async () => {
    await withClient(APP_URL, async (client) => {
      expect((await client.query('SELECT current_user')).rows[0]).toEqual({ current_user: APP_ROLE });
      const id = randomUUID();
      expect(await outcome(client, `INSERT INTO "Category" (id, label, "updatedAt") VALUES ('${id}', 'Role test', now())`)).toBe('ok');
      expect(await outcome(client, `UPDATE "Category" SET label = 'Role test 2' WHERE id = '${id}'`)).toBe('ok');
      expect((await client.query('SELECT label FROM "Category" WHERE id = $1', [id])).rows).toEqual([{ label: 'Role test 2' }]);
      expect(await outcome(client, `DELETE FROM "Category" WHERE id = '${id}'`)).toBe('ok');
    });
  });

  it.each([
    ['CREATE TABLE', 'CREATE TABLE x (i int)'],
    ['ALTER TABLE', 'ALTER TABLE "User" ADD COLUMN x int'],
    ['DROP TABLE', 'DROP TABLE "Message"'],
    ['TRUNCATE', 'TRUNCATE "Session"'],
    ['read _prisma_migrations', 'SELECT * FROM "_prisma_migrations"'],
    ['CREATE TEMP TABLE', 'CREATE TEMP TABLE t (i int)'],
    ['CREATE SCHEMA', 'CREATE SCHEMA evil'],
  ])('is denied %s (42501)', async (_label, sql) => {
    expect(await withClient(APP_URL, (client) => outcome(client, sql))).toBe('42501');
  });
});

describe('representative flows with the API connected as marketplace_app', { timeout: 30_000 }, () => {
  const { app } = buildTestApp({ prisma: appPrisma });

  it('auth: register, web login/refresh/logout, mobile login/refresh/logout', async () => {
    const user = await registerUser(app);

    const web = await webLogin(app, user.email);
    const refreshed = await webCookieRequest(app, '/auth/refresh', web.cookies);
    expect(refreshed.status).toBe(200);
    expect((await webCookieRequest(app, '/auth/logout', setCookies(refreshed))).status).toBe(204);

    const mobile = await mobileLogin(app, user.email);
    const rotated = await request(app).post('/api/v1/auth/mobile/refresh').send({ refreshToken: mobile.refreshToken });
    expect(rotated.status).toBe(200);
    const logout = await request(app).post('/api/v1/auth/mobile/logout').send({ refreshToken: rotated.body.refreshToken as string });
    expect(logout.status).toBe(204);
  });

  it('users, categories, products, conversations, messages and the assistant', async () => {
    const seller = await signIn(app, 'Vendeur A');
    const buyer = await signIn(app, 'Acheteur B');

    expect((await request(app).get('/api/v1/users/me').set(seller.auth)).status).toBe(200);
    expect((await request(app).patch('/api/v1/users/me').set(seller.auth).send({ displayName: 'Vendeur A2' })).status).toBe(200);

    const category = await createCategory(prisma);
    const categories = await request(app).get('/api/v1/categories');
    expect(categories.status).toBe(200);
    expect(JSON.stringify(categories.body)).toContain(category.id);

    const productId = await publishProduct(app, seller, category.id, { title: 'Lampe de bureau' });
    const patched = await request(app).patch(`/api/v1/products/${productId}`).set(seller.auth).send({ version: 1, title: 'Lampe de bureau LED' });
    expect(patched.status).toBe(200);
    const search = await request(app).get('/api/v1/products').query({ q: 'Lampe' });
    expect(search.status).toBe(200);
    expect((search.body.items as { id: string }[]).map((item) => item.id)).toContain(productId);
    expect((await request(app).get('/api/v1/users/me/products').set(seller.auth)).status).toBe(200);

    const conversationId = await openConversationId(app, buyer, productId);
    expect((await listConversations(app, seller)).status).toBe(200);
    const sent = await sendMessage(app, buyer, conversationId, { clientMessageId: randomUUID(), body: 'Toujours dispo ?' });
    expect(sent.status).toBe(201);
    const history = await listMessages(app, seller, conversationId);
    expect(history.status).toBe(200);
    expect((history.body.items as { seq: number }[]).map((item) => item.seq)).toEqual([1]);

    const reply = await request(app).post(CHAT_PATH).set(buyer.auth).send({ message: 'Je cherche une lampe' });
    expect(reply.status).toBe(200);

    const other = await publishProduct(app, seller, category.id, { title: 'Chaise' });
    expect((await request(app).delete(`/api/v1/products/${other}`).set(seller.auth)).status).toBe(204);
  });

  describe('Socket.IO', () => {
    let server: TestServer;

    beforeEach(async () => {
      server = await startTestServer({ prisma: appPrisma });
    });

    afterEach(async () => {
      await server.close();
    });

    it('conversation:join and message:send', async () => {
      const seller = await signIn(server.app, 'Vendeur A');
      const buyer = await signIn(server.app, 'Acheteur B');
      const category = await createCategory(prisma);
      const conversationId = await openConversationId(server.app, buyer, await publishProduct(server.app, seller, category.id));

      const [socketSeller, socketBuyer] = [
        await connectSocket(server.url, seller.accessToken),
        await connectSocket(server.url, buyer.accessToken),
      ];
      for (const socket of [socketSeller, socketBuyer]) {
        expect(await ack(socket, 'conversation:join', { conversationId })).toEqual({
          ok: true,
          data: { conversationId, lastMessageSeq: 0 },
        });
      }
      const created = waitForEvent(socketSeller, 'message:created');
      const res = await ack(socketBuyer, 'message:send', { conversationId, clientMessageId: randomUUID(), body: 'Bonjour' });
      expect(res.ok).toBe(true);
      expect(await created).toMatchObject({ conversationId, seq: 1, body: 'Bonjour' });
    });
  });
});
