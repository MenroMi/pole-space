import 'server-only';
import { cookies } from 'next/headers';
import { decode, encode } from 'next-auth/jwt';

import { RESEND_COOLDOWN_MS } from './cooldown-config';

/**
 * The email waiting for verification lives in an encrypted httpOnly cookie, not the URL, so
 * /verify-email can't be pointed at someone else's address to learn whether it has an account.
 */
export const PENDING_VERIFICATION_COOKIE = 'pending-verification';

const SALT = PENDING_VERIFICATION_COOKIE;
const MAX_AGE_S = 24 * 60 * 60; // the verification link's lifetime

export type PendingVerification = {
  email: string;
  /** When this browser started waiting for the email; only a verification after it counts. */
  since: number;
  /** Last time a link was (supposedly) sent, for the resend countdown. */
  sentAt?: number;
};

function secret(): string {
  const value = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!value) throw new Error('AUTH_SECRET / NEXTAUTH_SECRET is not set');
  return value;
}

export async function readPendingVerification(): Promise<PendingVerification | null> {
  const raw = (await cookies()).get(PENDING_VERIFICATION_COOKIE)?.value;
  if (!raw) return null;
  try {
    const payload = await decode<PendingVerification>({ token: raw, secret: secret(), salt: SALT });
    return payload && typeof payload.email === 'string' && typeof payload.since === 'number'
      ? { email: payload.email, since: payload.since, sentAt: payload.sentAt }
      : null;
  } catch {
    return null;
  }
}

export async function writePendingVerification(
  email: string,
  { sent }: { sent: boolean },
): Promise<void> {
  const now = Date.now();
  const previous = await readPendingVerification();
  const sameFlow = previous?.email === email;
  const token: PendingVerification = {
    email,
    since: sameFlow ? previous.since : now,
    sentAt: sent ? now : sameFlow ? previous.sentAt : undefined,
  };
  const value = await encode({ token, secret: secret(), salt: SALT, maxAge: MAX_AGE_S });
  (await cookies()).set(PENDING_VERIFICATION_COOKIE, value, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: MAX_AGE_S,
  });
}

export function resendCooldownRemaining({ sentAt }: PendingVerification): number {
  if (sentAt === undefined) return 0;
  return Math.max(0, Math.ceil((RESEND_COOLDOWN_MS - (Date.now() - sentAt)) / 1000));
}
