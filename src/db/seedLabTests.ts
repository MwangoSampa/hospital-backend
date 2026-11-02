import { randomUUID } from 'crypto';
import { sql } from 'drizzle-orm';
import { db } from './client';
import { labTests } from './schema';
import { logger } from '../config/logger';

// The tests a doctor can pick from when ordering lab work. Prices are in
// Kwacha (ZMW) and can be changed later from the lab test catalog.
const DEFAULT_LAB_TESTS = [
  { name: 'Full Blood Count (FBC)', description: 'Haemoglobin, white cells and platelets', price: 150, turnaroundHours: 4 },
  { name: 'Malaria Rapid Diagnostic Test', description: 'Rapid test for malaria parasites', price: 50, turnaroundHours: 1 },
  { name: 'Malaria Blood Slide', description: 'Microscopy for malaria parasites', price: 80, turnaroundHours: 2 },
  { name: 'Urinalysis', description: 'Urine dipstick and microscopy', price: 60, turnaroundHours: 2 },
  { name: 'Random Blood Sugar', description: 'Blood glucose at any time of day', price: 40, turnaroundHours: 1 },
  { name: 'Fasting Blood Sugar', description: 'Blood glucose after 8 hours without food', price: 40, turnaroundHours: 1 },
  { name: 'HIV Rapid Test', description: 'Rapid HIV antibody screening', price: 0, turnaroundHours: 1 },
  { name: 'Pregnancy Test (urine hCG)', description: 'Urine pregnancy test', price: 40, turnaroundHours: 1 },
  { name: 'Liver Function Test (LFT)', description: 'ALT, AST, bilirubin, albumin', price: 250, turnaroundHours: 24 },
  { name: 'Renal Function Test (U&E)', description: 'Urea, creatinine and electrolytes', price: 250, turnaroundHours: 24 },
  { name: 'Lipid Profile', description: 'Cholesterol and triglycerides', price: 220, turnaroundHours: 24 },
  { name: 'Stool Microscopy', description: 'Stool examination for parasites', price: 70, turnaroundHours: 4 },
  { name: 'TB Sputum Test (GeneXpert)', description: 'Sputum test for tuberculosis', price: 0, turnaroundHours: 24 },
  { name: 'Blood Grouping', description: 'ABO and Rhesus blood group', price: 80, turnaroundHours: 2 },
];

/**
 * Fills the lab test catalog the first time the server starts against an
 * empty database, so doctors always have tests to choose from when they
 * order lab work. Does nothing once any test exists.
 */
export async function ensureLabTestCatalog(): Promise<void> {
  const [{ count }] = await db.select({ count: sql<number>`count(*)` }).from(labTests);
  if (Number(count) > 0) return;

  await db.insert(labTests).values(
    DEFAULT_LAB_TESTS.map((test) => ({
      id: randomUUID(),
      name: test.name,
      description: test.description,
      price: test.price.toFixed(2),
      turnaroundHours: test.turnaroundHours,
    })),
  );
  logger.info(`Lab test catalog was empty - added ${DEFAULT_LAB_TESTS.length} standard tests.`);
}
