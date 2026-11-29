import type { Href } from 'expo-router';
import { isRouteId } from './routeId';

type DynamicPath = string & { readonly __validatedRoute: unique symbol };
export type AllowedPath = '/' | '/login' | '/register' | '/profile' | '/conversations' | '/invalid-link' | DynamicPath;
export type ReturnPath = Exclude<AllowedPath, '/login' | '/register' | '/invalid-link'>;
export type SafeLink = { path: AllowedPath; returnTo?: ReturnPath };
export const isPrivatePath = (path: string) => path === '/profile' || path === '/conversations' || path.startsWith('/conversations/');
export const isAuthPath = (path: string) => path === '/login' || path === '/register';

// Exact allowlist: no decoding, relative segments, aliases, query, hash or external URLs.
export function safePath(value: unknown): AllowedPath | null {
  if (typeof value !== 'string' || value.length > 180) return null;
  if (['/', '/login', '/register', '/profile', '/conversations', '/invalid-link'].includes(value)) return value as AllowedPath;
  const match = value.match(/^\/(products|conversations)\/([^/]+)$/);
  if (!match || !isRouteId(match[2])) return null;
  return ('/' + match[1] + '/' + match[2].toLowerCase()) as DynamicPath;
}
export function safeReturnPath(value: unknown): ReturnPath | null {
  const path = safePath(value);
  return path && !isAuthPath(path) && path !== '/invalid-link' ? path as ReturnPath : null;
}
export function safeLink(value: unknown): SafeLink | null {
  let pathname: unknown;
  let params: Record<string, unknown> = {};
  if (typeof value === 'string') {
    if (value.includes('#')) return null;
    const [path, query, extra] = value.split('?');
    if (extra !== undefined) return null;
    pathname = path;
    const search = new URLSearchParams(query);
    for (const [key, entry] of search) {
      if (Object.hasOwn(params, key)) return null;
      Object.defineProperty(params, key, { value: entry, enumerable: true });
    }
  } else if (value && typeof value === 'object' && !Array.isArray(value)) {
    const href = value as Record<string, unknown>;
    if (Object.keys(href).some((key) => key !== 'pathname' && key !== 'params')) return null;
    pathname = href.pathname;
    if (href.params !== undefined) {
      if (!href.params || typeof href.params !== 'object' || Array.isArray(href.params)) return null;
      params = href.params as Record<string, unknown>;
    }
    if (pathname === '/products/[id]' || pathname === '/conversations/[id]') {
      if (Object.keys(params).length !== 1 || !isRouteId(params.id)) return null;
      pathname = pathname.replace('[id]', params.id);
      params = {};
    }
  } else return null;
  const path = safePath(pathname);
  if (!path) return null;
  const keys = Object.keys(params);
  if (!keys.length) return { path };
  if (!isAuthPath(path) || keys.length !== 1 || keys[0] !== 'returnTo') return null;
  const returnTo = safeReturnPath(params.returnTo);
  return returnTo ? { path, returnTo } : null;
}
export function routeHref(link: SafeLink): Href {
  const { path, returnTo } = link;
  if (path === '/login' || path === '/register') {
    const pathname = path === '/login' ? '/login' : '/register';
    return returnTo ? { pathname, params: { returnTo } } : pathname;
  }
  if (path.startsWith('/products/')) return { pathname: '/products/[id]', params: { id: path.slice(10) } };
  if (path.startsWith('/conversations/')) return { pathname: '/conversations/[id]', params: { id: path.slice(15) } };
  return path as '/' | '/profile' | '/conversations' | '/invalid-link';
}
export function loginHref(returnTo: ReturnPath): Href {
  return { pathname: '/login', params: { returnTo } };
}
