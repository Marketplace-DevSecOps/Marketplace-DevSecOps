import { randomUUID } from 'expo-crypto';
import { getApiServices } from '../../services';
import { readApiConfig } from '../../services/config';
import { ApiError } from '../../services/errors';
import type { SessionService } from '../../services/session';
import type { RealtimeManager } from '../../services/realtime/realtimeManager';
import { createConversationController, type ConversationController } from './conversationController';

const instances = new WeakMap<SessionService, { generation: number; controllers: Map<string, ConversationController> }>();
export function getConversationController(session: SessionService, manager: RealtimeManager, conversationId: string) {
  const snapshot = session.getSnapshot();
  if (!snapshot.user || !['authenticated', 'refreshing'].includes(snapshot.status)) throw new ApiError('unauthorized');
  let cache = instances.get(session);
  if (!cache) {
    cache = { generation: snapshot.generation, controllers: new Map() }; instances.set(session, cache);
    const current = cache;
    session.registerPrivateCleanup(() => { current.controllers.forEach((c) => c.dispose()); current.controllers.clear(); });
  }
  if (cache.generation !== snapshot.generation) {
    cache.controllers.forEach((c) => c.dispose()); cache.controllers.clear(); cache.generation = snapshot.generation;
  }
  const key = conversationId.toLowerCase();
  let controller = cache.controllers.get(key);
  if (!controller) {
    let source: 'real' | 'mock' = 'real'; try { source = readApiConfig().mode; } catch { /* The request reports configuration errors. */ }
    controller = createConversationController({ conversationId: key, userId: snapshot.user.id, source, manager,
      createId: randomUUID,
      load: (query, signal) => getApiServices().messages.list(key, query, { signal }),
      send: (body, signal) => {
        // Select one transport. An uncertain mutation is never silently resent over REST.
        const transport = manager.getSnapshot();
        return transport.status === 'connected' && transport.joinedConversationId === key
          ? manager.sendMessage(key, body, { signal }) : getApiServices().messages.send(key, body, { signal });
      },
    });
    cache.controllers.set(key, controller);
  }
  return controller;
}
