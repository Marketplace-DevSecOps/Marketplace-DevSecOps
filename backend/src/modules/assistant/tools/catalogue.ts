import { z } from 'zod';
import type { ProductDto } from '../../../contracts/dto.js';
import { id, PRICE_PATTERN, price, priceToCents, SEARCH_TEXT_MAX_LENGTH, searchText } from '../../products/products.schemas.js';
import {
  DEFAULT_TOOL_LIMIT,
  MAX_PRODUCTS_PER_TOOL_CALL,
  MAX_TOOL_CALLS_PER_TURN,
  PRODUCT_CONTEXT_DESCRIPTION_MAX,
} from '../assistant.schemas.js';
import type { AssistantProductContext, ToolDescriptor } from '../providers/provider.js';

/**
 * Tool allowlist of the assistant. One tool only: a read of the public
 * catalogue through the products service. There is no tool that writes,
 * reads private data, runs SQL or fetches a URL. Adding a tool needs an entry
 * here, a strict argument schema and a backend review.
 */
export const TOOL_NAMES = ['searchProducts'] as const;
export type ToolName = (typeof TOOL_NAMES)[number];

/** Sent to the provider; static, never built from user input. */
export const TOOL_DESCRIPTORS: readonly ToolDescriptor[] = Object.freeze([
  Object.freeze({
    name: 'searchProducts',
    description:
      'Searches the public marketplace catalogue (active listings in active categories). Returns at most 10 listings.',
    parameters: Object.freeze({
      type: 'object',
      additionalProperties: false,
      properties: {
        q: { type: 'string', minLength: 1, maxLength: SEARCH_TEXT_MAX_LENGTH, description: 'Words searched in titles and descriptions.' },
        categoryId: { type: 'string', format: 'uuid' },
        minPrice: { type: 'string', pattern: PRICE_PATTERN.source, description: 'MAD, two decimals, e.g. "100.00".' },
        maxPrice: { type: 'string', pattern: PRICE_PATTERN.source, description: 'MAD, two decimals; at least minPrice.' },
        limit: { type: 'integer', minimum: 1, maximum: MAX_PRODUCTS_PER_TOOL_CALL, default: DEFAULT_TOOL_LIMIT },
      },
    }),
  }),
]);

/**
 * Arguments of searchProducts, same rules as the REST query (API-05). Unknown
 * fields (sellerId, status, sql, url...) are refused. `limit` defaults to 5 and
 * is clamped to 10 instead of refused.
 */
export const searchProductsArgs = z
  .strictObject({
    q: searchText.optional(),
    categoryId: id.optional(),
    minPrice: price.optional(),
    maxPrice: price.optional(),
    limit: z.number().int().min(1).optional(),
  })
  .refine(
    ({ minPrice, maxPrice }) =>
      minPrice === undefined || maxPrice === undefined || priceToCents(minPrice) <= priceToCents(maxPrice),
    { error: 'minPrice must not exceed maxPrice' },
  )
  .transform((args) => ({ ...args, limit: Math.min(args.limit ?? DEFAULT_TOOL_LIMIT, MAX_PRODUCTS_PER_TOOL_CALL) }));
export type SearchProductsArgs = z.output<typeof searchProductsArgs>;

/** Logged for each refused call: never the arguments, and the name only when it is in the catalogue. */
export interface ToolRefusal {
  tool: ToolName | 'unknown';
  reason: 'unknown_tool' | 'invalid_arguments' | 'over_limit';
}

const toolCall = z.strictObject({ name: z.string().max(64), arguments: z.unknown() });

function isToolName(value: unknown): value is ToolName {
  return typeof value === 'string' && (TOOL_NAMES as readonly string[]).includes(value);
}

/** Reads `name` without trusting the value (it may be any object, even one whose getters throw). */
function proposedName(raw: unknown): unknown {
  try {
    return typeof raw === 'object' && raw !== null ? (raw as { name?: unknown }).name : undefined;
  } catch {
    return undefined;
  }
}

function planOne(raw: unknown): SearchProductsArgs | ToolRefusal {
  const name = proposedName(raw);
  if (!isToolName(name)) return { tool: 'unknown', reason: 'unknown_tool' };
  try {
    const call = toolCall.safeParse(raw);
    if (!call.success) return { tool: name, reason: 'invalid_arguments' };
    const args = searchProductsArgs.safeParse(call.data.arguments);
    return args.success ? args.data : { tool: name, reason: 'invalid_arguments' };
  } catch {
    return { tool: name, reason: 'invalid_arguments' };
  }
}

/**
 * Refuse-and-continue policy: only the first two proposed calls are
 * considered, the rest are refused `over_limit`; an unknown tool or invalid
 * arguments refuse that call only. Refused calls are never executed.
 */
export function planToolCalls(raw: readonly unknown[]): { accepted: SearchProductsArgs[]; refusals: ToolRefusal[] } {
  const accepted: SearchProductsArgs[] = [];
  const refusals: ToolRefusal[] = [];
  raw.forEach((entry, index) => {
    if (index >= MAX_TOOL_CALLS_PER_TURN) {
      const name = proposedName(entry);
      refusals.push({ tool: isToolName(name) ? name : 'unknown', reason: 'over_limit' });
      return;
    }
    const planned = planOne(entry);
    if ('reason' in planned) refusals.push(planned);
    else accepted.push(planned);
  });
  return { accepted, refusals };
}

/** Allowlist copy of the public fields the provider may see; the seller is left out. */
export function toProductContext(dto: ProductDto): AssistantProductContext {
  return {
    id: dto.id,
    title: dto.title,
    description: [...dto.description].slice(0, PRODUCT_CONTEXT_DESCRIPTION_MAX).join(''),
    price: dto.price,
    currency: dto.currency,
    categoryId: dto.categoryId,
  };
}
