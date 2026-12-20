import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { parseConfig } from '../../src/infrastructure/config.js';
import { createAbuseLimiters, DEFAULT_QUOTA_LIMITS } from '../../src/middlewares/quotas.js';
import { createMessageQuota } from '../../src/modules/messages/messages.quota.js';
import { TEST_ENV } from '../helpers/testApp.js';

async function acceptedRegistrations(multiplier: number | undefined, attempts: number): Promise<number> {
  const limiter = (multiplier === undefined ? createAbuseLimiters() : createAbuseLimiters({}, multiplier)).register;
  const app = express();
  app.post('/r', limiter, (_req, res) => {
    res.status(204).end();
  });
  app.use((_err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(429).end();
  });
  let accepted = 0;
  for (let i = 0; i < attempts; i += 1) {
    const response = await request(app).post('/r');
    if (response.status === 204) accepted += 1;
  }
  return accepted;
}

describe('QUOTA_MULTIPLIER config', () => {
  it('defaults to 1 (production limits unchanged)', () => {
    expect(parseConfig(TEST_ENV).QUOTA_MULTIPLIER).toBe(1);
  });

  it('accepts an integer multiplier', () => {
    expect(parseConfig({ ...TEST_ENV, QUOTA_MULTIPLIER: '50' }).QUOTA_MULTIPLIER).toBe(50);
  });

  it.each(['0', '-1', '1.5', '1001', 'many'])('rejects QUOTA_MULTIPLIER=%s', (value) => {
    expect(() => parseConfig({ ...TEST_ENV, QUOTA_MULTIPLIER: value })).toThrow(/QUOTA_MULTIPLIER must be an integer between 1 and 1000/);
  });
});

describe('quota scaling', () => {
  it('keeps the default registration limit without a multiplier', async () => {
    const limit = DEFAULT_QUOTA_LIMITS.registerPerIp;
    expect(await acceptedRegistrations(undefined, limit + 5)).toBe(limit);
  });

  it('scales the registration limit with the multiplier', async () => {
    const limit = DEFAULT_QUOTA_LIMITS.registerPerIp;
    expect(await acceptedRegistrations(2, limit * 2 + 5)).toBe(limit * 2);
  });

  it('scales the message quota defaults only', () => {
    const consume = (quota: ReturnType<typeof createMessageQuota>, times: number) => {
      for (let i = 0; i < times; i += 1) quota.consumeUser('u');
    };
    expect(() => {
      consume(createMessageQuota({ multiplier: 3 }), 90);
    }).not.toThrow();
    expect(() => {
      consume(createMessageQuota({ multiplier: 3 }), 91);
    }).toThrow();
    expect(() => {
      consume(createMessageQuota(), 31);
    }).toThrow();
  });
});
