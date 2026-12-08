import { z } from 'zod';
import type { AssistantMode } from '../../../infrastructure/config.js';
import { assistantText, MAX_PRODUCTS_PER_REPLY, MAX_PROPOSED_TOOL_CALLS, REPLY_MAX_LENGTH } from '../assistant.schemas.js';

export type { AssistantMode } from '../../../infrastructure/config.js';

/**
 * Extension point for the assistant model (Abdelilah's module). The base
 * (Mohamed) owns authentication, quotas, input bounds, the deadline, tool
 * execution and output checks; an adapter only turns a ProviderInput into a
 * proposal. Nothing an adapter returns is trusted.
 */

/** One previous turn sent by the client. Never a system turn. */
export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

/** Static description of an allowlisted tool, as shown to the provider. */
export interface ToolDescriptor {
  name: string;
  description: string;
  /** JSON-schema-like description of the arguments. */
  parameters: Readonly<Record<string, unknown>>;
}

/**
 * What the provider may see of a product: public fields only, description
 * shortened. Never the seller, user ids, emails, tokens or messages.
 */
export interface AssistantProductContext {
  id: string;
  title: string;
  description: string;
  price: string;
  currency: string;
  categoryId: string;
}

/** Results of the tool calls the server executed this turn. */
export interface ToolResultContext {
  tool: 'searchProducts';
  products: AssistantProductContext[];
}

/**
 * `propose`: first call, the provider may propose tool calls.
 * `answer`: second (last) call, with the results of the executed tools; tool
 * calls proposed at this step are never executed.
 */
export interface ProviderInput {
  step: 'propose' | 'answer';
  message: string;
  history: readonly ChatTurn[];
  tools: readonly ToolDescriptor[];
  toolResults?: readonly ToolResultContext[];
}

export interface ProviderCallOptions {
  /** Aborted when the turn deadline passes or the client goes away. */
  signal: AbortSignal;
  /** Deadline of the whole turn, for adapters that set their own HTTP timeout. */
  timeoutMs: number;
}

export interface AssistantProvider {
  readonly mode: AssistantMode;
  /**
   * Returns the raw proposal. The type is `unknown` on purpose: the
   * orchestrator always parses it with `providerProposalSchema`, so an adapter
   * cannot hand back a pre-typed value that skips validation. The call is raced
   * against the deadline, so an adapter that ignores `signal` cannot hang a turn.
   */
  complete(input: ProviderInput, options: ProviderCallOptions): Promise<unknown>;
}

/**
 * Shape a provider output must have. Extra keys, wrong types, empty or
 * over-long text, control characters or more than 10 tool calls make the
 * output malformed (503 for the client). Tool calls are validated one by one
 * by the tool catalogue; product ids are filtered against the tool results.
 */
export const providerProposalSchema = z.strictObject({
  text: assistantText(REPLY_MAX_LENGTH),
  toolCalls: z.array(z.unknown()).max(MAX_PROPOSED_TOOL_CALLS).optional(),
  productIds: z.array(z.string().max(64)).max(MAX_PRODUCTS_PER_REPLY).optional(),
});
export type ProviderProposal = z.output<typeof providerProposalSchema>;
