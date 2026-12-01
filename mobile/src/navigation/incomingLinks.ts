import { isPrivatePath, safeLink } from './destinations';

export const APP_SCHEME = 'secure-marketplace';
export const INVALID_LINK = '/invalid-link';
// Native URLs become an internal allowlisted path. Never return an external URL.
export function resolveIncomingLink(input: unknown, options: { metroBase?: string } = {}): string {
  try {
    if (typeof input !== 'string' || input.length > 2048 || /[\\\s\u0000-\u001f\u007f#]/.test(input)) return INVALID_LINK;
    let internal = input;
    if (!input.startsWith('/')) {
      const raw = input.match(/^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)([^?#]*)(\?[^#]*)?$/);
      if (!raw) return INVALID_LINK;
      const url = new URL(input);
      if (url.username || url.password) return INVALID_LINK;
      const query = raw[4] ?? '';
      if (raw[1] === APP_SCHEME) {
        if (url.port) return INVALID_LINK;
        internal = (raw[2] ? '/' + raw[2] : '') + raw[3] + query;
        if (!internal || internal.startsWith('?')) internal = '/' + internal;
      } else {
        if (!options.metroBase) return INVALID_LINK;
        const metro = new URL(options.metroBase);
        if (!['exp:', 'exps:'].includes(url.protocol) || url.protocol !== metro.protocol || url.host !== metro.host) return INVALID_LINK;
        const path = raw[3] ?? '';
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
