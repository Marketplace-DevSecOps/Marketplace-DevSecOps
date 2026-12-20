import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';
import { parseEnv } from 'node:util';
import { describe, expect, it } from 'vitest';
// Node operational module deliberately has no runtime app dependencies.
// @ts-expect-error plain JavaScript operational entry point
import { configureLocal } from '../../scripts/project.mjs';

describe('shared local configuration', () => {
  it('connects both real clients to one API, keeps secrets private and preserves existing files', () => {
    const root = mkdtempSync(join(tmpdir(), 'marketplace-project-config-'));
    const target = resolve(root), parent = resolve(tmpdir());
    if (!target.startsWith(parent + sep) || !basename(target).startsWith('marketplace-project-config-')) throw new Error('Unsafe cleanup target');
    try {
      for (const folder of ['backend', 'web', 'mobile']) mkdirSync(join(root, folder));
      const first = configureLocal(root);
      expect(first.created).toHaveLength(4);
      const web = readFileSync(join(root, 'web/.env.local'), 'utf8');
      const mobile = readFileSync(join(root, 'mobile/.env.local'), 'utf8');
      const server = parseEnv(readFileSync(join(root, 'backend/.env'), 'utf8'));
      const owner = parseEnv(readFileSync(join(root, '.env'), 'utf8'));
      expect(web).toContain("VITE_DEMO_MODE='false'");
      expect(mobile).toContain("EXPO_PUBLIC_API_MODE='real'");
      expect(web).toContain('http://localhost:3000/api/v1');
      expect(mobile).toContain('http://localhost:3000/api/v1');
      expect(web + mobile).not.toContain(owner.POSTGRES_PASSWORD);
      expect(web + mobile).not.toContain(owner.JWT_ACCESS_SECRET);
      expect(new URL(String(server.DATABASE_URL)).password).toBe(owner.POSTGRES_PASSWORD);
      writeFileSync(join(root, 'web/.env.local'), '# preserved existing test configuration');
      const next = configureLocal(root);
      expect(next.created).toEqual([]); expect(next.preserved).toHaveLength(4);
      expect(readFileSync(join(root, 'web/.env.local'), 'utf8')).toBe('# preserved existing test configuration');
    } finally {
      rmSync(target, { recursive: true, force: true });
    }
  });
});
