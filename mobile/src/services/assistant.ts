import { assistantResponseSchema, type AssistantResponseDto } from '../schemas/api';
import type { HttpClient, RequestOptions } from './http';
import { ApiError } from './errors';

/** Match the server's code-point limits; keep complete, recent turns only. */
export function assistantHistory(message: string, history: Array<{ role: 'user' | 'assistant'; content: string }>) {
  let remaining = 8000 - [...message].length;
  const selected: typeof history = [];
  for (const turn of history.slice(-10).reverse()) {
    const content = turn.content.trim();
    const length = [...content].length;
    if (!length || length > 2000 || length > remaining) break;
    selected.unshift({ role: turn.role, content }); remaining -= length;
  }
  return selected;
}

export function createAssistantService(http: HttpClient) {
  return {
    async chat(message: string, history: Array<{ role: 'user' | 'assistant'; content: string }> = [], options: RequestOptions = {}): Promise<AssistantResponseDto> {
      const normalized = message.trim();
      if (normalized.length === 0 || [...normalized].length > 2000) throw new ApiError('validation');
      const bounded = assistantHistory(normalized, history);
      return http.request({
        method: 'POST', path: '/assistant/chat', statuses: [200], authenticated: true, signal: options.signal,
        body: { message: normalized, ...(bounded.length ? { history: bounded } : {}) }, schema: assistantResponseSchema,
      });
    },
  };
}
