// End-to-end log hygiene (Phase 7, H6): one live server with captured logs,
// every client flow plus the refusals, then checks on the whole log text.
// Unique markers (randomUUID) make any leak of a password, message body or
// assistant prompt/history/reply detectable.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashRefreshToken } from '../../src/modules/auth/tokens.js';
import { CHAT_PATH } from '../helpers/assistant.js';
import { cookieValue, mobileLogin, registerUser, setCookies, webCookieRequest, webLogin } from '../helpers/auth.js';
import { openConversationId, publishProduct, sendMessage } from '../helpers/messaging.js';
import type { Member } from '../helpers/products.js';
import { ack, connectSocket, startTestServer, type TestServer } from '../helpers/realtime.js';
import { ALLOWED_ORIGIN } from '../helpers/testApp.js';
import { createCategory, createTestPrisma, truncateAll } from '../helpers/testDb.js';

const prisma = createTestPrisma();

const PASSWORD = `pw-${randomUUID()}`;
const WRONG_PASSWORD = `wrong-${randomUUID()}`;
const REST_BODY = `rest-body-${randomUUID()}`;
const SOCKET_BODY = `socket-body-${randomUUID()}`;
const PROMPT = `prompt-${randomUUID()}`;
const HISTORY_USER = `history-user-${randomUUID()}`;
const HISTORY_ASSISTANT = `history-assistant-${randomUUID()}`;
/** No dashes: the reply filter rewrites UUIDs, and the reply must keep this marker. */
const TITLE_MARKER = `titre${randomUUID().replaceAll('-', '')}`;

interface LogEntry {
  level: number;
  msg: string;
  req?: { id?: unknown };
  res?: { headers?: Record<string, unknown> };
  [key: string]: unknown;
}

const WARN = 40;
const INFO = 30;

/** Fields allowed on each security event besides pino's own (level, time, msg) and pino-http's req. */
const EVENT_FIELDS: Record<string, string[]> = {
  'auth.login.failed': ['transport'],
  'security.access.denied': ['code'],
  'security.quota.exceeded': ['code'],
  'auth.refresh.reuse_detected': ['familyId'],
  'auth.session.revoked': ['familyId', 'reason', 'sessionCount', 'userId'],
};

let server: TestServer;

beforeAll(async () => {
  await prisma.$connect();
  await truncateAll(prisma);
  server = await startTestServer({ prisma, captureLogs: true });
});

afterAll(async () => {
  await server.close();
  await truncateAll(prisma);
  await prisma.$disconnect();
});

describe('log hygiene across every client flow and refusal (Phase 7)', { timeout: 30_000 }, () => {
  it('logs named security events, a correlation id on every request line and no secret', async () => {
    const { app } = server;
    const responses: request.Response[] = [];
    const seen = (res: request.Response): request.Response => {
      responses.push(res);
      return res;
    };

    // --- Client flows ---------------------------------------------------------
    const aUser = await registerUser(app, { password: PASSWORD, displayName: 'Vendeur A' });
    const bUser = await registerUser(app, { password: PASSWORD, displayName: 'Acheteur B' });
    const web = await webLogin(app, aUser.email, PASSWORD);
    seen(web.res);
    const aMobile = await mobileLogin(app, aUser.email, PASSWORD);
    const bMobile = await mobileLogin(app, bUser.email, PASSWORD);
    seen(aMobile.res);
    seen(bMobile.res);

    const refreshed = seen(await webCookieRequest(app, '/auth/refresh', web.cookies));
    expect(refreshed.status).toBe(200);
    const rotated = seen(await request(app).post('/api/v1/auth/mobile/refresh').send({ refreshToken: aMobile.refreshToken }));
    expect(rotated.status).toBe(200);

    const a: Member = {
      user: aUser,
      accessToken: rotated.body.accessToken as string,
      auth: { Authorization: `Bearer ${rotated.body.accessToken as string}` },
    };
    const b: Member = { user: bUser, accessToken: bMobile.accessToken, auth: { Authorization: `Bearer ${bMobile.accessToken}` } };
    const category = await createCategory(prisma);
    const productId = await publishProduct(app, a, category.id, { title: `Lampe ${TITLE_MARKER}` });
    const conversationId = await openConversationId(app, b, productId);

    const rest = seen(await sendMessage(app, b, conversationId, { clientMessageId: randomUUID(), body: REST_BODY }));
    expect(rest.status).toBe(201);
    const bSocket = await connectSocket(server.url, b.accessToken);
    expect(await ack(bSocket, 'conversation:join', { conversationId })).toMatchObject({ ok: true });
    expect(await ack(bSocket, 'message:send', { conversationId, clientMessageId: randomUUID(), body: SOCKET_BODY })).toMatchObject({
      ok: true,
      data: { body: SOCKET_BODY },
    });

    const assistant = seen(
      await request(app)
        .post(CHAT_PATH)
        .set(b.auth)
        .send({
          message: `Je cherche une lampe ${PROMPT}`,
          history: [
            { role: 'user', content: HISTORY_USER },
            { role: 'assistant', content: HISTORY_ASSISTANT },
          ],
        }),
    );
    expect(assistant.status).toBe(200);
    const reply = assistant.body.reply as string;
    // The reply echoes the listing title, so the check below is meaningful.
    expect(reply).toContain(TITLE_MARKER);

    // CSRF mismatch before the real Web logout (same session family).
    const csrfRejected = seen(
      await request(app)
        .post('/api/v1/auth/logout')
        .set('Origin', ALLOWED_ORIGIN)
        .set('Cookie', `mp_refresh=${cookieValue(setCookies(refreshed), 'mp_refresh') ?? ''}`)
        .set('X-CSRF-Token', 'not-the-csrf-token'),
    );
    expect(csrfRejected.status).toBe(403);
    const webLogout = seen(await webCookieRequest(app, '/auth/logout', setCookies(refreshed)));
    expect(webLogout.status).toBe(204);
    const mobileLogout = seen(await request(app).post('/api/v1/auth/mobile/logout').send({ refreshToken: bMobile.refreshToken }));
    expect(mobileLogout.status).toBe(204);

    // --- Refusals -------------------------------------------------------------
    const failed = seen(await request(app).post('/api/v1/auth/mobile/login').send({ email: aUser.email, password: WRONG_PASSWORD }));
    expect(failed.status).toBe(401);
    const anonymous = seen(await request(app).get('/api/v1/users/me'));
    expect(anonymous.status).toBe(401);
    const foreignOrigin = seen(await request(app).get('/api/v1/categories').set('Origin', 'https://evil.example'));
    expect(foreignOrigin.status).toBe(403);

    // Login quota: 5 failures per (email, IP) and minute, the 6th attempt is refused.
    const quotaEmail = `quota-${randomUUID()}@example.test`;
    const quotaStatuses: number[] = [];
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const res = seen(await request(app).post('/api/v1/auth/mobile/login').send({ email: quotaEmail, password: WRONG_PASSWORD }));
      quotaStatuses.push(res.status);
    }
    expect(quotaStatuses).toEqual([401, 401, 401, 401, 401, 429]);

    // Refresh-token reuse: A's first mobile token was rotated; move its use out of the grace window and replay it.
    await prisma.session.update({
      where: { refreshTokenHash: hashRefreshToken(aMobile.refreshToken) },
      data: { usedAt: new Date(Date.now() - 60_000) },
    });
    const reuse = seen(await request(app).post('/api/v1/auth/mobile/refresh').send({ refreshToken: aMobile.refreshToken }));
    expect(reuse.status).toBe(401);

    // --- Checks ---------------------------------------------------------------
    const output = server.logs();
    const entries = output
      .split('\n')
      .filter((line) => line.trim() !== '')
      .map((line) => JSON.parse(line) as LogEntry);

    const secrets = {
      PASSWORD,
      WRONG_PASSWORD,
      webAccessToken: web.accessToken,
      webRefreshCookie: cookieValue(web.cookies, 'mp_refresh'),
      webCsrfCookie: cookieValue(web.cookies, 'mp_csrf'),
      refreshedAccessToken: refreshed.body.accessToken as string,
      refreshedRefreshCookie: cookieValue(setCookies(refreshed), 'mp_refresh'),
      refreshedCsrfCookie: cookieValue(setCookies(refreshed), 'mp_csrf'),
      aMobileAccessToken: aMobile.accessToken,
      aMobileRefreshToken: aMobile.refreshToken,
      rotatedAccessToken: rotated.body.accessToken as string,
      rotatedRefreshToken: rotated.body.refreshToken as string,
      bMobileAccessToken: bMobile.accessToken,
      bMobileRefreshToken: bMobile.refreshToken,
      REST_BODY,
      SOCKET_BODY,
      PROMPT,
      HISTORY_USER,
      HISTORY_ASSISTANT,
      reply,
    };
    for (const [name, secret] of Object.entries(secrets)) {
      expect(secret, `${name} was captured`).toBeTruthy();
      expect(output, `${name} must not be logged`).not.toContain(secret ?? '');
    }
    expect(output).not.toContain(aUser.email);
    expect(output).not.toContain(quotaEmail);
    expect(output).not.toMatch(/\$argon2id\$/);

    // Every pino-http line carries the correlation id, equal to the response's X-Request-Id.
    const requestLines = entries.filter((entry) => entry.res !== undefined);
    expect(requestLines.length).toBeGreaterThan(responses.length);
    for (const entry of entries.filter((e) => e.req !== undefined)) {
      expect(typeof entry.req?.id).toBe('string');
      expect(entry.req?.id).not.toBe('');
    }
    for (const entry of requestLines) {
      expect(entry.res?.headers?.['x-request-id'], entry.msg).toBe(entry.req?.id);
    }
    const loggedIds = new Set(requestLines.map((entry) => entry.req?.id));
    for (const res of responses) {
      const id = res.headers['x-request-id'] as string;
      expect(id).toBeTruthy();
      expect(loggedIds.has(id), `request ${String(res.status)} logged with its X-Request-Id`).toBe(true);
    }

    // Named events at the right level, with their documented fields only.
    const events = (msg: string) => entries.filter((entry) => entry.msg === msg);
    for (const [msg, fields] of Object.entries(EVENT_FIELDS)) {
      const found = events(msg);
      expect(found.length, `${msg} logged`).toBeGreaterThan(0);
      for (const entry of found) {
        const keys = Object.keys(entry).filter((key) => !['level', 'time', 'msg', 'req'].includes(key));
        expect(keys.sort(), msg).toEqual(fields);
      }
    }
    expect(events('auth.login.failed').every((entry) => entry.level === WARN)).toBe(true);
    expect(events('security.access.denied').every((entry) => entry.level === WARN)).toBe(true);
    expect(new Set(events('security.access.denied').map((entry) => entry.code))).toEqual(
      new Set(['UNAUTHORIZED', 'FORBIDDEN', 'CORS_FORBIDDEN']),
    );
    expect(events('security.quota.exceeded')).toEqual([expect.objectContaining({ level: WARN, code: 'RATE_LIMITED' })]);
    expect(events('auth.refresh.reuse_detected')).toEqual([expect.objectContaining({ level: WARN })]);
    const revoked = events('auth.session.revoked');
    expect(revoked.filter((entry) => entry.reason === 'logout').map((entry) => entry.level)).toEqual([INFO, INFO]);
    expect(revoked.filter((entry) => entry.reason === 'reuse').map((entry) => entry.level)).toEqual([WARN]);
    expect(revoked.find((entry) => entry.reason === 'reuse')?.familyId).toBe(events('auth.refresh.reuse_detected')[0]?.familyId);
  });
});
