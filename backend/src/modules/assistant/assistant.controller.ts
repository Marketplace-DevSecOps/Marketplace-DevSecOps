import type { RequestHandler } from 'express';
import type { AssistantChatDto } from '../../contracts/dto.js';
import { AppError } from '../../middlewares/errors.js';
import { getValidated } from '../../middlewares/validate.js';
import { trackProviderCall } from './assistant.quota.js';
import { chatBody } from './assistant.schemas.js';
import { AssistantTurnError, type AssistantService } from './assistant.service.js';

/** Replies are personal and depend on the session: never cached. */
export const ASSISTANT_CACHE_CONTROL = 'no-store';

export const chatSchemas = { body: chatBody };

export interface AssistantController {
  chat: RequestHandler;
}

export function createAssistantController(service: AssistantService): AssistantController {
  return {
    async chat(req, res) {
      const { body } = getValidated(req, chatSchemas);
      // The turn stops (and frees the provider) when the client goes away.
      const disconnect = new AbortController();
      const onClose = () => {
        if (!res.writableEnded) disconnect.abort();
      };
      res.on('close', onClose);
      try {
        const result = await service.chat(
          { message: body.message, history: body.history ?? [] },
          {
            signal: disconnect.signal,
            track: (call) => {
              trackProviderCall(res, call);
            },
          },
        );
        // Counts and lengths only: never the message, history, reply or product texts.
        req.log.info({ assistant: result.stats }, 'assistant turn');
        const dto: AssistantChatDto = {
          reply: result.reply,
          products: result.products,
          requestId: req.correlationId,
          mode: result.mode,
        };
        res.set('Cache-Control', ASSISTANT_CACHE_CONTROL).json(dto);
      } catch (err) {
        if (err instanceof AssistantTurnError) {
          req.log.warn({ assistant: err.stats }, 'assistant turn failed');
          // One neutral answer for timeout, provider failure, malformed output and tool failure.
          throw new AppError('SERVICE_UNAVAILABLE');
        }
        throw err;
      } finally {
        res.off('close', onClose);
      }
    },
  };
}
