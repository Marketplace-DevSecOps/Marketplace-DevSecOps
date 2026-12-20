import type { Message, MessagePage } from '../domain';

export function mergeMessages(current: Message[], incoming: Message[], conversationId: string): Message[] {
  const byId = new Map(current.map(message => [message.id, message]));
  for (const message of incoming) {
    if (message.conversationId !== conversationId) throw new Error('Historique incohérent.');
    const previous = [...byId.values()].find(item => item.id === message.id || item.seq === message.seq
      || (item.senderId === message.senderId && item.clientMessageId === message.clientMessageId));
    if (previous && (previous.id !== message.id || previous.seq !== message.seq || previous.body !== message.body
      || previous.senderId !== message.senderId || previous.clientMessageId !== message.clientMessageId)) {
      throw new Error('Historique incohérent.');
    }
    byId.set(message.id, message);
  }
  return [...byId.values()].sort((a, b) => a.seq - b.seq);
}

export function contiguousSeq(messages: Message[]): number {
  let sequence = 0;
  for (const message of [...messages].sort((a, b) => a.seq - b.seq)) {
    if (message.seq !== sequence + 1) break;
    sequence = message.seq;
  }
  return sequence;
}

/** afterSeq is used once; subsequent pages use only the server's opaque cursor. */
export async function resumeHistory(options: {
  current: () => Message[]; target: number; signal: AbortSignal;
  load: (afterSeq?: number, cursor?: string) => Promise<MessagePage>;
  merge: (page: MessagePage) => void;
}): Promise<void> {
  const confirmed = contiguousSeq(options.current());
  if (confirmed >= options.target) return;
  const seen = new Set<string>();
  let page = await options.load(confirmed);
  while (!options.signal.aborted) {
    options.merge(page);
    if (!page.nextCursor) {
      if (contiguousSeq(options.current()) < options.target) throw new Error('Historique incomplet. Réessayez la synchronisation.');
      return;
    }
    if (seen.has(page.nextCursor) || seen.size >= 1000) throw new Error('Pagination incohérente.');
    seen.add(page.nextCursor);
    page = await options.load(undefined, page.nextCursor);
  }
}
