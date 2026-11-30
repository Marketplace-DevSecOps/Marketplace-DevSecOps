import { io } from 'socket.io-client';
import { createSocketTransport } from '../services/realtime/socketTransport';

jest.mock('socket.io-client', () => ({ io: jest.fn() }));
it('authenticates in auth.accessToken with a private nonconnecting Manager and no query/header credential', () => {
  const raw = { connected: true, auth: {}, on: jest.fn(), off: jest.fn(), connect: jest.fn(), disconnect: jest.fn(), emit: jest.fn() };
  jest.mocked(io).mockReturnValueOnce(raw as never);
  const transport = createSocketTransport('https://api.example.invalid', 'fictional-access');
  expect(io).toHaveBeenCalledWith('https://api.example.invalid', {
    path: '/socket.io', auth: { accessToken: 'fictional-access' }, autoConnect: false,
    forceNew: true, multiplex: false, reconnection: false, retries: 0, timeout: 10000, withCredentials: false,
  });
  expect(raw.connect).not.toHaveBeenCalled();
  transport.connect(); expect(raw.connect).toHaveBeenCalledTimes(1);
  raw.auth = { accessToken: 'fictional-access' }; transport.close();
  expect(raw.auth).toEqual({}); expect(raw.disconnect).toHaveBeenCalledTimes(1);
});
it('registers and removes exactly its listener and emits only the specified conversation payload', () => {
  const raw = { connected: true, auth: {}, on: jest.fn(), off: jest.fn(), connect: jest.fn(), disconnect: jest.fn(), emit: jest.fn() };
  jest.mocked(io).mockReturnValueOnce(raw as never);
  const transport = createSocketTransport('https://api.example.invalid', 'fictional-access');
  const listener = jest.fn(); const ack = jest.fn();
  transport.on('connect', listener); transport.off('connect', listener);
  expect(raw.on).toHaveBeenCalledWith('connect', listener); expect(raw.off).toHaveBeenCalledWith('connect', listener);
  transport.emit('conversation:join', { conversationId: '55555555-5555-4555-8555-555555555555' }, ack);
  expect(raw.emit).toHaveBeenCalledWith('conversation:join', { conversationId: '55555555-5555-4555-8555-555555555555' }, ack);
});

it('refuses to buffer a mutation on a disconnected Socket.IO transport', () => {
  const raw = { connected: false, auth: {}, on: jest.fn(), off: jest.fn(), connect: jest.fn(), disconnect: jest.fn(), emit: jest.fn() };
  jest.mocked(io).mockReturnValueOnce(raw as never);
  const transport = createSocketTransport('https://api.example.invalid', 'fictional-access');
  expect(() => transport.emit('message:send', { conversationId: '55555555-5555-4555-8555-555555555555', clientMessageId: '66666666-6666-4666-8666-666666666666', body: 'Fictif' }, jest.fn())).toThrow();
  expect(raw.emit).not.toHaveBeenCalled();
});
