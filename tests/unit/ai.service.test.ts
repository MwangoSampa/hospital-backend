import { afterEach, describe, expect, it, vi } from 'vitest';

const originalGeminiApiKey = process.env.GEMINI_API_KEY;

afterEach(() => {
  if (originalGeminiApiKey === undefined) {
    delete process.env.GEMINI_API_KEY;
  } else {
    process.env.GEMINI_API_KEY = originalGeminiApiKey;
  }
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('Gemini clinical assistance', () => {
  it('uses Gemini with a server-side API key and returns its generated text', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: 'Review this with the treating clinician.' }] } }],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const { getDoctorAssistance } = await import('../../src/modules/ai/ai.service');
    const result = await getDoctorAssistance({
      question: 'What follow-up information would be useful?',
      clinicalContext: { age: 45, symptoms: ['fatigue'] },
    });

    expect(result.response).toBe('Review this with the treating clinician.');
    expect(result.disclaimer).toContain('licensed clinician');
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining(':generateContent'),
      expect.objectContaining({
        headers: expect.objectContaining({ 'x-goog-api-key': 'test-gemini-key' }),
      }),
    );
  });

  it('does not call the provider when no API key is configured', async () => {
    delete process.env.GEMINI_API_KEY;
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const { getDoctorAssistance } = await import('../../src/modules/ai/ai.service');

    await expect(getDoctorAssistance({ question: 'What should be reviewed?' })).rejects.toMatchObject({
      statusCode: 503,
      code: 'AI_NOT_CONFIGURED',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
