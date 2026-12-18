import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { randomBytes } from 'node:crypto';

export type CampaignCheck = { stage: string; exitCode: number | null };
type DockerRunner = (stage: string, args: string[], record?: boolean) => SpawnSyncReturns<string>;

// Never resolve an executable from the working directory or caller-controlled PATH.
export function campaignPlatform(platform: NodeJS.Platform = process.platform) {
  if (platform === 'win32') return {
    binary: 'C:\\Program Files\\Docker\\Docker\\resources\\bin\\docker.exe',
    path: 'C:\\Program Files\\Docker\\Docker\\resources\\bin;C:\\Windows\\System32;C:\\Windows',
  };
  if (platform === 'linux') return { binary: '/usr/bin/docker', path: '/usr/sbin:/usr/bin:/sbin:/bin' };
  throw new Error('Unsupported campaign host platform');
}

export function createCampaignEnvironment(databaseName: string, _campaignName: string, platform: NodeJS.Platform = process.platform): NodeJS.ProcessEnv {
  const postgresPassword = process.env.POSTGRES_PASSWORD || randomBytes(32).toString('hex');
  // Windows environment names are case insensitive; remove all PATH aliases.
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toUpperCase() !== 'PATH'));
  return { ...inherited, PATH: campaignPlatform(platform).path, POSTGRES_PASSWORD: postgresPassword, NODE_ENV: 'test',
    DATABASE_URL: `postgresql://marketplace:${encodeURIComponent(postgresPassword)}@db-dev:5432/marketplace_dev`,
    DATABASE_URL_TEST: `postgresql://marketplace:${encodeURIComponent(postgresPassword)}@db-test:5432/${databaseName}` };
}

export function createDockerRunner(cwd: string, environment: NodeJS.ProcessEnv, checks: CampaignCheck[], platform: NodeJS.Platform = process.platform): DockerRunner {
  return (stage, args, record = true) => {
    process.stdout.write(stage + '\n');
    const result = spawnSync(campaignPlatform(platform).binary, args, { cwd, env: environment, encoding: 'utf8', windowsHide: true, shell: false, maxBuffer: 16 * 1024 * 1024 });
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
