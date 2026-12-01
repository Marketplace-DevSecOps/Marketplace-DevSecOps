import type { RequestHandler } from 'express';
import { AppError } from './errors.js';

/** A body is announced by a non-zero Content-Length or any Transfer-Encoding. */
function hasBody(headers: { 'content-length'?: string | undefined; 'transfer-encoding'?: string | undefined }): boolean {
  if (headers['transfer-encoding'] !== undefined) return true;
  const length = Number(headers['content-length'] ?? '0');
  return !Number.isFinite(length) || length > 0;
}

/**
 * JSON-only API: a request that carries a body must declare
 * `Content-Type: application/json`, otherwise `415 UNSUPPORTED_MEDIA_TYPE`
 * before the body is read. This also refuses the `text/plain` and form bodies a
 * cross-site HTML form or "simple" fetch can send without a CORS preflight.
 * Bodyless requests (Web refresh/logout, GET, DELETE) are unaffected.
 */
export function requireJsonBody(): RequestHandler {
  return (req, _res, next) => {
    if (hasBody(req.headers) && !req.is('application/json')) {
      next(new AppError('UNSUPPORTED_MEDIA_TYPE'));
      return;
    }
    next();
  };
}
