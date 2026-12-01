# Realtime contract (Socket.IO, messaging)

Spec reference: `docs/responsibilities/Khanfaf_ELKHANFAF.md` sections 3.1 (shared services), 3.3 (sessions) and 7 (limits).
Protocol owner: Anas (`docs/anas/messagerie-temps-reel.md`, `docs/anas/couche-socketio.md`). This document describes what the backend serves today.

Code:

- Transport: `backend/src/modules/realtime/messaging.socket.ts` (Anas, used unchanged).
- Wiring: `backend/src/modules/realtime/realtime.ts` (`createRealtime`), mounted in `backend/src/server.ts` on the same HTTP server and port as the REST API.
- Shared services: `backend/src/app/messaging.ts` (`createMessaging`): conversations, messages, send quota and message events, built once and given to both `createApp` and `createRealtime`.

The REST routes `GET/POST /conversations/{id}/messages` (API-10, API-11, `backend/src/contracts/openapi.yaml`) use the same services, the same body rules, the same quota store and the same error codes.

## Connection

| Item | Value |
|---|---|
| URL | same host and port as the API, path `/socket.io`, namespace `/` |
| Transports | Socket.IO defaults (HTTP long-polling, upgraded to WebSocket). Native clients may force `transports: ['websocket']`. |
| Client bundle | not served (`serveClient: false`); clients use `socket.io-client` 4.x |
| Frame limit | `maxHttpBufferSize: 8192` bytes. A larger packet closes the connection. |
| Credentials | `auth: { accessToken }` only. No cookie, no `Authorization` header, no token in the query string. |
| CORS | `origin` = `CORS_ORIGINS` allowlist, methods `GET`, `POST`, `credentials: false` |

### Handshake

The server accepts a connection only if all of these hold, in this order:

1. Engine.IO request filter: the query string contains only Engine.IO keys (`EIO`, `transport`, `t`, `sid`, `b64`, `j`), and the `Origin` header is either absent (native mobile client) or in `CORS_ORIGINS`. Otherwise the HTTP request is refused before Socket.IO runs; the client gets a generic `connect_error` without an `ErrorBody`.
2. No extra query key and no `Authorization` header (`UNAUTHORIZED`).
3. `socket.handshake.auth` is exactly `{ accessToken: string }`, 1 to 4096 characters (`UNAUTHORIZED`).
4. `Origin`, when present, is in the allowlist (`CORS_FORBIDDEN`; normally already refused at step 1).
5. The access token verifies (HS256, `iss`, `aud`, `exp`) and its session is active in the database for an ACTIVE user (`UNAUTHORIZED`).

A refused handshake emits `connect_error` on the client with:

```json
err.message = "Authentication is required."
err.data = { "error": { "code": "UNAUTHORIZED", "message": "Authentication is required.", "correlationId": "…" } }
```

Missing, malformed, tampered, expired, logged-out and disabled-account credentials all give the same `UNAUTHORIZED` body.

The access token lives 10 minutes. The socket keeps the token it connected with, and the periodic check (see [Revocation](#revocation-and-re-checks)) disconnects the socket within about one second after that token expires. The client refreshes its tokens over REST and reconnects with the new access token.

## Events

Every client event takes exactly two arguments, a payload and an acknowledgement callback. An event sent without a callback, or with another number of arguments, is ignored and gets no answer. Payloads are strict objects: an unknown field (for example `senderId`, `room`, `seq`) is a `VALIDATION_ERROR`. Ids are UUID v4 in any case; the server lowercases them.

| Event | Direction | Payload | Ack `data` on success | Error codes |
|---|---|---|---|---|
| `conversation:join` | client → server | `{ conversationId }` | `{ conversationId, lastMessageSeq }` | `VALIDATION_ERROR`, `UNAUTHORIZED`, `NOT_FOUND`, `RATE_LIMITED` |
| `conversation:leave` | client → server | `{ conversationId }` | `{ conversationId }` | `VALIDATION_ERROR`, `UNAUTHORIZED`, `NOT_FOUND`, `RATE_LIMITED` |
| `message:send` | client → server | `{ conversationId, clientMessageId, body }` | `Message` (same DTO as REST) | `VALIDATION_ERROR`, `PAYLOAD_TOO_LARGE`, `UNAUTHORIZED`, `NOT_FOUND`, `CONFLICT`, `RATE_LIMITED`, `SERVICE_UNAVAILABLE`, `INTERNAL_ERROR` |
| `message:created` | server → client | `Message` | none | none |

Rooms are named by the server (`conversation:<id>`); the client never names a room. `conversation:join` and `conversation:leave` check that the session user is a participant: a third party, and also an `ADMIN`, gets `NOT_FOUND`, identical to an unknown conversation id. A participant does not need to join a room to send; joining is needed to receive `message:created`.

`message:send` runs these checks in order:

1. payload schema: strict object, `conversationId` and `clientMessageId` UUID v4, `body` at most 8000 UTF-16 units before normalization, then CRLF/CR → LF and outer trim, 1 to 2000 code points (`VALIDATION_ERROR`);
2. serialized payload above 8192 UTF-8 bytes (`PAYLOAD_TOO_LARGE`);
3. session still valid (`UNAUTHORIZED`), participant (`NOT_FOUND`);
4. per-user quota, then per-conversation quota (`RATE_LIMITED`);
5. the shared message service: re-validation (U+0000 and lone UTF-16 surrogates refused with `VALIDATION_ERROR`), transactional insert with the next `seq`, idempotency on `clientMessageId`.

Step 2 is rarely reached over WebSocket: the packet adds the event name and framing to the payload, so a payload above 8192 bytes always exceeds the 8192-byte frame limit and the server closes the connection first. Either way nothing is stored.

### Acknowledgement shape

```ts
type SocketAck =
  | { ok: true; data: unknown }
  | { ok: false; error: { code: ErrorCode; message: string; correlationId: string }; retryAfterSeconds?: number };
```

- `code` is a code of the backend catalogue (`backend/src/contracts/errors.ts`), `message` is its neutral catalogue message. Socket errors carry no `details`.
- `retryAfterSeconds` (integer ≥ 1) is present only with `RATE_LIMITED`.
- `correlationId` is generated per failed acknowledgement; it is not linked to a server log line.
- No acknowledgement is sent if the socket disconnected before the operation finished.

## Limits

| Limit | Value | Result |
|---|---|---|
| Transport frame | 8192 bytes (`maxHttpBufferSize`) | connection closed |
| Send envelope (socket and REST) | `JSON.stringify(payload)` above 8192 UTF-8 bytes | `PAYLOAD_TOO_LARGE` (REST `413`) |
| Body | 1 to 2000 code points after normalization, no U+0000, no lone UTF-16 surrogate | `VALIDATION_ERROR` (REST `400`) |
| Operations queued per socket | 16 (join, leave and send are processed one at a time per socket) | `RATE_LIMITED`, `retryAfterSeconds: 1` |
| Rooms per socket | 32 conversations | `RATE_LIMITED`, `retryAfterSeconds: 1` |
| Sends per user | 30 per sliding minute, **shared by REST and socket, replays included** | `RATE_LIMITED` + `retryAfterSeconds` (REST `429` + `Retry-After`) |
| Sends per conversation | 40 per sliding minute, both participants together, shared by REST and socket | same |

The participant check runs before the quotas, so a third party gets `NOT_FOUND` and consumes no quota. The per-user budget is checked first, then the per-conversation budget. A send refused by the per-user budget is not counted. A send refused by the per-conversation budget is not counted in that budget, but it keeps the per-user slot it took just before, so a user blocked by a busy conversation still spends their 30/min.

A body with U+0000 or a lone UTF-16 surrogate does not spend quota the same way on both transports. REST refuses it in request validation, before the quotas, so it consumes nothing. The socket payload schema accepts it; the shared service refuses it at step 5, after both quotas, so the attempt counts in the per-user and the per-conversation budgets.

## Ordering and idempotency

- `seq` is allocated in the same transaction as the insert, by incrementing `Conversation.lastMessageSeq`. Messages of a conversation get 1, 2, 3, … with no gap, whatever the transport and however many sends run concurrently. Clients order by `seq`, not by `createdAt` (database time of the transaction, which may differ from the `seq` order under concurrency).
- The acknowledgement (and the REST `201`) is sent only after commit.
- `message:created` is sent to every socket joined to the conversation room whose session is still valid and still a participant, **including the sender's own sockets**. It is emitted before the sender's acknowledgement. Clients deduplicate by `id` (or `seq`).
- A message sent over REST is broadcast the same way, through `MessageEvents` (`backend/src/modules/messages/message-events.ts`) to which `createRealtime` subscribes.
- `clientMessageId` is an idempotency key scoped to the sender. Sending it again with the same conversation and the same normalized body returns the stored message (socket ack `ok: true` with the same `id`, `seq`, `createdAt`; REST `200`) and is **not** broadcast again. The same key with another body or another conversation is `CONFLICT`, with no message content.
- If an acknowledgement is lost or fails after the commit (for example `UNAUTHORIZED` because the session ended during the send), the message may be stored. The client resyncs with `GET /conversations/{id}/messages?afterSeq=<last seq held>` and retries with the same `clientMessageId`.

### Resync

On (re)connection, the client joins its rooms; the join ack returns `lastMessageSeq`. If it is above the last contiguous `seq` the client holds, it calls `GET /conversations/{id}/messages?afterSeq=<that seq>` and follows `nextCursor` until it is null. History pages are always ascending.

## Revocation and re-checks

- **Logout** (`/auth/logout`, `/auth/mobile/logout`) and **refresh-token reuse** (family revocation) emit `SessionEvents.revoked` with the revoked session ids. Every socket bound to one of these sessions is disconnected at once (`disconnect` reason `io server disconnect`). A reconnection with the old access token gets `connect_error` `UNAUTHORIZED`.
- **Periodic check**, every second: each socket's token is verified again and its session is looked up. An expired token, a session revoked by another process, an expired session or a `DISABLED` account disconnects the socket.
- **Per operation**: join, leave and send re-check the token and the session before and after the participant check.
- **Per recipient**: before each `message:created`, the recipient's session and participation are checked again. A recipient that fails the check is removed from the room and gets nothing; other recipients are not affected.

## Shutdown

On `SIGTERM` or `SIGINT`, the handlers installed by `backend/src/app/lifecycle.ts` (used by `server.ts`) call `realtime.close()`: the periodic check stops, the message-event and revocation subscriptions are removed, every socket is disconnected and the HTTP server is closed, so new connections are refused while in-flight requests finish. Idle HTTP connections are closed at once. Prisma is disconnected last, once the HTTP server is closed, and the process exits with code 0. A second signal is ignored. After 10 seconds the remaining connections are closed and the process exits with code 1. Proved by `backend/tests/integration/shutdown.test.ts`.

## Logging

Message bodies, access tokens and refresh tokens are never logged: the transport logs nothing per event, the message service does not log, and the message-event listener logs only the error of a failed broadcast (`message.committed listener failed`), never the message. Proved by `backend/tests/security/messaging-logs.test.ts`.

## Single-process limits

Rooms, the quota store, `MessageEvents` and `SessionEvents` live in process memory. With several backend instances:

- a message sent on instance 1 is not broadcast to sockets on instance 2 (needs a shared Socket.IO adapter, e.g. Redis);
- each instance counts its own quota (the effective limit is multiplied by the number of instances);
- a logout on instance 1 disconnects sockets on instance 2 only at their next periodic check (about one second), not at once.

The per-operation database checks (session, participant) do not depend on the process, so authorization stays correct. Shared stores are planned with the Phase 7 hardening.
