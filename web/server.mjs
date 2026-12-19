import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.env.STATIC_ROOT || fileURLToPath(new URL('./dist/', import.meta.url));
const contentTypes = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.ico', 'image/x-icon'],
]);

function safePath(urlPath) {
  const decoded = decodeURIComponent(urlPath.split('?')[0] || '/');
  const candidate = normalize(join(root, decoded));
  return relative(root, candidate).startsWith('..') ? null : candidate;
}

async function serve(res, path) {
  try {
    const body = await readFile(path);
    res.writeHead(200, {
      'Content-Type': contentTypes.get(extname(path)) || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    });
    res.end(body);
    return true;
  } catch {
    return false;
  }
}

createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    res.end();
    return;
  }
  try {
    const requested = safePath(req.url || '/');
    if (requested && await serve(res, requested)) return;
    if (requested && await serve(res, join(root, 'index.html'))) return;
    res.writeHead(404);
    res.end('Not found');
  } catch {
    res.writeHead(400);
    res.end('Bad request');
  }
}).listen(Number(process.env.PORT || 8080), '0.0.0.0');
