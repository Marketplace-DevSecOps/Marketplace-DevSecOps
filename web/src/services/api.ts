import { z } from 'zod';
import {
  accountEmail, loginPassword, newPassword, publicName, accessResponseSchema, assistantResponseSchema, categoryListSchema, conversationPageSchema,
  conversationSchema, loginResponseSchema, messagePageSchema, messageSchema, ownProductPageSchema,
  productPageSchema, productResponseSchema, ownProductResponseSchema, type ApiCategory, type Product, type User,
  userSchema, productImageSchema, type ProductImage,
} from '../domain';

const csrfCookie = 'mp_csrf';
const csrfHeader = 'X-CSRF-Token';
let accessToken: string | null = null;
let refreshFlight: Promise<string> | null = null;
let sessionEpoch = 0;
const expiredListeners = new Set<() => void>();

export class ApiError extends Error {
  constructor(public readonly status: number, public readonly code: string, public readonly requestId?: string, public readonly retryAfter?: number) {
    super(messageFor(status, code, retryAfter));
    this.name = 'ApiError';
  }
}

function messageFor(status: number, code: string, retryAfter?: number): string {
  if (code === 'INVALID_CREDENTIALS') return 'Adresse e-mail ou mot de passe incorrect.';
  if (status === 401) return 'Votre session a expiré. Connectez-vous de nouveau.';
  if (status === 403) return 'Cette action n’est pas autorisée.';
  if (status === 404) return 'Cette ressource n’est plus disponible.';
  if (status === 409) return 'Cette action entre en conflit avec une modification récente. Réessayez.';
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
  const allowLocal = import.meta.env.DEV || import.meta.env.VITE_ALLOW_LOCAL_HTTP === 'true';
  if (url.username || url.password || url.search || url.hash || url.pathname.replace(/\/$/, '') !== '/api/v1' || (url.protocol !== 'https:' && !(allowLocal && local && url.protocol === 'http:'))) {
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

// Network exceptions may include request URLs. Keep only cancellation details.
function publicRequestError(error: unknown, message: string): Error {
  if (error instanceof DOMException && (error.name === 'AbortError' || error.name === 'TimeoutError')) return error;
  return new Error(message);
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
    throw publicRequestError(error, 'Le serveur est inaccessible. Vérifiez votre connexion.');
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
  accessToken = token && token.length <= 4096 && !/[\s\p{Cc}]/u.test(token) ? token : null;
}
export function getAccessToken(): string | null { return accessToken; }
export function onSessionExpired(listener: () => void): () => void { expiredListeners.add(listener); return () => expiredListeners.delete(listener); }
export function clearSession(): void { sessionEpoch++; accessToken = null; refreshFlight = null; for (const listener of expiredListeners) listener(); }

function assertSession(epoch: number): void {
  if (epoch !== sessionEpoch) throw new DOMException('Session changed', 'AbortError');
}

async function refreshAccessToken(): Promise<string> {
  const epoch = sessionEpoch;
  const result = await rawRequest('/auth/refresh', accessResponseSchema, { method: 'POST', csrf: true });
  assertSession(epoch);
  setAccessToken(result.accessToken);
  return result.accessToken;
}

async function getFreshAccessToken(): Promise<string> {
  if (!refreshFlight) {
    const epoch = sessionEpoch;
    const flight = refreshAccessToken().catch((error: unknown) => { if (epoch === sessionEpoch && error instanceof ApiError && error.status === 401) clearSession(); throw error; }).finally(() => { if (refreshFlight === flight) refreshFlight = null; });
    refreshFlight = flight;
  }
  return refreshFlight;
}

async function request<T>(path: string, schema: z.ZodType<T>, options: {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown; query?: Record<string, string | number | undefined>;
  signal?: AbortSignal; authenticated?: boolean; allowRefresh?: boolean; retryAfterRefresh?: boolean;
} = {}): Promise<T> {
  const usedToken = accessToken;
  const epoch = sessionEpoch;
  try {
    const result = await rawRequest(path, schema, { ...options, bearer: usedToken });
    if (options.authenticated) assertSession(epoch);
    return result;
  } catch (error) {
    if (options.authenticated) assertSession(epoch);
    if (!(error instanceof ApiError) || error.status !== 401 || options.allowRefresh === false || options.authenticated === false) throw error;
    if (!usedToken || (options.method && options.method !== 'GET' && !options.retryAfterRefresh)) throw error;
    const renewed = accessToken && accessToken !== usedToken ? accessToken : await getFreshAccessToken();
    assertSession(epoch);
    try {
      const result = await rawRequest(path, schema, { ...options, bearer: renewed });
      assertSession(epoch);
      return result;
    } catch (retryError) {
      assertSession(epoch);
      if (retryError instanceof ApiError && retryError.status === 401 && accessToken === renewed) clearSession();
      throw retryError;
    }
  }
}

const noContent = z.undefined();
export const imageMaxBytes = 5 * 1024 * 1024;
export const imageTypes = ['image/jpeg', 'image/png', 'image/webp'] as const;
const uploadSlotSchema = z.strictObject({
  imageId: z.uuid(),
  upload: z.strictObject({ url: z.url({ protocol: /^https$/ }).max(2048), fields: z.record(z.string().max(100), z.string().max(8192)) }),
  expiresInSeconds: z.number().int().min(1).max(300),
});
export function validateImageFile(file: File): string {
  if (!(imageTypes as readonly string[]).includes(file.type)) return 'Format non accepté. Utilisez JPEG, PNG ou WebP.';
  if (file.size < 1) return 'Ce fichier est vide.';
  if (file.size > imageMaxBytes) return 'Photo trop lourde (5 Mo maximum).';
  return '';
}
/** Accept only pictures served from the configured API origin under /media/ (same origin, https or local http). */
export function safeMediaUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (url.origin !== apiBase().origin || !url.pathname.startsWith('/media/') || url.username || url.password || url.search || url.hash) return null;
    return url.href;
  } catch { return null; }
}
const loginInput = z.strictObject({ email: accountEmail, password: loginPassword });
const registerInput = z.strictObject({ email: accountEmail, displayName: publicName, password: newPassword });

export const api = {
  async restore(): Promise<User | null> {
    const epoch = sessionEpoch;
    if (!document.cookie.split(';').some((part) => part.trim().startsWith(`${csrfCookie}=`))) return null;
    try {
      if (!accessToken) await getFreshAccessToken();
      assertSession(epoch);
      return await this.me();
    } catch (error) {
      if (epoch !== sessionEpoch || (error instanceof ApiError && error.status === 401)) return null;
      throw error;
    }
  },
  async register(body: z.input<typeof registerInput>, signal?: AbortSignal): Promise<User> {
    const user = userSchema.parse(await request('/auth/register', userSchema, { method: 'POST', body: registerInput.parse(body), signal, authenticated: false, allowRefresh: false }));
    return { ...user, name: user.displayName };
  },
  async login(body: z.input<typeof loginInput>, signal?: AbortSignal): Promise<User> {
    clearSession();
    const epoch = sessionEpoch;
    const result = await request('/auth/login', loginResponseSchema, { method: 'POST', body: loginInput.parse(body), signal, authenticated: false, allowRefresh: false });
    assertSession(epoch);
    setAccessToken(result.accessToken);
    return { ...result.user, name: result.user.displayName };
  },
  async logout(): Promise<void> {
    clearSession();
    await rawRequest('/auth/logout', noContent, { method: 'POST', csrf: true });
  },
  async me(signal?: AbortSignal): Promise<User> { const user = await request('/users/me', userSchema, { authenticated: true, signal }); return { ...user, name: user.displayName }; },
  async updateMe(displayName: string, signal?: AbortSignal): Promise<User> { const user = await request('/users/me', userSchema, { method: 'PATCH', body: { displayName }, authenticated: true, signal }); return { ...user, name: user.displayName }; },
  categories(signal?: AbortSignal): Promise<{ items: ApiCategory[] }> { return request('/categories', categoryListSchema, { authenticated: false, signal }); },
  products(query: { q?: string; categoryId?: string; minPrice?: string; maxPrice?: string; sort?: 'newest' | 'price_asc' | 'price_desc'; limit?: number; cursor?: string } = {}, signal?: AbortSignal) {
    return request('/products', productPageSchema, { query, authenticated: false, signal });
  },
  product(id: string, signal?: AbortSignal) { return request(`/products/${id}`, productResponseSchema, { authenticated: false, signal }); },
  myProducts(cursor?: string, signal?: AbortSignal, status?: 'ACTIVE' | 'REMOVED') { return request('/users/me/products', ownProductPageSchema, { query: { cursor, limit: 20, status }, authenticated: true, signal }); },
  createProduct(body: { title: string; description: string; categoryId: string; price: string }, signal?: AbortSignal) {
    return request('/products', ownProductResponseSchema, { method: 'POST', body: { ...body, price: canonicalPrice(body.price), currency: 'MAD' }, authenticated: true, signal });
  },
  updateProduct(id: string, body: { version: number; title?: string; description?: string; categoryId?: string; price?: string }, signal?: AbortSignal) {
    const normalized = body.price ? { ...body, price: canonicalPrice(body.price) } : body;
    return request(`/products/${id}`, ownProductResponseSchema, { method: 'PATCH', body: normalized, authenticated: true, signal });
  },
  async removeProduct(id: string, signal?: AbortSignal): Promise<void> { await request(`/products/${id}`, noContent, { method: 'DELETE', authenticated: true, signal }); },
  /** Reserve a slot, POST the file to S3 (fields first, file last), then confirm. Returns the READY picture. */
  async uploadProductImage(productId: string, file: File, onStep?: (step: 'prepare' | 'upload' | 'confirm') => void, signal?: AbortSignal): Promise<ProductImage> {
    const check = validateImageFile(file);
    if (check) throw new Error(check);
    if (!z.uuid().safeParse(productId).success) throw new ApiError(400, 'VALIDATION_ERROR');
    onStep?.('prepare');
    const slot = await request(`/products/${productId}/images/upload-url`, uploadSlotSchema, {
      method: 'POST', body: { contentType: file.type, sizeBytes: file.size }, authenticated: true, retryAfterRefresh: true, signal,
    });
    onStep?.('upload');
    const form = new FormData();
    for (const [name, value] of Object.entries(slot.upload.fields)) form.append(name, value);
    form.append('file', file);
    let response: Response;
    try {
      response = await fetch(slot.upload.url, { method: 'POST', body: form, credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.any([signal, AbortSignal.timeout(60000)].filter((value): value is AbortSignal => Boolean(value))) });
    } catch (error) {
      throw publicRequestError(error, 'Le transfert de la photo a échoué. Vérifiez votre connexion.');
    }
    if (!response.ok) throw new Error('Le transfert de la photo a été refusé.');
    onStep?.('confirm');
    return request(`/products/${productId}/images/${slot.imageId}/confirm`, productImageSchema, { method: 'POST', authenticated: true, retryAfterRefresh: true, signal });
  },
  async removeProductImage(productId: string, imageId: string, signal?: AbortSignal): Promise<void> {
    if (!z.uuid().safeParse(productId).success || !z.uuid().safeParse(imageId).success) throw new ApiError(400, 'VALIDATION_ERROR');
    await request(`/products/${productId}/images/${imageId}`, noContent, { method: 'DELETE', authenticated: true, retryAfterRefresh: true, signal });
  },
  conversations(cursor?: string, signal?: AbortSignal) { return request('/conversations', conversationPageSchema, { query: { cursor, limit: 20 }, authenticated: true, signal }); },
  openConversation(productId: string, signal?: AbortSignal) { return request('/conversations', conversationSchema, { method: 'POST', body: { productId }, authenticated: true, signal }); },
  messages(conversationId: string, afterSeq?: number, signal?: AbortSignal, cursor?: string, limit = 50) {
    if (!z.uuid().safeParse(conversationId).success || (cursor !== undefined && afterSeq !== undefined)
      || !Number.isInteger(limit) || limit < 1 || limit > 100
      || (afterSeq !== undefined && (!Number.isInteger(afterSeq) || afterSeq < 0 || afterSeq > 2147483647))) {
      return Promise.reject(new ApiError(400, 'VALIDATION_ERROR'));
    }
    return request(`/conversations/${conversationId}/messages`, messagePageSchema, { query: { afterSeq, cursor, limit }, authenticated: true, signal });
  },
  sendMessage(conversationId: string, body: string, clientMessageId: string = crypto.randomUUID(), signal?: AbortSignal) { return request(`/conversations/${conversationId}/messages`, messageSchema, { method: 'POST', body: { body, clientMessageId }, authenticated: true, retryAfterRefresh: true, signal }); },
  assistant(message: string, signal?: AbortSignal, history: Array<{ role: 'user' | 'assistant'; content: string }> = []) {
    const normalized = message.trim();
    if (!normalized || [...normalized].length > 2000) return Promise.reject(new ApiError(400, 'VALIDATION_ERROR'));
    let remaining = 8000 - [...normalized].length;
    const selected: typeof history = [];
    for (const turn of history.slice(-10).reverse()) {
      const content = turn.content.trim(), length = [...content].length;
      if (!length || length > 2000 || length > remaining) break;
      selected.unshift({ role: turn.role, content }); remaining -= length;
    }
    return request('/assistant/chat', assistantResponseSchema, { method: 'POST', body: { message: normalized, ...(selected.length ? { history: selected } : {}) }, authenticated: true, signal });
  },
};

export function toProduct(dto: z.input<typeof productResponseSchema> | z.input<typeof ownProductResponseSchema>, categories: ApiCategory[], ownerId?: string, version?: number): Product {
  const canonicalVersion = 'version' in dto ? dto.version : version;
  return {
    id: dto.id, title: dto.title, description: dto.description, price: dto.price, currency: 'MAD',
    categoryId: dto.categoryId, category: categories.find((item) => item.id === dto.categoryId)?.label || 'Autre',
    seller: dto.seller.displayName, sellerId: dto.seller.id, ...(ownerId ? { ownerId } : {}),
    images: (dto.images ?? []).flatMap((image) => { const url = safeMediaUrl(image.url); return url ? [{ ...image, url }] : []; }),
    ...(canonicalVersion ? { version: canonicalVersion } : {}), active: !('status' in dto) || dto.status === 'ACTIVE',
    createdAt: dto.createdAt, updatedAt: dto.updatedAt,
  };
}

function canonicalPrice(value: string): string {
  const parsed = z.string().regex(/^(?:0|[1-9]\d{0,6})(?:\.\d{1,2})?$/).safeParse(value.trim());
  if (!parsed.success) throw new Error('Saisissez un prix valide avec au plus deux décimales.');
  const [whole, fraction = ''] = parsed.data.split('.');
  return `${whole}.${fraction.padEnd(2, '0')}`;
}
