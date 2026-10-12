/**
 * Rule-based triage priority, loosely modelled on early-warning scores used
 * in emergency departments. It orders the waiting queue so the sickest
 * patients are seen first. It is NOT a diagnosis - the doctor always makes
 * the clinical decision, and staff can see exactly why a priority was set
 * (`reasons`).
 */
import type { triagePriorityValues } from '../../db/schema/enums';

export type TriagePriority = (typeof triagePriorityValues)[number];

export interface VitalSigns {
  temperatureC: number;
  systolicBloodPressure: number;
  diastolicBloodPressure: number;
  heartRateBpm: number;
  symptoms?: string;
}

const RANK: Record<TriagePriority, number> = { LOW: 0, NORMAL: 1, HIGH: 2, URGENT: 3 };

// Complaints that should jump the queue regardless of the numbers.
const RED_FLAG_SYMPTOMS = [
  'chest pain',
  'difficulty breathing',
  'shortness of breath',
  'not breathing',
  'unconscious',
  'unresponsive',
  'seizure',
  'convulsion',
  'fitting',
  'severe bleeding',
  'heavy bleeding',
  'stroke',
  'slurred speech',
  'paralysis',
  'poison',
  'overdose',
  'snake bite',
  'severe burn',
  'labour',
  'labor pain',
];

export function assessTriagePriority(v: VitalSigns): { priority: TriagePriority; reasons: string[] } {
  let priority: TriagePriority = 'LOW';
  const reasons: string[] = [];

  const raise = (level: TriagePriority, reason: string) => {
    reasons.push(reason);
    if (RANK[level] > RANK[priority]) priority = level;
  };

  // Temperature (°C)
  if (v.temperatureC >= 40 || v.temperatureC <= 35) raise('URGENT', `Temperature ${v.temperatureC}°C`);
  else if (v.temperatureC >= 38.5) raise('HIGH', `High fever ${v.temperatureC}°C`);
  else if (v.temperatureC >= 37.8) raise('NORMAL', `Mild fever ${v.temperatureC}°C`);

  // Heart rate (beats per minute)
  if (v.heartRateBpm >= 130 || v.heartRateBpm <= 40) raise('URGENT', `Heart rate ${v.heartRateBpm} bpm`);
  else if (v.heartRateBpm >= 110 || v.heartRateBpm <= 50) raise('HIGH', `Heart rate ${v.heartRateBpm} bpm`);
  else if (v.heartRateBpm > 100) raise('NORMAL', `Heart rate ${v.heartRateBpm} bpm`);

  // Blood pressure (mmHg)
  const bp = `${v.systolicBloodPressure}/${v.diastolicBloodPressure} mmHg`;
  if (v.systolicBloodPressure >= 180 || v.systolicBloodPressure <= 90 || v.diastolicBloodPressure >= 120) {
    raise('URGENT', `Blood pressure ${bp}`);
  } else if (v.systolicBloodPressure >= 160 || v.systolicBloodPressure <= 100 || v.diastolicBloodPressure >= 100) {
    raise('HIGH', `Blood pressure ${bp}`);
  } else if (v.systolicBloodPressure >= 140 || v.diastolicBloodPressure >= 90) {
    raise('NORMAL', `Raised blood pressure ${bp}`);
  }

  const symptoms = (v.symptoms ?? '').toLowerCase();
  const flagged = RED_FLAG_SYMPTOMS.filter((flag) => symptoms.includes(flag));
  if (flagged.length > 0) raise('URGENT', `Danger sign reported: ${flagged.join(', ')}`);

  // Anyone presenting with a complaint is at least NORMAL; LOW is kept for
  // routine visits with completely normal vitals and no reported symptoms.
  if (priority === 'LOW' && symptoms.trim().length > 0) priority = 'NORMAL';

  return { priority, reasons };
}

export function priorityRank(priority: TriagePriority): number {
  return RANK[priority];
}
