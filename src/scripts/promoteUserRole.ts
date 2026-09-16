// One-off helper: promote an existing user account to a staff role for
// local testing. Not part of the app itself — just run this once from
// the command line when you need a test RECEPTIONIST/ADMIN account and
// don't want to compute a password hash by hand.
//
// Usage: npx ts-node src/scripts/promoteUserRole.ts <email> <role>
// Example: npx ts-node src/scripts/promoteUserRole.ts teststaff@example.com RECEPTIONIST

import { eq } from 'drizzle-orm';
import { db } from '../db/client';
import { users } from '../db/schema';

async function main() {
  const [, , email, role] = process.argv;
  if (!email || !role) {
    console.error('Usage: npx ts-node src/scripts/promoteUserRole.ts <email> <role>');
    process.exit(1);
  }

  await db.update(users).set({ role: role as any }).where(eq(users.email, email));
  console.log(`Updated role for ${email} to ${role}.`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});