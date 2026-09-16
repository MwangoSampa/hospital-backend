// One-off helper: change the email address saved on a user's account
// for local testing — e.g. swapping a placeholder test address like
// teststaff@example.com for a real one you can actually check.
//
// Usage: npx ts-node src/scripts/setUserEmail.ts <currentEmail> <newEmail>
// Example: npx ts-node src/scripts/setUserEmail.ts teststaff@example.com staff@example.com

import { eq } from 'drizzle-orm';
import { db } from '../db/client';
import { users } from '../db/schema';

async function main() {
  const [, , currentEmail, newEmail] = process.argv;
  if (!currentEmail || !newEmail) {
    console.error('Usage: npx ts-node src/scripts/setUserEmail.ts <currentEmail> <newEmail>');
    process.exit(1);
  }

  await db.update(users).set({ email: newEmail }).where(eq(users.email, currentEmail));
  console.log(`Updated email for ${currentEmail} to ${newEmail}. Log in with the new email from now on.`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
