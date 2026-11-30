import { getLocale, getTranslations } from 'next-intl/server';

import { resendVerificationAction } from '@/features/auth';
import {
  readPendingVerification,
  resendCooldownRemaining,
} from '@/features/auth/lib/pending-verification';
import { redirect, Link } from '@/i18n/navigation';
import { checkedLocale } from '@/i18n/routing';

import { ExpiredEmailForm } from './ExpiredEmailForm';
import { EnvelopeIcon, WarningIcon } from './icons';
import { ResendForm } from './ResendForm';

type Props = {
  searchParams: Promise<{ sent?: string; error?: string }>;
};

// The account is never looked up here: every state renders the same for any email, so the page can't be used to probe one.
export default async function VerifyEmailPage({ searchParams }: Props) {
  const { sent, error } = await searchParams;
  const locale = checkedLocale(await getLocale());
  const t = await getTranslations('auth.verifyEmail');
  const pending = await readPendingVerification();

  if (sent) {
    if (!pending) return redirect({ href: '/signup', locale });

    return (
      <div className="w-full max-w-sm animate-fade-in-up space-y-10">
        <div className="flex flex-col items-start gap-6">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary-container/20">
            <EnvelopeIcon />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-4xl font-light tracking-tight text-on-surface lowercase">
              {t('sentHeading')}
            </h2>
            <p className="text-sm leading-relaxed text-on-surface-variant">{t('sentBody')}</p>
          </div>
        </div>

        <div className="space-y-4">
          <ResendForm
            action={resendVerificationAction}
            initialRemaining={resendCooldownRemaining(pending)}
          />
          <Link
            href="/login"
            className="block text-center text-xs text-on-surface-variant transition-colors duration-200 hover:text-on-surface"
          >
            {t('backToSignIn')}
          </Link>
        </div>

        <div className="border-t border-outline-variant/15 pt-2">
          <p className="text-[10px] tracking-widest text-outline uppercase">{t('spamNote')}</p>
        </div>
      </div>
    );
  }

  if (error === 'expired') {
    return (
      <div className="w-full max-w-sm animate-fade-in-up space-y-10">
        <div className="flex flex-col items-start gap-6">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-red-500/10">
            <WarningIcon />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-4xl font-light tracking-tight text-on-surface lowercase">
              {t('expiredHeading')}
            </h2>
            <p className="text-sm leading-relaxed text-on-surface-variant">{t('expiredBody')}</p>
          </div>
        </div>

        <ExpiredEmailForm />

        <Link
          href="/login"
          className="block text-center text-xs text-on-surface-variant transition-colors duration-200 hover:text-on-surface"
        >
          {t('backToSignIn')}
        </Link>
      </div>
    );
  }

  if (error === 'send-failed') {
    return (
      <div className="w-full max-w-sm animate-fade-in-up space-y-10">
        <div className="flex flex-col items-start gap-6">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-red-500/10">
            <WarningIcon />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-4xl font-light tracking-tight text-on-surface lowercase">
              {t('sendFailedHeading')}
            </h2>
            <p className="text-sm leading-relaxed text-on-surface-variant">{t('sendFailedBody')}</p>
          </div>
        </div>

        {pending ? (
          <ResendForm action={resendVerificationAction} />
        ) : (
          <Link
            href="/signup"
            className="kinetic-gradient block w-full cursor-pointer rounded-md py-4 text-center text-xs font-bold tracking-widest text-on-primary uppercase shadow-[0_4px_16px_-2px_rgba(132,88,179,0.4)] hover:scale-[1.01] hover:shadow-[0_6px_20px_-2px_rgba(220,184,255,0.5)] active:scale-[0.97]"
          >
            {t('backToSignUp')}
          </Link>
        )}

        <Link
          href="/login"
          className="block text-center text-xs text-on-surface-variant transition-colors duration-200 hover:text-on-surface"
        >
          {t('backToSignIn')}
        </Link>
      </div>
    );
  }

  if (
    error === 'invalid' ||
    error === 'server' ||
    error === 'unavailable' ||
    error === 'rate-limited'
  ) {
    const { heading, message } = {
      invalid: { heading: t('invalidHeading'), message: t('invalidBody') },
      server: { heading: t('serverHeading'), message: t('serverBody') },
      unavailable: { heading: t('unavailableHeading'), message: t('unavailableBody') },
      'rate-limited': { heading: t('rateLimitedHeading'), message: t('rateLimitedBody') },
    }[error];

    return (
      <div className="w-full max-w-sm animate-fade-in-up space-y-10">
        <div className="flex flex-col items-start gap-6">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-red-500/10">
            <WarningIcon />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-4xl font-light tracking-tight text-on-surface lowercase">
              {heading}
            </h2>
            <p className="text-sm leading-relaxed text-on-surface-variant">{message}</p>
          </div>
        </div>

        <Link
          href="/signup"
          className="kinetic-gradient block w-full cursor-pointer rounded-md py-4 text-center text-xs font-bold tracking-widest text-on-primary uppercase shadow-[0_4px_16px_-2px_rgba(132,88,179,0.4)] hover:scale-[1.01] hover:shadow-[0_6px_20px_-2px_rgba(220,184,255,0.5)] active:scale-[0.97]"
        >
          {t('backToSignUp')}
        </Link>

        <Link
          href="/login"
          className="block text-center text-xs text-on-surface-variant transition-colors duration-200 hover:text-on-surface"
        >
          {t('backToSignIn')}
        </Link>
      </div>
    );
  }

  redirect({ href: '/signup', locale });
}
