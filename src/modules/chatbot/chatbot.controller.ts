// src/modules/chatbot/chatbot.controller.ts
//
// No chatbot.service.ts here on purpose - there's no database logic
// involved (conversations aren't persisted server-side, see the schema
// file's comment), so the controller talks straight to lib/chatbot.ts.

import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { getChatbotReply } from '../../lib/chatbot';

export const sendMessage = asyncHandler(async (req: Request, res: Response) => {
  const { message, history } = req.body as { message: string; history: { role: 'user' | 'assistant'; content: string }[] };
  const reply = await getChatbotReply(history, message);
  res.status(200).json({ data: { reply } });
});
