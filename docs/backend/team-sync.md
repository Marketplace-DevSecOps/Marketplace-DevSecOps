# Team sync: Docker/CI (Abdelilah) and mobile contracts (Anas) vs backend

Date: 2026-11-27, backend at `0a7713c` on `develop`. Scope: teammates' work since `bee4394`
(Abdelilah `28804bb`, `fdae987`; Anas `745a9f5`, `6939a03`, `fed7a7f`, `bb74f25`, `7271595`).
Backend contracts referenced: `backend/src/contracts/{openapi.yaml,errors.ts,dto.ts,pagination.ts}`.

Per spec section 11 the backend contract is authoritative. Anas owns the mobile session transport
interface and the messaging protocol (conversation/message schemas, rooms, resync), so his decisions
there are adopted by the backend when they fit the spec. Teammates' files are not edited by the
backend; every change they need is listed in [Recommended changes](#recommended-changes).

## A. Docker Compose and Dockerfile

Files: `docker-compose.yml` (created by Mohamed in `eae1d4c`, extended by Abdelilah in `fdae987`),
`backend/dockerfile` (Abdelilah `28804bb`, fixed by Anas `bb74f25`), `backend/.dockerignore` (Anas `bb74f25`).

There is one compose file, so there is no service-name conflict. Abdelilah added a `backend` service
next to the existing `db-dev` and `db-test`.

| Item | Value | Compatible with the backend? |
|---|---|---|
| Services | `backend`, `db-dev`, `db-test` (project `marketplace`) | Yes. `db-test` is in the test-DB guard host allowlist (`tests/helpers/testDbGuard.ts`). |
| Ports | backend `127.0.0.1:3000`, db-dev `127.0.0.1:${POSTGRES_PORT}`, db-test `127.0.0.1:${POSTGRES_TEST_PORT}` | Yes, loopback only. |
| Interpolation | `${POSTGRES_*}` from the root `.env` or `--env-file backend/.env` | Yes, same variables as `backend/.env.example`. |
| Backend env | `env_file: backend/.env`, then `NODE_ENV=development`, `PORT=3000`, `DATABASE_URL=…@db-dev:5432/…`, `DATABASE_URL_TEST=…@db-test:5432/…` | Yes. The URLs differ, the test name contains `test`, and `CORS_ORIGINS`/`TRUST_PROXY` come from `backend/.env`. |
| Image | `node:24-bookworm-slim`, `npm ci` (dev deps included), `prisma generate`, `tsc` build, `CMD node dist/server.js` | Builds and runs. Prisma 7 config loads because `prisma.config.ts` is copied before `npm ci` (postinstall runs `prisma generate`). |
| `.dockerignore` | excludes `.env*`, `node_modules`, `dist`, `src/generated` | Yes. The client is generated in the Linux image, and no secret enters the build context. |

Problems found:

1. **Migrations are never applied to `db-dev`.** The image starts `node dist/server.js` directly. On a
   fresh volume `GET /api/v1/categories` fails with 500 until someone runs
   `docker compose run --rm backend npm run db:migrate:deploy`. The script exists (`db:migrate:deploy`);
   compose or the docs need to call it.
2. **`docker compose up -d` now also builds and starts the backend.** Before `fdae987` it started only
   the databases. Developers who run the API with `npm run dev` should start only the databases:
   `docker compose --env-file backend/.env up -d --wait db-dev db-test`. Otherwise the container takes
   port 3000.
3. **The dev backend depends on `db-test`.** `depends_on` waits for both databases, so the dev API
   cannot start without the test database. Only the test commands need it.
4. **The image runs as root and ships dev dependencies, npm and the TypeScript sources.** There is no
   multi-stage build, no `USER node` and no `npm ci --omit=dev` runtime stage. This is also why Trivy
   fails (section B).
5. Minor: Abdelilah's rewrite dropped the header comment that documented the compose usage.
   `.gitignore` gained `.git` (has no effect) and `.npmrc` (good).

## B. CI workflow (`.github/workflows/ci.yml`)

The `build-test-security` job copies `backend/.env.example` to `.env` and `backend/.env`, builds the
image, starts `db-dev` and `db-test`, then runs `npm run test:db`, `npm run typecheck` and `npm test`
inside the container with `NODE_ENV=test`, and finally runs Trivy on `marketplace-backend:latest`.

| Backend need | Provided by CI? |
|---|---|
| Real PostgreSQL for DB integration tests | Yes (`db-test` container on the compose network). |
| `DATABASE_URL`, `DATABASE_URL_TEST` | Yes (compose `environment`, hosts `db-dev`/`db-test`). |
| `CORS_ORIGINS`, `TRUST_PROXY`, `BODY_LIMIT`, `LOG_LEVEL` | Yes (from the copied `.env.example`). |
| `NODE_ENV=test` | Yes (`-e NODE_ENV=test`). |
| typecheck | Yes. |
| tests | Yes. `test:db` is redundant because `npm test` already resets the DB in `globalSetup`, but it does no harm. |
| build | Indirectly, through `RUN npm run build` in the Dockerfile. |
| **lint** | **No.** `npm run lint` is never run. |

Actual results on GitHub Actions (`gh run list --branch develop`): every run since `bb74f25` fails.
For run 46040089841 on `0a7713c`, typecheck passes, the migration applies and **19 test files / 148
tests pass**. Only the Trivy step fails. The `mobile` job passes (57 tests) and SonarQube is skipped
because it is not configured. The earlier run on `fed7a7f` failed at "Build Docker images" before
Anas's CI fix.

The Trivy report (artifact `trivy-backend-0a7713c…`) lists HIGH/CRITICAL findings from three sources:

| Finding | Source | Owner of the fix |
|---|---|---|
| 39 Debian OS packages (38 HIGH, 1 CRITICAL) | `node:24-bookworm-slim` base layer | Abdelilah (base image) |
| `brace-expansion` 5.0.9 (2 HIGH), `undici` 6.28.0 (4 HIGH) | `/usr/local/lib/node_modules/npm`, the npm bundled in the base image (checked inside the built image) | Abdelilah (do not ship npm in the runtime stage, or update it) |
| `effect` 3.20.0 (1 HIGH, ReDoS CVE-2026-121707, fixed in 3.22.1) | `backend/package-lock.json`, pinned by `@prisma/config` 7.10.1 (also reported by `npm audit`) | Mohamed (backend), see "For the backend" below |

So the pipeline would pass for the backend tests, but the job stays red until the image is hardened
and `effect` is patched.

## C. Mobile contracts (Anas) vs backend contracts

Sources: `mobile/src/schemas/api.ts`, `mobile/src/services/*.ts`, `docs/anas/rest-mobile.md`,
`docs/anas/messagerie-temps-reel.md`, `docs/anas/client-api-mobile.md`.

### Matching

- Error body `{error:{code,message,correlationId,details?}}`, the 13 codes and their HTTP statuses
  (`mobile/src/services/errors.ts` mirrors `contracts/errors.ts`), `FieldIssue` shape, `X-Request-Id`.
- Pagination: `limit` 1..100 (default 20), `cursor` base64url ≤ 512, `Page<T> = {items, nextCursor}`.
- Price: string `^(0|[1-9]\d{0,6})\.\d{2}$`, 0.01..1000000.00, `currency` `MAD`.
- UUID ids: mobile requires v4. Prisma `uuid()` and the seed ids are v4.
- Dates: ISO 8601 UTC with milliseconds (`toISOString()`).
- `CategoryDto {id,label}`, `PublicSellerDto {id,displayName}`, `ProductDto` (all fields).
- Mobile auth paths `/auth/register`, `/auth/mobile/login|refresh|logout`, body `{refreshToken}` for
  refresh/logout, logout `204`. Success statuses (201 register, 200/201 conversation and message).
- `MessageDto` field names: `id, conversationId, senderId, body, clientMessageId, seq, createdAt`.

### Mismatches

Note that every mobile response schema is a `z.strictObject`. Any extra field breaks parsing, so the
backend cannot add a field without breaking the app.

| # | Topic | Backend (openapi) | Mobile (Anas) | Which side changes |
|---|---|---|---|---|
| 1 | `GET /categories` (implemented) | `{items:[{id,label}]}`, bounded list (≤ 100), no `nextCursor`, query ignored, sorted by label | `Page<CategoryDto>` with `nextCursor` required; sends `limit`/`cursor` | **Anas.** Spec API-14 asks for a bounded list. Today the real API response is rejected as `invalid_response`. |
| 2 | `CurrentUser` (register, `/users/me`, inside sessions) | `{id,email,displayName,role,createdAt}` | strict `{id,email,displayName}`; doc excludes `role` | **Anas** accepts the extra fields (non-strict parse). To confirm in Phase 3. |
| 3 | Mobile login response | `MobileSession {accessToken, expiresIn, refreshToken, user}` | `{user, tokenType:'Bearer', accessToken, accessTokenExpiresAt, refreshToken, refreshTokenExpiresAt}` | **Phase 3 decision (Mohamed).** Section 11 gives Anas the mobile session transport, and absolute expiries suit SecureStore. Recommendation: adopt Anas's shape for the `/auth/mobile/*` routes in Phase 3. Otherwise Anas switches to `expiresIn`. |
| 4 | Mobile refresh response | `MobileTokens {accessToken, expiresIn, refreshToken}` (no user) | same full session as login (with `user`) | Same Phase 3 decision as #3. |
| 5 | `RefreshTokenRequest.refreshToken` | max 256 | max 4096 | Compatible (backend is stricter). Anas may lower it to 256. |
| 6 | Login password | 1..128 | 12..128 (register policy reused) | **Anas**: login should accept 1..128 so that a future policy change does not lock out existing accounts. |
| 7 | `GET /products` `q` | 1..100 | 1..120 code points | **Anas** → 100. |
| 8 | `Conversation` DTO | `{id, productId, role, counterpart, lastMessageSeq, createdAt, updatedAt}`, no message content | `{id, productId, buyer, seller, lastMessageSeq, lastMessage: Message\|null, createdAt, updatedAt}` | **Phase 5 decision, leaning backend.** Anas owns the conversation schemas (section 11), and participants may see the last message. The spec test "absence de fuite du dernier message" concerns non-participants. To validate with Hanane before Phase 5; until then the backend skeleton stays. |
| 9 | Buyer = seller on `POST /conversations` | `400` | `403 FORBIDDEN` | Phase 5 decision. The mobile app handles both. |
| 10 | Message history resync | `cursor`, `limit` only (strict query, so `afterSeq` would be a 400) | `afterSeq` 0..2147483647, exclusive with `cursor` | **Backend adopts** (Anas's resync protocol). |
| 11 | `clientMessageId` | string 1..64 | UUID v4 | **Backend adopts** UUID (fits `varchar(64)`). |
| 12 | Message body rules | 1..2000 | CRLF/CR → LF, trim, 1..2000 code points, 8 KiB serialized REST body | **Backend adopts**, documented now and enforced in Phase 5. |
| 13 | Cookie header on `/auth/mobile/*` | ignored | proposes `400 BAD_REQUEST` | Phase 3 decision. Ignoring the cookie already meets spec 3.3. |
| 14 | CORS for Expo Web | allowlist `http://localhost:5173` only; exposes `X-Request-Id` only | needs the Expo Web origin; asks to expose `Retry-After` | **Backend**: add `http://localhost:8081` to the dev example now. Expose `Retry-After` with the quotas in Phase 7. |
| 15 | Socket.IO protocol (`conversation:join/leave`, `message:send`, `message:created`, `SocketAck`, handshake `auth.accessToken`, `connect_error` `err.data = ErrorBody`) | not specified yet | proposed in `messagerie-temps-reel.md` | **Backend adopts in Phase 5** (Anas owns the protocol). It uses the backend error catalogue unchanged. |

### Phase 3 decisions (auth, implemented)
Details in `docs/backend/session-policy.md` and `backend/src/contracts/openapi.yaml`.
| # | Decision |
|---|---|
| 2 | `CurrentUser` stays `{id,email,displayName,role,createdAt}` (register 201, `/users/me`, `user` in login responses). **Anas** parses it non-strictly. |
| 3 | Mobile login keeps the backend contract `MobileSession {accessToken, expiresIn: 600, refreshToken, user}`. **Anas** switches from `accessTokenExpiresAt`/`refreshTokenExpiresAt`/`tokenType` to `expiresIn` (absolute expiry = receive time + `expiresIn`; the refresh family ends 7 days after login). |
| 4 | Mobile refresh returns `MobileTokens {accessToken, expiresIn, refreshToken}` without `user`; the app keeps the user from login or calls `GET /users/me`. A duplicate refresh within 10 s answers `409 CONFLICT` (re-read SecureStore), a later replay `401` and revokes the family. |
| 6 | Login accepts passwords of 1..128 code points (backend side done). |
| 13 | Cookies on `/auth/mobile/*` are ignored, never parsed: a cookie-only request fails with `400 VALIDATION_ERROR` (missing `refreshToken`). No dedicated `400 BAD_REQUEST` for the header. |
| 14 | `Retry-After` is now exposed through CORS (login quotas ship in Phase 3). |
| new | Failed logins return the new code `401 INVALID_CREDENTIALS` (unknown email, wrong password, disabled account). **Anas** adds it to `mobile/src/services/errors.ts` (show "wrong credentials", unlike `UNAUTHORIZED` = go to login). |
## Recommended changes

### For Anas (mobile/, docs/anas/)

1. Categories: parse `{items: CategoryDto[]}` (max 100) without `nextCursor`, and stop sending
   `limit`/`cursor` to `/categories` (#1). The mock adapter needs the same change.
2. Parse responses with `z.object` (unknown keys stripped) instead of `z.strictObject`, so additive
   backend fields do not break the app. Keep strict schemas for request inputs.
3. `CurrentUser`: accept `role` and `createdAt` (#2).
4. Login input: password 1..128. Keep 12..128 for register (#6).
5. Products search: `q` max 100 (#7).
6. Optional: `refreshToken` max 256 (#5).
7. Phase 3 auth (decided, see Phase 3 decisions above and `session-policy.md`). Until these are
   done the app rejects real login and refresh responses as `invalid_response`:
   - Session shape (#3, #4): switch `mobileSessionSchema` to `MobileSession {accessToken,
     expiresIn, refreshToken, user}` for login and add a `MobileTokens {accessToken, expiresIn,
     refreshToken}` schema for refresh (no `user`); compute absolute expiry from `expiresIn`.
     Please confirm this reversal of plan decision 12 with Mohamed before Phase 5 builds on it.
   - Refresh `409 CONFLICT`: coalesce concurrent refreshes and, on `409`, re-read the refresh
     token from SecureStore and retry with it. Update `mobile/src/tests/api-services.test.ts`
     (an immediate replay of a rotated token is `409`, a replay after 10 s is `401`).
   - Add `INVALID_CREDENTIALS` (401, "wrong credentials") to `mobile/src/services/errors.ts`,
     distinct from `UNAUTHORIZED` (401, go to login).
8. Wait for the Phase 5 decision on `Conversation` (#8, #9) before wiring the conversation screens.
9. `docs/anas/client-api-mobile.md` says the backend mounts only `/health`. `/categories` is
   implemented since `3459b8c`.

### For Abdelilah (Dockerfile, docker-compose.yml, CI)

1. Harden the backend image so Trivy passes: multi-stage build (build stage with dev deps → runtime
   stage with `npm ci --omit=dev`, `dist/`, `prisma/`, the generated client), a patched base
   (e.g. `node:24-trixie-slim` or a distroless/alpine Node 24 image, re-scanned), `USER node`, and no
   npm in the runtime stage, or at least an up-to-date one (removes `brace-expansion`/`undici`). Run
   the tests in the build stage (or a dedicated `test` target), because the runtime stage will no
   longer have Vitest.
2. Apply migrations before the dev API starts: a one-shot `migrate` service
   (`npm run db:migrate:deploy`, `depends_on: db-dev healthy`) that `backend` waits for
   (`condition: service_completed_successfully`).
3. Remove `db-test` from the `backend` service's `depends_on`. Keep `DATABASE_URL_TEST` for the CI
   `run` commands.
4. CI: add `npm run lint`, for example
   `docker compose run --rm --no-deps -e NODE_ENV=test backend npm run lint`. It needs the sources and
   dev deps, so run it in the build/test stage once the image is multi-stage. Drop the redundant
   `npm run test:db` step, or keep it as an explicit migration check.
5. Restore a short usage comment in `docker-compose.yml` (databases only vs full stack).

### For the backend (Mohamed), handled in this sync

1. Patch `effect` to ≥ 3.22.1 through an npm `overrides` entry (Trivy and `npm audit` HIGH).
2. OpenAPI: `afterSeq` on `GET /conversations/{id}/messages`, UUID `clientMessageId`, body
   normalization rules (#10–#12).
3. Dev `.env.example`: allow the Expo Web origin `http://localhost:8081` (#14).
4. Deferred: mobile session shape (Phase 3), `Conversation` DTO and buyer = seller status (Phase 5),
   Socket.IO contract (Phase 5), `Retry-After` exposure (Phase 7).

## Verification (2026-11-27, after `3e55cec`)

Local (Windows, Node 24.19.0, test DB `marketplace-db-test-1` on 127.0.0.1:5433):

| Check | Result |
|---|---|
| `npm run typecheck` | pass |
| `npm run lint` | pass |
| `npm test` | 19 files, 148 tests pass (real PostgreSQL, migrations reset by `globalSetup`) |
| `npm run build` | pass |
| `npm audit` | 0 vulnerabilities (was 3 HIGH, all from `effect` 3.20.0) |

CI steps replayed in Docker with an isolated compose project (`-p mpsync`, ports 5444/5443, removed
afterwards). Image built from `backend/dockerfile`. `typecheck`, `lint` and `test` (19 files, 148 tests)
pass in the container with `NODE_ENV=test`. Dev smoke test in the container:
`GET /api/v1/categories` returns 500 before `npm run db:migrate:deploy` and 200 after it, which
confirms problem A.1.

GitHub Actions run 46044938078 on `3e55cec`: backend tests pass (19 files, 148 tests) and the mobile
job passes. Trivy still fails. Its node-pkg findings drop from 7 to 6 HIGH because `effect` is gone.
What remains is `brace-expansion` and `undici` from the base image's bundled npm, plus the 39 Debian
OS findings. Both are on Abdelilah's list (Dockerfile item 1).

## Sync before Phase 4 (2026-11-30, `develop` at `01670ad`)

Scope: Anas's 8 commits after `d6d9fac` (`f765bff` … `01670ad`). Mobile sources read:
`mobile/src/schemas/api.ts`, `mobile/src/services/{auth,sessionTransport,sessionController,products,categories,errors}.ts`,
`mobile/src/services/mock/adapter.ts`. Docs read: `docs/anas/{session-mobile,rest-mobile,catalogue-mobile,produit-profil-mobile,integration-messagerie-backend-mohamed}.md`.

### Anas's backend changes (`40f10ef`)

| File | Change | Effect on the backend |
|---|---|---|
| `backend/package.json` | Adds script `test:realtime`, dependency `socket.io ^4.8.4`, dev dependency `socket.io-client ^4.8.4`. All existing scripts, dependencies and the `effect` override are kept. The file was also re-committed with CRLF line endings, which is why the diff shows ±123 lines. | None. |
| `backend/package-lock.json` | Same CRLF re-commit, plus the socket.io tree (`engine.io`, `ws` 8.21.3, `socket.io-adapter/parser`, `@types/ws`). `@types/cors` becomes a production dependency because `engine.io` depends on it. `effect` stays at 3.22.5. | None. `npm audit`: 0 vulnerabilities. |
| `backend/src/modules/realtime/messaging.socket.ts` | `attachMessagingSocket(httpServer, deps)`, injectable and not mounted by `server.ts`. It uses the backend `AccessTokenService`, `SessionsService.findActiveSession`, `SessionEvents.onRevoked` and the error catalogue. The messaging services (`requireParticipant`, `consumeSendAttempt`, `send`) are left to the backend. | Kept unchanged. Phase 5 supplies the services and mounts it. |
| `backend/tests/realtime/messaging.socket.test.ts`, `backend/vitest.realtime.config.ts` | 18 transport tests with service doubles, no database. | `npm test` also runs them (its `include` is `tests/**`). |

Nothing of the backend was removed, so nothing had to be restored. Checks after `npm ci` (Windows,
Node 24.19.0, test DB on 127.0.0.1:5433): `typecheck` pass, `lint` pass, `npm test` 36 files / 408
tests pass, `npm run test:realtime` 1 file / 18 tests pass, `build` pass, `npm audit` 0 vulnerabilities.

### Phase 3 recommendations: status on the mobile side

| Topic | Mobile today | Status |
|---|---|---|
| Login `MobileSession {accessToken, expiresIn, refreshToken, user}` | `mobileLoginSchema` = `mobileTokensSchema` + `user` (non-strict). `sessionTransport.ts` converts `expiresIn` into absolute expiries internally. | **Adopted.** The backend format stays authoritative and unchanged. |
| Refresh `MobileTokens {accessToken, expiresIn, refreshToken}` | Parsed without `user`. The app then calls `GET /users/me` with the new access token and keeps the family expiry from login (+7 days). `expiresIn` 1..600, `refreshToken` 1..256 base64url (backend issues 43 characters). | **Adopted.** |
| `CurrentUser` extra fields | `currentUserSchema` is `z.object`, so `role` and `createdAt` are stripped. | **Adopted.** |
| Refresh `409 CONFLICT` | Concurrent refreshes are coalesced in one process. A `409` (other process or app instance) closes the session and asks for a new login. The app does not re-read SecureStore and retry. The mock replays the backend rule (≤ 10 s → 409, later → 401). | **Partly adopted, acceptable.** The backend does not revoke the family on `409`, so nothing is lost on the server. Optional for Anas: on `409`, re-read SecureStore once and retry with the newer token. |
| `401 INVALID_CREDENTIALS` | In `errors.ts`; `AccountForm` shows "wrong credentials". | **Adopted.** |
| Categories `{items}` | `categoryListSchema` = strict `{items: CategoryDto[]}`, max 100, unique ids. No `limit`/`cursor` sent. | **Adopted.** |
| Login password 1..128, search `q` ≤ 100 | Both done. | **Adopted.** |
| Conversation DTO (#8) | Real mode parses the published `{id, productId, role, counterpart, lastMessageSeq, createdAt, updatedAt}`. buyer/seller/lastMessage only remains for the old mock. | **Adopted on the mobile side.** D-01 is settled on the backend shape for Phase 5. D-02 (own product: 400 vs 403) and the send quota (D-05) stay open for Phase 5. |

### What the mobile expects from API-05..08

The mobile catalogue and product detail call only `GET /products` and `GET /products/{id}`, public and
without a Bearer token. Nothing in `mobile/` calls `GET /users/me/products`, `POST /products`,
`PATCH /products/{id}` or `DELETE /products/{id}`, so `OwnerProduct` (`status`, `version`) has no
mobile consumer.

`GET /products` query (`productsQuery` in `mobile/src/schemas/api.ts`):

| Param | Mobile sends | Published OpenAPI | Phase 4 |
|---|---|---|---|
| `q` | Trimmed, 1..100 code points, absent when empty | string 1..100 | Trim, count code points, literal case-insensitive match on title or description (`%`, `_`, `\` escaped, parameterized). |
| `categoryId` | UUID v4 (any case) | `Id` | Validate as UUID. An unknown or inactive category gives an empty `200` page (Anas's proposal, fits the spec). |
| `minPrice`, `maxPrice` | Canonical `^(0|[1-9]\d{0,6})\.\d{2}$`, 0.01..1000000.00, min ≤ max | `Price` | Same regex and bounds, compared as decimals; min > max → `400 VALIDATION_ERROR`. |
| `sort` | `newest` (sent explicitly on the first page), `price_asc`, `price_desc` | enum, default `newest` | Whitelist of these 3 values. Orders: `newest` = `createdAt DESC, id DESC`; `price_asc` = `price ASC, id ASC`; `price_desc` = `price DESC, id DESC`. |
| `limit` | 1..100, default 20 | `Limit` | Default 20, max 100. |
| `cursor` | Opaque, `^[A-Za-z0-9_-]+$`, ≤ 512, echoed unchanged; reset on every filter or sort change | `Cursor` | Base64url without padding. The cursor carries the sort keys of the last item plus the sort and normalized filters; a cursor from another sort, filter set or route → `400 VALIDATION_ERROR`. |

Response rules checked by the mobile (strict schemas, so any extra field fails as `invalid_response`):

- Page: exactly `{items, nextCursor}`; `items.length ≤ limit` (20 when `limit` is absent);
  `nextCursor` non-null only when `items` is non-empty. A repeated or cyclic cursor is rejected.
- `ProductDto`: exactly `{id, title, description, price, currency, categoryId, seller:{id, displayName}, createdAt, updatedAt}`.
  UUID v4 ids; `title` 1..120 and `description` 1..5000 code points, not blank after trim;
  `price` canonical two-decimal string; `currency` exactly `MAD`; ISO dates with milliseconds;
  `updatedAt ≥ createdAt`; seller `displayName` 1..50.
- `GET /products/{id}`: the mobile lowercases the id and requires `product.id` to equal it.
  Malformed id → `400`; unknown or withdrawn → the same `404 NOT_FOUND`.

All of this matches the published OpenAPI, so no backend contract change is needed. Phase 4 must make
sure create/update reject a blank (whitespace-only) `title` or `description`, otherwise a stored
listing would fail mobile parsing.

### Remaining mismatches

| # | Topic | Which side changes |
|---|---|---|
| 1 | `backend/package.json` and `package-lock.json` are now stored with CRLF in git; the other backend files are LF. No functional impact. | **Anas** (or a shared `.gitattributes` with `* text=auto eol=lf`), to agree as a team. The backend leaves the files as they are. |
| 2 | `@types/cors` and `@types/ws` become production dependencies through `engine.io`. | None. Harmless; the runtime image still installs them. |
| 3 | Refresh `409`: the app logs out instead of re-reading SecureStore. | **Anas**, optional (see above). |
| 4 | `docs/anas/rest-mobile.md` still shows the historical `MobileSessionDto` (`tokenType`, `*ExpiresAt`), the `UNAUTHORIZED` login refusal and a `nextCursor` in the categories example. The code already follows the backend. | **Anas**, documentation only. |
| 5 | D-02 (own product on `POST /conversations`: 400 vs 403) and D-05 (send quota) | Phase 5 decision. |

### Phase 4 delivered (API-05..08)

`GET /products` and `GET /products/{id}` follow the table above unchanged: same query rules, the three
sort names, cursor bound to sort and filters, `ProductDto` with `categoryId` (no category label, no extra
field). Create and update trim `title`/`description` and refuse blank values. Additions the mobile may
notice: public product responses carry `Cache-Control: no-cache`, and a listing whose category is
deactivated leaves the catalogue and its detail answers 404. Owner routes (`OwnProduct`, `status`,
`version`) are documented in the OpenAPI for a future "my listings" screen. Nothing to change on
the mobile, Docker or CI side.

## Phase 5 delivered (2026-11-30)

API-09 to API-11 and the Socket.IO transport are implemented on `develop` (commits `24921db` … M8d).
Contracts: `backend/src/contracts/openapi.yaml` (the four messaging operations are `x-status: implemented`),
`docs/backend/realtime-contract.md` (socket events, acks, limits, revocation),
`docs/backend/api-conventions.md` (section "Conversations and messages") and `docs/backend/data-dictionary.md`.

### Alignment with Anas's protocol (mismatches #8 to #12 and #15 above)

| # | Topic | Backend as delivered |
|---|---|---|
| 8 | `Conversation` DTO | **Anas's shape adopted** (user decision): `{id, productId, buyer, seller, lastMessageSeq, lastMessage: Message\|null, createdAt, updatedAt}`, exact keys, no extra field. `lastMessageSeq` is derived from the loaded last message, so the refine of `conversationSchema` (`lastMessage === null` ⇔ `lastMessageSeq === 0`, `lastMessage.seq === lastMessageSeq`, `buyer.id !== seller.id`, `updatedAt >= createdAt`) always holds. The published `{role, counterpart}` view is withdrawn. **Done by Anas in `7b8ce87`:** `mobile/src/services/conversations.ts` (and `conversationsController.ts`, `conversationView.ts`) now parse every response with `conversationSchema`; `publishedConversationSchema` is gone from `mobile/src`. |
| 9 | Buyer = seller on `POST /conversations` | `403 FORBIDDEN` (D-02 settled as Anas proposed). Unknown, removed and inactive-category listings: the same `404`. |
| 10 | History resync | `afterSeq` adopted: canonical digits 0..2147483647, exclusive with `cursor` (`400` on `query.afterSeq`), above the last `seq` → empty page. |
| 11 | `clientMessageId` | UUID v4 only, any case, stored and returned lowercased (same as `messaging.socket.ts`). |
| 12 | Body rules | CRLF/CR → LF, trim, 1..2000 code points, serialized REST body ≤ 8192 UTF-8 bytes (`413`). **Backend addition:** U+0000 is refused with `400 VALIDATION_ERROR` (PostgreSQL text cannot store it, it would otherwise be a 500), on REST and on the socket (the shared service re-validates). The mobile `sendMessageInput` accepts it today, so the app sends it and gets the `400`. **Same for a lone UTF-16 surrogate** (e.g. `"a\ud800b"`, valid JSON): PostgreSQL would store U+FFFD, so the stored body would differ from the validated one, a replay would get `409` and the socket ack would be `INTERNAL_ERROR` after commit. It is refused with `400 VALIDATION_ERROR` on both transports. A keyboard cannot produce it, only a crafted client or a cut emoji. |
| 15 | Socket.IO protocol | **Wired unchanged:** `backend/src/modules/realtime/messaging.socket.ts` and `backend/tests/realtime/messaging.socket.test.ts` are not modified (`git diff 649a9fc -- …` empty; `npm run test:realtime` 18 tests pass). `createRealtime` gives it the real services: `requireParticipant` → conversations service, `consumeSendAttempt` → per-user quota, `send` → per-conversation quota then the message service. REST sends are broadcast through `publishCommitted`. |
| D-05 | Send quota | 30 sends/min per user, **replays included, shared by REST and socket**, plus 40/min per conversation (both participants). REST `429` + `Retry-After`; socket ack `RATE_LIMITED` + `retryAfterSeconds`. Per-process store. |

### Recorded differences (to validate)

| Topic | Anas's proposal | Backend | Who decides |
|---|---|---|---|
| `GET /conversations` order | `createdAt DESC, id DESC` (`docs/anas/rest-mobile.md`) | `updatedAt DESC, id DESC` (inbox order: a new message moves the conversation to the top). Trade-off: a conversation updated while the client pages moves above the cursor and is skipped on that pass, never duplicated; a refresh from the first page shows it. | **Hanane** (ergonomics); changing the order is a one-line change in the repository plus the cursor fields. |
| History direction | `seq ASC` | `seq ASC` only. The task wording "cursor (backward history)" is **not** implemented as descending pages: it would break the mobile refine (strictly increasing `seq`). Loading older pages first stays a future evolution, as `rest-mobile.md` says. | Agreed with Anas's protocol. |
| U+0000 or a lone UTF-16 surrogate in a body | accepted by the socket schema and by mobile `sendMessageInput` | refused (`VALIDATION_ERROR`) by the shared service. Accepted asymmetry: on the socket the refusal comes after both quotas, so the attempt is counted; on REST it comes from request validation, before the quotas, and is not counted (D-05 counts attempts). Refusing it in Anas's `sendInput` would align both. | Backend (storage constraint); Anas if he wants the socket to refuse it before the quota. |
| Socket error details | — | `failure()` in Anas's layer sends the catalogue message without `details`, with a fresh `correlationId` not linked to a log line | Acceptable; noted in `realtime-contract.md`. |

### Limits left for later phases

- Rooms, quotas, `MessageEvents` and `SessionEvents` are per process. Several instances would need a
  shared Socket.IO adapter and quota store (Phase 7); until then, a logout on another instance closes the
  socket at the next 1 s periodic check, and per-operation database checks keep authorization correct.
- No quota yet on conversation creation (`POST /conversations`): Phase 7 ("Quotas sur … conversations").
- Removed listings: existing conversations stay readable and writable by their participants; retention is
  a Phase 8 topic.

### Remaining teammate actions

- **Anas:** optionally refuse U+0000 and lone UTF-16 surrogates in `sendMessageInput` so the error is caught before the request (the socket `sendInput` part is done in `ba2eeb1`, see below); use `realtime-contract.md` for the
  socket client (handshake `auth.accessToken` only, reconnect with a fresh access token after refresh, dedupe
  `message:created` by `id`, including the sender's own messages).
- **Hanane:** validate the inbox order (`updatedAt DESC`) or ask for `createdAt DESC`.
- **Abdelilah:** nothing new for Docker or CI. Socket.IO shares port 3000 with the API, so no new port.

## Sync before Phase 6 (2026-12-01, `develop` at `05d64fb`)

Commits reviewed (Anas): `1dad6bc` (mobile conversation resync, `mobile/` and `docs/anas/` only),
`ba2eeb1` (`backend/src/modules/realtime/messaging.socket.ts` +8/-3, `backend/tests/realtime/messaging.socket.test.ts` +30,
new `backend/tests/security/messaging-campaign.test.ts` and `backend/scripts/run-messaging-security.ts`),
`05d64fb` (mobile resilience and accessibility, `mobile/` and `docs/anas/` only). None of his files was edited.

### Change in `messaging.socket.ts`

A `persistable()` check (no U+0000, no lone UTF-16 surrogate) is added to the socket `sendInput.body` refine and to
the ack `messageSchema`; the ack schema also requires the committed body to equal its own normalization (CRLF/CR → LF, trim).
`sendInput.parse(payload)` is the first statement of the `message:send` handler, so such a body is now refused with
`VALIDATION_ERROR` **before** `consumeSendAttempt`: it no longer spends quota. This closes the socket half of the
"U+0000 or a lone UTF-16 surrogate" asymmetry recorded in the Phase 5 section (REST and socket now both refuse it before
any quota). The `u` flag on `/[\uD800-\uDFFF]/u` matches only unpaired surrogates, so emoji are still accepted.

### Phase 5 guarantees

| Guarantee | Result |
|---|---|
| Participant check on join, leave and send (`participant()` → `requireParticipant`) | Holds (unchanged) |
| Sender from the socket session (`senderId: identity.userId`), not from the payload (`sendInput` is strict) | Holds |
| Ack only after the service commit (`send` resolves, `committedDto` re-parses, then `publishCommitted`) | Holds; the ack check is stricter |
| Disconnect on revocation (`sessionEvents.onRevoked` → `disconnect(true)`) and the 1 s periodic check | Holds (unchanged) |

### Checks run on `05d64fb` (from `backend/`)

| Command | Result |
|---|---|
| `npm run typecheck` | pass |
| `npm run lint` | pass |
| `npm test` | 55 files, 803 tests passed (includes `tests/security/messaging-campaign.test.ts`) |
| `npm run test:realtime` | 1 file, 24 tests passed (18 before `ba2eeb1`) |
| `npm run build` | pass |

No issue found; no change requested from Anas for the backend.

## Phase 6 delivered (2026-12-01)

API-12 `POST /api/v1/assistant/chat` is implemented on `develop` in mock mode. Contracts:
`backend/src/contracts/openapi.yaml` (`assistantChat`, `x-status: implemented`),
`docs/backend/assistant-integration.md` (flow, decisions, extension points, OWASP mapping),
`docs/backend/api-conventions.md` (section "Assistant (API-12)") and `docs/backend/data-dictionary.md`.

### For Abdelilah

- **Review the decision table** in `assistant-integration.md`: field names (`message`, `history` →
  `reply`, `products`, `requestId`, `mode`), quotas (10/min/user, 30/min/IP, one turn in flight), deadline
  (`ASSISTANT_TIMEOUT_MS`, default 8 s, max 15 s, under your 20 s target), every failure → `503
  SERVICE_UNAVAILABLE`, refuse-and-continue tool policy, no `conversationId` (no persistence).
- **Remote adapter:** implement `AssistantProvider` (`providers/provider.ts`) in a new file under
  `backend/src/modules/assistant/providers/`, register its factory in `providers/registry.ts`
  (`REMOTE_PROVIDER_FACTORY`). Return the raw model JSON (`Promise<unknown>`); the base validates it. Honour
  `signal`, fixed HTTPS host, at most one retry, token/cost budget, no prompt logging, API key read from env in
  the factory only (add it to the config schema without a default).
- **Prompts:** versioned under `backend/src/modules/assistant/prompts/`, no secret, used by your adapter only.
- **Adversarial corpus (IA-T5):** the mock faults (`MockFault` in `providers/mock-provider.ts`) and
  `backend/tests/assistant/security/` are a starting point; extend them with your corpus.
- **Docker/CI/ZAP:** nothing new. Mock mode needs no port, no secret and no network; `ASSISTANT_MODE` and
  `ASSISTANT_TIMEOUT_MS` have safe defaults (`.env.example`). `ASSISTANT_MODE=provider` makes the app exit at
  startup until an adapter is registered.

### For Hanane

- Contract in OpenAPI `assistantChat`. Render `reply` as plain text (never HTML). Show `products` as cards
  (public `Product` schema). Keep the history client-side (≤ 10 turns, ≤ 8000 code points with the message).
- `429 RATE_LIMITED`: wait `Retry-After` seconds (`1` when a turn is already running). `503
  SERVICE_UNAVAILABLE`: generic "assistant unavailable, try again" message.

### For Anas

- Nothing, unless the mobile app adds the assistant (same contract as Hanane).

## Phase 7 delivered (2026-12-01)

Phase 7 hardening on `develop`, grown task by task. Contracts: `docs/backend/assistant-integration.md`.

### For Abdelilah

- **History is untrusted (R2):** `history` turns, including `role: 'assistant'`, are written by the client.
  Your adapter must send them in the user channel (quoted as user-supplied text) and never map them to the
  model's native assistant role.
- **Honour `options.signal` (R2) is a blocking review item** for the remote adapter: pass it to `fetch`. The
  base holds the user's in-flight slot until your call settles (at most 30 s after the response), so an adapter
  that ignores the signal blocks that user's next turns.
- **Quotas (H1) and DAST:** `POST /auth/register` allows 20 requests per hour per IP and `GET /products` 120 per
  minute per IP (in process memory). A ZAP/DAST run from one address will get `429 RATE_LIMITED` once past them:
  restart the API between runs (counters reset) and treat those 429s as expected. Table: `docs/backend/api-conventions.md` (Quotas).
- **Shared addresses and provisional values (P7-02):** per-IP quotas are shared by every client behind one public
  address (school network during the defence, carrier CGNAT, or a reverse proxy with `TRUST_PROXY=false`, where every
  request has the proxy's IP). One client can exhaust registration (20/hour, invalid bodies included) or search
  (120/min) for all of them. When you deploy behind a proxy, set `TRUST_PROXY` to the proxy hop count or address. The
  values are provisional until measured (spec section 7); report measured traffic so they can be adjusted.
- **Headers (H3):** a ZAP baseline should now see the JSON-API CSP`
  `default-src 'none';frame-ancestors 'none';base-uri 'none';form-action 'none'`, `X-Frame-Options: DENY` and`
  `Referrer-Policy: no-referrer` on every response. HSTS is sent only with `NODE_ENV=production` (the compose`
  `backend` service and CI run in development/test, so a missing HSTS there is expected). `CORS_ORIGINS` with `*`, a
  wildcard host, `null` or a path makes the API exit with code 1 at startup.
- **Least-privilege DB role (H5), compose/CI changes NOT made:** `backend/.env.example` now sets `DATABASE_URL` to
  `marketplace_app` and adds `DATABASE_URL_MIGRATE` (owner, `localhost`), read only by `prisma.config.ts` (Prisma CLI).
  The compose `backend` service and CI keep working unchanged: compose `environment` overrides `DATABASE_URL` with
  the owner on `db-dev`, and every test reset forces both URLs to `DATABASE_URL_TEST`. Two consequences inside the
  compose `backend` container: the `DATABASE_URL_MIGRATE` copied from `.env.example` points at `localhost`, so a
  `prisma migrate deploy` run there fails to connect until compose sets it; and the API there still runs as the owner.
  To exercise the app role in compose/CI: add `DATABASE_URL_MIGRATE: "postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@db-dev:5432/${POSTGRES_DB}"`
  to the `backend` `environment`, run `npm run db:migrate:deploy`, then
  `psql "$DATABASE_URL_MIGRATE" -v ON_ERROR_STOP=1 -v app_password="$APP_DB_PASSWORD" -f prisma/sql/app-role.sql`
  (password from a CI secret), and switch `DATABASE_URL` to `marketplace_app` with that password. Steps and order:
  `docs/backend/db-roles.md`. `tests/integration/app-role.test.ts` already runs in CI against `db-test` (no change needed).
- **Security events (H6):** the API now logs `security.access.denied` (every 401/403), `security.quota.exceeded`
  (every HTTP 429), `auth.refresh.reuse_detected` and `auth.session.revoked` next to the existing `auth.login.failed`
  (warn level, ids and codes only). Alerting on repeated `security.*` events (thresholds, notifications) is left to the
  pipeline/ops side and not implemented in the API. Table: `docs/backend/api-conventions.md` (Logging).
- **Local scans (H8):** `npm audit`, Semgrep and Gitleaks results and their triage are in
  `docs/backend/security-register.md` (raw redacted outputs in `docs/backend/evidence/`). Two dependency advisories
  were fixed in the lockfile (engine.io 6.6.13, cross-spawn 7.1.2); `npm audit --audit-level=high` is now clean.
  Gitleaks still reports 9 false positives from git history (test fixtures, Anas's hash list, a prose line). If CI
  gates on Gitleaks, add a root `.gitleaksignore` with the 9 fingerprints from `docs/backend/evidence/gitleaks-after.json`
  (not added by me: CI configuration is yours). Semgrep only warns that it cannot fully parse `backend/dockerfile`
  (line 6 continuation), no rule result.
- **CI "Run backend tests" and the `docs/` tree (P7-01):** the CI step runs `npm test` in the `backend` image, built
  from `./backend` only, so `docs/backend/*.md` is absent there. From 0077b2a to 24a1a3f this made
  `route-inventory.test.ts` and `security-matrix-doc.test.ts` fail with `ENOENT /docs/backend/...`. The runtime checks
  now compare against `backend/tests/security/realtime-events.ts` and run in CI; only the two doc-sync checks
  (realtime-events.ts vs `realtime-contract.md`, `security-matrix.md` freshness) skip with a warning when `docs/backend/`
  is missing. Requested change in `ci.yml` (not made, your file): add `-v "$PWD/docs:/docs:ro"` to the
  `docker compose run ... backend npm test` step so those two checks also run in CI.

### For Hanane

- **Links in `reply` (R3):** the server replaces scheme URLs, `www.` hosts, protocol-relative links (two or more `/` or `\`: `//host`, `///host`, `/\host`, `\\host`), `scheme:/host` and `scheme:\\host` forms
  and `javascript:`/`data:`/`vbscript:`/`file:` URIs with `[lien retiré]`. Bare domains (`example.com`) are left as text, so still never auto-link `reply`:
  render it as plain text.
- **New 429s (H1):** `POST /auth/register` (20/hour/IP), `GET /products` (120/min/IP), `POST /products`
  (20/hour/user), `PATCH /products/:id` (60/hour/user) and `POST /conversations` (60/hour/user) can answer
  `429 RATE_LIMITED`. Read `Retry-After` (exposed through CORS) and show a neutral "try again later" message.

### For Anas

- **New 429s (H1):** same routes and limits as for Hanane. The mobile app should handle `429 RATE_LIMITED` on
  register, search, listing create/edit and conversation open like the message send 429: read `Retry-After`, no
  automatic retry loop.
- **Socket.IO refusals are not logged (H6):** `messaging.socket.ts` answers a refused `conversation:join` or
  `message:send` (and the handshake middleware refuses a bad token) without a log line, so these refusals never reach
  `security.access.denied` / `security.quota.exceeded` like the REST ones. Optional change in your file (not made):
  `logger.warn({ code }, 'security.access.denied')` for `UNAUTHORIZED`/`FORBIDDEN` and
  `logger.warn({ code }, 'security.quota.exceeded')` for `RATE_LIMITED`, with the code only (never the payload or body).
- **Gitleaks false positives in your files (H8):** `docs/anas/preuves/resilience-mobile.json` lines 386, 387, 412-414
  (SHA-256 hashes keyed by file name) and `docs/responsibilities/Anas_HALLOUMI.md` line 256 match `generic-api-key`.
  They are not secrets (register SEC-07, SEC-08); nothing to change unless you prefer to avoid `"<name>.ts": "<hash>"`
  keys in future evidence files.

### Summary of Phase 7 (backend)
Phase 7 is complete on `develop`: assistant review fixes (R1-R3), quotas, route inventory, Helmet/CORS/cookie/proxy
policy, DB-outage 503 and graceful shutdown, least-privilege DB role, security events and log hygiene, the
visitor/A/B/C/admin security matrix (`docs/backend/security-matrix.md`) and the local scan register
(`docs/backend/security-register.md`).
## Phase 8: OpenAPI finalised (2026-12-01)
`backend/src/contracts/openapi.yaml` is now version 1.0.0. No route, field or status code of the API changed; the
document now describes what the server already does:
- Every operation lists the statuses the global middleware can return on any route: `400` (`MALFORMED_JSON`),
  `403 CORS_FORBIDDEN` (an `Origin` outside the allowlist), `413`, `415` and `500`.
- `429` is listed only on the routes that have a quota. It was removed from `/auth/refresh`, `/auth/logout`,
  `/auth/mobile/refresh`, `/auth/mobile/logout` and `/categories`, which have never been throttled
  (`api-conventions.md`, Quotas). **Hanane, Anas:** a generic 429 handler stays harmless; nothing to change.
- Every request and response body has an example with fictitious data (`example.test` addresses, placeholder
  tokens). `tests/unit/openapi-examples.test.ts` validates every example against its schema (Ajv, JSON Schema
  2020-12) and checks the status lists above.

### Web client check against openapi.yaml (read only, for Hanane)
web/src/services/api.ts and web/src/domain.ts were compared with openapi.yaml (2026-12-01). Every call the
web client makes exists in the contract with the same method and path: /auth/register, /auth/login,
/auth/refresh, /auth/logout, /users/me (GET, PATCH), /categories, /products (GET, POST),
/products/{id} (GET, PATCH, DELETE), /users/me/products, /conversations (GET, POST) and
/conversations/{id}/messages (GET, POST), /assistant/chat. Request bodies (displayName, categoryId,
price as a string, version, clientMessageId, optional history) and the response shapes (strict objects,
expiresIn, nextCursor, mode: mock|provider) match. No blocking mismatch. Points to know:
- The web loginSchema and registrationSchema validate the email with z.email(); the contract only bounds LoginRequest.email to 254 characters. Stricter on the client is harmless.
- web/src/domain.ts productSchema has a free category label field that is never sent; the API takes only categoryId (required on create). Keep it out of request bodies (an unknown field gives 400 VALIDATION_ERROR).
- expiresIn is validated as 1..600 on the client; the server always returns 600.
- The web client does not handle 429 specifically, nor 503 SERVICE_UNAVAILABLE; both are documented per operation now (Retry-After on 429).
- The mobile variants (/auth/mobile/*, refresh token in the body) are not used by the web client, as intended.

## Suivi du 21 décembre 2026 — nouvelle entrée

Relevé technique individuel, sans réunion ni accord présumé. Les preuves sont dans [la matrice](../devsecops/tier1-matrix.md).

- Hanane, relire les contraintes CSP et les essais Web de b12a63b.
- Abdelilah, revoir le passage non privilégié de la cible ci (186f4c0), les résultats SonarCloud et les actions épinglées.
- Mohamed, contrôler le périmètre ZAP de c36568d à la prochaine promotion autorisée et examiner les quatre écarts du plan avant toute décision.
- Anas, coordonner les protections de branches avec Abdelilah et recueillir des revues indépendantes.

Aucun ticket publié ni avis attribué. Les tâches de validation figurent dans [les interventions humaines](../devsecops/human-actions.md).

### Actualisation de phase A du 21/12

Le suivi public neutralisé est désormais ouvert. Les [huit tickets](../devsecops/evidence/collaboration/README.md) sont assignés et référencés par la PR #44. Abdelilah a reçu la demande de revue. Aucun avis ni accord présumé. Le brouillon #43 est indépendant et suspendu.
