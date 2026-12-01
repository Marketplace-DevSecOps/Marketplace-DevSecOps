# Security register (Phase 7, local scans)

Local static and dependency scans of the backend, run on `develop` on 2026-12-01 from a Windows workstation.
Every finding is listed with its triage. Raw outputs (redacted) are in `docs/backend/evidence/`:
`*-before.json` before the fixes, `*-after.json` after them.

## Tools and commands

| Tool | Version | Command (from `backend/` unless noted) |
|---|---|---|
| npm audit | npm 11.17.0, Node 24.19.0 | `npm audit --audit-level=high`; JSON: `npm audit --json` |
| Semgrep | 1.186.0 (`semgrep/semgrep` image) | `docker run --rm -v "<repo>\backend:/src" -v "<repo>\docs\backend\evidence:/out" semgrep/semgrep semgrep scan --config p/javascript --config p/typescript --config p/nodejs --config p/owasp-top-ten --metrics=off --exclude node_modules --exclude dist --exclude src/generated --exclude coverage --json --output /out/semgrep-<phase>.json /src` |
| Gitleaks | 8.30.1 (`zricethezav/gitleaks:latest`) | from the repo root: `docker run --rm -v "<repo>:/repo" -v "<repo>\docs\backend\evidence:/out" zricethezav/gitleaks:latest detect --source /repo --no-banner --redact --report-format json --report-path /out/gitleaks-<phase>.json` |

Scope notes:

- Gitleaks runs in git-history mode (all commits, all paths of the monorepo). Untracked files such as `backend/.env`
  and `node_modules` are not read. `--no-git` was never used. Secrets are printed as `REDACTED`.
- Semgrep scans `backend/` with metrics off. Its default `.semgrepignore` also skips test directories, so `tests/`
  is not part of the Semgrep target set (96 files, 111 rules).
- npm audit covers the full `backend/package-lock.json` tree (prod and dev, 502 packages).

## Summary

| Tool | Before | After | Exit code before / after |
|---|---|---|---|
| npm audit | 2 (1 critical, 1 high) | 0 | 1 / 0 |
| Semgrep | 0 findings, 1 parse warning | 0 findings, 1 parse warning | 0 / 0 |
| Gitleaks | 9 (119 commits scanned) | 9, the same findings (121 commits scanned), all triaged | 1 / 1 |

No high or critical finding is left open in backend scope.

## Findings

| ID | Tool | Rule / advisory | Location | Severity | Scope | Owner | Status | Justification | Fix commit | Re-scan |
|---|---|---|---|---|---|---|---|---|---|---|
| SEC-01 | npm audit | GHSA-v775-f652-7rv6 (Engine.IO DoS via unhandled upgrade error, CWE-248) | `node_modules/engine.io` 6.6.11 (via `socket.io` 4.8.4) | high (CVSS 7.5) | backend | Mohamed | fixed | Reachable: the API serves Socket.IO on the same HTTP server. Lockfile moved to engine.io 6.6.13 (`npm update engine.io`); `tests/security/dependency-advisories.test.ts` asserts every locked copy is >= 6.6.12. | b5c1b72 | absent |
| SEC-02 | npm audit | GHSA-ghv9-86vm-4v8m (cross-spawn command injection on Windows batch files, CWE-78) | `node_modules/cross-spawn` 7.0.6 (via eslint, cross-env from argon2, @prisma/dev) | critical | backend (tooling) | Mohamed | fixed | Used by tooling only (no request input reaches it), fixed anyway because the team develops on Windows. Lockfile moved to 7.1.2 (`npm update cross-spawn`); the same test asserts every locked copy is >= 7.1.0. | f9391a4 | absent |
| SEC-03 | Semgrep | PartialParsing (parser warning, not a rule) | `backend/dockerfile` line 6 | info | CI/container | Abdelilah | out of scope | The Dockerfile parser stops at a continuation line; no rule result is lost for TypeScript. File not edited (teammate file). | n/a | same warning |
| SEC-04 | Gitleaks | generic-api-key | `backend/tests/unit/config.test.ts:16` (commit 5a3a470) | low | backend | Mohamed | false positive | Fixture value of `JWT_ACCESS_SECRET` for the "production needs a non-placeholder secret" unit test. Used only in that test, not present in `.env.example`, compose or any deployment. | n/a | still reported (history) |
| SEC-05 | Gitleaks | generic-api-key | `backend/tests/security/validation-leak.test.ts:7` (commit bc39e9b) | low | backend | Mohamed | false positive | Marker password sent in a request body to prove validation errors never echo it. Not a credential of any system. | n/a | still reported (history) |
| SEC-06 | Gitleaks | generic-api-key | `backend/tests/unit/config.test.ts:58` (commit bee4394) | low | backend | Mohamed | false positive | Marker password inside a fake `mysql://` URL to prove config errors never print it. Not a credential of any system. | n/a | still reported (history) |
| SEC-07 | Gitleaks | generic-api-key (x5) | `docs/anas/preuves/resilience-mobile.json:386,387,412,413,414` (commit 05d64fb) | low | mobile evidence | Anas | out of scope (false positive) | The matches are SHA-256 file hashes keyed by file names (`api.ts`, `auth.ts`, test files). File not edited; noted in team-sync. | n/a | still reported (history) |
| SEC-08 | Gitleaks | generic-api-key | `docs/responsibilities/Anas_HALLOUMI.md:256` (commit fbc5610) | low | docs | Anas | out of scope (false positive) | French prose ("API, appareil/stockage ..."), no secret. File not edited; noted in team-sync. | n/a | still reported (history) |

Gitleaks findings stay in the re-scan because they live in git history; removing them would need a history rewrite,
which is not justified for false positives. A CI gate can accept them through a `.gitleaksignore` with their
fingerprints (see team-sync, "For Abdelilah").

## Open residual risks (not from the scans)

Items of spec section 7 that Phase 7 leaves open, in the section 8 format (STRIDE category, owner, mitigation in
place, residual risk). Phase 8 closes or accepts each one.

| ID | STRIDE | Item | Owner | Mitigation in place | Residual risk | Status |
|---|---|---|---|---|---|---|
| RISK-01 | Repudiation / DoS | No alert on repeated abuse (spec section 7 "alerte sur abus répétés") | Abdelilah (pipeline/ops), Mohamed (events) | The API logs `security.access.denied`, `security.quota.exceeded`, `auth.login.failed`, `auth.refresh.reuse_detected` and `auth.session.revoked` at warn, with codes and ids only (`api-conventions.md`, Logging). Quotas answer 429. | Repeated abuse is throttled and logged, but nobody is notified: an attack is seen only when someone reads the logs. | open, delegated to ops (team-sync) |
| RISK-02 | Repudiation | Socket.IO refusals produce no log line (handshake with a bad token, refused `conversation:join` / `message:send`, socket 429) | Anas (`messaging.socket.ts`) | The refusals themselves are enforced and tested (`tests/realtime/*`, `messaging-campaign.test.ts`); REST refusals are logged. | Socket-side probing and quota abuse leave no `security.*` event, so RISK-01 alerting could not see them either. | open, change proposed to Anas (team-sync) |
| RISK-03 | DoS | Per-IP quotas are shared by every client behind one address (NAT, CGNAT, campus, proxy with `TRUST_PROXY=false`), and the limits are not yet measured | Mohamed (limits), Abdelilah (proxy setting) | Per-user quotas on authenticated writes; `TRUST_PROXY` setting; values and the effect documented in `api-conventions.md` (Quotas). | One client on a shared address can exhaust registration (20/hour) or search (120/min) for all others on it. | open, values provisional until measured |

## Evidence secret check

Before committing `docs/backend/evidence/`, every file was checked: all Gitleaks `Secret` values are `REDACTED` and
`Match` values contain only `REDACTED` in place of the value; Semgrep has no results (so no `extra.lines`); npm audit
holds package names and advisories only. The files were also searched for the test marker values, `postgres://`,
`postgresql://` and `sk-` with no match. Gitleaks reports keep commit author names and e-mails, which are already
public in the git history.
