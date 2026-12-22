import { z } from 'zod';

export const CHAT_MAX_LENGTH = 200;
export const chatTextSchema = z
  .string()
  .normalize('NFC')
  // Control and invisible formatting characters can disguise or reorder text.
  .transform((text) => text.replaceAll(/[\p{Cc}\p{Bidi_Control}\s]+/gu, ' ').trim())
  .pipe(
    z
      .string()
      .min(1, 'Write a message first.')
      .max(CHAT_MAX_LENGTH, `Use at most ${CHAT_MAX_LENGTH} characters.`),
  );
export const sendChatSchema = z.strictObject({ roomId: z.uuid(), text: chatTextSchema });

export const chatMessageSchema = z.object({
  id: z.uuid(),
  userId: z.uuid(),
  displayName: z.string(),
  text: z.string(),
  sentAt: z.iso.datetime(),
});
export type ChatMessage = z.infer<typeof chatMessageSchema>;
export const chatHistorySchema = z.object({ messages: z.array(chatMessageSchema) });
export const chatReplySchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true) }),
  z.object({ ok: z.literal(false), message: z.string() }),
]);
export type ChatReply = z.infer<typeof chatReplySchema>;

export const blockInputSchema = z.strictObject({ userId: z.uuid(), blocked: z.boolean() });
export const blockListSchema = z.object({
  blocked: z.array(z.object({ userId: z.uuid(), username: z.string(), displayName: z.string() })),
});

export const reportReasons = [
  'THREATS',
  'HARASSMENT',
  'CHEATING',
  'NAME',
  'SPAM',
  'OTHER',
] as const;
export const reportReasonLabels: Record<(typeof reportReasons)[number], string> = {
  THREATS: 'Threats or hate',
  HARASSMENT: 'Harassment',
  CHEATING: 'Cheating',
  NAME: 'Offensive name',
  SPAM: 'Spam',
  OTHER: 'Something else',
};
export const reportInputSchema = z.strictObject({
  roomId: z.uuid(),
  userId: z.uuid(),
  /** The chat message it is about, if there is one. */
  messageId: z.uuid().optional(),
  reason: z.enum(reportReasons),
  details: z.string().trim().max(500, 'Use at most 500 characters.').default(''),
});
