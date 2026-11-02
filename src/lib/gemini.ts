// src/lib/gemini.ts
//
// Small wrapper around Google's Gemini API (generateContent REST endpoint),
// shared by the patient chat assistant (lib/chatbot.ts) and the clinical
// decision-support module (modules/ai). Uses Node's built-in fetch, so no
// extra SDK dependency is needed. Get a key from https://aistudio.google.com/apikey
// and set GEMINI_API_KEY in the server environment (never commit it).

import { env } from '../config/env';

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

export interface GeminiTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface GeminiRequest {
  system: string;
  messages: GeminiTurn[];
  maxOutputTokens: number;
  temperature?: number;
  timeoutMs?: number;
}

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
}

export class GeminiError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = 'GeminiError';
  }
}

export function isGeminiConfigured(): boolean {
  return Boolean(env.GEMINI_API_KEY);
}

export async function generateGeminiText(request: GeminiRequest): Promise<string> {
  if (!env.GEMINI_API_KEY) {
    throw new GeminiError('GEMINI_API_KEY is not set');
  }

  const body = {
    systemInstruction: { parts: [{ text: request.system }] },
    // Gemini calls the assistant role "model".
    contents: request.messages.map((turn) => ({
      role: turn.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: turn.content }],
    })),
    generationConfig: {
      maxOutputTokens: request.maxOutputTokens,
      ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
    },
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), request.timeoutMs ?? 30_000);

  try {
    const response = await fetch(`${GEMINI_BASE_URL}/${encodeURIComponent(env.GEMINI_MODEL)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new GeminiError(`Gemini API returned ${response.status}: ${detail.slice(0, 500)}`, response.status);
    }

    const data = (await response.json()) as GeminiResponse;
    return (data.candidates?.[0]?.content?.parts ?? [])
      .filter((part) => !part.thought)
      .map((part) => part.text ?? '')
      .join('')
      .trim();
  } finally {
    clearTimeout(timer);
  }
}
