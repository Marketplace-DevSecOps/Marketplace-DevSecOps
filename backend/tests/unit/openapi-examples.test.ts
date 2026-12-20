// Phase 8: the OpenAPI document is complete (every operation documents its
// bodies, the statuses the middleware chain can return, and examples) and every
// example conforms to its schema and uses fictitious data only.
import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsModule from 'ajv-formats';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { ERROR_CATALOGUE, type ErrorCode } from '../../src/contracts/errors.js';

const SPEC_URL = new URL('../../src/contracts/openapi.yaml', import.meta.url);
const SPEC_ID = 'urn:marketplace:openapi';
const METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;

/** Statuses produced by the global middleware (CORS, JSON-only, body parser, error handler) on any route. */
const GLOBAL_STATUSES = ['400', '403', '413', '415', '500'];
/** Operations behind a quota (docs/backend/api-conventions.md, Quotas); no other operation answers 429. */
const QUOTA_OPERATIONS = new Set([
  'register',
  'loginWeb',
  'loginMobile',
  'searchProducts',
  'createProduct',
  'updateProduct',
  'createProductImageUploadUrl',
  'confirmProductImage',
  'removeProductImage',
  'openConversation',
  'sendMessage',
  'assistantChat',
]);
/** The only operation that never touches the database or the assistant provider. */
const NO_DEPENDENCY_OPERATIONS = new Set(['getHealth']);

type Json = Record<string, unknown>;

interface Operation {
  operationId: string;
  security: Json[];
  requestBody?: Json;
  responses: Record<string, Json>;
}

interface ExampleCheck {
  where: string;
  schemaPointer: string;
  value: unknown;
}

const spec = parse(readFileSync(SPEC_URL, 'utf8')) as Json;

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function escapePointer(segment: string): string {
  return segment.replace(/~/g, '~0').replace(/\//g, '~1');
}

/** Resolves a local `#/...` reference inside the document. */
function resolveRef(ref: string): unknown {
  expect(ref.startsWith('#/'), ref).toBe(true);
  let node: unknown = spec;
  for (const raw of ref.slice(2).split('/')) {
    const segment = raw.replace(/~1/g, '/').replace(/~0/g, '~');
    expect(isObject(node), ref).toBe(true);
    node = (node as Json)[segment];
  }
  expect(node, ref).toBeDefined();
  return node;
}

function deref(node: unknown): unknown {
  return isObject(node) && typeof node.$ref === 'string' ? resolveRef(node.$ref) : node;
}

/** Values of an `example` field and of every entry of an `examples` map (Example Objects or `$ref`s to them). */
function exampleValues(node: Json): { name: string; value: unknown }[] {
  const values: { name: string; value: unknown }[] = [];
  if ('example' in node) values.push({ name: 'example', value: node.example });
  if (isObject(node.examples)) {
    for (const [name, entry] of Object.entries(node.examples)) {
      const example = deref(entry);
      expect(isObject(example) && 'value' in example, `example ${name} has a value`).toBe(true);
      values.push({ name, value: (example as Json).value });
    }
  }
  return values;
}

/** Walks the document: every media type (request, response) and parameter with examples, plus schema-level `examples`. */
function collectExamples(): ExampleCheck[] {
  const checks: ExampleCheck[] = [];
  const walk = (node: unknown, pointer: string): void => {
    if (Array.isArray(node)) {
      node.forEach((item, index) => {
        walk(item, `${pointer}/${String(index)}`);
      });
      return;
    }
    if (!isObject(node)) return;
    if (isObject(node.content)) {
      for (const [mediaType, media] of Object.entries(node.content)) {
        if (!isObject(media) || media.schema === undefined) continue;
        const mediaPointer = `${pointer}/content/${escapePointer(mediaType)}`;
        for (const { name, value } of exampleValues(media)) {
          checks.push({ where: `${mediaPointer} (${name})`, schemaPointer: `${mediaPointer}/schema`, value });
        }
      }
    }
    if (typeof node.in === 'string' && node.schema !== undefined) {
      for (const { name, value } of exampleValues(node)) {
        checks.push({ where: `${pointer} (${name})`, schemaPointer: `${pointer}/schema`, value });
      }
    }
    for (const [key, child] of Object.entries(node)) {
      // Example values are data, not part of the contract structure.
      if (key === 'example' || (key === 'examples' && !Array.isArray(child))) continue;
      walk(child, `${pointer}/${escapePointer(key)}`);
    }
  };
  walk(spec, '');
  // Schema-level `examples` (JSON Schema keyword: an array of instances).
  const schemas = (spec.components as Json).schemas as Json;
  for (const [name, schema] of Object.entries(schemas)) {
    if (isObject(schema) && Array.isArray(schema.examples)) {
      schema.examples.forEach((value: unknown, index: number) => {
        checks.push({ where: `schema ${name} examples[${String(index)}]`, schemaPointer: `/components/schemas/${name}`, value });
      });
    }
  }
  return checks;
}

function operations(): { route: string; path: string; op: Operation }[] {
  return Object.entries(spec.paths as Record<string, Json>).flatMap(([path, item]) =>
    METHODS.flatMap((method) =>
      isObject(item[method]) ? [{ route: `${method.toUpperCase()} ${path}`, path, op: item[method] as unknown as Operation }] : [],
    ),
  );
}

function stringsIn(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(stringsIn);
  if (isObject(value)) return Object.values(value).flatMap(stringsIn);
  return [];
}

function buildAjv(): Ajv2020 {
  // strict: false because the whole OpenAPI document is registered as one schema
  // resource (its root keywords such as `paths` are not JSON Schema keywords).
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormatsModule.default(ajv);
  ajv.addSchema(structuredClone(spec), SPEC_ID);
  return ajv;
}

const examples = collectExamples();

describe('OpenAPI examples (src/contracts/openapi.yaml)', () => {
  it('has examples to check', () => {
    expect(examples.length).toBeGreaterThan(40);
  });

  it('every example conforms to its schema', () => {
    const ajv = buildAjv();
    const failures: string[] = [];
    for (const { where, schemaPointer, value } of examples) {
      const validate = ajv.compile({ $ref: `${SPEC_ID}#${schemaPointer}` });
      if (!validate(value)) failures.push(`${where}: ${ajv.errorsText(validate.errors)}`);
    }
    expect(failures).toEqual([]);
  });

  it('rejects an example that breaks its schema (the check is not vacuous)', () => {
    const ajv = buildAjv();
    const validate = ajv.compile({ $ref: `${SPEC_ID}#/components/schemas/CurrentUser` });
    const user = (resolveRef('#/components/examples/CurrentUser') as Json).value as Json;
    expect(validate(user)).toBe(true);
    expect(validate({ ...user, passwordHash: 'x' })).toBe(false);
    expect(validate({ ...user, email: 'not-an-email' })).toBe(false);
    expect(validate({ ...user, id: 'not-a-uuid' })).toBe(false);
  });

  it('uses fictitious data only', () => {
    const values = examples.flatMap(({ value }) => stringsIn(value));
    const emails = values.filter((text) => /@/.test(text));
    expect(emails.length).toBeGreaterThan(0);
    for (const email of emails) expect(email, email).toMatch(/^[a-z.]+@example\.test$/);
    for (const text of values) {
      // No real-looking JWT (three long base64url segments) or bearer value.
      expect(text, text).not.toMatch(/^[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}$/);
      expect(text, text).not.toMatch(/^Bearer /i);
    }
    const tokens = examples
      .flatMap(({ value }) => (isObject(value) ? [value.accessToken, value.refreshToken] : []))
      .filter((token): token is string => typeof token === 'string');
    expect(tokens.length).toBeGreaterThan(0);
    for (const token of tokens) expect(token, token).toMatch(/^(header\.payload\.signature|example[A-Za-z]*0+)$/);
  });

  it('error examples use the catalogue code, status and message', () => {
    const failures: string[] = [];
    const check = (status: string, response: unknown, where: string) => {
      const content = (deref(response) as Json).content;
      if (!isObject(content)) return;
      for (const media of Object.values(content)) {
        for (const { name, value } of exampleValues(media as Json)) {
          const error = (value as Json).error as Json;
          const entry = ERROR_CATALOGUE[error.code as ErrorCode];
          if (String(entry.status) !== status || entry.message !== error.message) {
            failures.push(`${where} ${status} ${name}: ${String(error.code)}`);
          }
        }
      }
    };
    for (const { route, op } of operations()) {
      for (const [status, response] of Object.entries(op.responses)) if (Number(status) >= 400) check(status, response, route);
    }
    expect(failures).toEqual([]);
  });
});

describe('OpenAPI completeness', () => {
  it('documents a schema and an example for every request body and every response body', () => {
    const missing: string[] = [];
    for (const { route, op } of operations()) {
      const bodies: [string, unknown][] = [
        ...(op.requestBody ? ([['request', op.requestBody]] as [string, unknown][]) : []),
        ...Object.entries(op.responses),
      ];
      for (const [label, raw] of bodies) {
        const content = (deref(raw) as Json).content;
        if (!isObject(content)) continue;
        for (const [mediaType, media] of Object.entries(content)) {
          const m = media as Json;
          if (m.schema === undefined) missing.push(`${route} ${label} ${mediaType}: schema`);
          if (exampleValues(m).length === 0) missing.push(`${route} ${label} ${mediaType}: example`);
        }
      }
      if (op.requestBody && !isObject((deref(op.requestBody) as Json).content)) missing.push(`${route}: request content`);
    }
    expect(missing).toEqual([]);
  });

  it('lists the statuses each operation can return', () => {
    const problems: string[] = [];
    for (const { route, path, op } of operations()) {
      const statuses = Object.keys(op.responses);
      const expected = [...GLOBAL_STATUSES];
      if (op.security.some((requirement) => 'bearerAuth' in requirement)) expected.push('401');
      if (path.includes('{id}')) expected.push('404');
      if (!NO_DEPENDENCY_OPERATIONS.has(op.operationId)) expected.push('503');
      for (const status of expected) if (!statuses.includes(status)) problems.push(`${route}: missing ${status}`);
      if (QUOTA_OPERATIONS.has(op.operationId) !== statuses.includes('429')) problems.push(`${route}: 429 mismatch`);
      if (!statuses.some((status) => /^2\d\d$/.test(status))) problems.push(`${route}: no success status`);
    }
    expect(problems).toEqual([]);
  });

  it('declares a security requirement on every operation, matching a defined scheme', () => {
    const schemes = Object.keys(((spec.components as Json).securitySchemes as Json) ?? {});
    for (const { route, op } of operations()) {
      expect(Array.isArray(op.security), route).toBe(true);
      for (const requirement of op.security) {
        for (const name of Object.keys(requirement)) expect(schemes, `${route} ${name}`).toContain(name);
      }
    }
  });
});
