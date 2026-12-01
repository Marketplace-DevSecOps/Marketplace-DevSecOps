// Applies backend/prisma/sql/app-role.sql (the psql script used in every
// environment, see docs/backend/db-roles.md) to the guarded test database
// without psql, and builds the URL of the least-privilege role.
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { assertSafeTestDatabaseUrl } from './testDbGuard.js';

export const APP_ROLE = 'marketplace_app';

const SCRIPT_URL = new URL('../../prisma/sql/app-role.sql', import.meta.url);

/**
 * The script as plain SQL: psql meta-command lines (`\set`, `\if` ... `\endif`
 * guard) are dropped, `:'app_password'` and `:"DBNAME"` become the given
 * already-escaped literal and identifier.
 */
export function appRoleSql(script: string, { passwordLiteral, databaseIdentifier }: { passwordLiteral: string; databaseIdentifier: string }): string {
  const kept: string[] = [];
  let inGuard = false;
  for (const line of script.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith('\\if')) inGuard = true;
    else if (trimmed.startsWith('\\endif')) inGuard = false;
    else if (!inGuard && !trimmed.startsWith('\\')) kept.push(line);
  }
  const sql = kept.join('\n');
  if (!sql.includes(":'app_password'") || !sql.includes(':"DBNAME"')) {
    throw new Error('app-role.sql no longer uses the app_password and DBNAME variables');
  }
  return sql.replaceAll(":'app_password'", passwordLiteral).replaceAll(':"DBNAME"', databaseIdentifier);
}

/** Runs app-role.sql as the owner of the test database (`ownerUrl`), with `password` for marketplace_app. */
export async function applyAppRoleSql(ownerUrl: string, password: string): Promise<void> {
  assertSafeTestDatabaseUrl(ownerUrl);
  const database = decodeURIComponent(new URL(ownerUrl).pathname.replace(/^\//, ''));
  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    const sql = appRoleSql(readFileSync(SCRIPT_URL, 'utf8'), {
      passwordLiteral: client.escapeLiteral(password),
      databaseIdentifier: client.escapeIdentifier(database),
    });
    // One simple-protocol query: several statements, no parameters.
    await client.query(sql);
  } finally {
    await client.end();
  }
}

/** `ownerUrl` with the marketplace_app credentials (same host, port and database). */
export function appRoleUrl(ownerUrl: string, password: string): string {
  const url = new URL(ownerUrl);
  url.username = APP_ROLE;
  url.password = encodeURIComponent(password);
  return url.toString();
}
