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
