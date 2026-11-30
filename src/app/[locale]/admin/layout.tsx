import { getLocale } from 'next-intl/server';

import { redirect } from '@/i18n/navigation';
import { checkedLocale } from '@/i18n/routing';
import { SESSION_ENDED_QUERY } from '@/shared/lib/session-ended';
import { getActiveSessionUser } from '@/shared/lib/session-user';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getActiveSessionUser();
  const locale = checkedLocale(await getLocale());
  // Proxy already sent cookie-less visitors to /login, so no user here is a session the server rejected.
  if (!user) return redirect({ href: { pathname: '/login', query: SESSION_ENDED_QUERY }, locale });
  if (user.role !== 'ADMIN') return redirect({ href: '/', locale });
  return <>{children}</>;
}
