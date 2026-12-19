import { describe, expect, it } from 'vitest';
import { ConfigError, parseConfig } from '../../../src/infrastructure/config.js';
import { createMockAssistantProvider } from '../../../src/modules/assistant/providers/mock-provider.js';
import { providerProposalSchema, type AssistantProvider } from '../../../src/modules/assistant/providers/provider.js';
import { resolveAssistantProvider } from '../../../src/modules/assistant/providers/registry.js';
import { TEST_ENV } from '../../helpers/testApp.js';

const remote: AssistantProvider = { mode: 'provider', complete: () => Promise.resolve({ text: 'ok' }) };

describe('resolveAssistantProvider', () => {
  it('returns the mock provider by default', () => {
    expect(resolveAssistantProvider(parseConfig(TEST_ENV)).mode).toBe('mock');
  });

  it('refuses provider mode when no remote adapter is registered', () => {
    const config = parseConfig({ ...TEST_ENV, ASSISTANT_MODE: 'provider' });
    expect(() => resolveAssistantProvider(config, undefined, null)).toThrow(ConfigError);
    expect(() => resolveAssistantProvider(config, undefined, null)).toThrow(/requires a registered remote provider adapter/);
  });

  it('uses a registered remote adapter in provider mode', () => {
    const config = parseConfig({ ...TEST_ENV, ASSISTANT_MODE: 'provider' });
    expect(resolveAssistantProvider(config, undefined, () => remote)).toBe(remote);
  });

  it('passes the remote factory only a frozen copy of the assistant settings', () => {
    const config = parseConfig({ ...TEST_ENV, ASSISTANT_MODE: 'provider' });
    let received: unknown;
    resolveAssistantProvider(config, undefined, (arg) => {
      received = arg;
      return remote;
    });
    expect(Object.keys(received as object).sort()).toEqual(['ASSISTANT_MODE', 'ASSISTANT_TIMEOUT_MS', 'GEMINI_MODEL', 'NODE_ENV']);
    expect(received).toEqual({
      NODE_ENV: config.NODE_ENV,
      ASSISTANT_MODE: 'provider',
      ASSISTANT_TIMEOUT_MS: config.ASSISTANT_TIMEOUT_MS,
      GEMINI_MODEL: config.GEMINI_MODEL,
    });
    const serialized = JSON.stringify(received);
    expect(serialized).not.toContain(config.JWT_ACCESS_SECRET);
    expect(serialized).not.toContain(config.DATABASE_URL);
    expect(Object.isFrozen(received)).toBe(true);
  });

  it('refuses a remote adapter that claims to be the mock', () => {
    const config = parseConfig({ ...TEST_ENV, ASSISTANT_MODE: 'provider' });
    expect(() => resolveAssistantProvider(config, undefined, () => createMockAssistantProvider())).toThrow(ConfigError);
  });

  it('accepts an injected provider whose mode matches, refuses one that does not', () => {
    const mock = createMockAssistantProvider();
    expect(resolveAssistantProvider(parseConfig(TEST_ENV), mock)).toBe(mock);
    expect(() => resolveAssistantProvider(parseConfig(TEST_ENV), remote)).toThrow(ConfigError);
  });
});

describe('providerProposalSchema', () => {
  it('accepts text with tool calls and product ids', () => {
    expect(providerProposalSchema.safeParse({ text: ' ok\n', toolCalls: [{}], productIds: ['x'] })).toMatchObject({
      success: true,
      data: { text: 'ok' },
    });
  });

  it.each<[string, unknown]>([
    ['extra key', { text: 'ok', role: 'system' }],
    ['non-string text', { text: 42 }],
    ['missing text', { toolCalls: [] }],
    ['empty text', { text: '   ' }],
    ['4001 code points', { text: '😀'.repeat(4001) }],
    ['NUL', { text: 'a\u0000b' }],
    ['other control character', { text: 'a\u001bb' }],
    ['lone surrogate', { text: 'a\ud800b' }],
    ['11 tool calls', { text: 'ok', toolCalls: Array.from({ length: 11 }, () => ({})) }],
    ['11 product ids', { text: 'ok', productIds: Array.from({ length: 11 }, () => 'x') }],
    ['non-array tool calls', { text: 'ok', toolCalls: 'searchProducts' }],
    ['not an object', 'ok'],
  ])('rejects %s', (_label, value) => {
    expect(providerProposalSchema.safeParse(value).success).toBe(false);
  });

  it('accepts 4000 code points', () => {
    expect(providerProposalSchema.safeParse({ text: '😀'.repeat(4000) }).success).toBe(true);
  });
});
