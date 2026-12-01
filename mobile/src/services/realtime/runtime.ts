import { readApiConfig } from '../config';
import type { SessionService } from '../session';
import { createRealtimeManager } from './realtimeManager';
import { createSocketTransport } from './socketTransport';

const instances = new WeakMap<SessionService, ReturnType<typeof createRealtimeManager>>();
export function getRealtimeManager(session: SessionService) {
  let manager = instances.get(session);
  if (!manager) {
    manager = createRealtimeManager({ session, configuration: readApiConfig, createSocket: createSocketTransport });
    instances.set(session, manager);
  }
  return manager;
}
