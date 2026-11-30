import type { SocketTransport, TransportEvent, TransportListener } from '../../services/realtime/socketTransport';

export class FakeSocket implements SocketTransport {
  readonly listeners = new Map<TransportEvent, Set<TransportListener>>();
  readonly emissions: { event: 'conversation:join' | 'conversation:leave'; payload: { conversationId: string }; ack: (value: unknown) => void }[] = [];
  readonly connect = jest.fn(() => undefined);
  readonly close = jest.fn(() => undefined);
  on(event: TransportEvent, listener: TransportListener) {
    const handlers = this.listeners.get(event) ?? new Set(); handlers.add(listener); this.listeners.set(event, handlers);
  }
  off(event: TransportEvent, listener: TransportListener) { this.listeners.get(event)?.delete(listener); }
  emit(event: 'conversation:join' | 'conversation:leave', payload: { conversationId: string }, ack: (value: unknown) => void) {
    this.emissions.push({ event, payload, ack });
  }
  fire(event: TransportEvent, ...args: unknown[]) { [...(this.listeners.get(event) ?? [])].forEach((fn) => fn(...args)); }
  accept(index: number) {
    const entry = this.emissions[index]!;
    entry.ack({ ok: true, data: { ...entry.payload, ...(entry.event === 'conversation:join' ? { lastMessageSeq: 5 } : {}) } });
  }
  listenerCount() { return [...this.listeners.values()].reduce((n, handlers) => n + handlers.size, 0); }
}
export const socketError = (code = 'UNAUTHORIZED') => ({ error: { code, message: 'Neutral server message', correlationId: 'test-correlation' } });
