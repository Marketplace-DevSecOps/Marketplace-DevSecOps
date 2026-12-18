import { afterEach, describe, expect, it, vi } from 'vitest';

const childProcess = vi.hoisted(() => ({ spawnSync: vi.fn() }));
vi.mock('node:child_process', () => childProcess);

import { campaignPlatform, createCampaignEnvironment, createDockerRunner, requireSuccess } from '../../scripts/messaging-campaign-helpers.js';

const previousPassword = process.env.POSTGRES_PASSWORD;
afterEach(() => {
  if (previousPassword === undefined) delete process.env.POSTGRES_PASSWORD;
  else process.env.POSTGRES_PASSWORD = previousPassword;
  childProcess.spawnSync.mockReset();
});

describe('messaging campaign helpers', () => {
  it('creates distinct ephemeral passwords without persisting or logging them', () => {
    delete process.env.POSTGRES_PASSWORD;
    const first = createCampaignEnvironment('marketplace_test', 'unit');
    const second = createCampaignEnvironment('marketplace_test', 'unit');
    expect(first.POSTGRES_PASSWORD).toMatch(/^[a-f0-9]{64}$/);
    expect(first.POSTGRES_PASSWORD === second.POSTGRES_PASSWORD).toBe(false);
    expect(process.env.POSTGRES_PASSWORD).toBeUndefined();
  });

  it('builds a restricted campaign environment without hardcoded credentials', () => {
    process.env.POSTGRES_PASSWORD = 'unit-secret';
    const environment = createCampaignEnvironment('marketplace_test', 'unit', 'linux');
    expect(environment).toMatchObject({
      PATH: '/usr/sbin:/usr/bin:/sbin:/bin', POSTGRES_PASSWORD: 'unit-secret', NODE_ENV: 'test',
      DATABASE_URL_TEST: 'postgresql://marketplace:unit-secret@db-test:5432/marketplace_test',
    });
    expect(environment.DATABASE_URL).not.toContain('unused');
  });

  it('runs Docker with a fixed binary and records the check', () => {
    childProcess.spawnSync.mockReturnValue({ status: 0, stderr: '', error: undefined } as never);
    const checks: { stage: string; exitCode: number | null }[] = [];
    const run = createDockerRunner('/workspace/backend', { PATH: '/usr/bin' }, checks, 'linux');
    expect(run('Docker preflight', ['info']).status).toBe(0);
    expect(childProcess.spawnSync).toHaveBeenCalledWith('/usr/bin/docker', ['info'], expect.objectContaining({ cwd: '/workspace/backend' }));
    expect(checks).toEqual([{ stage: 'Docker preflight', exitCode: 0 }]);
  });

  it('uses the installed Windows Docker binary without shell or PATH lookup', () => {
    childProcess.spawnSync.mockReturnValue({ status: 0 } as never);
    const environment = createCampaignEnvironment('marketplace_test', 'unit', 'win32');
    createDockerRunner('D:\\test', environment, [], 'win32')('preflight', ['info']);
    expect(childProcess.spawnSync).toHaveBeenCalledWith(
      'C:\\Program Files\\Docker\\Docker\\resources\\bin\\docker.exe', ['info'],
      expect.objectContaining({ shell: false, windowsHide: true, env: environment }),
    );
    expect(Object.keys(environment).filter(key => key.toUpperCase() === 'PATH')).toEqual(['PATH']);
    expect(environment.PATH).not.toContain('node_modules');
  });

  it('refuses unsupported platforms instead of falling back to a searched executable', () => {
    expect(() => campaignPlatform('darwin')).toThrow('Unsupported campaign host');
    expect(childProcess.spawnSync).not.toHaveBeenCalled();
  });

  it('normalizes Docker failures into campaign errors', () => {
    const run = vi.fn().mockReturnValue({ status: 1, stderr: 'permission denied', error: undefined });
    expect(() => requireSuccess(run, 'Docker preflight', ['info'])).toThrow('Campaign stopped');
    try { requireSuccess(run, 'Docker preflight', ['info']); } catch (error) {
      expect(error).toMatchObject({ stage: 'Docker preflight', code: 'docker_access_denied' });
    }
  });
});
