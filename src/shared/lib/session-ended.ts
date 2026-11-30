/**
 * Marks /login as the target of a session the server already rejected (deleted, blocked or password reset).
 * The proxy still sees that session's cookie, so it lets this through instead of bouncing to /catalog.
 */
export const SESSION_ENDED_QUERY = { session: 'ended' } as const;

export function isSessionEndedSearch(search: string): boolean {
  return new URLSearchParams(search).get('session') === SESSION_ENDED_QUERY.session;
}

/**
 * Asks the auth endpoint whether this browser's session is gone; that request also clears a rejected cookie.
 * Only a successful empty answer counts, since next-auth's getSession() also reports a network error as no session.
 */
export async function sessionEndedOnServer(): Promise<boolean> {
  try {
    const res = await fetch('/api/auth/session', { cache: 'no-store' });
    return res.ok && (await res.json()) === null;
  } catch {
    return false;
  }
}
