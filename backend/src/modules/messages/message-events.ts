import type { Logger } from 'pino';
import type { CommittedMessage } from '../realtime/messaging.socket.js';

export type MessageCommittedListener = (receipt: CommittedMessage) => void | Promise<void>;

/**
 * Message creation hook. The REST send emits after commit; the realtime module
 * subscribes with onCommitted() to broadcast REST messages to the room. The
 * socket path publishes itself, so it never emits here.
 */
export interface MessageEvents {
  emitCommitted(receipt: CommittedMessage): void;
  /** Returns the unsubscribe function. */
  onCommitted(listener: MessageCommittedListener): () => void;
}

/**
 * One instance per process, shared by REST and Socket.IO. Listeners run
 * synchronously in subscription order; a listener that throws (or rejects) is
 * logged with the error only, never the message, and never affects the request
 * or the other listeners.
 */
export function createMessageEvents({ logger }: { logger?: Pick<Logger, 'error'> } = {}): MessageEvents {
  const listeners = new Set<MessageCommittedListener>();
  const report = (err: unknown) => {
    logger?.error({ err }, 'message.committed listener failed');
  };
  return {
    emitCommitted(receipt) {
      for (const listener of [...listeners]) {
        try {
          const result = listener(receipt);
          if (result instanceof Promise) result.catch(report);
        } catch (err) {
          report(err);
        }
      }
    },
    onCommitted(listener) {
      // Wrapped so subscribing the same function twice gives two independent subscriptions.
      const entry: MessageCommittedListener = (receipt) => listener(receipt);
      listeners.add(entry);
      return () => {
        listeners.delete(entry);
      };
    },
  };
}
