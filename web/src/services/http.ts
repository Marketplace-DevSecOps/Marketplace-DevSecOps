import { z, type ZodType } from 'zod';

const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';
let accessToken: string | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token && token.length <= 4096 ? token : null;
}

export class HttpError extends Error {
  constructor(public readonly status: number, public readonly code: string, public readonly requestId?: string) {
    super('La requête n’a pas abouti. Réessayez plus tard.');
    this.name = 'HttpError';
  }
}

export class InvalidResponseError extends Error {
  constructor() { super('La réponse du serveur est invalide.'); this.name = 'InvalidResponseError'; }
}

function getUrl(path: string): URL {
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\')) throw new TypeError('Chemin API invalide.');
  const base = new URL(apiBase);
  if (base.protocol !== 'https:' && base.hostname !== 'localhost' && base.hostname !== '127.0.0.1') {
    throw new TypeError('Une URL HTTPS est requise hors environnement local.');
  }
  const url = new URL(path.slice(1), `${base.toString().replace(/\/$/, '')}/`);
  if (url.origin !== base.origin || !url.pathname.startsWith(`${base.pathname.replace(/\/$/, '')}/`)) throw new TypeError('Chemin API invalide.');
  return url;
}

export async function request<T>(path: string, options: {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown; signal?: AbortSignal; schema: ZodType<T>;
}): Promise<T> {
  const url = getUrl(path);
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(new DOMException('Request timed out', 'TimeoutError')), 10000);
  const relayAbort = () => controller.abort(options.signal?.reason);
  options.signal?.addEventListener('abort', relayAbort, { once: true });
  const headers = new Headers({ Accept: 'application/json' });
  if (options.body !== undefined) headers.set('Content-Type', 'application/json');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  try {
    const response = await fetch(url, {
      method: options.method || 'GET', headers, credentials: 'include', signal: controller.signal,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    if (!response.ok) {
      let code = 'REQUEST_FAILED';
      try { const payload: unknown = await response.json(); const parsed = z.object({ error: z.object({ code: z.string().max(80) }).passthrough() }).safeParse(payload); if (parsed.success) code = parsed.data.error.code; } catch { /* Keep the neutral default. */ }
      throw new HttpError(response.status, code, response.headers.get('X-Request-Id') || undefined);
    }
    let payload: unknown;
    try { payload = await response.json(); } catch { throw new InvalidResponseError(); }
    const parsed = options.schema.safeParse(payload);
    if (!parsed.success) throw new InvalidResponseError();
    return parsed.data;
  } finally {
    window.clearTimeout(timeout);
    options.signal?.removeEventListener('abort', relayAbort);
  }
}
