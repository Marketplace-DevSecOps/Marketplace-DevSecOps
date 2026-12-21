import { useEffect, useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LiveMessages } from './App';
import { api, clearSession, getAccessToken, onSessionExpired, setAccessToken } from '../services/api';
import { createRealtimeSocket } from '../services/realtime';
import type { Conversation, Message, MessagePage, User } from '../domain';

vi.mock('../services/realtime', async importOriginal => ({
  ...await importOriginal<typeof import('../services/realtime')>(), createRealtimeSocket: vi.fn(),
}));
const user: User = { id: '11111111-1111-4111-8111-111111111111', name: 'Fictitious A', displayName: 'Fictitious A',
  email: 'a@example.test', role: 'USER', createdAt: '2026-12-20T12:00:00.000Z' };
const peer = { id: '22222222-2222-4222-8222-222222222222', displayName: 'Fictitious B' };
const conversation: Conversation = { id: '33333333-3333-4333-8333-333333333333', productId: '44444444-4444-4444-8444-444444444444',
  buyer: user, seller: peer, lastMessage: null, lastMessageSeq: 0, createdAt: user.createdAt, updatedAt: user.createdAt };
const message = (seq: number, body = `Fictitious message ${seq}`, clientMessageId = '55555555-5555-4555-8555-555555555555'): Message => ({
  id: `66666666-6666-4666-8666-${String(seq).padStart(12, '0')}`, conversationId: conversation.id,
  senderId: user.id, clientMessageId, body, seq, createdAt: user.createdAt,
});
type Acknowledge = (error: Error | null, response: unknown) => void;
class SocketDouble {
  connected = false;
  lastSeq = 0;
  listeners = new Map<string, Array<(value: unknown) => void>>();
  sends: Array<{ conversationId: string; clientMessageId: string; body: string }> = [];
  acknowledgement: Acknowledge | null = null;
  on(event: string, listener: (value: unknown) => void) { this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener]); return this; }
  dispatch(event: string, value?: unknown) { for (const listener of this.listeners.get(event) ?? []) listener(value); }
  connect() { this.connected = true; queueMicrotask(() => this.dispatch('connect')); }
  disconnect = vi.fn(() => { this.connected = false; });
  removeAllListeners = vi.fn(() => { this.listeners.clear(); });
  timeout() { return this; }
  emit(event: string, payload: { conversationId: string; clientMessageId: string; body: string }, ack: Acknowledge) {
    if (event === 'message:send') { this.sends.push(payload); this.acknowledgement = ack; }
    else queueMicrotask(() => ack(null, { ok: true, data: event === 'conversation:join'
      ? { conversationId: payload.conversationId, lastMessageSeq: this.lastSeq } : { conversationId: payload.conversationId } }));
  }
}
let socket: SocketDouble;
beforeEach(() => {
  clearSession(); setAccessToken('fictional-access');
  socket = new SocketDouble();
  vi.mocked(createRealtimeSocket).mockImplementation(() => socket as unknown as ReturnType<typeof createRealtimeSocket>);
  vi.spyOn(api, 'conversations').mockResolvedValue({ items: [conversation], nextCursor: null });
  vi.spyOn(api, 'me').mockResolvedValue(user);
  vi.spyOn(api, 'messages').mockResolvedValue({ items: [], nextCursor: null });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); clearSession(); });
const mount = () => render(<MemoryRouter initialEntries={['/messages?conversation=' + conversation.id]}><LiveMessages user={user} /></MemoryRouter>);
const online = () => waitFor(() => expect(document.querySelector('.simulation-tag')).toHaveTextContent('En ligne'));

it('never opens the first conversation while resolving a different requested ID', async () => {
  const other = { ...conversation, id: crypto.randomUUID() };
  vi.mocked(api.conversations)
    .mockResolvedValueOnce({ items: [other], nextCursor: 'older' })
    .mockResolvedValueOnce({ items: [conversation], nextCursor: null });
  mount();
  await online();
  expect(api.conversations).toHaveBeenCalledWith('older', expect.any(AbortSignal));
  expect(vi.mocked(api.messages).mock.calls.every(([id]) => id === conversation.id)).toBe(true);
  act(() => socket.dispatch('message:created', message(1)));
  expect(document.querySelector('.conversation-choice')).toHaveTextContent('Dernier message : Fictitious message 1');
});

it('does not show a composer for an inaccessible requested thread', async () => {
  vi.mocked(api.conversations).mockResolvedValue({ items: [{ ...conversation, id: crypto.randomUUID() }], nextCursor: null });
  mount();
  await screen.findByText(/conversation est introuvable/);
  expect(api.messages).not.toHaveBeenCalled();
  expect(screen.queryByLabelText('Votre message')).toBeNull();
});

it('merges a simultaneous event with paginated contiguous recovery before reporting synchronization', async () => {
  socket.lastSeq = 3;
  let complete!: (page: MessagePage) => void;
  const pending = new Promise<MessagePage>(resolve => { complete = resolve; });
  vi.mocked(api.messages).mockImplementation(async (_id, afterSeq, _signal, cursor) => {
    if (afterSeq === 0) return { items: [message(1)], nextCursor: 'first-cursor' };
    if (cursor) return { items: [message(3, 'Fictitious message 3', '77777777-7777-4777-8777-777777777777')], nextCursor: null };
    return pending;
  });
  mount();
  await waitFor(() => expect(api.messages).toHaveBeenCalledWith(conversation.id, 1, expect.any(AbortSignal), undefined));
  await act(async () => {
    socket.dispatch('message:created', message(3, 'Fictitious message 3', '77777777-7777-4777-8777-777777777777'));
    complete({ items: [message(2, 'Fictitious message 2', '88888888-8888-4888-8888-888888888888')], nextCursor: 'next-cursor' });
  });
  await online();
  expect(api.messages).toHaveBeenCalledWith(conversation.id, undefined, expect.any(AbortSignal), 'next-cursor');
  expect([...document.querySelectorAll('.message p')].map(node => node.textContent)).toEqual(['Fictitious message 1', 'Fictitious message 2', 'Fictitious message 3']);
});

it('reconciles an event before its acknowledgement and blocks simultaneous repeated submission', async () => {
  mount(); await online();
  const input = screen.getByLabelText('Votre message');
  fireEvent.change(input, { target: { value: 'Fictitious canonical send' } });
  const form = input.closest('form'); if (!form) throw new Error('Missing composer');
  fireEvent.submit(form); fireEvent.submit(form);
  expect(socket.sends).toHaveLength(1);
  const sent = socket.sends[0]; if (!sent) throw new Error('Missing send');
  const canonical = message(1, sent.body, sent.clientMessageId);
  await act(async () => { socket.dispatch('message:created', canonical); });
  expect(input).toHaveValue(sent.body);
  await act(async () => { socket.acknowledgement?.(null, { ok: true, data: canonical }); });
  expect(screen.getAllByText(sent.body, { exact: true })).toHaveLength(1);
  expect(input).toHaveValue('');
});

it('keeps the draft and stable client key after a quota refusal, then accepts an explicit retry', async () => {
  mount(); await online();
  const input = screen.getByLabelText('Votre message');
  fireEvent.change(input, { target: { value: 'Fictitious quota retry' } });
  fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }));
  await act(async () => { socket.acknowledgement?.(null, { ok: false,
    error: { code: 'RATE_LIMITED', message: 'neutral', correlationId: 'fixture-request' }, retryAfterSeconds: 12 }); });
  expect(screen.getByRole('alert')).toHaveTextContent('12 secondes');
  expect(input).toHaveValue('Fictitious quota retry');
  fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }));
  expect(socket.sends[1]?.clientMessageId).toBe(socket.sends[0]?.clientMessageId);
  const sent = socket.sends[1]; if (!sent) throw new Error('Missing retry');
  await act(async () => { socket.acknowledgement?.(null, { ok: true, data: message(1, sent.body, sent.clientMessageId) }); });
  expect(screen.getAllByText(sent.body, { exact: true })).toHaveLength(1);
});

it('removes the private conversation and its listeners on forced session disconnection', async () => {
  function Guard() {
    const [active, setActive] = useState(true);
    useEffect(() => onSessionExpired(() => setActive(false)), []);
    return active ? <LiveMessages user={user} /> : <p>Session ended</p>;
  }
  vi.mocked(api.messages).mockResolvedValue({ items: [message(1)], nextCursor: null });
  render(<MemoryRouter><Guard /></MemoryRouter>); await online();
  await act(async () => { socket.dispatch('disconnect', 'io server disconnect'); });
  expect(getAccessToken()).toBeNull(); expect(screen.getByText('Session ended')).toBeInTheDocument();
  expect(screen.queryByText('Fictitious message 1')).not.toBeInTheDocument();
  expect(socket.removeAllListeners).toHaveBeenCalled(); expect(socket.disconnect).toHaveBeenCalled();
});
