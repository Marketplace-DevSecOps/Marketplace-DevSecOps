import axios, { AxiosHeaders, type AxiosAdapter, type AxiosResponse } from 'axios';
import { z } from 'zod';
import type { ApiConfig } from './config';
import { ApiError, httpError, type ServiceMode } from './errors';
import type { RequestCredential, SessionAccess, SessionScope } from './sessionTypes';

export type RequestOptions = { signal?: AbortSignal };
export type HttpRequest<T> = RequestOptions & {
  method: 'GET' | 'POST' | 'PATCH'; path: string; schema: z.ZodType<T>;
  statuses: readonly number[]; body?: unknown; query?: Record<string, unknown>;
  authenticated?: boolean;
};
export interface HttpClient {
  readonly mode: ServiceMode;
  request<T>(request: HttpRequest<T>): Promise<T>;
}

function responseHeader(headers: AxiosResponse['headers'], name: string): unknown {
  if (headers instanceof AxiosHeaders) return headers.get(name);
  return Object.entries(headers).find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1];
}

export function createHttpClient(config: ApiConfig, dependencies: {
  adapter?: AxiosAdapter; accessToken?: () => string | null; now?: () => number; session?: SessionAccess;
} = {}): HttpClient {
  const now = dependencies.now ?? Date.now;
  const instance = axios.create({
    baseURL: config.baseURL, timeout: config.timeoutMs, withCredentials: false,
    headers: { Accept: 'application/json' }, responseType: 'json',
    transitional: { silentJSONParsing: false, forcedJSONParsing: true, clarifyTimeoutError: true },
    validateStatus: () => true, maxRedirects: 0,
    ...(dependencies.adapter ? { adapter: dependencies.adapter } : {}),
  });
  const cooldowns = new Map<string, ApiError>();
  dependencies.session?.registerPrivateCleanup?.(() => cooldowns.clear());
  const remember = (key: string, error: ApiError) => {
    if (error.retryAt !== undefined && error.retryAt > now()) {
      if (cooldowns.size >= 100) cooldowns.delete(cooldowns.keys().next().value!);
      cooldowns.set(key, error);
    }
    return error;
  };
  const transport = {
    mode: config.mode,
    async request<T>(request: HttpRequest<T>, credential?: RequestCredential): Promise<T> {
      const source = config.mode;
      if (request.signal?.aborted) throw new ApiError('cancelled', { source });
      // Only internal relative API paths. A caller cannot redirect a bearer to another origin.
      if (!/^\/[A-Za-z0-9/-]+$/.test(request.path) || request.path.includes('//')) {
        throw new ApiError('configuration', { source });
      }
      const key = request.method + ' ' + request.path;
      for (const [route, error] of cooldowns) {
        if ((error.retryAt ?? 0) <= now()) cooldowns.delete(route);
      }
      const cooldown = cooldowns.get(key);
      if (cooldown) throw cooldown;
      const headers = new AxiosHeaders();
      if (request.body !== undefined) headers.setContentType('application/json');
      if (request.authenticated) {
        let token: string | null | undefined;
        try { token = credential?.accessToken ?? dependencies.accessToken?.(); }
        catch { throw new ApiError('unauthorized', { source }); }
        if (token) {
          if (token.length > 4096 || !/^[^\s\u0000-\u001f\u007f]+$/.test(token)) {
            throw new ApiError('unauthorized', { source });
          }
          headers.set('Authorization', 'Bearer ' + token);
        }
      }
      const controller = new AbortController();
      let timedOut = false;
      let rejectAborted!: (error: ApiError) => void;
      const cancelled = new Promise<never>((_resolve, reject) => { rejectAborted = reject; });
      const onAbort = () => rejectAborted(new ApiError(timedOut ? 'timeout' : 'cancelled', { source }));
      controller.signal.addEventListener('abort', onAbort, { once: true });
      const abort = () => controller.abort();
      const signals = [request.signal, credential?.signal].filter((signal): signal is AbortSignal => Boolean(signal));
      for (const signal of signals) {
        signal.addEventListener('abort', abort, { once: true });
        if (signal.aborted) controller.abort();
      }
      const startedAt = now();
      const timer = setTimeout(() => { timedOut = true; controller.abort(); }, config.timeoutMs);
      try {
        const response = await Promise.race([cancelled, instance.request<unknown>({
          method: request.method, url: request.path, headers,
          params: request.query, data: request.body, signal: controller.signal,
        })]);
        if (now() - startedAt >= config.timeoutMs) { timedOut = true; controller.abort(); }
        if (controller.signal.aborted) throw new ApiError(timedOut ? 'timeout' : 'cancelled', { source });
        if (response.status < 200 || response.status >= 300) {
          const error = httpError(response.status, response.data, {
            correlationId: responseHeader(response.headers, 'X-Request-Id'),
            retryAfter: responseHeader(response.headers, 'Retry-After'),
          }, now(), source);
          // Bounded in-memory hints, never timers or request replays.
          throw remember(key, error);
        }
        if (!request.statuses.includes(response.status)) {
          throw new ApiError('invalid_response', { status: response.status, source });
        }
        const parsed = request.schema.safeParse(response.data);
        if (!parsed.success) throw new ApiError('invalid_response', { status: response.status, source });
        return parsed.data;
      } catch (error: unknown) {
        if (error instanceof ApiError) throw error;
        if (timedOut || (axios.isAxiosError(error) && ['ECONNABORTED', 'ETIMEDOUT'].includes(error.code ?? ''))) {
          throw new ApiError('timeout', { source });
        }
        if (signals.some((signal) => signal.aborted) || axios.isCancel(error)) throw new ApiError('cancelled', { source });
        if (axios.isAxiosError(error) && error.response && error.response.status >= 400) {
          throw remember(key, httpError(error.response.status, undefined, {
            correlationId: responseHeader(error.response.headers, 'X-Request-Id'),
            retryAfter: responseHeader(error.response.headers, 'Retry-After'),
          }, now(), source));
        }
        if (axios.isAxiosError(error) && error.code === 'ERR_BAD_RESPONSE') throw new ApiError('invalid_response', { source });
        throw new ApiError('network', { source });
      } finally {
        clearTimeout(timer);
        controller.signal.removeEventListener('abort', onAbort);
        for (const signal of signals) signal.removeEventListener('abort', abort);
      }
    },
  };
  const session = dependencies.session;
  if (!session) return transport;
  function wait<T>(promise: Promise<T>, scope: SessionScope, signal?: AbortSignal): Promise<T> {
    return new Promise((resolve, reject) => {
      const signals = [scope.signal, signal].filter((value): value is AbortSignal => Boolean(value));
      const cleanup = () => { for (const value of signals) value.removeEventListener('abort', abort); };
      const abort = () => { cleanup(); reject(new ApiError('cancelled', { source: config.mode })); };
      for (const value of signals) value.addEventListener('abort', abort, { once: true });
      if (signals.some((value) => value.aborted)) abort();
      promise.then((value) => { cleanup(); resolve(value); }, (error: unknown) => { cleanup(); reject(error); });
    });
  }
  return {
    mode: config.mode,
    async request<T>(request: HttpRequest<T>): Promise<T> {
      if (!request.authenticated) return transport.request(request);
      if (request.signal?.aborted) throw new ApiError('cancelled', { source: config.mode });
      const scope = session.scope();
      try {
        let credential = await wait(session.authorize(scope), scope, request.signal);
        session.assertCurrent(scope);
        try {
          const value = await transport.request(request, credential);
          session.assertCurrent(scope);
          return value;
        } catch (error) {
          session.assertCurrent(scope);
          if (!(error instanceof ApiError) || error.kind !== 'unauthorized') throw error;
          if (request.method !== 'GET') {
            await session.rejectUnauthorized(credential);
            throw error;
          }
        }
        credential = await wait(session.renew(credential), scope, request.signal);
        session.assertCurrent(scope);
        try {
          const value = await transport.request(request, credential);
          session.assertCurrent(scope);
          return value;
        } catch (error) {
          session.assertCurrent(scope);
          if (error instanceof ApiError && error.kind === 'unauthorized') await session.rejectUnauthorized(credential);
          throw error;
        }
      } catch (error) {
        session.assertCurrent(scope);
        throw error;
      }
    },
  };
}
