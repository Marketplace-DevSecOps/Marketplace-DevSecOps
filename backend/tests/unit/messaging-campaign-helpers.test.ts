import { afterEach, describe, expect, it, vi } from 'vitest';

const childProcess = vi.hoisted(() => ({ spawnSync: vi.fn() }));
vi.mock('node:child_process', () => childProcess);

import { createCampaignEnvironment, createDockerRunner, requireSuccess } from '../../scripts/messaging-campaign-helpers.js';

const previousPassword = process.env.POSTGRES_PASSWORD;
afterEach(() => {
  if (previousPassword === undefined) delete process.env.POSTGRES_PASSWORD;
  else process.env.POSTGRES_PASSWORD = previousPassword;
  childProcess.spawnSync.mockReset();
});

describe('messaging campaign helpers', () => {
  it('requires the PostgreSQL password from the environment', () => {
    delete process.env.POSTGRES_PASSWORD;
    expect(() => createCampaignEnvironment('marketplace_test', 'unit')).toThrow('POSTGRES_PASSWORD is required');
  });

  it('builds a restricted campaign environment without hardcoded credentials', () => {
    process.env.POSTGRES_PASSWORD = 'unit-secret';
    const environment = createCampaignEnvironment('marketplace_test', 'unit');
    expect(environment).toMatchObject({
      PATH: '/usr/sbin:/usr/bin:/sbin:/bin', POSTGRES_PASSWORD: 'unit-secret', NODE_ENV: 'test',
      DATABASE_URL_TEST: 'postgresql://marketplace:unit-secret@db-test:5432/marketplace_test',
    });
    expect(environment.DATABASE_URL).not.toContain('unused');
  });

  it('runs Docker with a fixed binary and records the check', () => {
    childProcess.spawnSync.mockReturnValue({ status: 0, stderr: '', error: undefined } as never);
    const checks: { stage: string; exitCode: number | null }[] = [];
    const run = createDockerRunner('/workspace/backend', { PATH: '/usr/bin' }, checks);
    expect(run('Docker preflight', ['info']).status).toBe(0);
    expect(childProcess.spawnSync).toHaveBeenCalledWith('/usr/bin/docker', ['info'], expect.objectContaining({ cwd: '/workspace/backend' }));
    expect(checks).toEqual([{ stage: 'Docker preflight', exitCode: 0 }]);
  });

  it('normalizes Docker failures into campaign errors', () => {
    const run = vi.fn().mockReturnValue({ status: 1, stderr: 'permission denied', error: undefined });
    expect(() => requireSuccess(run, 'Docker preflight', ['info'])).toThrow('Campaign stopped');
    try { requireSuccess(run, 'Docker preflight', ['info']); } catch (error) {
      expect(error).toMatchObject({ stage: 'Docker preflight', code: 'docker_access_denied' });
    }
  });
});
