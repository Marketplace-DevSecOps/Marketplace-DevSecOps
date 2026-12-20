import { isIP } from 'node:net';
import { z } from 'zod';

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
const NAMED_PROXY_SUBNETS = new Set(['loopback', 'linklocal', 'uniquelocal']);

export type TrustProxy = boolean | number | string[];

// The spec fixes the general JSON limit at 64 KiB; env may only lower it.
const MAX_BODY_LIMIT_BYTES = 64 * 1024;
const BODY_LIMIT_PATTERN = /^(\d+)(b|kb|mb)$/i;
const SIZE_UNIT_BYTES: Record<string, number> = { b: 1, kb: 1024, mb: 1024 * 1024 };

function bodyLimitBytes(value: string): number {
  const match = BODY_LIMIT_PATTERN.exec(value);
  // Malformed values are reported by the format check only.
  if (match === null) return 0;
  const [, amount = '', unit = ''] = match;
  return Number(amount) * (SIZE_UNIT_BYTES[unit.toLowerCase()] ?? Number.POSITIVE_INFINITY);
}

function parseOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    // WHATWG URL accepts `*` in a host (`https://*.example.com`); a wildcard is never an origin.
    if (url.host.includes('*')) return null;
    // An origin has no path, query or fragment: the serialized origin must match exactly.
    return url.origin === value ? url.origin : null;
  } catch {
    return null;
  }
}

function isTrustedProxyEntry(entry: string): boolean {
  if (NAMED_PROXY_SUBNETS.has(entry)) return true;
  const [address, prefix, ...rest] = entry.split('/');
  if (address === undefined || rest.length > 0) return false;
  const version = isIP(address);
  if (version === 0) return false;
  if (prefix === undefined) return true;
  if (!/^\d{1,3}$/.test(prefix)) return false;
  return Number(prefix) <= (version === 4 ? 32 : 128);
}

// Production limits: a catch-all subnet (0.0.0.0/0, ::/0, or split equivalents
// such as 0.0.0.0/1,128.0.0.0/1) or a large hop count lets clients choose
// req.ip through X-Forwarded-For, which defeats per-IP quotas.
const MAX_TRUSTED_HOPS = 3;
const MIN_IPV4_PREFIX = 8;
const MIN_IPV6_PREFIX = 16;

/** Expects an entry already accepted by isTrustedProxyEntry. */
function isOverBroadSubnet(entry: string): boolean {
  const [address = '', prefix] = entry.split('/');
  if (prefix === undefined) return false;
  return Number(prefix) < (isIP(address) === 4 ? MIN_IPV4_PREFIX : MIN_IPV6_PREFIX);
}

/**
 * Deadline of one assistant turn (API-12), both provider calls and tools included.
 * The upper bound keeps a turn under the 20 s target of the assistant module.
 */
export const ASSISTANT_TIMEOUT_MIN_MS = 1000;
export const ASSISTANT_TIMEOUT_MAX_MS = 15_000;
export const ASSISTANT_TIMEOUT_DEFAULT_MS = 8000;
const ASSISTANT_TIMEOUT_MESSAGE = `must be an integer between ${String(ASSISTANT_TIMEOUT_MIN_MS)} and ${String(ASSISTANT_TIMEOUT_MAX_MS)} (milliseconds)`;
export const ASSISTANT_MODES = ['mock', 'provider'] as const;
export type AssistantMode = (typeof ASSISTANT_MODES)[number];
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_MODEL_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;

export const QUOTA_MULTIPLIER_MAX = 1000;
const QUOTA_MULTIPLIER_MESSAGE = `must be an integer between 1 and ${String(QUOTA_MULTIPLIER_MAX)}`;

/** Product pictures: default and upper bound of one uploaded file (bytes). */
export const MEDIA_MAX_BYTES_DEFAULT = 5 * 1024 * 1024;
export const MEDIA_MAX_BYTES_CEILING = 10 * 1024 * 1024;
const MEDIA_MAX_BYTES_MESSAGE = `must be an integer between 1 and ${String(MEDIA_MAX_BYTES_CEILING)} (bytes)`;
const S3_BUCKET_PATTERN = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;
const AWS_REGION_PATTERN = /^[a-z]{2}(-[a-z]+)+-\d{1,2}$/;
const MIN_JWT_SECRET_LENGTH = 32;
// Markers used by .env.example and the test setup; production refuses them.
const PLACEHOLDER_SECRET_MARKERS = ['change-me', 'test-only'];

const corsOrigins = z
  .string({ error: 'is required (comma-separated list of origins, may be empty)' })
  .transform((raw, ctx) => {
    const entries = raw
      .split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);
    const origins: string[] = [];
    for (const entry of entries) {
      const origin = parseOrigin(entry);
      if (origin === null) {
        ctx.addIssue({
          code: 'custom',
          message: 'each entry must be an exact http(s) origin such as https://app.example.com (wildcards are not allowed)',
        });
        return z.NEVER;
      }
      origins.push(origin);
    }
    return origins;
  });

const trustProxy = z
  .string({ error: 'is required (false, true, a hop count, or a comma-separated list of addresses/subnets)' })
  .transform((raw, ctx): TrustProxy => {
    const value = raw.trim();
    if (value === 'false') return false;
    if (value === 'true') return true;
    if (/^\d+$/.test(value)) return Number(value);
    const entries = value
      .split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);
    if (entries.length === 0 || !entries.every(isTrustedProxyEntry)) {
      ctx.addIssue({
        code: 'custom',
        message: 'must be false, true, a hop count, or a comma-separated list of IP addresses, CIDR subnets, loopback, linklocal or uniquelocal',
      });
      return z.NEVER;
    }
    return entries;
  });

const postgresUrl = z
  .string({ error: 'is required' })
  .refine((value) => {
    try {
      const url = new URL(value);
      return (url.protocol === 'postgres:' || url.protocol === 'postgresql:') && url.hostname.length > 0;
    } catch {
      return false;
    }
  }, { error: 'must be a postgres:// or postgresql:// URL' });

const configSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production'], { error: 'must be development, test or production' }).default('development'),
    PORT: z.coerce
      .number({ error: 'must be an integer between 1 and 65535' })
      .int({ error: 'must be an integer between 1 and 65535' })
      .min(1, { error: 'must be an integer between 1 and 65535' })
      .max(65535, { error: 'must be an integer between 1 and 65535' })
      .default(3000),
    LOG_LEVEL: z.enum(LOG_LEVELS, { error: `must be one of ${LOG_LEVELS.join(', ')}` }).default('info'),
    CORS_ORIGINS: corsOrigins,
    TRUST_PROXY: trustProxy,
    BODY_LIMIT: z
      .string()
      .trim()
      .regex(BODY_LIMIT_PATTERN, { error: 'must be a size such as 64kb' })
      .refine((value) => bodyLimitBytes(value) <= MAX_BODY_LIMIT_BYTES, { error: 'must not exceed 64kb' })
      .default('64kb'),
    DATABASE_URL: postgresUrl,
    DATABASE_URL_TEST: postgresUrl.optional(),
    // HS256 key for access tokens. 32+ characters; generate with
    // `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`.
    JWT_ACCESS_SECRET: z
      .string({ error: `is required (at least ${String(MIN_JWT_SECRET_LENGTH)} characters)` })
      .min(MIN_JWT_SECRET_LENGTH, { error: `must be at least ${String(MIN_JWT_SECRET_LENGTH)} characters` }),
    JWT_ISSUER: z.string().trim().min(1).max(100).default('marketplace-api'),
    JWT_AUDIENCE: z.string().trim().min(1).max(100).default('marketplace-clients'),
    // `provider` activates the registered Gemini adapter; it requires GEMINI_API_KEY
    // in the backend environment when the application starts.
    ASSISTANT_MODE: z.enum(ASSISTANT_MODES, { error: `must be one of ${ASSISTANT_MODES.join(', ')}` }).default('mock'),
    // The key is optional in mock mode and is read only by the Gemini adapter.
    // It is never returned to clients or included in the adapter configuration object.
    GEMINI_API_KEY: z.string().min(1, { error: 'must not be empty when set' }).optional(),
    GEMINI_MODEL: z
      .string()
      .trim()
      .regex(GEMINI_MODEL_PATTERN, { error: 'must contain only letters, numbers, dots, underscores or hyphens' })
      .default(DEFAULT_GEMINI_MODEL),
    ASSISTANT_TIMEOUT_MS: z.coerce
      .number({ error: ASSISTANT_TIMEOUT_MESSAGE })
      .int({ error: ASSISTANT_TIMEOUT_MESSAGE })
      .min(ASSISTANT_TIMEOUT_MIN_MS, { error: ASSISTANT_TIMEOUT_MESSAGE })
      .max(ASSISTANT_TIMEOUT_MAX_MS, { error: ASSISTANT_TIMEOUT_MESSAGE })
      .default(ASSISTANT_TIMEOUT_DEFAULT_MS),
    // Multiplies the default abuse quotas (login, registration, listings, conversations,
    // search, messages, assistant). 1 keeps the production limits; staging DAST raises it.
    QUOTA_MULTIPLIER: z.coerce
      .number({ error: QUOTA_MULTIPLIER_MESSAGE })
      .int({ error: QUOTA_MULTIPLIER_MESSAGE })
      .min(1, { error: QUOTA_MULTIPLIER_MESSAGE })
      .max(QUOTA_MULTIPLIER_MAX, { error: QUOTA_MULTIPLIER_MESSAGE })
      .default(1),
    // Product pictures. All optional: without MEDIA_BUCKET the image routes answer 503 and
    // products expose no images. Credentials come from the default AWS chain (instance role).
    MEDIA_BUCKET: z.string().trim().regex(S3_BUCKET_PATTERN, { error: 'must be a valid S3 bucket name' }).optional(),
    // Public https origin of the CDN (no path), e.g. https://d123.cloudfront.net.
    MEDIA_PUBLIC_BASE_URL: z
      .string()
      .trim()
      .refine((value) => parseOrigin(value) !== null && value.startsWith('https://'), {
        error: 'must be an exact https origin such as https://d123.cloudfront.net (no path, no trailing slash)',
      })
      .optional(),
    MEDIA_MAX_BYTES: z.coerce
      .number({ error: MEDIA_MAX_BYTES_MESSAGE })
      .int({ error: MEDIA_MAX_BYTES_MESSAGE })
      .min(1, { error: MEDIA_MAX_BYTES_MESSAGE })
      .max(MEDIA_MAX_BYTES_CEILING, { error: MEDIA_MAX_BYTES_MESSAGE })
      .default(MEDIA_MAX_BYTES_DEFAULT),
    AWS_REGION: z.string().trim().regex(AWS_REGION_PATTERN, { error: 'must be an AWS region such as eu-north-1' }).optional(),
  })
  .superRefine((config, ctx) => {
    if (config.MEDIA_BUCKET !== undefined && config.MEDIA_PUBLIC_BASE_URL === undefined) {
      ctx.addIssue({ code: 'custom', path: ['MEDIA_PUBLIC_BASE_URL'], message: 'is required when MEDIA_BUCKET is set' });
    }
    if (config.NODE_ENV === 'test' && config.DATABASE_URL_TEST === undefined) {
      ctx.addIssue({ code: 'custom', path: ['DATABASE_URL_TEST'], message: 'is required when NODE_ENV=test' });
    }
    // Trusting every hop lets clients choose req.ip through X-Forwarded-For.
    if (config.NODE_ENV === 'production' && config.TRUST_PROXY === true) {
      ctx.addIssue({
        code: 'custom',
        path: ['TRUST_PROXY'],
        message: 'must not be true when NODE_ENV=production (use false, a hop count or a list of trusted addresses/subnets)',
      });
    }
    if (config.NODE_ENV === 'production' && typeof config.TRUST_PROXY === 'number' && config.TRUST_PROXY > MAX_TRUSTED_HOPS) {
      ctx.addIssue({
        code: 'custom',
        path: ['TRUST_PROXY'],
        message: `must not exceed ${String(MAX_TRUSTED_HOPS)} hops when NODE_ENV=production`,
      });
    }
    if (config.NODE_ENV === 'production' && Array.isArray(config.TRUST_PROXY) && config.TRUST_PROXY.some(isOverBroadSubnet)) {
      ctx.addIssue({
        code: 'custom',
        path: ['TRUST_PROXY'],
        message: `must not contain subnets broader than /${String(MIN_IPV4_PREFIX)} (IPv4) or /${String(MIN_IPV6_PREFIX)} (IPv6) when NODE_ENV=production`,
      });
    }
    if (
      config.NODE_ENV === 'production' &&
      PLACEHOLDER_SECRET_MARKERS.some((marker) => config.JWT_ACCESS_SECRET.toLowerCase().includes(marker))
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_ACCESS_SECRET'],
        message: 'must not be a placeholder value when NODE_ENV=production',
      });
    }
    if (config.DATABASE_URL_TEST !== undefined && config.DATABASE_URL_TEST === config.DATABASE_URL) {
      ctx.addIssue({ code: 'custom', path: ['DATABASE_URL_TEST'], message: 'must point to a database separate from DATABASE_URL' });
    }
  });

export type Config = z.infer<typeof configSchema>;

export class ConfigError extends Error {
  readonly issues: readonly string[];

  constructor(issues: readonly string[]) {
    super(`Invalid configuration:\n${issues.map((issue) => `  - ${issue}`).join('\n')}`);
    this.name = 'ConfigError';
    this.issues = issues;
  }
}

/**
 * Validates environment variables. Error messages name the offending variable
 * and the expected format, never the received value (which may be a secret).
 */
export function parseConfig(env: Record<string, string | undefined>): Config {
  // Treat empty strings as unset so that defaults apply to blank lines in .env.
  const input = Object.fromEntries(
    Object.keys(configSchema.shape).map((key) => {
      const value = env[key];
      return [key, value === '' && key !== 'CORS_ORIGINS' ? undefined : value];
    }),
  );
  const result = configSchema.safeParse(input);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join('.') : 'config';
      return `${path} ${issue.message}`;
    });
    throw new ConfigError(issues);
  }
  return Object.freeze(result.data);
}
