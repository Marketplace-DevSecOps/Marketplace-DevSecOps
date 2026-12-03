import { z } from 'zod';
import {
  accessResponseSchema, assistantResponseSchema, categoryListSchema, conversationPageSchema,
  conversationSchema, loginResponseSchema, messagePageSchema, messageSchema, ownProductPageSchema,
  productPageSchema, productResponseSchema, ownProductResponseSchema, type ApiCategory, type Product, type User,
  userSchema,
} from '../domain';

const csrfCookie = 'mp_csrf';
const csrfHeader = 'X-CSRF-Token';
let accessToken: string | null = null;
let refreshFlight: Promise<string> | null = null;
const expiredListeners = new Set<() => void>();

export class ApiError extends Error {
  constructor(public readonly status: number, public readonly code: string, public readonly requestId?: string, public readonly retryAfter?: number) {
    super(messageFor(status, code, retryAfter));
    this.name = 'ApiError';
  }
}

function messageFor(status: number, code: string, retryAfter?: number): string {
  if (status === 401) return 'Votre session a expiré. Connectez-vous de nouveau.';
  if (status === 403) return 'Cette action n’est pas autorisée.';
  if (status === 404) return 'Cette ressource n’est plus disponible.';
  if (status === 409) return 'Cette annonce a été modifiée. Rechargez-la avant de réessayer.';
  if (status === 429) return retryAfter
    ? `Trop de demandes. Réessayez dans ${retryAfter} seconde${retryAfter === 1 ? '' : 's'}.`
    : 'Trop de demandes. Réessayez après le délai indiqué.';
  if (status >= 500) return 'Le service est temporairement indisponible.';
  if (code === 'VALIDATION_ERROR') return 'Certains champs sont invalides.';
  return 'La demande n’a pas pu être traitée.';
}

function apiBase(): URL {
  const raw = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error('Configuration API invalide.'); }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash || url.pathname.replace(/\/$/, '') !== '/api/v1' || (url.protocol !== 'https:' && !(import.meta.env.DEV && local && url.protocol === 'http:'))) {
    throw new Error('Configuration API invalide.');
  }
  return url;
}

function getCsrfCookie(): string {
  const pair = document.cookie.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${csrfCookie}=`));
  if (!pair) throw new Error('Le jeton CSRF est absent.');
  try { return decodeURIComponent(pair.slice(csrfCookie.length + 1)); } catch { throw new Error('Le jeton CSRF est invalide.'); }
}

function safePath(path: string): boolean { return /^\/[A-Za-z0-9/-]+$/.test(path) && !path.includes('//'); }

async function parseFailure(response: Response): Promise<ApiError> {
  let code = 'HTTP_ERROR'; let requestId = response.headers.get('X-Request-Id') || undefined;
  try {
    const raw: unknown = await response.json();
    const parsed = z.object({ error: z.object({ code: z.string().max(64), correlationId: z.string().max(128).optional() }).passthrough() }).safeParse(raw);
    if (parsed.success) { code = parsed.data.error.code; requestId = parsed.data.error.correlationId || requestId; }
  } catch { /* Keep a neutral fallback for non-JSON or malformed errors. */ }
  const rawRetry = response.headers.get('Retry-After');
  const seconds = rawRetry && /^\d{1,6}$/.test(rawRetry) ? Number(rawRetry) : undefined;
  return new ApiError(response.status, code, requestId, seconds);
}

async function rawRequest<T>(path: string, schema: z.ZodType<T>, options: {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown; query?: Record<string, string | number | undefined>;
  signal?: AbortSignal; bearer?: string | null; csrf?: boolean; authenticated?: boolean;
} = {}): Promise<T> {
  if (!safePath(path)) throw new TypeError('Chemin API invalide.');
  const base = apiBase();
  const url = new URL(`${base.pathname}${path}`, base.origin);
  if (options.query) for (const [key, value] of Object.entries(options.query)) if (value !== undefined && value !== '') url.searchParams.set(key, String(value));
  const headers = new Headers({ Accept: 'application/json' });
  if (options.body !== undefined) headers.set('Content-Type', 'application/json');
  if (options.authenticated) {
    if (!options.bearer) throw new ApiError(401, 'UNAUTHORIZED');
    headers.set('Authorization', `Bearer ${options.bearer}`);
  }
  if (options.csrf) headers.set(csrfHeader, getCsrfCookie());
  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method || 'GET', headers, credentials: 'include', signal: AbortSignal.any([options.signal, AbortSignal.timeout(10000)].filter((value): value is AbortSignal => Boolean(value))),
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch (error) {
    if (error instanceof DOMException && (error.name === 'AbortError' || error.name === 'TimeoutError')) throw error;
    throw new Error('Le serveur est inaccessible. Vérifiez votre connexion.');
  }
  if (!response.ok) throw await parseFailure(response);
  if (response.status === 204) {
    const parsed = schema.safeParse(undefined);
    if (parsed.success) return parsed.data;
    throw new Error('La réponse du serveur est invalide.');
  }
  let payload: unknown;
  try { payload = await response.json(); } catch { throw new Error('La réponse du serveur est invalide.'); }
  const parsed = schema.safeParse(payload);
  if (!parsed.success) throw new Error('La réponse du serveur ne respecte pas le contrat attendu.');
  return parsed.data;
}

export function setAccessToken(token: string | null): void {
  accessToken = token && token.length <= 4096 && !/[\s\u0000-\u001f\u007f]/.test(token) ? token : null;
}
export function getAccessToken(): string | null { return accessToken; }
export function onSessionExpired(listener: () => void): () => void { expiredListeners.add(listener); return () => expiredListeners.delete(listener); }
export function clearSession(): void { accessToken = null; for (const listener of expiredListeners) listener(); }

async function refreshAccessToken(): Promise<string> {
  const result = await rawRequest('/auth/refresh', accessResponseSchema, { method: 'POST', csrf: true });
  setAccessToken(result.accessToken);
  return result.accessToken;
}

async function getFreshAccessToken(): Promise<string> {
  if (!refreshFlight) {
    refreshFlight = refreshAccessToken().catch((error: unknown) => { clearSession(); throw error; }).finally(() => { refreshFlight = null; });
  }
  return refreshFlight;
}

async function request<T>(path: string, schema: z.ZodType<T>, options: {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown; query?: Record<string, string | number | undefined>;
  signal?: AbortSignal; authenticated?: boolean; allowRefresh?: boolean;
} = {}): Promise<T> {
  const usedToken = accessToken;
  try {
    return await rawRequest(path, schema, { ...options, bearer: usedToken });
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401 || options.allowRefresh === false || options.authenticated === false) throw error;
    try {
      const renewed = accessToken && accessToken !== usedToken ? accessToken : await getFreshAccessToken();
      const result = await rawRequest(path, schema, { ...options, bearer: renewed });
      setAccessToken(renewed);
      return result;
    } catch (refreshError) {
      clearSession();
      throw refreshError;
    }
  }
}

const noContent = z.undefined();
const loginInput = z.strictObject({ email: z.email().max(254), password: z.string().min(1).max(128) });
const registerInput = z.strictObject({ email: z.email().max(254), displayName: z.string().trim().min(1).max(50), password: z.string().min(12).max(128) });

export const api = {
  async restore(): Promise<User | null> {
    if (!document.cookie.split(';').some((part) => part.trim().startsWith(`${csrfCookie}=`))) return null;
    try { await getFreshAccessToken(); return await this.me(); } catch { clearSession(); return null; }
  },
  async register(body: z.input<typeof registerInput>, signal?: AbortSignal): Promise<User> {
    const user = userSchema.parse(await request('/auth/register', userSchema, { method: 'POST', body: registerInput.parse(body), signal, authenticated: false, allowRefresh: false }));
    return { ...user, name: user.displayName };
  },
  async login(body: z.input<typeof loginInput>, signal?: AbortSignal): Promise<User> {
    const result = await request('/auth/login', loginResponseSchema, { method: 'POST', body: loginInput.parse(body), signal, authenticated: false, allowRefresh: false });
    setAccessToken(result.accessToken);
    return { ...result.user, name: result.user.displayName };
  },
  async logout(): Promise<void> {
    try { await rawRequest('/auth/logout', noContent, { method: 'POST', csrf: true }); } finally { clearSession(); }
  },
  async me(signal?: AbortSignal): Promise<User> { const user = await request('/users/me', userSchema, { authenticated: true, signal }); return { ...user, name: user.displayName }; },
  async updateMe(displayName: string, signal?: AbortSignal): Promise<User> { const user = await request('/users/me', userSchema, { method: 'PATCH', body: { displayName }, authenticated: true, signal }); return { ...user, name: user.displayName }; },
  categories(signal?: AbortSignal): Promise<{ items: ApiCategory[] }> { return request('/categories', categoryListSchema, { authenticated: false, signal }); },
  products(query: { q?: string; categoryId?: string; minPrice?: string; maxPrice?: string; sort?: 'newest' | 'price_asc' | 'price_desc'; limit?: number; cursor?: string } = {}, signal?: AbortSignal) {
    return request('/products', productPageSchema, { query, authenticated: false, signal });
  },
  product(id: string, signal?: AbortSignal) { return request(`/products/${id}`, productResponseSchema, { authenticated: false, signal }); },
  myProducts(cursor?: string, signal?: AbortSignal) { return request('/users/me/products', ownProductPageSchema, { query: { cursor, limit: 20 }, authenticated: true, signal }); },
  createProduct(body: { title: string; description: string; categoryId: string; price: string }, signal?: AbortSignal) {
    return request('/products', ownProductResponseSchema, { method: 'POST', body: { ...body, price: canonicalPrice(body.price), currency: 'MAD' }, authenticated: true, signal });
  },
  updateProduct(id: string, body: { version: number; title?: string; description?: string; categoryId?: string; price?: string }, signal?: AbortSignal) {
    const normalized = body.price ? { ...body, price: canonicalPrice(body.price) } : body;
    return request(`/products/${id}`, ownProductResponseSchema, { method: 'PATCH', body: normalized, authenticated: true, signal });
  },
  async removeProduct(id: string, signal?: AbortSignal): Promise<void> { await request(`/products/${id}`, noContent, { method: 'DELETE', authenticated: true, signal }); },
  conversations(cursor?: string, signal?: AbortSignal) { return request('/conversations', conversationPageSchema, { query: { cursor, limit: 20 }, authenticated: true, signal }); },
  openConversation(productId: string, signal?: AbortSignal) { return request('/conversations', conversationSchema, { method: 'POST', body: { productId }, authenticated: true, signal }); },
  messages(conversationId: string, afterSeq?: number, signal?: AbortSignal, cursor?: string) { return request(`/conversations/${conversationId}/messages`, messagePageSchema, { query: { afterSeq, cursor, limit: 50 }, authenticated: true, signal }); },
  sendMessage(conversationId: string, body: string, clientMessageId: string = crypto.randomUUID(), signal?: AbortSignal) { return request(`/conversations/${conversationId}/messages`, messageSchema, { method: 'POST', body: { body, clientMessageId }, authenticated: true, signal }); },
  assistant(message: string, signal?: AbortSignal, history?: Array<{ role: 'user' | 'assistant'; content: string }>) { return request('/assistant/chat', assistantResponseSchema, { method: 'POST', body: { message, ...(history?.length ? { history } : {}) }, authenticated: true, signal }); },
};

export function toProduct(dto: z.infer<typeof productResponseSchema>, categories: ApiCategory[], ownerId?: string, version?: number): Product {
  return {
    id: dto.id, title: dto.title, description: dto.description, price: dto.price, currency: 'MAD',
    categoryId: dto.categoryId, category: categories.find((item) => item.id === dto.categoryId)?.label || 'Autre',
    seller: dto.seller.displayName, sellerId: dto.seller.id, ...(ownerId ? { ownerId } : {}),
    ...(version ? { version } : {}), active: true, createdAt: dto.createdAt, updatedAt: dto.updatedAt,
  };
}

function canonicalPrice(value: string): string {
  const parsed = z.string().regex(/^(?:0|[1-9]\d{0,6})(?:\.\d{1,2})?$/).safeParse(value.trim());
  if (!parsed.success) throw new Error('Saisissez un prix valide avec au plus deux décimales.');
  const [whole, fraction = ''] = parsed.data.split('.');
  return `${whole}.${fraction.padEnd(2, '0')}`;
}
