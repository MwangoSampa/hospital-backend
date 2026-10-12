// One-off helper: set a known password on an existing account for local
// testing (e.g. a patient or staff account whose original password
// you've lost track of). Passwords are always stored as bcrypt hashes
// (see modules/auth/password.service.ts) - nobody, including this
// script's author, can look up what a password already was. This just
// overwrites it with a new one you choose right now.
//
// Not part of the app itself - just run this once from the command
// line whenever you need to get back into a test account.
//
// Usage: npx ts-node src/scripts/resetUserPassword.ts <email> <newPassword>
// Example: npx ts-node src/scripts/resetUserPassword.ts patient1@example.com Test1234!

import { eq } from 'drizzle-orm';
import { db } from '../db/client';
import { users } from '../db/schema';
import { hashPassword } from '../modules/auth/password.service';

async function main() {
  const [, , email, newPassword] = process.argv;
  if (!email || !newPassword) {
    console.error('Usage: npx ts-node src/scripts/resetUserPassword.ts <email> <newPassword>');
    process.exit(1);
  }
  if (newPassword.length < 8) {
    console.error('Password should be at least 8 characters - pick something a bit longer.');
    process.exit(1);
  }

  const passwordHash = await hashPassword(newPassword);
  await db.update(users).set({ passwordHash }).where(eq(users.email, email));

  console.log(`Password reset for ${email}. Log in with that email and the password you just set.`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
