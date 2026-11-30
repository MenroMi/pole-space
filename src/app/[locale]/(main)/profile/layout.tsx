import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';

import ProfileAside from '@/features/profile/components/ProfileAside';
import ProfileMobileNav from '@/features/profile/components/ProfileMobileNav';
import PageShell from '@/shared/components/PageShell';
import { SessionGuard } from '@/shared/components/SessionGuard';
import { SESSION_ENDED_QUERY } from '@/shared/lib/session-ended';
import { getActiveSessionUser } from '@/shared/lib/session-user';

export default async function ProfileLayout({ children }: { children: React.ReactNode }) {
  // Proxy already sent cookie-less visitors to /login, so null here is a session the server rejected.
  if (!(await getActiveSessionUser())) {
    const locale = await getLocale();
    redirect(`/${locale}/login?${new URLSearchParams(SESSION_ENDED_QUERY)}`);
  }

  return (
    <SessionGuard>
      <PageShell aside={<ProfileAside />}>
        <>
          <ProfileMobileNav />
          {children}
        </>
      </PageShell>
    </SessionGuard>
  );
}
