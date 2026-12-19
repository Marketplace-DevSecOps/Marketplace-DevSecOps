import { assistantResponseSchema, type AssistantResponseDto } from '../schemas/api';
import type { HttpClient, RequestOptions } from './http';

export function createAssistantService(http: HttpClient) {
  return {
    async chat(message: string, history: Array<{ role: 'user' | 'assistant'; content: string }> = [], options: RequestOptions = {}): Promise<AssistantResponseDto> {
      const normalized = message.trim();
      if (normalized.length === 0 || [...normalized].length > 2000) throw new Error('La question doit contenir entre 1 et 2000 caractères.');
      return http.request({
        method: 'POST', path: '/assistant/chat', statuses: [200], authenticated: true, signal: options.signal,
        body: { message: normalized, ...(history.length ? { history: history.slice(-10) } : {}) }, schema: assistantResponseSchema,
      });
    },
  };
}
