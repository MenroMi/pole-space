import type { Role } from '@prisma/client';

import { auth } from './auth';
import { prisma } from './prisma';

export type ActiveSessionUser = { id: string; role: Role };

/**
 * Resolves the current session user against the DB.
 * JWT `role`/`blockedAt` are snapshots from sign-in (session lives up to 7 days),
 * so authorization must re-read them: returns null when there is no session,
 * the user was deleted or blocked, or the password was reset after this session signed in.
 */
export async function getActiveSessionUser(): Promise<ActiveSessionUser | null> {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;

  const user = await prisma.user.findUnique({
    where: { id },
    select: { role: true, blockedAt: true, passwordChangedAt: true },
  });
  if (!user || user.blockedAt) return null;
  // Tokens issued before `authTime` existed carry none, so after a reset they count as older.
  const authTime = session.user?.authTime ?? 0;
  if (user.passwordChangedAt && authTime < user.passwordChangedAt.getTime()) return null;

  return { id, role: user.role };
}
