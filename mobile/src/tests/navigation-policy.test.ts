import { routeHref, safeLink, safePath, safeReturnPath } from '../navigation/destinations';
import { createNavigationIntents } from '../navigation/intents';
import { resolveIncomingLink } from '../navigation/incomingLinks';
import { redirectSystemPath } from '../../app/+native-intent';

const id = '33333333-3333-4333-8333-333333333333';
const product = '/products/' + id;
const conversation = '/conversations/' + id;
it.each(['/', '/profile', '/conversations', product, conversation])('accepts the allowed return path %s', (path) => {
  expect(safeReturnPath(path)).toBe(path);
});
it.each([
  'https://evil.example.invalid', '//evil.example.invalid', 'javascript:alert(1)', '\\evil',
  '/profile?returnTo=https://evil.example.invalid', '/profile#fragment', '/products/../profile',
  '/(authenticated)/profile', '/%70rofile', '%2Fprofile', ' /profile', '/profile/',
  '/login', '/register', '/invalid-link', '/conversations/invalid',
  '/products/00000000-0000-0000-0000-000000000000', ['/profile'], null, undefined,
])('rejects an external, ambiguous, looping or unknown return destination %#', (path) => {
  expect(safeReturnPath(path)).toBeNull();
});
it('validates object hrefs, duplicate parameters, UUIDs and the full parameter allowlist', () => {
  expect(safeLink({ pathname: '/products/[id]', params: { id } })).toEqual({ path: product });
  expect(routeHref(safeLink(product)!)).toEqual({ pathname: '/products/[id]', params: { id } });
  expect(safeLink('/login?returnTo=%2Fconversations')).toEqual({ path: '/login', returnTo: '/conversations' });
  expect(safeLink('/login?returnTo=%252Fconversations')).toBeNull();
  expect(safeLink('/login?returnTo=%2Fprofile&returnTo=%2Fconversations')).toBeNull();
  expect(safeLink({ pathname: '/products/[id]', params: { id: [id] } })).toBeNull();
  expect(safeLink({ pathname: '/products/[id]', params: { id, redirect: 'https://evil.example.invalid' } })).toBeNull();
  expect(safeLink({ pathname: '/profile', params: { anything: 'ignored' } })).toBeNull();
  expect(safePath('/products/' + id.toUpperCase())).toBe(product);
});
it.each([
  ['secure-marketplace://products/' + id, product],
  ['secure-marketplace:///products/' + id, product],
  ['secure-marketplace://', '/'],
  ['secure-marketplace:///', '/'],
  ['secure-marketplace://login?returnTo=' + encodeURIComponent(product), '/login?returnTo=' + encodeURIComponent(product)],
  [product, product],
  ['secure-marketplace://conversations/' + id, '/login?returnTo=' + encodeURIComponent(conversation)],
  ['/login?returnTo=' + encodeURIComponent(product), '/login?returnTo=' + encodeURIComponent(product)],
])('maps an incoming app link to an internal destination %#', (input, expected) => {
  expect(resolveIncomingLink(input)).toBe(expected);
});
it.each([
  'https://evil.example.invalid/products/' + id, 'ftp://products/' + id,
  'secure-marketplace://evil/products/' + id, 'secure-marketplace://user@products/' + id,
  'secure-marketplace://products:443/' + id, 'secure-marketplace://products/../profile',
  'secure-marketplace://products/%2e%2e/profile', 'secure-marketplace://products/%ZZ',
  'secure-marketplace://products/' + id + '/extra', 'secure-marketplace://products/' + id + '?id=other',
  'secure-marketplace://products/' + id + '#fragment', 'secure-marketplace://profile/../../login',
  '/login?returnTo=https%3A%2F%2Fevil.example.invalid', '//evil.example.invalid',
  'secure-marketplace://products/invalid', 'secure-marketplace://products/' + id + '\n',
  'SECURE-MARKETPLACE://products/' + id, 'secure-marketplace:/products/' + id,
  'secure-marketplace://login?returnTo=%2Fprofile?extra=value',
  'secure-marketplace://' + 'a'.repeat(2000) + '?',
  'secure-marketplace://' + 'a'.repeat(2048),
  null, undefined, {}, '',
])('rejects a malformed, foreign or unsupported incoming link %#', (value) => {
  expect(resolveIncomingLink(value)).toBe('/invalid-link');
});
it('accepts an Expo Go URL only for the actual development Metro host', () => {
  const metroBase = 'exp://192.168.1.20:8081/--/';
  expect(resolveIncomingLink('exp://192.168.1.20:8081', { metroBase })).toBe('/');
  expect(resolveIncomingLink('exp://192.168.1.20:8081/', { metroBase })).toBe('/');
  expect(resolveIncomingLink('exp://192.168.1.20:8081/--/login?returnTo=' + encodeURIComponent(product), { metroBase }))
    .toBe('/login?returnTo=' + encodeURIComponent(product));
  expect(resolveIncomingLink('exp://192.168.1.20:8081/--' + product, { metroBase })).toBe(product);
  expect(resolveIncomingLink('exp://192.168.1.21:8081/--' + product, { metroBase })).toBe('/invalid-link');
  expect(resolveIncomingLink('exp://192.168.1.20:8081/--' + product)).toBe('/invalid-link');
  expect(resolveIncomingLink('exp://192.168.1.20:8081/--/../--' + product, { metroBase })).toBe('/invalid-link');
});
it('uses the native-intent entry point without throwing on malformed URLs', () => {
  expect(redirectSystemPath({ path: 'secure-marketplace://products/' + id, initial: true })).toBe(product);
  expect(redirectSystemPath({ path: 'secure-marketplace://%', initial: false })).toBe('/invalid-link');
});
it('keeps intentions isolated and discards them at a session boundary', () => {
  const a = createNavigationIntents();
  const b = createNavigationIntents();
  a.remember(conversation);
  expect(b.peek()).toBeNull();
  a.endSession();
  expect(a.peek()).toBeNull();
  expect(a.automaticCaptureAllowed()).toBe(false);
  a.validatedSession();
  expect(a.peek()).toBeNull();
  a.remember('https://evil.example.invalid');
  expect(a.peek()).toBeNull();
});
