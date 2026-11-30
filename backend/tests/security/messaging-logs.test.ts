import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { MessageDto } from '../../src/contracts/dto.js';
import { mobileLogin, registerUser } from '../helpers/auth.js';
import { listMessages, messagesPath, openConversationId, publishProduct, sendMessage } from '../helpers/messaging.js';
import { signIn, type Member } from '../helpers/products.js';
import { ack, connectSocket, startTestServer, waitForDisconnect, waitForEvent, type TestServer } from '../helpers/realtime.js';
import { createCategory, createTestPrisma, truncateAll } from '../helpers/testDb.js';

const prisma = createTestPrisma();
/** Unique marker placed in every message body: bodies must never be logged or echoed in errors. */
const BODY_MARKER = `msg-marker-${randomUUID()}`;

let server: TestServer;

/** Everything a client can read from a REST response. */
function exposed(res: request.Response): string {
  return JSON.stringify({ body: res.body as unknown, headers: res.headers });
}

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  server = await startTestServer({ prisma, captureLogs: true });
});

afterEach(async () => {
  await server.close();
});

afterAll(async () => {
  await truncateAll(prisma);
  await prisma.$disconnect();
});

describe('messaging logs (API-09 to API-11 and Socket.IO)', { timeout: 20_000 }, () => {
  it('contain no message body, access token or refresh token across REST, socket, refresh and logout', async () => {
    const { app } = server;
    const a = await signIn(app, 'Vendeur A');
    const c = await signIn(app, 'Tiers C');
    // B keeps its refresh tokens: they must not reach the logs either.
    const bUser = await registerUser(app, { displayName: 'Acheteur B' });
    const bLogin = await mobileLogin(app, bUser.email);
    const b: Member = { user: bUser, accessToken: bLogin.accessToken, auth: { Authorization: `Bearer ${bLogin.accessToken}` } };

    const category = await createCategory(prisma);
    const conversationId = await openConversationId(app, b, await publishProduct(app, a, category.id));

    const aSocket = await connectSocket(server.url, a.accessToken);
    const bSocket = await connectSocket(server.url, b.accessToken);
    expect(await ack(aSocket, 'conversation:join', { conversationId })).toMatchObject({ ok: true });
    expect(await ack(bSocket, 'conversation:join', { conversationId })).toMatchObject({ ok: true });

    // REST send, broadcast to A's socket.
    const restKey = randomUUID();
    const restDelivered = waitForEvent<MessageDto>(aSocket, 'message:created');
    const rest = await sendMessage(app, b, conversationId, { clientMessageId: restKey, body: `REST ${BODY_MARKER}` });
    expect(rest.status).toBe(201);
    expect((await restDelivered).body).toBe(`REST ${BODY_MARKER}`);

    // Socket send, broadcast to A's socket.
    const socketDelivered = waitForEvent<MessageDto>(aSocket, 'message:created');
    const sent = await ack(bSocket, 'message:send', { conversationId, clientMessageId: randomUUID(), body: `Socket ${BODY_MARKER}` });
    expect(sent).toMatchObject({ ok: true, data: { body: `Socket ${BODY_MARKER}`, seq: 2 } });
    expect((await socketDelivered).seq).toBe(2);

    // Refused requests carrying the marker: replay with another body, invalid body, third party.
    const conflict = await sendMessage(app, b, conversationId, { clientMessageId: restKey, body: `Autre ${BODY_MARKER}` });
    const invalid = await sendMessage(app, b, conversationId, { clientMessageId: randomUUID(), body: `${BODY_MARKER}\u0000` });
    const thirdSend = await sendMessage(app, c, conversationId, { clientMessageId: randomUUID(), body: `Tiers ${BODY_MARKER}` });
    const thirdRead = await listMessages(app, c, conversationId);
    expect([conflict.status, invalid.status, thirdSend.status, thirdRead.status]).toEqual([409, 400, 404, 404]);
    for (const res of [conflict, invalid, thirdSend, thirdRead]) expect(exposed(res)).not.toContain(BODY_MARKER);

    const cSocket = await connectSocket(server.url, c.accessToken);
    const thirdJoin = await ack(cSocket, 'conversation:join', { conversationId });
    const thirdSocketSend = await ack(cSocket, 'message:send', { conversationId, clientMessageId: randomUUID(), body: `Tiers ${BODY_MARKER}` });
    expect(thirdJoin).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    expect(thirdSocketSend).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    expect(JSON.stringify([thirdJoin, thirdSocketSend])).not.toContain(BODY_MARKER);

    // Refresh, then logout with the rotated token: B's socket is closed.
    const refreshed = await request(app).post('/api/v1/auth/mobile/refresh').send({ refreshToken: bLogin.refreshToken });
    expect(refreshed.status).toBe(200);
    const newRefreshToken = refreshed.body.refreshToken as string;
    const newAccessToken = refreshed.body.accessToken as string;
    const history = await request(app).get(messagesPath(conversationId)).set('Authorization', `Bearer ${newAccessToken}`);
    expect(history.status).toBe(200);
    const disconnected = waitForDisconnect(bSocket);
    const logout = await request(app).post('/api/v1/auth/mobile/logout').send({ refreshToken: newRefreshToken });
    expect(logout.status).toBe(204);
    await disconnected;

    const output = server.logs();
    // The messaging requests were logged, so the checks below are meaningful.
    expect(output).toContain(messagesPath(conversationId));
    expect(output).toContain('/api/v1/auth/mobile/logout');
    expect(output).not.toContain(BODY_MARKER);
    for (const secret of [a.accessToken, b.accessToken, c.accessToken, newAccessToken, bLogin.refreshToken, newRefreshToken]) {
      expect(secret.length).toBeGreaterThan(20);
      expect(output).not.toContain(secret);
    }
  });
});
