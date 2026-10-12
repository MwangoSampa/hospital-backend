import { afterEach, describe, expect, it, vi } from 'vitest';

const createMock = vi.fn();
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = { create: createMock };
  },
}));

const originalKey = process.env.ANTHROPIC_API_KEY;

afterEach(() => {
  if (originalKey === undefined) delete process.env.ANTHROPIC_API_KEY;
  else process.env.ANTHROPIC_API_KEY = originalKey;
  createMock.mockReset();
  vi.resetModules();
});

describe('AI clinical decision support', () => {
  it('returns the model text with the clinical disclaimer', async () => {
    process.env.ANTHROPIC_API_KEY = 'test-key';
    createMock.mockResolvedValue({ content: [{ type: 'text', text: 'Review this with the treating clinician.' }] });

    const { getDoctorAssistance } = await import('../../src/modules/ai/ai.service');
    const result = await getDoctorAssistance({
      question: 'What follow-up information would be useful?',
      clinicalContext: { age: 45, symptoms: ['fatigue'] },
    });

    expect(result.response).toBe('Review this with the treating clinician.');
    expect(result.disclaimer).toContain('licensed clinician');
    expect(createMock).toHaveBeenCalledOnce();
  });

  it('does not call the provider when no API key is configured', async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const { getDoctorAssistance } = await import('../../src/modules/ai/ai.service');

    await expect(getDoctorAssistance({ question: 'What should be reviewed?' })).rejects.toMatchObject({
      statusCode: 503,
      code: 'AI_NOT_CONFIGURED',
    });
    expect(createMock).not.toHaveBeenCalled();
  });
});
