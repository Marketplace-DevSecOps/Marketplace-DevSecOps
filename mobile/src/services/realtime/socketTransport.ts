import { io } from 'socket.io-client';

export type TransportEvent = 'connect' | 'connect_error' | 'disconnect';
export type TransportListener = (...args: unknown[]) => void;
export interface SocketTransport {
  on(event: TransportEvent, listener: TransportListener): void;
  off(event: TransportEvent, listener: TransportListener): void;
  connect(): void;
  close(): void;
  emit(event: 'conversation:join' | 'conversation:leave', payload: { conversationId: string }, ack: (raw: unknown) => void): void;
}
export type SocketFactory = (origin: string, accessToken: string) => SocketTransport;

// One isolated Manager; all retries and room-operation deadlines belong to our controller.
export const createSocketTransport: SocketFactory = (origin, accessToken) => {
  const socket = io(origin, { path: '/socket.io', auth: { accessToken },
    autoConnect: false, forceNew: true, multiplex: false, reconnection: false,
    retries: 0, timeout: 10000, withCredentials: false });
  return {
    on: (event, listener) => { socket.on(event, listener); },
    off: (event, listener) => { socket.off(event, listener); },
    connect: () => { socket.connect(); },
    close: () => { socket.auth = {}; socket.disconnect(); },
    emit: (event, payload, ack) => { socket.emit(event, payload, ack); },
  };
};
