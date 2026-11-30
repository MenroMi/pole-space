import { cache } from 'react';

import { prisma } from './prisma';
import { signedInBeforePasswordChange } from './session-freshness';

/**
 * The account behind a session, read once per server render: the auth check and the header share it.
 * Returns null when the account no longer exists.
 */
export const findSessionAccount = cache((id: string) =>
  prisma.user.findUnique({
    where: { id },
    select: {
      role: true,
      blockedAt: true,
      passwordChangedAt: true,
      firstName: true,
      lastName: true,
      image: true,
    },
  }),
);

export type SessionAccount = NonNullable<Awaited<ReturnType<typeof findSessionAccount>>>;

/** A session acts as its user only while the account exists, isn't blocked and hasn't reset its password since. */
export function isSessionAccountActive(
  account: SessionAccount | null,
  authTime: number | undefined,
): account is SessionAccount {
  return (
    !!account &&
    !account.blockedAt &&
    !signedInBeforePasswordChange(authTime, account.passwordChangedAt)
  );
}
