import { z } from 'zod';

const chatTurnSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1).max(2000),
});

export const sendChatMessageSchema = z.object({
  message: z.string().min(1, 'message is required').max(1000, 'message is too long'),
  // The conversation so far, oldest first - the mobile app keeps this in
  // memory per screen visit (not persisted server-side; see
  // chatbot.controller.ts for why there's no chat history table yet).
  history: z.array(chatTurnSchema).max(30).optional().default([]),
});
