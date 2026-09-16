// One-off helper: set (or update) the phone number saved on a user's
// account for local testing. Not part of the app itself — the "waiting
// for your approval" payment SMS and all other dispatchNotification-
// based texts (appointments, lab results, prescriptions) always send to
// whatever phone is saved here on the user's account, not to a phone
// typed into some other form.
//
// Usage: npx ts-node src/scripts/setUserPhone.ts <email> <phone>
// Example: npx ts-node src/scripts/setUserPhone.ts testpatient@example.com 0770052954

import { eq } from 'drizzle-orm';
import { db } from '../db/client';
import { users } from '../db/schema';

async function main() {
  const [, , email, phone] = process.argv;
  if (!email || !phone) {
    console.error('Usage: npx ts-node src/scripts/setUserPhone.ts <email> <phone>');
    process.exit(1);
  }

  await db.update(users).set({ phone }).where(eq(users.email, email));
  console.log(`Updated phone for ${email} to ${phone}.`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
