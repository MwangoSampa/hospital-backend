import { describe, expect, it } from 'vitest';
import { assessTriagePriority } from '../../src/modules/triage/triagePriority';

const normal = { temperatureC: 36.8, systolicBloodPressure: 120, diastolicBloodPressure: 80, heartRateBpm: 75 };

describe('triage priority', () => {
  it('normal vitals and no complaint is LOW', () => {
    expect(assessTriagePriority(normal).priority).toBe('LOW');
  });

  it('normal vitals with a complaint is NORMAL', () => {
    expect(assessTriagePriority({ ...normal, symptoms: 'cough for 3 days' }).priority).toBe('NORMAL');
  });

  it('high fever is HIGH', () => {
    const r = assessTriagePriority({ ...normal, temperatureC: 39 });
    expect(r.priority).toBe('HIGH');
    expect(r.reasons[0]).toContain('39');
  });

  it('very fast heart rate is URGENT', () => {
    expect(assessTriagePriority({ ...normal, heartRateBpm: 140 }).priority).toBe('URGENT');
  });

  it('low blood pressure is URGENT', () => {
    expect(assessTriagePriority({ ...normal, systolicBloodPressure: 85, diastolicBloodPressure: 50 }).priority).toBe('URGENT');
  });

  it('danger-sign symptoms are URGENT even with normal vitals', () => {
    expect(assessTriagePriority({ ...normal, symptoms: 'Severe CHEST PAIN since morning' }).priority).toBe('URGENT');
  });
});
