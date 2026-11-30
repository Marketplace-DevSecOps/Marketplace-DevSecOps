import { z } from 'zod';

/**
 * Zod schemas of the messages module (API-10, API-11). The body rules are the
 * same for REST and Socket.IO: the send service re-applies them to every input.
 */

export const MESSAGE_BODY_MAX_CODE_POINTS = 2000;
/** Serialized JSON envelope of one send, measured like the socket layer and the mobile client. */
export const MESSAGE_ENVELOPE_MAX_BYTES = 8192;
/** Upper bound of Message.seq and Conversation.lastMessageSeq (PostgreSQL integer). */
export const MAX_SEQ = 2_147_483_647;

/**
 * CRLF and CR become LF, then the text is trimmed. Identical to Anas's socket
 * schema and the mobile `sendMessageInput`, and idempotent.
 */
export function normalizeMessageBody(raw: string): string {
  return raw.replace(/\r\n?/g, '\n').trim();
}

/**
 * 1..2000 code points after normalization. U+0000 is refused: PostgreSQL text
 * cannot store it.
 */
export const messageBody = z
  .string()
  .max(MESSAGE_BODY_MAX_CODE_POINTS * 4)
  .transform(normalizeMessageBody)
  .refine((value) => {
    const length = [...value].length;
    return length >= 1 && length <= MESSAGE_BODY_MAX_CODE_POINTS;
  }, { error: 'length out of range' })
  .refine((value) => !value.includes('\u0000'), { error: 'NUL is not allowed' });

/** Client idempotency key: UUID v4 only, lowercased (same as the socket schema). */
export const clientMessageId = z.uuid({ version: 'v4' }).transform((value) => value.toLowerCase());

export const sendMessageBody = z.object({ clientMessageId, body: messageBody });
export type SendMessageInput = z.output<typeof sendMessageBody>;
