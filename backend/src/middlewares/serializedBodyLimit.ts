import type { RequestHandler } from 'express';
import { AppError } from './errors.js';

/**
 * Refuses a parsed JSON body whose serialization exceeds `maxBytes` UTF-8
 * bytes (413 PAYLOAD_TOO_LARGE), before validation. Measures the re-serialized
 * value, like the socket layer and the mobile client, so escapes such as
 * `\u0001` count as six bytes whatever the client sent on the wire.
 */
export function serializedBodyLimit(maxBytes: number): RequestHandler {
  return (req, _res, next) => {
    const body: unknown = req.body ?? null;
    if (Buffer.byteLength(JSON.stringify(body), 'utf8') > maxBytes) {
      next(new AppError('PAYLOAD_TOO_LARGE'));
      return;
    }
    next();
  };
}
