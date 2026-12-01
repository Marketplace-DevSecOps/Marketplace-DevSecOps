import { Prisma } from '../generated/prisma/client.js';

/**
 * Classification of Prisma errors by code only. `meta.target` is not relied on:
 * driver adapters do not fill it reliably.
 */

/** A unique constraint rejected the write (P2002). */
export function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

/** The row targeted by an update or delete did not match its `where` (P2025). */
export function isRecordNotFound(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025';
}

/** An interactive transaction expired or could not start in time (P2028). */
export function isTransactionTimeout(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2028';
}

/**
 * Prisma codes of an unreachable or lost database: can't reach server (P1001,
 * raised by the pg adapter for a refused IP connection), timed out (P1002,
 * P1008), connection closed (P1017), pool timeout (P2024).
 */
const UNAVAILABLE_PRISMA_CODES: ReadonlySet<string> = new Set(['P1001', 'P1002', 'P1008', 'P1017', 'P2024']);
/** Node network errno codes of a refused, reset, timed out or unresolvable connection. */
const UNAVAILABLE_ERRNO_CODES: ReadonlySet<string> = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
]);

/** SQLSTATE class 08 (connection exception), 57P01 (admin shutdown), 57P03 (cannot connect now). */
function isUnavailableSqlState(code: string): boolean {
  return /^08[0-9A-Z]{3}$/.test(code) || code === '57P01' || code === '57P03';
}

function stringCode(value: unknown): string | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const code = (value as { code?: unknown }).code;
  return typeof code === 'string' ? code : undefined;
}

/** SQLSTATE the pg driver adapter reports in `meta.driverAdapterError.cause.originalCode`. */
function adapterSqlState(err: Prisma.PrismaClientKnownRequestError): string | undefined {
  const meta = err.meta as { driverAdapterError?: { cause?: { originalCode?: unknown } } } | undefined;
  const code = meta?.driverAdapterError?.cause?.originalCode;
  return typeof code === 'string' ? code : undefined;
}

function hasUnavailableCode(code: string | undefined): boolean {
  return code !== undefined && (UNAVAILABLE_ERRNO_CODES.has(code) || isUnavailableSqlState(code));
}

/** The database could not be reached or dropped the connection (mapped to 503, not 500). */
export function isDatabaseUnavailable(err: unknown): boolean {
  if (err instanceof Prisma.PrismaClientInitializationError) return true;
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    // The pg adapter reports some network failures with the errno as `code`
    // (ECONNREFUSED for `localhost`, P1001 for `127.0.0.1`).
    return (
      UNAVAILABLE_PRISMA_CODES.has(err.code) || hasUnavailableCode(err.code) || hasUnavailableCode(adapterSqlState(err))
    );
  }
  return hasUnavailableCode(stringCode(err)) || hasUnavailableCode(stringCode(causeOf(err)));
}

function causeOf(err: unknown): unknown {
  return typeof err === 'object' && err !== null ? (err as { cause?: unknown }).cause : undefined;
}

/**
 * Only the code of a database-unavailable error, safe to log: the Prisma code,
 * an errno or an SQLSTATE. Error messages are never logged (they carry host names).
 */
export function databaseErrorCode(err: unknown): string {
  if (err instanceof Prisma.PrismaClientInitializationError) return err.errorCode ?? 'initialization';
  if (err instanceof Prisma.PrismaClientKnownRequestError) return err.code;
  for (const code of [stringCode(err), stringCode(causeOf(err))]) {
    if (code !== undefined && hasUnavailableCode(code)) return code;
  }
  return 'unknown';
}
