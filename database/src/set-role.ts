import { eq } from 'drizzle-orm';
import { createDatabase } from './client.ts';
import { requireDatabaseUrl } from './env.ts';
import { auditLog, userRole, users } from './schema.ts';

/** The only way to make the first admin, or to recover when no admin can sign in. */
const [username, roleName] = process.argv.slice(2);
const role = userRole.enumValues.find((value) => value === roleName?.toUpperCase());
if (!username || !role) {
  console.error('Usage: pnpm staff:set-role <username> <player|moderator|admin>');
  process.exit(1);
}

const database = createDatabase(requireDatabaseUrl());
try {
  const changed = await database.db.transaction(async (tx) => {
    const [user] = await tx
      .select()
      .from(users)
      .where(eq(users.username, username.toLowerCase()))
      .for('update');
    if (!user) return false;
    await tx.update(users).set({ role }).where(eq(users.id, user.id));
    await tx.insert(auditLog).values({
      action: 'player.set-role',
      targetType: 'player',
      targetId: user.id,
      targetName: user.username,
      reason: 'Set on the command line',
      before: { role: user.role },
      after: { role },
    });
    return true;
  });
  if (!changed) process.exitCode = 1;
  console.log(
    changed ? `${username} now has the role ${role}.` : `No player is named ${username}.`,
  );
} finally {
  await database.close();
}
