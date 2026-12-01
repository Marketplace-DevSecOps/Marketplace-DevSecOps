import { z } from 'zod';

/**
 * Limits and Zod schemas of the assistant module (API-12). The limits follow
 * the contract of Abdelilah's assistant module (Partie A): 2000-code-point
 * messages, 10 history turns, a bounded total context, two tool calls per turn
 * and ten products per tool call.
 */

export const MESSAGE_MAX_LENGTH = 2000;
export const HISTORY_MAX_TURNS = 10;
/** Message plus every history content, in code points. */
export const CONTEXT_MAX_LENGTH = 8000;
/** Text of a provider proposal (and so of the reply). */
export const REPLY_MAX_LENGTH = 4000;
export const MAX_TOOL_CALLS_PER_TURN = 2;
/** Tool calls a provider may list in one proposal; above this the output is malformed. */
export const MAX_PROPOSED_TOOL_CALLS = 10;
export const MAX_PRODUCTS_PER_TOOL_CALL = 10;
export const MAX_PRODUCTS_PER_REPLY = 10;
export const DEFAULT_TOOL_LIMIT = 5;
/** Product descriptions are cut to this length before they reach the provider. */
export const PRODUCT_CONTEXT_DESCRIPTION_MAX = 500;

/** Length in Unicode code points (the unit of every text limit). */
export function codePoints(value: string): number {
  return [...value].length;
}

/** `String.prototype.isWellFormed` (Node 20+), absent from the ES2023 lib typings. */
function isWellFormedUtf16(value: string): boolean {
  return (value as string & { isWellFormed(): boolean }).isWellFormed();
}

/**
 * Trimmed text of 1..max code points. Tab, LF and CR are the only control
 * characters allowed (U+0000 included in the refusal), and a lone UTF-16
 * surrogate is refused. Used for user input and for provider output alike.
 */
export function assistantText(max: number) {
  return z
    .string()
    .max(max * 4)
    .trim()
    .min(1)
    .refine((value) => codePoints(value) <= max, { error: 'too long' })
    .refine((value) => !/[^\P{Cc}\t\n\r]/u.test(value), { error: 'control characters are not allowed' })
    .refine(isWellFormedUtf16, { error: 'lone surrogate is not allowed' });
}

/** One previous turn. `system` (or any other role) and extra keys are refused. */
export const chatTurn = z.strictObject({
  role: z.enum(['user', 'assistant']),
  content: assistantText(MESSAGE_MAX_LENGTH),
});

/**
 * API-12 body. Only `message` and `history`: a client cannot choose the
 * system prompt, the model, the tools or a provider URL (validate() makes the
 * object strict, so `systemPrompt`, `role`, `model`, `tools`, `providerUrl`,
 * `conversationId`... are 400 VALIDATION_ERROR).
 */
export const chatBody = z
  .object({
    message: assistantText(MESSAGE_MAX_LENGTH),
    history: z.array(chatTurn).max(HISTORY_MAX_TURNS).optional(),
  })
  .refine(
    ({ message, history = [] }) =>
      codePoints(message) + history.reduce((sum, turn) => sum + codePoints(turn.content), 0) <= CONTEXT_MAX_LENGTH,
    { error: 'context too long', path: ['history'] },
  );
export type ChatBody = z.output<typeof chatBody>;