import type { ProductDto } from '../../contracts/dto.js';
import type { ProductsService } from '../products/products.service.js';
import { codePoints, MAX_PRODUCTS_PER_REPLY } from './assistant.schemas.js';
import {
  providerProposalSchema,
  type AssistantMode,
  type AssistantProvider,
  type ChatTurn,
  type ProviderInput,
  type ProviderProposal,
  type ToolResultContext,
} from './providers/provider.js';
import { planToolCalls, TOOL_DESCRIPTORS, toProductContext, type ToolRefusal } from './tools/catalogue.js';

/**
 * Orchestrator of one assistant turn (API-12), without any Express dependency.
 *
 * Flow, never an open loop: (1) the provider proposes; (2) at most two
 * allowlisted tool calls are validated and executed through the products
 * service; (3) the provider answers once with the results. Every provider
 * output is parsed, product references are restricted to what the tools
 * returned in this turn, and the whole turn has one deadline.
 */

export type AssistantOutcome = 'ok' | 'timeout' | 'provider_error' | 'malformed_output' | 'tool_error' | 'aborted';

/** Everything the controller may log about a turn: counts and lengths, never text. */
export interface AssistantTurnStats {
  mode: AssistantMode;
  outcome: AssistantOutcome;
  messageLength: number;
  historyTurns: number;
  contextLength: number;
  providerCalls: number;
  toolCallsProposed: number;
  toolCallsExecuted: number;
  toolCallsRefused: number;
  /** Tool calls proposed at the answer step: counted, never executed. */
  toolCallsIgnored: number;
  refusals: ToolRefusal[];
  productsReturned: number;
  droppedReferences: number;
  durationMs: number;
}

export interface AssistantTurnResult {
  reply: string;
  products: ProductDto[];
  mode: AssistantMode;
  stats: AssistantTurnStats;
}

/**
 * A failed turn. It carries the outcome and counts only, never the provider's
 * error or output, so nothing from the provider can reach a log or a response.
 */
export class AssistantTurnError extends Error {
  readonly outcome: Exclude<AssistantOutcome, 'ok'>;
  readonly stats: AssistantTurnStats;

  constructor(outcome: Exclude<AssistantOutcome, 'ok'>, stats: AssistantTurnStats) {
    super(`assistant turn failed (${outcome})`);
    this.name = 'AssistantTurnError';
    this.outcome = outcome;
    this.stats = stats;
  }
}

export interface AssistantChatInput {
  message: string;
  history: readonly ChatTurn[];
}

export interface AssistantService {
  /**
   * `track` receives every raw provider call, so the caller can hold resources
   * (the in-flight slot) until it settles even after the deadline. Tool calls
   * are not tracked: they are bounded by the 3 s statement timeout.
   */
  chat(
    input: AssistantChatInput,
    ctx: { signal: AbortSignal; track?: (call: Promise<unknown>) => void },
  ): Promise<AssistantTurnResult>;
}

export interface AssistantServiceDependencies {
  provider: AssistantProvider;
  products: Pick<ProductsService, 'search'>;
  /** Deadline of the whole turn (both provider calls and the tools). */
  timeoutMs: number;
}

export const REMOVED_REFERENCE = '[référence retirée]';
const UUID_IN_TEXT = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/giu;

/**
 * Links are never part of a reply (LLM05): a model (or an injected product
 * description it echoes) could otherwise send users to a phishing page. Bare
 * domains such as `example.com` are not rewritten (they would hit decimals and
 * names), so clients must still never auto-link the text. Browsers (WHATWG URL
 * parsing) treat `\` like `/` and accept any number of them, so a scheme
 * followed by one or more `/` or `\` (`http:/host`, `http:\\host`) is a link,
 * and so is a run of two or more `/` or `\` directly followed by a letter or
 * digit (`//host`, `///host`, `/\host`, `\\host`) when not preceded by a word
 * character, `:`, `/` or `\`.
 */
export const REMOVED_LINK = '[lien retiré]';
const URL_IN_TEXT = /\b(?:[a-z][a-z0-9+.-]{1,30}:[/\\]+|www\.)[^\s<>"'`]+/giu;
const SCRIPT_URI_IN_TEXT = /\b(?:javascript|data|vbscript|file):[^\s<>"'`]+/giu;
const PROTOCOL_RELATIVE_IN_TEXT = /(?<![\p{L}\p{N}_:/\\])[/\\]{2,}[\p{L}\p{N}][^\s<>"'`]*/gu;

/** Internal failure marker; also used as the abort reason of the turn signal. */
class TurnFailure {
  constructor(readonly outcome: Exclude<AssistantOutcome, 'ok'>) {}
}

/**
 * Settles with `promise` or rejects as soon as `signal` aborts, so a provider
 * or tool that ignores the signal cannot hold the request past the deadline.
 * A late rejection of `promise` is consumed (no unhandled rejection).
 */
function raceAbort<T>(start: () => Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(signal.reason as unknown);
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(signal.reason as unknown);
    };
    signal.addEventListener('abort', onAbort, { once: true });
    Promise.resolve()
      .then(start)
      .then(
        (value) => {
          signal.removeEventListener('abort', onAbort);
          resolve(value);
        },
        (err: unknown) => {
          signal.removeEventListener('abort', onAbort);
          reject(err);
        },
      );
  });
}

function failureOf(err: unknown, signal: AbortSignal, fallback: TurnFailure['outcome']): TurnFailure {
  if (err instanceof TurnFailure) return err;
  if (signal.aborted && signal.reason instanceof TurnFailure) return signal.reason;
  return new TurnFailure(fallback);
}

/**
 * Keeps the cited products the tools returned this turn (tool order), or all
 * of them when the provider cites none, replaces any other UUID in the text,
 * then replaces every link with REMOVED_LINK.
 */
function filterReferences(
  proposal: ProviderProposal,
  allowed: readonly ProductDto[],
): { reply: string; products: ProductDto[]; dropped: number } {
  const allowedIds = new Set(allowed.map((product) => product.id));
  let dropped = 0;
  let products: ProductDto[] = [...allowed];
  if (proposal.productIds !== undefined) {
    const cited = new Set(proposal.productIds.map((value) => value.toLowerCase()));
    products = allowed.filter((product) => cited.has(product.id));
    dropped += [...cited].filter((value) => !allowedIds.has(value)).length;
  }
  const reply = proposal.text
    .replace(UUID_IN_TEXT, (match) => {
      if (allowedIds.has(match.toLowerCase())) return match;
      dropped += 1;
      return REMOVED_REFERENCE;
    })
    .replace(URL_IN_TEXT, REMOVED_LINK)
    .replace(SCRIPT_URI_IN_TEXT, REMOVED_LINK)
    .replace(PROTOCOL_RELATIVE_IN_TEXT, REMOVED_LINK);
  return { reply, products: products.slice(0, MAX_PRODUCTS_PER_REPLY), dropped };
}

export function createAssistantService({ provider, products, timeoutMs }: AssistantServiceDependencies): AssistantService {
  return {
    async chat({ message, history }, ctx) {
      const started = performance.now();
      const stats: AssistantTurnStats = {
        mode: provider.mode,
        outcome: 'ok',
        messageLength: codePoints(message),
        historyTurns: history.length,
        contextLength: codePoints(message) + history.reduce((sum, turn) => sum + codePoints(turn.content), 0),
        providerCalls: 0,
        toolCallsProposed: 0,
        toolCallsExecuted: 0,
        toolCallsRefused: 0,
        toolCallsIgnored: 0,
        refusals: [],
        productsReturned: 0,
        droppedReferences: 0,
        durationMs: 0,
      };

      const deadline = new AbortController();
      const signal = deadline.signal;
      const timer = setTimeout(() => {
        deadline.abort(new TurnFailure('timeout'));
      }, timeoutMs);
      const onClientAbort = () => {
        deadline.abort(new TurnFailure('aborted'));
      };
      if (ctx.signal.aborted) onClientAbort();
      else ctx.signal.addEventListener('abort', onClientAbort, { once: true });

      // Plain copies: the provider never receives objects the caller still holds.
      const conversation = history.map((turn) => ({ role: turn.role, content: turn.content }));

      async function callProvider(input: ProviderInput): Promise<ProviderProposal> {
        stats.providerCalls += 1;
        let raw: unknown;
        try {
          raw = await raceAbort(() => {
            const call = provider.complete(input, { signal, timeoutMs });
            ctx.track?.(call);
            return call;
          }, signal);
        } catch (err) {
          throw failureOf(err, signal, 'provider_error');
        }
        try {
          const parsed = providerProposalSchema.safeParse(raw);
          if (parsed.success) return parsed.data;
        } catch {
          // A hostile value (e.g. a throwing getter) is malformed output too.
        }
        throw new TurnFailure('malformed_output');
      }

      try {
        const proposal = await callProvider({ step: 'propose', message, history: conversation, tools: TOOL_DESCRIPTORS });
        const proposed = proposal.toolCalls ?? [];
        stats.toolCallsProposed = proposed.length;

        let final = proposal;
        let found: ProductDto[] = [];
        if (proposed.length > 0) {
          const { accepted, refusals } = planToolCalls(proposed);
          stats.refusals = refusals;
          stats.toolCallsRefused = refusals.length;

          const toolResults: ToolResultContext[] = [];
          const byId = new Map<string, ProductDto>();
          for (const args of accepted) {
            let items: ProductDto[];
            try {
              ({ items } = await raceAbort(
                () => products.search({ ...args, sort: 'newest', cursor: undefined }),
                signal,
              ));
            } catch (err) {
              throw failureOf(err, signal, 'tool_error');
            }
            stats.toolCallsExecuted += 1;
            toolResults.push({ tool: 'searchProducts', products: items.map(toProductContext) });
            for (const item of items) if (!byId.has(item.id)) byId.set(item.id, item);
          }
          found = [...byId.values()].slice(0, MAX_PRODUCTS_PER_REPLY);

          final = await callProvider({
            step: 'answer',
            message,
            history: conversation,
            tools: TOOL_DESCRIPTORS,
            toolResults,
          });
          stats.toolCallsIgnored = final.toolCalls?.length ?? 0;
        }

        const { reply, products: cited, dropped } = filterReferences(
          proposed.length > 0 ? final : { ...final, productIds: final.productIds ?? [] },
          found,
        );
        // Abort after the last await (deadline or client gone) still fails the turn.
        if (signal.aborted) throw failureOf(undefined, signal, 'aborted');
        stats.productsReturned = cited.length;
        stats.droppedReferences = dropped;
        return { reply, products: cited, mode: provider.mode, stats };
      } catch (err) {
        // Anything else comes from processing provider output.
        stats.outcome = failureOf(err, signal, 'malformed_output').outcome;
        throw new AssistantTurnError(stats.outcome, stats);
      } finally {
        clearTimeout(timer);
        ctx.signal.removeEventListener('abort', onClientAbort);
        stats.durationMs = Math.round(performance.now() - started);
      }
    },
  };
}
