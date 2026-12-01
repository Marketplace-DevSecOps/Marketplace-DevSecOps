# PostgreSQL roles: application vs migration

Spec reference: `docs/responsibilities/Khanfaf_ELKHANFAF.md` section 7 ("Limiter le rôle PostgreSQL applicatif, séparer les droits de migration").

## Roles

| Role | Used by | Privileges |
|---|---|---|
| Migration role (owner of the schema and tables; `marketplace` in local Docker) | `prisma migrate deploy` / `migrate dev`, `prisma/sql/app-role.sql` | Owns the objects, runs DDL. Never used by the running API. |
| `marketplace_app` | The running API (`DATABASE_URL`) | `SELECT`, `INSERT`, `UPDATE`, `DELETE` on the application tables, `USAGE, SELECT` on sequences. Nothing else. |

`marketplace_app` is created with `LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT`. It has:

- `CONNECT` on the database, but no `CREATE` and no `TEMPORARY` (revoked from `PUBLIC` too; the owner keeps them);
- `USAGE` on schema `public`, but no `CREATE`;
- no `TRUNCATE`, `REFERENCES` or `TRIGGER` on tables, and it is not an owner, so `ALTER`/`DROP` fail;
- no access at all to `_prisma_migrations`.

In local Docker the migration role is the container superuser. In a shared or production environment it should be a dedicated non-superuser role that owns the schema; the app role script works the same way.

## Creating or updating the app role

Run the script as the migration role, after migrations, on each database (dev, test, production). The password is passed as a psql variable and is never written in the repository:

```sh
psql "$DATABASE_URL_MIGRATE" -v ON_ERROR_STOP=1 \
     -v app_password="$APP_DB_PASSWORD" -f backend/prisma/sql/app-role.sql
```

Local Docker equivalent (PowerShell, from the repository root):

```powershell
$pw = Read-Host 'marketplace_app password'
Get-Content backend/prisma/sql/app-role.sql -Raw |
  docker exec -i marketplace-db-dev-1 psql -U marketplace -d marketplace_dev -v ON_ERROR_STOP=1 -v app_password=$pw -f -
```

The script is idempotent: it creates the role only if missing, resets the password and attributes, and re-applies the grants from a clean slate. Default privileges grant DML on tables and sequences that the migration role creates later. Re-run the script after every new migration anyway, so the result does not depend on which role ran the migration. Without `app_password` the script stops with an error before changing anything.

## Connection URLs

| Variable | Role | Read by |
|---|---|---|
| `DATABASE_URL` | `marketplace_app` | The running API (`src/infrastructure/config.ts`) and the seed (`prisma/seed.ts`, DML only). |
| `DATABASE_URL_MIGRATE` | Migration role (owner) | `prisma.config.ts` only, i.e. the Prisma CLI (`migrate deploy`, `migrate dev`, `migrate reset`). Falls back to `DATABASE_URL` when unset or empty. Not part of the app's config schema: the running API never reads it, and a deployment must not inject it into the API process. |
| `DATABASE_URL_TEST` | Owner of the test database | Tests (`NODE_ENV=test`), `npm run test:db`. Stays on the owner: tests reset the schema and truncate tables. |

Order on a fresh or upgraded database: `npm run db:migrate:deploy` (uses `DATABASE_URL_MIGRATE`) → `psql … -f prisma/sql/app-role.sql` (as the owner, see above) → start the API (uses `DATABASE_URL` = `marketplace_app`). The password in `DATABASE_URL` is the `app_password` given to the script.

Why the test guard overrides both URLs: `prisma.config.ts` prefers `DATABASE_URL_MIGRATE`, which a developer's `.env` points at the dev database. Every test reset (`npm run test:db`, the vitest `globalSetup`, `tests/integration/migrations.test.ts`) goes through `runPrismaAgainstTestDb` in `tests/helpers/testDbGuard.ts`, which sets **both** `DATABASE_URL` and `DATABASE_URL_MIGRATE` to the guarded test URL (`prismaTestEnv`). A `migrate reset --force` can therefore never follow `DATABASE_URL_MIGRATE` to the dev database. Unit test: `tests/unit/test-db-guard.test.ts`.

Switching a local `backend/.env` to the app role (the file is never committed; `.env.example` shows the target values):

1. Add `DATABASE_URL_MIGRATE=` with the current owner URL (`marketplace` user, dev database).
2. Run `npm run db:migrate:deploy`, then `app-role.sql` with a password of your choice (Local Docker command above).
3. Change `DATABASE_URL` to `postgresql://marketplace_app:<that password>@localhost:<port>/marketplace_dev`.
4. Start the API. A `permission denied` (`42501`) in the logs means a grant is missing: re-run the script after the latest migration.

## Tests

`backend/tests/integration/app-role.test.ts` applies `prisma/sql/app-role.sql` to the test database with a random password, through `tests/helpers/appRole.ts` (`applyAppRoleSql`): the helper drops the psql meta-command lines (`\set`, the `\if … \endif` guard), substitutes `:'app_password'` and `:"DBNAME"` with an escaped literal and identifier, and runs the result as one query with `pg`. The same file keeps working with `psql`. The test proves:

- the role has `LOGIN` and no elevated attribute; a second run succeeds and leaves the same grants (idempotent);
- as `marketplace_app`: `SELECT`, `INSERT`, `UPDATE`, `DELETE` succeed; `CREATE TABLE`, `ALTER TABLE`, `DROP TABLE`, `TRUNCATE`, reading `_prisma_migrations`, `CREATE TEMP TABLE` and `CREATE SCHEMA` fail with SQLSTATE `42501`;
- a representative flow runs with the API connected as `marketplace_app`: register, Web login/refresh/logout, mobile login/refresh/logout, `GET`/`PATCH /users/me`, categories, create/patch/search/list/delete products, open/list conversations, REST send and history, Socket.IO `conversation:join` + `message:send` (with `message:created`), assistant chat.

The rest of the suite keeps the owner: fixtures and `truncateAll` need `TRUNCATE`, which the app role is denied by design. The role is cluster-wide, so after a test run `marketplace_app` exists on the test database server with a random password; it is never used outside the tests.

## Verification (dev Docker database, PostgreSQL 16)

Applied on `marketplace_dev` (container `marketplace-db-dev-1`) with a random password, re-applied a second time (idempotent, exit 0), then run once without `app_password` (stopped with `app_password is required`, exit code 3). Checks made as `marketplace_app` over TCP with scram-sha-256 password authentication:

| Check | Result |
|---|---|
| Role attributes | `rolsuper`, `rolcreatedb`, `rolcreaterole`, `rolbypassrls`, `rolreplication` all false |
| `SELECT count(*) FROM "Category"` | OK (4 rows) |
| `INSERT`, `UPDATE`, `DELETE` on `"Category"` (in a rolled-back transaction) | OK |
| `CREATE TABLE evil (id int)` | `permission denied for schema public` |
| `CREATE TEMP TABLE` | `permission denied to create temporary tables` |
| `ALTER TABLE "User" ADD COLUMN` | `must be owner of table User` |
| `DROP TABLE "Message"` | `must be owner of table Message` |
| `TRUNCATE "Session"` | `permission denied for table Session` |
| `CREATE SCHEMA evil` | `permission denied for database marketplace_dev` |
| `SELECT` on `_prisma_migrations` | `permission denied for table _prisma_migrations` |
| Login with a wrong password | `password authentication failed` |
