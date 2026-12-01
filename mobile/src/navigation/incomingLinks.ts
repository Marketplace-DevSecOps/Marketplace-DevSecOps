import { isPrivatePath, safeLink } from './destinations';

export const APP_SCHEME = 'secure-marketplace';
export const INVALID_LINK = '/invalid-link';
// Native URLs become an internal allowlisted path. Never return an external URL.
export function resolveIncomingLink(input: unknown, options: { metroBase?: string } = {}): string {
  try {
    if (typeof input !== 'string' || input.length > 2048 || /[\\\s\u0000-\u001f\u007f#]/.test(input)) return INVALID_LINK;
    let internal = input;
    if (!input.startsWith('/')) {
      const schemeEnd = input.indexOf('://');
      if (schemeEnd < 1) return INVALID_LINK;
      const scheme = input.slice(0, schemeEnd);
      if (!/^[a-z][a-z0-9+.-]*$/.test(scheme)) return INVALID_LINK;
      // Split the raw URL without backtracking or URL pathname normalization.
      const remainder = input.slice(schemeEnd + 3);
      const queryStart = remainder.indexOf('?');
      const query = queryStart < 0 ? '' : remainder.slice(queryStart);
      const target = queryStart < 0 ? remainder : remainder.slice(0, queryStart);
      const pathStart = target.indexOf('/');
      const authority = pathStart < 0 ? target : target.slice(0, pathStart);
      const path = pathStart < 0 ? '' : target.slice(pathStart);
      const url = new URL(input);
      if (url.username || url.password) return INVALID_LINK;
      if (scheme === APP_SCHEME) {
        if (url.port) return INVALID_LINK;
        internal = (authority ? '/' + authority : '') + path + query;
        if (!internal || internal.startsWith('?')) internal = '/' + internal;
      } else {
        if (!options.metroBase) return INVALID_LINK;
        const metro = new URL(options.metroBase);
        if (!['exp:', 'exps:'].includes(url.protocol) || url.protocol !== metro.protocol || url.host !== metro.host) return INVALID_LINK;
        if (path === '' || path === '/') internal = '/' + query;
        else if (path.startsWith('/--/')) internal = path.slice(3) + query;
        else return INVALID_LINK;
      }
    }
    const link = safeLink(internal);
    if (!link) return INVALID_LINK;
    if (isPrivatePath(link.path)) return '/login?returnTo=' + encodeURIComponent(link.path);
    return link.path + (link.returnTo ? '?returnTo=' + encodeURIComponent(link.returnTo) : '');
  } catch { return INVALID_LINK; }
}
