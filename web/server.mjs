import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const defaultRoot = resolve(process.env.STATIC_ROOT || join(process.cwd(), 'dist'));
const contentTypes = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.ico', 'image/x-icon'],
  ['.woff2', 'font/woff2'],
  ['.txt', 'text/plain; charset=utf-8'],
]);

// URL accepts wildcards and separators with special meaning inside a CSP.
function isConcreteOrigin(url) {
  return !/[*;,]/.test(url.hostname) && !url.username && !url.password
    && url.pathname === '/' && !url.search && !url.hash;
}

function mediaUploadOrigin() {
  const raw = process.env.MEDIA_UPLOAD_ORIGIN;
  if (!raw) return '';
  const url = new URL(raw);
  if (url.protocol !== 'https:' || !isConcreteOrigin(url)) {
    throw new Error('MEDIA_UPLOAD_ORIGIN must be an HTTPS origin.');
  }
  return url.origin;
}
function securityHeaders(apiOrigin) {
  const api = new URL(apiOrigin);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(api.hostname);
  if (!isConcreteOrigin(api)
    || (api.protocol !== 'https:' && !(local && api.protocol === 'http:'))) {
    throw new Error('API_ORIGIN must be an HTTPS origin, or a local HTTP origin.');
  }
  const socketProtocol = api.protocol === 'https:' ? 'wss:' : 'ws:';
  const upload = mediaUploadOrigin();
  const socketOrigin = `${socketProtocol}//${api.host}`;
  return {
    'Content-Security-Policy': `default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self' data:; connect-src 'self' ${api.origin} ${socketOrigin}${upload ? ' ' + upload : ''}`,
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), geolocation=(), microphone=()',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
  };
}

function resolveStaticPath(root, urlPath) {
  const decoded = decodeURIComponent(urlPath);
  if (decoded.includes('\0')) return null;
  const candidate = resolve(root, `.${decoded}`);
  const pathFromRoot = relative(root, candidate);
  if (pathFromRoot === '..' || pathFromRoot.startsWith(`..${sep}`) || isAbsolute(pathFromRoot)) return null;
  return candidate;
}

async function sendFile(res, headers, path) {
  try {
    const body = await readFile(path);
    res.writeHead(200, { ...headers, 'Content-Type': contentTypes.get(extname(path).toLowerCase()) || 'application/octet-stream' });
    res.end(body);
    return true;
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR' || error?.code === 'EISDIR') return false;
    throw error;
  }
}

function configuredApiOrigin(root) {
  if (process.env.API_ORIGIN) return process.env.API_ORIGIN;
  try {
    const config = JSON.parse(readFileSync(join(root, 'api-config.json'), 'utf8'));
    if (typeof config.apiOrigin !== 'string') throw new Error('Invalid public API configuration');
    return config.apiOrigin;
  } catch (error) {
    if (error?.code === 'ENOENT') return 'http://localhost:3000';
    // Keep parsing details and filesystem paths out of startup logs.
  }
  throw new Error('Invalid public API configuration');
}

export function createStaticServer(root = process.env.STATIC_ROOT || defaultRoot, apiOrigin = configuredApiOrigin(root)) {
  const staticRoot = resolve(root);
  const headers = securityHeaders(apiOrigin);
  const errorHeaders = { ...headers, 'Content-Type': 'text/plain; charset=utf-8' };

  return createServer(async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { ...headers, Allow: 'GET, HEAD' });
      res.end();
      return;
    }

    try {
      const pathname = new URL(req.url || '/', 'http://localhost').pathname;
      const requested = resolveStaticPath(staticRoot, pathname);
      if (!requested) {
        res.writeHead(400, errorHeaders);
        res.end('Bad request');
        return;
      }
      if (await sendFile(res, headers, requested)) return;

      const acceptsHtml = (req.headers.accept || '').includes('text/html');
      const isRoute = !extname(pathname);
      if (req.method === 'GET' && acceptsHtml && isRoute
        && await sendFile(res, headers, join(staticRoot, 'index.html'))) return;

      res.writeHead(404, errorHeaders);
      res.end('Not found');
    } catch {
      res.writeHead(400, errorHeaders);
      res.end('Bad request');
    }
  });
}

const entry = process.argv[1] ? resolve(process.argv[1]) : '';
const modulePath = import.meta.url.startsWith('file:') ? resolve(fileURLToPath(import.meta.url)) : '';
if (modulePath && entry === modulePath) {
  createStaticServer().listen(Number(process.env.PORT || 8080), '0.0.0.0');
}
