'use client';
import { useSearchParams } from 'next/navigation';
import { signOut } from 'next-auth/react';
import { useEffect } from 'react';

import { useRouter } from '@/i18n/navigation';
import { isSessionEndedSearch } from '@/shared/lib/session-ended';

/**
 * Clears the cookie of a session the server rejected, since a server render can't.
 * Until it's gone, the proxy would keep bouncing this browser from /login to /catalog.
 */
export function EndRejectedSession() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const ended = isSessionEndedSearch(searchParams.toString());

  useEffect(() => {
    if (!ended) return;
    void signOut({ redirect: false }).then(() => router.replace('/login'));
  }, [ended, router]);

  return null;
}
