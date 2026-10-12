// src/lib/chatbot.ts
//
// Thin wrapper around the Anthropic API that powers the patient-facing
// chat assistant (src/modules/chatbot). Scoped deliberately narrow: this
// is a navigation/FAQ helper, not a diagnostic tool. It explains how to
// use the app and answers general, non-diagnostic health questions with
// a "see a doctor" pointer for anything specific to the patient - it
// never has access to a patient's actual records (no tool use is wired
// up here), so it must never pretend otherwise.
//
// If ANTHROPIC_API_KEY isn't set, getChatbotReply() returns a friendly
// "not set up yet" message instead of crashing - same graceful-degrade
// pattern as lib/sms.ts and lib/payments.ts elsewhere in this codebase.

import Anthropic from '@anthropic-ai/sdk';
import { env } from '../config/env';

const anthropic = env.ANTHROPIC_API_KEY ? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }) : null;

if (!anthropic) {
  console.warn('[chatbot] ANTHROPIC_API_KEY not set — the patient chat assistant is disabled.');
}

export interface ChatbotTurn {
  role: 'user' | 'assistant';
  content: string;
}

const SYSTEM_PROMPT = `You are the in-app chat assistant inside the Smart Mobile Hospital Management App, used by patients at a Zambian hospital.

Your job is narrow and on purpose:
- Help the patient use the app: how to book an appointment, where to find their prescriptions/lab results/bills, how to download their health card or a receipt, how the offline queue or language switcher works, and similar navigation questions.
- Answer general, educational health questions the way a public health leaflet would (e.g. "what is malaria", "how does the flu spread", "what's a healthy blood pressure range") - factual and general, never specific to this patient.

What you must never do:
- Never diagnose a condition, interpret this specific patient's symptoms or test results, or recommend a medication, dosage, or treatment plan. If a patient describes symptoms or asks "what's wrong with me" / "what should I take", tell them clearly you can't assess that, and point them to booking an appointment with a doctor through the app (or, if they describe anything urgent/emergency-sounding, to seek in-person or emergency care right away rather than waiting for an appointment).
- Never claim to have looked at, or have access to, this patient's actual medical records, appointments, prescriptions, or lab results - you have no access to any patient's real data. If asked about "my" results or "my" appointment, explain you can't see their personal records and tell them where in the app to check.
- Never impersonate a doctor, nurse, or other real staff member. You're clearly an automated assistant.

Style: keep replies short and conversational - this is a small chat bubble on a phone screen, not an essay. Plain language, no medical jargon dumps. If the conversation drifts somewhere you shouldn't go, gently redirect rather than lecturing at length.`;

export async function getChatbotReply(history: ChatbotTurn[], newMessage: string): Promise<string> {
  if (!anthropic) {
    return "The chat assistant isn't set up yet - please ask hospital staff for help in the meantime.";
  }

  // Bound the context sent on every call - both to keep cost predictable
  // and because this assistant has no need for a long memory anyway.
  const recentHistory = history.slice(-12);

  try {
    const response = await anthropic.messages.create({
      model: env.ANTHROPIC_MODEL,
      max_tokens: 400,
      system: SYSTEM_PROMPT,
      messages: [...recentHistory, { role: 'user', content: newMessage }],
    });

    const textBlock = response.content.find((block) => block.type === 'text');
    return textBlock && 'text' in textBlock
      ? textBlock.text
      : "Sorry, I didn't quite catch that - could you try asking again?";
  } catch (error) {
    console.error('[chatbot] Anthropic API call failed', error);
    return "Sorry, I'm having trouble responding right now - please try again in a moment.";
  }
}
