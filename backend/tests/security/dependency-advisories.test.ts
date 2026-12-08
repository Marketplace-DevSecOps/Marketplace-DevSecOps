// Every copy of a package named in a fixed npm audit advisory must be at or
// above the patched version in the committed lockfile (what `npm ci` installs).
// Register: docs/backend/security-register.md (no database).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const LOCKFILE = fileURLToPath(new URL('../../package-lock.json', import.meta.url));

interface Lockfile {
  packages: Record<string, { version?: string }>;
}

const lock = JSON.parse(readFileSync(LOCKFILE, 'utf8')) as Lockfile;

/** Versions of every installed copy of `name` (hoisted or nested). */
function lockedVersions(name: string): string[] {
  return Object.entries(lock.packages)
    .filter(([path]) => path === `node_modules/${name}` || path.endsWith(`/node_modules/${name}`))
    .map(([, entry]) => entry.version ?? '0.0.0');
}

function atLeast(version: string, minimum: string): boolean {
  const parse = (v: string): number[] => (v.split('-')[0] ?? '').split('.').map(Number);
  const [a, b] = [parse(version), parse(minimum)];
  for (let i = 0; i < 3; i += 1) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff > 0;
  }
  return true;
}

const FIXED_ADVISORIES = [
  { advisory: 'GHSA-v775-f652-7rv6', name: 'engine.io', patched: '6.6.12' },
  { advisory: 'GHSA-ghv9-86vm-4v8m', name: 'cross-spawn', patched: '7.1.0' },
] as const;

describe('fixed npm audit advisories stay fixed in package-lock.json', () => {
  it.each(FIXED_ADVISORIES)('$advisory: every $name copy is >= $patched', ({ name, patched }) => {
    const versions = lockedVersions(name);
    expect(versions.length, `${name} not found in the lockfile`).toBeGreaterThan(0);
    for (const version of versions) {
      expect(atLeast(version, patched), `${name}@${version} < ${patched}`).toBe(true);
    }
  });
});
