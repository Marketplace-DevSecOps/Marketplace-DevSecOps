import { spawnSync, type SpawnSyncReturns } from 'node:child_process';

export type CampaignCheck = { stage: string; exitCode: number | null };
type DockerRunner = (stage: string, args: string[], record?: boolean) => SpawnSyncReturns<string>;

const DOCKER_BINARY = '/usr/bin/docker';
const TRUSTED_PATH = '/usr/sbin:/usr/bin:/sbin:/bin';

export function createCampaignEnvironment(databaseName: string, campaignName: string): NodeJS.ProcessEnv {
  const postgresPassword = process.env.POSTGRES_PASSWORD;
  if (!postgresPassword) throw new Error(`POSTGRES_PASSWORD is required to run the messaging ${campaignName} campaign`);
  return { ...process.env, PATH: TRUSTED_PATH, POSTGRES_PASSWORD: postgresPassword, NODE_ENV: 'test',
    DATABASE_URL: `postgresql://marketplace:${encodeURIComponent(postgresPassword)}@db-dev:5432/marketplace_dev`,
    DATABASE_URL_TEST: `postgresql://marketplace:${encodeURIComponent(postgresPassword)}@db-test:5432/${databaseName}` };
}

export function createDockerRunner(cwd: string, environment: NodeJS.ProcessEnv, checks: CampaignCheck[]): DockerRunner {
  return (stage, args, record = true) => {
    process.stdout.write(stage + '\n');
    const result = spawnSync(DOCKER_BINARY, args, { cwd, env: environment, encoding: 'utf8', windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
    if (record) checks.push({ stage, exitCode: result.status });
    return result;
  };
}

export function requireSuccess(run: DockerRunner, stage: string, args: string[]): SpawnSyncReturns<string> {
  const result = run(stage, args);
  if (result.status !== 0) {
    const code = /permission denied|access is denied/i.test(result.stderr ?? '') ? 'docker_access_denied'
      : result.error ? 'docker_unavailable' : 'command_failed';
    throw Object.assign(new Error('Campaign stopped'), { stage, code });
  }
  return result;
}
