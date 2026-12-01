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

## Evidence secret check

Before committing `docs/backend/evidence/`, every file was checked: all Gitleaks `Secret` values are `REDACTED` and
`Match` values contain only `REDACTED` in place of the value; Semgrep has no results (so no `extra.lines`); npm audit
holds package names and advisories only. The files were also searched for the test marker values, `postgres://`,
`postgresql://` and `sk-` with no match. Gitleaks reports keep commit author names and e-mails, which are already
public in the git history.
