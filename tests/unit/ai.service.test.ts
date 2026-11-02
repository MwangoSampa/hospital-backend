import { afterEach, describe, expect, it, vi } from 'vitest';

const fetchMock = vi.fn();

const originalKey = process.env.GEMINI_API_KEY;

afterEach(() => {
  if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = originalKey;
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('AI clinical decision support', () => {
  it('returns the model text with the clinical disclaimer', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: 'Review this with the treating clinician.' }] } }],
      }),
    });

    const { getDoctorAssistance } = await import('../../src/modules/ai/ai.service');
    const result = await getDoctorAssistance({
      question: 'What follow-up information would be useful?',
      clinicalContext: { age: 45, symptoms: ['fatigue'] },
    });

    expect(result.response).toBe('Review this with the treating clinician.');
    expect(result.disclaimer).toContain('licensed clinician');
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('generativelanguage.googleapis.com');
    expect(init.headers['x-goog-api-key']).toBe('test-key');
  });

  it('does not call the provider when no API key is configured', async () => {
    delete process.env.GEMINI_API_KEY;
    vi.stubGlobal('fetch', fetchMock);
    const { getDoctorAssistance } = await import('../../src/modules/ai/ai.service');

    await expect(getDoctorAssistance({ question: 'What should be reviewed?' })).rejects.toMatchObject({
      statusCode: 503,
      code: 'AI_NOT_CONFIGURED',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
