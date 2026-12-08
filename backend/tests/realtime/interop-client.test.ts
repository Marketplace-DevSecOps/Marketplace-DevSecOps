// Deliberate wire/history doubles. These checks never attest Web UI or server persistence.
import { afterEach, describe, expect, it } from 'vitest';
import { createInteropClient, type CanonicalMessage, type ProbeSocket } from '../helpers/interopClient.js';

const A = '11111111-1111-4111-8111-111111111111'; const B = '22222222-2222-4222-8222-222222222222';
const ID = '55555555-5555-4555-8555-555555555555'; const OTHER = '66666666-6666-4666-8666-666666666666';
const uuid = (n: number) => '90000000-0000-4000-8000-' + n.toString(16).padStart(12, '0');
const message = (seq: number, patch: Partial<CanonicalMessage> = {}): CanonicalMessage => ({ id: uuid(seq), conversationId: ID,
  senderId: B, clientMessageId: uuid(seq + 100), body: 'Texte fictif ' + String(seq), seq, createdAt: '2026-12-01T10:00:00.000Z', ...patch });
const dispose: (() => void)[] = [];
afterEach(() => dispose.splice(0).forEach(fn => fn()));
class Wire implements ProbeSocket {
  connected = true;
  listeners = new Map<string, Set<(v: unknown) => void>>();
  emissions: { event: string; payload: Record<string, unknown> }[] = [];
  handler: (event: string, payload: Record<string, unknown>, ack: (v: unknown) => void) => void = (_e, p, ack) => {
    ack({ ok: true, data: { conversationId: p.conversationId, ...(_e === 'conversation:join' ? { lastMessageSeq: 0 } : {}) } });
  };
  on(event: string, fn: (v: unknown) => void) { const set = this.listeners.get(event) ?? new Set(); set.add(fn); this.listeners.set(event, set); }
  off(event: string, fn: (v: unknown) => void) { this.listeners.get(event)?.delete(fn); }
  emit(event: string, payload: unknown, ack: (v: unknown) => void) { const p = payload as Record<string, unknown>; this.emissions.push({ event, payload: p }); this.handler(event, p, ack); }
  fire(event: string, value?: unknown) { this.listeners.get(event)?.forEach(fn => fn(value)); }
  disconnect() { this.connected = false; this.fire('disconnect'); }
}
function setup() {
  const wire = new Wire(); const stored: CanonicalMessage[] = []; const queries: Record<string, unknown>[] = [];
  const c = createInteropClient({ socket: wire, userId: A, load: async (id, q) => {
    queries.push(q); const after = q.afterSeq ?? Number(q.cursor);
    const rows = stored.filter(m => m.conversationId === id && m.seq > after); const items = rows.slice(0, q.limit);
    return { items, nextCursor: rows.length > items.length ? String(items.at(-1)?.seq) : null };
  } }); dispose.push(c.dispose); return { wire, c, stored, queries };
}
describe('minimal interop protocol probe with explicit doubles', () => {
  it.each(['event-first', 'ack-first'] as const)('deduplicates %s with all canonical fields unchanged', async order => {
    const h = setup(); await h.c.select(ID);
    const sent = message(1, { senderId: A, clientMessageId: uuid(99), body: 'Texte é 👋\n<b>fictif</b>' });
    h.wire.handler = (_event, _payload, ack) => { if (order === 'event-first') h.wire.fire('message:created', sent); ack({ ok: true, data: sent }); if (order === 'ack-first') h.wire.fire('message:created', sent); };
    expect(await h.c.send(uuid(99), '  Texte é 👋\r\n<b>fictif</b>  ')).toEqual(sent);
    expect(h.c.snapshot().messages).toEqual([sent]); expect(h.c.snapshot().contiguousSeq).toBe(1);
  });
  it('refuses conflicting canonical identity instead of replacing a confirmed message', async () => {
    const h = setup(); await h.c.select(ID); h.wire.fire('message:created', message(1));
    h.wire.fire('message:created', message(1, { body: 'Autre texte fictif' }));
    expect(h.c.snapshot().messages).toEqual([message(1)]); expect(h.c.snapshot().error).toBe('INVALID_RESPONSE');
  });
  it('keeps identical canonical rows on independent simultaneous clients', async () => {
    const one = setup(); const two = setup(); await Promise.all([one.c.select(ID), two.c.select(ID)]);
    for (const m of [message(2), message(1), message(2)]) { one.wire.fire('message:created', m); two.wire.fire('message:created', m); }
    expect(one.c.snapshot().messages).toEqual(two.c.snapshot().messages); expect(one.c.snapshot().messages).toEqual([message(1), message(2)]);
  });
  it('leaves before joining another conversation and drops previous-conversation events', async () => {
    const h = setup(); await h.c.select(ID); h.wire.fire('message:created', message(1)); await h.c.select(OTHER);
    expect(h.wire.emissions.slice(-2).map(e => e.event)).toEqual(['conversation:leave', 'conversation:join']);
    h.wire.fire('message:created', message(2)); expect(h.c.snapshot().messages).toEqual([]);
  });
  it('waits for a stale join acknowledgement and leaves its server room during rapid navigation', async () => {
    const h = setup(); let firstAck: ((value: unknown) => void) | undefined;
    h.wire.handler = (event, payload, ack) => {
      if (event === 'conversation:join' && payload.conversationId === ID) { firstAck = ack; return; }
      ack({ ok: true, data: { conversationId: payload.conversationId, ...(event === 'conversation:join' ? { lastMessageSeq: 0 } : {}) } });
    };
    const first = h.c.select(ID); for (let i = 0; i < 10 && !firstAck; i++) await Promise.resolve();
    if (!firstAck) throw new Error('First join did not start');
    const second = h.c.select(OTHER); firstAck({ ok: true, data: { conversationId: ID, lastMessageSeq: 0 } });
    await Promise.all([first, second]);
    expect(h.wire.emissions.map(e => [e.event, e.payload.conversationId])).toEqual([
      ['conversation:join', ID], ['conversation:leave', ID], ['conversation:join', OTHER],
    ]);
    expect(h.c.snapshot().conversationId).toBe(OTHER);
  });
  it('rejoins on reconnect and uses the contiguous prefix then cursor while events overlap', async () => {
    const h = setup(); h.stored.push(message(1)); await h.c.select(ID); h.wire.disconnect();
    h.stored.push(message(2), message(3), message(4), message(5)); h.wire.connected = true;
    h.wire.fire('message:created', message(5)); expect(h.c.snapshot().contiguousSeq).toBe(1);
    const start = h.queries.length; await h.c.resume();
    expect(h.queries.slice(start)).toEqual([{ afterSeq: 1, limit: 2 }, { cursor: '3', limit: 2 }]);
    expect(h.c.snapshot().messages).toEqual(h.stored); expect(h.c.snapshot().synchronized).toBe(true);
  });
  it('refuses an offline send before Socket.IO can buffer it', async () => {
    const h = setup(); await h.c.select(ID); h.wire.connected = false; const before = h.wire.emissions.length;
    await expect(h.c.send(uuid(99), 'Texte fictif')).rejects.toMatchObject({ code: 'OFFLINE' }); expect(h.wire.emissions).toHaveLength(before);
  });
  it('fails a forbidden join without reading history or retaining private messages', async () => {
    const h = setup(); h.wire.handler = (_e, _p, ack) => ack({ ok: false, error: { code: 'NOT_FOUND', correlationId: 'fictif-correlation' } });
    await expect(h.c.select(ID)).rejects.toMatchObject({ code: 'NOT_FOUND' }); expect(h.queries).toEqual([]); expect(h.c.snapshot().messages).toEqual([]);
  });
  it('invalidates an old acknowledgement and removes listeners at a session boundary', async () => {
    const h = setup(); await h.c.select(ID); let answer: ((v: unknown) => void) | undefined;
    h.wire.handler = (_e, _p, ack) => { answer = ack; }; const pending = h.c.send(uuid(99), 'Texte fictif');
    const rejection = expect(pending).rejects.toMatchObject({ code: 'CANCELLED' }); h.c.dispose(); await rejection;
    answer?.({ ok: true, data: message(1, { senderId: A, clientMessageId: uuid(99), body: 'Texte fictif' }) });
    expect(h.c.snapshot().messages).toEqual([]); expect([...h.wire.listeners.values()].every(set => set.size === 0)).toBe(true);
  });
});
