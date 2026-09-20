// One-off migration helper: encrypts any patient_profiles rows that were
// written BEFORE dateOfBirth/address became encrypted columns. Safe to
// run more than once - it detects already-encrypted values (valid
// base64 of at least iv+authTag length) and skips them.
//
// Run this once, right after applying migration 0004 (`npm run db:migrate`)
// and before starting the server, or any existing patient's profile will
// fail to load (decryptField will throw on their old plaintext value).
//
// Usage: npx ts-node src/scripts/encryptExistingPatientData.ts

import { eq } from 'drizzle-orm';
import { db, pool } from '../db/client';
import { patientProfiles } from '../db/schema';
import { encryptField, encryptOptionalField, decryptField } from '../lib/encryption';

function looksAlreadyEncrypted(value: string): boolean {
  try {
    // A genuinely encrypted value decrypts cleanly; plaintext ("1990-04-12",
    // "Plot 12, Kabwata") will almost never happen to also be valid
    // AES-GCM ciphertext, so a successful decrypt is a reliable signal.
    decryptField(value);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  const rows = await db
    .select({ id: patientProfiles.id, dateOfBirth: patientProfiles.dateOfBirth, address: patientProfiles.address })
    .from(patientProfiles);

  let updated = 0;
  for (const row of rows) {
    const needsDobEncryption = !looksAlreadyEncrypted(row.dateOfBirth);
    const needsAddressEncryption = row.address ? !looksAlreadyEncrypted(row.address) : false;

    if (!needsDobEncryption && !needsAddressEncryption) continue;

    await db
      .update(patientProfiles)
      .set({
        dateOfBirth: needsDobEncryption ? encryptField(row.dateOfBirth) : row.dateOfBirth,
        address: needsAddressEncryption ? encryptOptionalField(row.address) : row.address,
      })
      .where(eq(patientProfiles.id, row.id));
    updated += 1;
  }

  console.log(`Checked ${rows.length} patient profile(s), encrypted ${updated}.`);
  await pool.end();
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
