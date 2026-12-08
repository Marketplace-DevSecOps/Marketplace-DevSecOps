// Process-environment preflight, not native binary or certificate verification.
export function releaseIssues(env) {
  const issues = [];
  if (env.EXPO_PUBLIC_API_MODE !== 'real') issues.push('REAL_MODE_REQUIRED');
  if (env.EXPO_PUBLIC_ALLOW_LOCAL_HTTP !== undefined && env.EXPO_PUBLIC_ALLOW_LOCAL_HTTP !== 'false') issues.push('LOCAL_HTTP_OPT_IN_FORBIDDEN');
  try {
    const url = new URL(env.EXPO_PUBLIC_API_URL);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash
      || url.pathname.replace(/\/$/, '') !== '/api/v1') issues.push('HTTPS_API_URL_REQUIRED');
  } catch { issues.push('HTTPS_API_URL_REQUIRED'); }
  if (env.NODE_TLS_REJECT_UNAUTHORIZED === '0') issues.push('TLS_BYPASS_FORBIDDEN');
  for (const key of Object.keys(env)) if (key.startsWith('EXPO_PUBLIC_') && /SECRET|PASSWORD|TOKEN|PRIVATE|API_KEY/i.test(key)) issues.push('PUBLIC_SECRET_NAME');
  return [...new Set(issues)];
}
