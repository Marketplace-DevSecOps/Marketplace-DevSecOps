// Public fictitious vectors shared with the test probe, not a Web/production execution.
import vectors from '../../../backend/tests/fixtures/messaging-wire.json';
import { messageSchema, messagesQuery, pageSchema, sendMessageInput } from '../schemas/api';
import { messageAck, roomAck, socketFailure } from '../services/realtime/protocol';
import { ApiError } from '../services/errors';

const expected = { conversationId: vectors.conversationId, senderId: vectors.userId,
  clientMessageId: vectors.message.clientMessageId, body: vectors.message.body };
const now = Date.UTC(2026, 11, 1, 10);
it('accepts identical canonical fields on REST, event and acknowledgement without executing text', () => {
  const rest = pageSchema(messageSchema).parse(vectors.history).items[0];
  const event = messageSchema.parse(vectors.message);
  const ack = messageAck(vectors.messageAck, expected, 'real', now);
  expect(rest).toEqual(event); expect(event).toEqual(ack);
  expect(Object.keys(ack).sort()).toEqual(['id', 'conversationId', 'senderId', 'clientMessageId', 'body', 'seq', 'createdAt'].sort());
  expect(ack.body).toContain('<b>non exécutable</b>');
});
it('normalizes CRLF, whitespace and Unicode exactly as the server contract', () => {
  expect(sendMessageInput.parse({ clientMessageId: vectors.message.clientMessageId, body: vectors.rawBody }))
    .toEqual({ clientMessageId: vectors.message.clientMessageId, body: vectors.message.body });
});
it('accepts the final join watermark and leave confirmation', () => {
  expect(roomAck(vectors.joinAck, 'conversation:join', vectors.conversationId, 'real', now)).toEqual(vectors.joinAck.data);
  expect(roomAck(vectors.leaveAck, 'conversation:leave', vectors.conversationId, 'real', now)).toEqual(vectors.leaveAck.data);
});
it.each(vectors.failures)('normalizes the shared $ack.error.code error without using its text as a control signal', vector => {
  const { ok: _, ...body } = vector.ack;
  const error = socketFailure(body, 'real', now);
  expect(error).toBeInstanceOf(ApiError); expect(error.code).toBe(vector.ack.error.code); expect(error.status).toBe(vector.httpStatus);
  expect(() => messageAck(vector.ack, expected, 'real', now)).toThrow(ApiError);
  if (error.status === 429) expect(error.retryAt).toBe(now + 7000);
});
it.each([
  { id: 'not-an-id' }, { conversationId: '66666666-6666-4666-8666-666666666666' },
  { senderId: '22222222-2222-4222-8222-222222222222' }, { clientMessageId: '90000000-0000-4000-8000-000000000199' },
  { seq: 0 }, { body: 'Texte différent' }, { createdAt: 'invalid-date' },
])('refuses a mismatching canonical acknowledgement: %j', patch => {
  expect(() => messageAck({ ok: true, data: { ...vectors.message, ...patch } }, expected, 'real', now)).toThrow(ApiError);
});
it('uses exclusive recovery queries and cannot skip an unconfirmed gap with a cursor plus afterSeq', () => {
  expect(messagesQuery.safeParse({ afterSeq: 1, limit: 2 }).success).toBe(true);
  expect(messagesQuery.safeParse({ cursor: 'opaque_fictitious_cursor', limit: 2 }).success).toBe(true);
  expect(messagesQuery.safeParse({ afterSeq: 1, cursor: 'opaque_fictitious_cursor', limit: 2 }).success).toBe(false);
});
