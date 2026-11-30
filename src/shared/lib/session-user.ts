import type { Role } from '@prisma/client';

import { auth } from './auth';
import { prisma } from './prisma';
import { signedInBeforePasswordChange } from './session-freshness';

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
  if (signedInBeforePasswordChange(session.user?.authTime, user.passwordChangedAt)) return null;

  return { id, role: user.role };
}
