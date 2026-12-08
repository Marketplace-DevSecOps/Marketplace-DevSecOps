const publicKeys = new Set(['EXPO_PUBLIC_API_MODE', 'EXPO_PUBLIC_API_URL', 'EXPO_PUBLIC_API_TIMEOUT_MS', 'EXPO_PUBLIC_ALLOW_LOCAL_HTTP']);
function privateHost(host) {
  if (host === 'localhost' || host === '[::1]') return true;
  const p = host.split('.').map(Number);
  return p.length === 4 && p.every(n => Number.isInteger(n) && n >= 0 && n <= 255)
    && (p[0] === 127 || p[0] === 10 || (p[0] === 192 && p[1] === 168) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31));
}
// Development-only launcher policy; runtime readApiConfig remains authoritative.
export function demoPolicy(env) {
  const issues = [];
  if (Object.keys(env).some(key => key.startsWith('EXPO_PUBLIC_') && !publicKeys.has(key))) issues.push('UNAPPROVED_PUBLIC_KEY');
  if (env.NODE_TLS_REJECT_UNAUTHORIZED === '0') issues.push('TLS_BYPASS_FORBIDDEN');
  const mode = env.EXPO_PUBLIC_API_MODE ?? 'real';
  if (!['real', 'mock'].includes(mode)) issues.push('INVALID_MODE');
  const timeout = env.EXPO_PUBLIC_API_TIMEOUT_MS === undefined ? 15000 : Number(env.EXPO_PUBLIC_API_TIMEOUT_MS);
  if (!Number.isSafeInteger(timeout) || timeout < 100 || timeout > 60000) issues.push('INVALID_TIMEOUT');
  let socketOrigin = null;
  if (mode === 'real') {
    try {
      const url = new URL(env.EXPO_PUBLIC_API_URL);
      if (url.username || url.password || url.search || url.hash || url.pathname.replace(/\/$/, '') !== '/api/v1') throw new Error();
      if (url.protocol !== 'https:' && !(url.protocol === 'http:' && env.EXPO_PUBLIC_ALLOW_LOCAL_HTTP === 'true' && privateHost(url.hostname))) throw new Error();
      socketOrigin = url.origin;
    } catch { issues.push('INVALID_API_URL'); }
  }
  return { issues, mode, socketOrigin, socketPath: '/socket.io', buildType: 'Expo Go development host', releaseBuild: false };
}
