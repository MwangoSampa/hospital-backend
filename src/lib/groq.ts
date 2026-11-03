// src/lib/groq.ts
//
// Small wrapper around Groq's chat completions API (OpenAI-compatible),
// shared by the patient chat assistant (lib/chatbot.ts) and the clinical
// decision-support module (modules/ai). Uses Node's built-in fetch, so no
// extra SDK dependency is needed. Get a free key at https://console.groq.com/keys
// and set GROQ_API_KEY in the server environment (never commit it).

import { env } from '../config/env';

const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions';

export interface AiTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AiRequest {
  system: string;
  messages: AiTurn[];
  maxOutputTokens: number;
  temperature?: number;
  timeoutMs?: number;
}

interface ChatCompletionResponse {
  choices?: { message?: { content?: string | null } }[];
}

export class AiProviderError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = 'AiProviderError';
  }
}

export function isAiConfigured(): boolean {
  return Boolean(env.GROQ_API_KEY);
}

export async function generateAiText(request: AiRequest): Promise<string> {
  if (!env.GROQ_API_KEY) {
    throw new AiProviderError('GROQ_API_KEY is not set');
  }

  const body = {
    model: env.GROQ_MODEL,
    messages: [{ role: 'system', content: request.system }, ...request.messages],
    max_tokens: request.maxOutputTokens,
    ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), request.timeoutMs ?? 30_000);

  try {
    const response = await fetch(GROQ_CHAT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.GROQ_API_KEY}` },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new AiProviderError(`Groq API returned ${response.status}: ${detail.slice(0, 500)}`, response.status);
    }

    const data = (await response.json()) as ChatCompletionResponse;
    return (data.choices?.[0]?.message?.content ?? '').trim();
  } finally {
    clearTimeout(timer);
  }
}
