import type { Role } from '@prisma/client';

import { auth } from './auth';
import { findSessionAccount, isSessionAccountActive } from './session-account';

export type ActiveSessionUser = { id: string; role: Role };

/**
 * Resolves the current session user against the DB, so authorization uses the current role, not the JWT's.
 * Returns null when there is no session or the account is deleted, blocked or reset since this sign-in.
 */
export async function getActiveSessionUser(): Promise<ActiveSessionUser | null> {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;

  const account = await findSessionAccount(id);
  if (!isSessionAccountActive(account, session.user?.authTime)) return null;

  return { id, role: account.role };
}
