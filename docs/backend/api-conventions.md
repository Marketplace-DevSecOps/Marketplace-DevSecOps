# API conventions: errors, DTOs, pagination, private resources

Spec reference: `docs/responsibilities/Khanfaf_ELKHANFAF.md` section 4 (typed JSON responses, opaque cursors, stable error codes with neutral messages and a correlation id, consistent 404 policy for private resources).

Code: `backend/src/contracts/errors.ts`, `backend/src/contracts/dto.ts`, `backend/src/contracts/pagination.ts`.

## Error responses

Every error has the same body, produced only by the central error handler (`backend/src/middlewares/errors.ts`):

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "The request is invalid.",
    "correlationId": "2b0c6f0e-…",
    "details": [{ "location": "body", "path": "title", "code": "too_small", "message": "Value is too small or too short." }]
  }
}
```

- `code` is stable. Clients branch on it, never on `message`. Codes are never renamed or reused for another meaning.
- `message` is neutral: no ids, submitted values, SQL, stack traces or hints about private data.
- `details` is present only for `VALIDATION_ERROR` and never contains submitted values.
- `correlationId` matches the `X-Request-Id` response header and the server logs.
- Error responses carry `Cache-Control: no-store`.

Code raises errors with `new AppError(code, { message?, details? })`. The HTTP status always comes from the catalogue, so a code cannot be sent with the wrong status. Any other thrown value becomes `500 INTERNAL_ERROR` and is logged server-side.

### Catalogue

| Code | Status | When |
|---|---|---|
| `BAD_REQUEST` | 400 | HTTP-layer rejection not covered by another code. |
| `VALIDATION_ERROR` | 400 | Params, query or body fail the schema (unknown fields, bounds, formats), including an invalid pagination cursor. |
| `MALFORMED_JSON` | 400 | The body is not parseable JSON. |
| `UNAUTHORIZED` | 401 | No valid session: missing, expired, tampered, wrong audience or revoked token. The client goes back to login. |
| `INVALID_CREDENTIALS` | 401 | Failed login: unknown email, wrong password or disabled account, all with the same message. The client shows "wrong credentials". |
| `FORBIDDEN` | 403 | Authenticated but not allowed: role, Origin/CSRF check. Not used to hide existence (see below). |
| `CORS_FORBIDDEN` | 403 | Browser origin outside the CORS allowlist. |
| `NOT_FOUND` | 404 | Unknown route; resource that does not exist, is removed, or is private to another user. |
| `CONFLICT` | 409 | Duplicate (e.g. email), stale `version` on update, `clientMessageId` reused with different content. |
| `PAYLOAD_TOO_LARGE` | 413 | Body above the 64 KiB limit. |
| `UNSUPPORTED_MEDIA_TYPE` | 415 | A body sent without `Content-Type: application/json` (`text/plain`, form data, none), or an unsupported body encoding or charset. |
| `RATE_LIMITED` | 429 | Quota exceeded; the response includes `Retry-After`. |
| `INTERNAL_ERROR` | 500 | Unexpected failure. |
| `SERVICE_UNAVAILABLE` | 503 | A dependency (database, assistant provider) is down or timed out; also malformed assistant provider output (API-12). |

### Database outage and request bodies

Code: `backend/src/infrastructure/prismaErrors.ts` (`isDatabaseUnavailable`), `backend/src/middlewares/{errors,requireJsonBody}.ts`. Tests: `backend/tests/integration/{db-unavailable,transaction-rollback,shutdown}.test.ts`, `backend/tests/security/write-routes-bodies.test.ts`.

- **Database unreachable or connection lost** → `503 SERVICE_UNAVAILABLE` on every data route, with the neutral body only (no host, port, driver message or stack). Recognised: Prisma initialization errors, Prisma codes `P1001`, `P1002`, `P1008`, `P1017`, `P2024`, network errno codes (`ECONNREFUSED`, `ECONNRESET`, `ETIMEDOUT`, `ENOTFOUND`, `EAI_AGAIN`) and SQLSTATE class `08`, `57P01`, `57P03`. The server logs `dependency.unavailable` with `{ dependency: 'database', code }` only, never the error itself. Opening a pool connection times out after 5 s (`connectionTimeoutMillis`), so a black-holed database fails instead of hanging. `GET /health` is a liveness probe: it does not query the database and keeps answering `200 { "status": "ok" }`.
- **Failure inside a transaction** (message send, conversation open) → `500 INTERNAL_ERROR`; the whole transaction is rolled back: no partial row, `lastMessageSeq` unchanged, the next message gets the next `seq` without a gap.
- **JSON-only bodies**: a request that carries a body (`Content-Length` > 0 or `Transfer-Encoding`) must declare `Content-Type: application/json` (a `charset` parameter is fine), otherwise `415 UNSUPPORTED_MEDIA_TYPE` before the body is read. This also refuses the `text/plain` and form bodies a cross-site form can send without a CORS preflight. Broken JSON is `400 MALFORMED_JSON`. Bodyless requests (Web refresh/logout, `GET`, `DELETE` without body) are not affected.
- **Shutdown** (`SIGTERM`/`SIGINT`, `backend/src/app/lifecycle.ts`): new connections are refused, Socket.IO clients are disconnected, in-flight requests finish, then Prisma is disconnected and the process exits with code 0 (1 after the 10 s timeout or on error).

## Private resources: 404, not 403

When a user asks for a resource that exists but belongs to someone else (another user's conversation, its messages, another seller's product on `PATCH`/`DELETE`, a removed listing), the API answers **`404 NOT_FOUND`**, with exactly the same body as for an id that never existed.

Reason: a 403 would confirm that the id exists, which lets an attacker enumerate ids (OWASP API1:2023, BOLA). With 404 the caller cannot tell "not yours" from "not there".

Rules:

- Lookups filter by owner, participant or visibility **in the query** (`where: { id, sellerId: session.userId }`), instead of loading the row and comparing afterwards. The "not mine" and "does not exist" paths are then the same code path, with the same timing class and the same response.
- `403 FORBIDDEN` is used only when refusing reveals nothing about a specific resource: a role check on a route, a failed Origin/CSRF check.
- An `ADMIN` role gives no implicit access to other users' private resources; the same 404 applies.
- Tests for every route with an id must check that user B receives a 404 identical to the unknown-id case for user A's resource.

### Listings (API-05 to API-08)

A listing is public while its status is `ACTIVE` **and** its category is active. Everything else is private to its seller.

| Route | Caller | Unknown id | Other user's active listing | Own `REMOVED` listing | Listing in an inactive category |
|---|---|---|---|---|---|
| `GET /products/:id` | anyone (no session) | 404 | 200 (public) | 404 | 404 |
| `PATCH /products/:id` | session user, any role | 404 | 404 | 404 | 200 (own and ACTIVE) |
| `DELETE /products/:id` | session user, any role | 404 | 404 | 404 (second removal) | 204 (own and ACTIVE) |
| `GET /users/me/products` | session user | n/a | never listed | listed | listed |
| `GET /products` | anyone | n/a | listed | never listed | never listed |

- A malformed id is `400 VALIDATION_ERROR` before any lookup; it reveals nothing about stored data.
- `PATCH` and `DELETE` run one conditional `UPDATE … WHERE id = :id AND sellerId = :session AND status = 'ACTIVE'` (plus `version` for `PATCH`). Zero affected rows is a 404, with no extra read of another user's row.
- `409 CONFLICT` on `PATCH` (stale `version`) is only possible once the row is known to be the caller's own active listing, so it never confirms someone else's listing.
- Double removal: the second `DELETE` gets 404. The first one already succeeded; answering 204 again would need a lookup that ignores the owner filter or the status, and 404 keeps a single code path for "nothing removable here".
- `ADMIN` has no implicit access: the owner filter always uses the session user's id, whatever the role. Moderation, if it is ever added, gets its own routes.
- An unknown or inactive `categoryId` in a `POST`/`PATCH` body is a `400 VALIDATION_ERROR` on `body.categoryId` (categories are public, so this leaks nothing). As a search filter it gives an empty page.
- Removal is logical (status `REMOVED`, version incremented): conversations keep their foreign key to the listing (`ON DELETE RESTRICT`, nothing cascades).

### Listing pictures (API-08)

`POST /products/:id/images/upload-url`, `POST /products/:id/images/:imageId/confirm` and `DELETE /products/:id/images/:imageId` are owner-only; the session user's id is the only owner filter, so `ADMIN` has no extra access.

| Case | Answer |
|---|---|
| No session | 401 |
| Unknown product, someone else's, `REMOVED`, or unknown image id | 404 (same neutral body) |
| Content type not `image/jpeg`, `image/png` or `image/webp`; `sizeBytes` outside 1..`MEDIA_MAX_BYTES`; extra body field | 400 `VALIDATION_ERROR` |
| The product already has 5 pictures (`READY` or fresh `PENDING`) | 409 `CONFLICT` |
| `confirm` and the upload is missing, too large, not a still JPEG/PNG/WebP (HTML, SVG, GIF, animated, > 40 MP) | 400 `VALIDATION_ERROR` on `params.imageId`; the upload and the row are deleted |
| Picture storage not configured (`MEDIA_BUCKET` unset) | 503 `SERVICE_UNAVAILABLE`; `images` is `[]` in product DTOs |

- The real format is read from the bytes. The declared content type and any file extension are not trusted; output is always a new WebP, so metadata (EXIF, GPS, ICC) and appended payloads never reach the public bucket.
- `upload-url` answers `Cache-Control: no-store`; the presigned fields and the object keys are never logged.
- `confirm` is idempotent for a `READY` picture.

### Conversations and messages (API-09 to API-11)

A conversation and its messages are private to its two participants (the buyer and the seller of the listing). The Socket.IO transport applies the same rules with the same services (`docs/backend/realtime-contract.md`).

| Route | Caller | Unknown id | Third party (also `ADMIN`) | Participant |
|---|---|---|---|---|
| `POST /conversations` | session user | 404 (unknown, removed or inactive-category listing, same body) | n/a (the buyer is always the session user) | 201 created, 200 existing; 403 if the caller is the listing's seller |
| `GET /conversations` | session user | n/a | never listed | listed, `updatedAt` DESC, `id` DESC |
| `GET /conversations/:id/messages` | session user | 404 | 404, same body | 200, `seq` ascending |
| `POST /conversations/:id/messages` | session user | 404 | 404, same body, no quota consumed | 201 new, 200 replay, 409 key reused |

- Every conversation read filters by participant **in the query** (`participants: { some: { userId: session user } }`). The participant check runs on every history page and before every send, so a cursor or a key obtained elsewhere gives nothing.
- `403 FORBIDDEN` on `POST /conversations` for one's own listing reveals nothing: the listing is public. The listing check runs first, so a removed listing answers 404 even if a conversation about it exists; that conversation stays listed, readable and writable by its participants (retention is a Phase 8 topic).
- The buyer comes from the session and the seller from the product row. `senderId` comes from the session. Request bodies carrying `buyerId`, `sellerId`, `senderId`, `seq` or `id` are a `400 VALIDATION_ERROR`.
- Cursor scopes: the conversations cursor is bound to the session user (`cursorScope('conversations', { userId })`), the history cursor to the conversation (`cursorScope('messages', { conversationId })`). A cursor used by another user or on another conversation is a `400 VALIDATION_ERROR` on `query.cursor`.
- History is always `seq` ascending. `cursor` continues after the last returned `seq`; `afterSeq` (canonical digits, 0 to 2147483647) resyncs from a known `seq`; both together are a `400` on `query.afterSeq`.
- Body rules (REST and socket): CRLF/CR → LF, outer trim, 1 to 2000 code points, U+0000 and lone UTF-16 surrogates refused (PostgreSQL cannot store the first and would store U+FFFD for the second). `clientMessageId` is a UUID v4, lowercased.
- REST envelope: the serialized `POST …/messages` body above 8192 UTF-8 bytes is a `413 PAYLOAD_TOO_LARGE`, checked before validation.
- Idempotency: same sender, same key, same conversation and same normalized body → `200` with the stored message (not broadcast again); other body or other conversation → `409 CONFLICT` without message content.
- Quotas, shared with Socket.IO, in process memory: 30 sends per minute per user (replays included) and 40 per minute per conversation. Beyond that `429 RATE_LIMITED` with `Retry-After`. The participant check comes first, so a third party gets 404, not 429. The per-user budget is checked before the per-conversation one: a send refused by the per-conversation budget still counts in the sender's per-user budget; a send refused by the per-user budget counts nowhere.
- Every response of these routes, errors included, is `Cache-Control: no-store`.

### Assistant (API-12)

`POST /assistant/chat` takes no resource id, so the 404 policy does not apply: the only data it returns are public listings from `searchProducts` (the same visibility as `GET /products`). Details: `docs/backend/assistant-integration.md`.

- Order of checks: per-IP quota → session (`401`) → per-user quota → strict body (`400`) → one turn in flight per user → turn.
- Quotas in process memory: 30 requests per minute per IP, 10 per minute per user (every request counts, invalid bodies included), one turn in flight per user. Beyond that `429 RATE_LIMITED` with `Retry-After` (`1` for a concurrent turn).
- Provider timeout (`ASSISTANT_TIMEOUT_MS`, whole turn), provider failure, malformed provider output and a catalogue failure all answer **`503 SERVICE_UNAVAILABLE`** with the catalogue message and no `details`; the response never contains a partial reply or the provider's error.
- `requestId` in the `200` body equals `X-Request-Id`; error bodies carry it as `correlationId`.
- `reply` is plain text; clients must render it as text, never as HTML or Markdown with links.
- Every response, errors included, is `Cache-Control: no-store`.

## Quotas

Every quota answers `429 RATE_LIMITED` with the neutral error body and a `Retry-After` header (seconds). The express-rate-limit quotas (all but messaging and the in-flight guard) also send the draft-8 `RateLimit` and `RateLimit-Policy` headers. The CORS middleware lists `Retry-After` in `Access-Control-Expose-Headers`, so the web client can read it. Limits are constants in the code, not environment variables.

| Flow | Key | Limit | Window | What counts | Position in the chain |
|---|---|---|---|---|---|
| `POST /auth/login` + `POST /auth/mobile/login` (shared) | IP | 20 | 1 min | failed attempts only (status ≥ 400) | after the Origin check (web), before validation |
| same | normalized email (hashed) + IP | 5 | 1 min | failed attempts only | after the per-IP quota, before validation |
| `POST /auth/register` | IP | 20 | 1 hour | every request, invalid bodies included | before validation |
| `GET /products` (public search) | IP | 120 | 1 min | every request, invalid queries included | before validation |
| `POST /products` | session user | 20 | 1 hour | every authenticated request | after the session (`401` first), before validation |
| `PATCH /products/:id` | session user | 60 | 1 hour | every authenticated request (404 and 409 included) | after the session, before validation |
| `POST /products/:id/images/upload-url`, `.../:imageId/confirm`, `DELETE .../:imageId` (shared) | session user | 60 | 1 hour | every authenticated request | after the session, before validation |
| `POST /conversations` | session user | 60 | 1 hour | every authenticated request, re-opens and refused opens included | after the session, before validation |
| message send (REST and Socket.IO, shared) | session user | 30 | 1 min | accepted sends, replays included (a refused send does not count) | after the participant check (a third party gets 404) |
| same | conversation | 40 | 1 min | sends accepted by the per-user budget (a send refused here still counts for the user) | after the per-user budget |
| `POST /assistant/chat` | IP | 30 | 1 min | every request | before the session |
| same | session user | 10 | 1 min | every authenticated request | after the session, before validation |
| same | session user | 1 turn in flight | n/a | concurrent turns (`Retry-After: 1`) | after validation |

Not throttled: `GET /products/:id`, `GET /categories`, `GET /users/me/products`, `DELETE /products/:id`, refresh and logout routes, `/health`.

Code: `backend/src/middlewares/rateLimit.ts` (login), `backend/src/middlewares/quotas.ts` (registration, listings, conversations, search), `backend/src/modules/messages/messages.quota.ts`, `backend/src/modules/assistant/assistant.quota.ts`.

Counters live in process memory (express-rate-limit `MemoryStore`, and an in-memory store for messaging) and reset when the process restarts. A deployment with several API instances needs a shared store: pass one (e.g. `rate-limit-redis`) through express-rate-limit's `store` option, and back the messaging quotas with the same shared store, otherwise each instance grants the full budget.

**Shared addresses.** The per-IP quotas (login per IP, `POST /auth/register`, `GET /products`, the assistant per-IP budget) are keyed on `req.ip`. Every client behind one public address shares one budget: a campus or school network, a mobile carrier's CGNAT, or a reverse proxy deployed with `TRUST_PROXY` left at `false` (then `req.ip` is the proxy for everyone). One client can fill the budget for all the others, for example by posting 20 invalid registrations, which blocks sign-ups from that address for up to an hour. The per-user quotas are not affected.

**Values are provisional.** The limits above are initial estimates, not measured. They must be measured against real traffic (in particular mobile search pagination and filter changes, one request each), adjusted and re-tested before production (spec section 7). Until then, deploy behind a proxy with `TRUST_PROXY` set, and plan a per-user or per-device key where a shared address is expected.

## HTTP security headers and proxy

Code: `backend/src/app/createApp.ts` (Helmet), `backend/src/middlewares/cors.ts`, `backend/src/infrastructure/config.ts`. Tests: `backend/tests/security/{headers,startup-config,cookies,trust-proxy,cors}.test.ts`.

Every response (success, 4xx and 5xx alike) carries:

| Header | Value | Why |
|---|---|---|
| `Content-Security-Policy` | `default-src 'none';frame-ancestors 'none';base-uri 'none';form-action 'none'` | the API only returns JSON: nothing may load, frame it, change the base URL or submit a form |
| `X-Frame-Options` | `DENY` | legacy anti-framing, same intent as `frame-ancestors 'none'` |
| `X-Content-Type-Options` | `nosniff` | browsers keep the declared JSON type |
| `Referrer-Policy` | `no-referrer` | no URL leaks to third parties |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` | **only when `NODE_ENV=production`**, where the API is served behind TLS; never in development or test (it would pin `localhost` to HTTPS). No `preload`. |

Other Helmet defaults are kept (`Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy: same-origin`, `X-DNS-Prefetch-Control`, …). CORP does not block the allowlisted web client: CORS responses are readable cross-origin. `X-Powered-By` is removed.

CORS:

- `CORS_ORIGINS` is a comma-separated list of exact `http(s)` origins. `*`, wildcard hosts (`https://*.example.com`), `null` and entries with a path (`https://app.example.com/`) are refused at startup in every environment: the server prints `CORS_ORIGINS …` on stderr, without the value, and exits with code 1.
- A request without `Origin` (native app, curl) gets no CORS headers. An allowlisted `Origin` is echoed with `Access-Control-Allow-Credentials: true`; any other `Origin`, `null` included, is `403 CORS_FORBIDDEN`.
- Exposed headers: `X-Request-Id`, `Retry-After`. `Vary: Origin` on every response.

Cookies (web session only, `backend/src/modules/auth/cookies.ts`): `mp_refresh` is `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth`; `mp_csrf` is `Secure; SameSite=Strict; Path=/` and not `HttpOnly` (the SPA echoes it in `X-CSRF-Token`). The attributes are the same in every environment, clearing uses the same attributes, and no other route (register, mobile routes, errors) sets a cookie.

Trust proxy (`TRUST_PROXY`, passed to Express `trust proxy`):

- `false` (default, direct exposure): `req.ip` is the socket address and `X-Forwarded-For` is ignored, so a client cannot pick its per-IP quota key.
- A hop count `n`: `req.ip` is the `n`-th address from the right of `X-Forwarded-For`, i.e. the one added by the trusted proxy; entries a client writes before it are ignored. Use the number of proxies you run (usually `1`).
- A list of addresses/subnets: only those peers are trusted.
- In production `true`, more than 3 hops and subnets broader than `/8` (IPv4) or `/16` (IPv6) are refused at startup.

## Logging

JSON lines from pino (`backend/src/infrastructure/logger.ts`). pino-http writes one `request completed` line per HTTP request (`req.id` = the correlation id, equal to the response's `X-Request-Id`); events logged through the request logger carry the same `req.id`. Request bodies are never logged; `authorization`, `cookie`, `x-csrf-token` and `set-cookie` headers are redacted, and so is any field whose name contains `password`, `token`, `secret`, `cookie`, `authorization`, `csrf`, `jwt` or `apikey`, at any depth.

Security events (fields besides `level`, `time`, `msg` and pino-http's `req`):

| Event | Level | Fields | When |
|---|---|---|---|
| `auth.login.succeeded` | info | `userId`, `sessionId`, `transport` | Web or mobile login accepted |
| `auth.login.failed` | warn | `transport` | `401 INVALID_CREDENTIALS` (unknown email, wrong password, disabled account) |
| `auth.csrf.rejected` | warn | `familyId` | Web refresh/logout with a missing or wrong CSRF token (followed by `security.access.denied`) |
| `auth.refresh.succeeded` | info | `userId`, `sessionId`, `transport` | refresh token rotated |
| `auth.refresh.reuse_detected` | warn | `familyId` | a rotated token presented after the 10 s grace window, or a revoked token presented (app logger: no `req`) |
| `auth.session.revoked` | warn (reuse) / info (logout) | `userId`, `familyId`, `sessionCount`, `reason` | a session family is revoked (app logger: no `req`) |
| `auth.logout` | info | `familyId` (web), `transport` | logout accepted |
| `security.access.denied` | warn | `code` (`UNAUTHORIZED`, `FORBIDDEN`, `CORS_FORBIDDEN`) | every 401 and 403 answered by the error handler. A 404 for a private resource is not logged as a refusal (it must look like any 404) |
| `security.quota.exceeded` | warn | `code` (`RATE_LIMITED`) | every HTTP 429 (login, registration, listings, conversations, search, REST message send, assistant) |
| `dependency.unavailable` | error | `dependency`, `code` | database unreachable (`503 SERVICE_UNAVAILABLE`); driver code only, never the message |
| `assistant turn` / `assistant turn failed` | info / warn | `assistant` (counters and outcome only) | `POST /assistant/chat` |

Not logged: emails, passwords, tokens, cookie and CSRF values, message bodies, assistant prompts, history and replies. Socket.IO refusals (handshake, `conversation:join`, `message:send`) are answered in the acknowledgement and not logged by the transport. Alerting on repeated `security.*` events is left to the log pipeline. Test: `backend/tests/security/log-hygiene.test.ts` (every client flow and refusal on one live server, with unique markers).

## DTOs

A database row never goes directly into a response. Each resource has a mapper in `contracts/dto.ts` (`toProductDto`, `toPublicSellerDto`, `toCategoryDto`, …):

- Fields are copied one by one (allowlist). Rows are never spread (`...row`), so a column added later is not exposed until a mapper lists it.
- Secrets (`passwordHash`, `refreshTokenHash`) and private fields (`email` in a public seller view, `role`, `status`) never appear in a public DTO.
- A product's `images` is a list of `{ id, url, width, height }` (`toProductImageDto`): `READY` pictures only, never a storage key.
- Prices are sent as a string with exactly two decimals plus an ISO 4217 currency, e.g. `"price": "1250.50", "currency": "MAD"`. Never as a JSON number, to avoid float rounding.
- Dates are ISO 8601 strings in UTC.
- Prisma queries should `select` only the fields the mapper needs; the mapper's input type (`Pick<…>`) documents them.

## Cursor pagination

List routes use cursor pagination with the shared query fields from `contracts/pagination.ts`:

- `limit`: integer 1 to 100, default 20. Out-of-range values are a `400 VALIDATION_ERROR`, not silently clamped.
- `cursor`: optional, opaque to clients, at most 512 characters.
- Response: `{ "items": [...], "nextCursor": "…" | null }`. `null` means the last page.

The cursor is base64url-encoded JSON of the position after the last returned item (for example `{ "createdAt": "…", "id": "…" }`). It is not encrypted and not a permission. The server:

1. rejects anything that is not canonical base64url, not JSON, or does not match the route's position schema with `400 VALIDATION_ERROR` (`details: [{ location: "query", path: "cursor", … }]`), without echoing the cursor;
2. keeps the route's owner/visibility filters in every query, so a forged cursor only moves the position within data the caller may already see;
3. on routes with sorts or filters, binds the cursor to them: the cursor carries a digest of the route scope, the sort and the normalized filters, and a cursor sent with a different combination is the same `400 VALIDATION_ERROR` (only `limit` may change between pages).

Pagination is keyset-based (`WHERE (key, id) < (:key, :id)` style, built with Prisma, never `OFFSET`), with `id` as the tie-breaker of every order so pages neither overlap nor skip rows.

Handlers fetch `limit + 1` rows; `buildPage` drops the extra row and derives `nextCursor` from the last returned row.
