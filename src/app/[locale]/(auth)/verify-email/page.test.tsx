import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('next-intl/server', () => ({
  getLocale: vi.fn().mockResolvedValue('pl'),
  getTranslations: vi.fn().mockResolvedValue((key: string) => key),
}));
vi.mock('@/i18n/navigation', () => ({
  redirect: vi.fn(({ href }: { href: string }) => {
    throw new Error(`REDIRECT:${href}`);
  }),
  Link: () => null,
}));
vi.mock('@/features/auth', () => ({ resendVerificationAction: vi.fn() }));
vi.mock('@/features/auth/lib/pending-verification', () => ({
  readPendingVerification: vi.fn(async () => null),
  resendCooldownRemaining: vi.fn(() => 42),
}));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: { user: { findUnique: vi.fn() }, verificationToken: { findFirst: vi.fn() } },
}));
vi.mock('./ResendForm', () => ({ ResendForm: () => null }));
vi.mock('./ExpiredEmailForm', () => ({ ExpiredEmailForm: () => null }));

import { readPendingVerification } from '@/features/auth/lib/pending-verification';
import { prisma } from '@/shared/lib/prisma';

import VerifyEmailPage from './page';

const mockFindUser = prisma.user.findUnique as ReturnType<typeof vi.fn>;
const mockReadPending = readPendingVerification as ReturnType<typeof vi.fn>;

beforeEach(() => vi.clearAllMocks());

describe('VerifyEmailPage pending email', () => {
  it('sends a visitor without the pending cookie to signup', async () => {
    await expect(
      VerifyEmailPage({ searchParams: Promise.resolve({ sent: 'true' }) }),
    ).rejects.toThrow('REDIRECT:/signup');
  });

  it('shows the sent screen from the cookie without asking the DB about the account', async () => {
    mockReadPending.mockResolvedValueOnce({ email: 'a@b.com', since: 1, sentAt: 1 });
    const page = await VerifyEmailPage({ searchParams: Promise.resolve({ sent: 'true' }) });
    const html = JSON.stringify(page);
    expect(html).toContain('sentHeading');
    expect(html).toContain('"initialRemaining":42');
    expect(mockFindUser).not.toHaveBeenCalled();
  });

  it('ignores an email in the URL', async () => {
    await expect(
      VerifyEmailPage({ searchParams: Promise.resolve({ sent: 'true', email: 'victim@x.com' }) }),
    ).rejects.toThrow('REDIRECT:/signup');
    expect(mockFindUser).not.toHaveBeenCalled();
  });

  it('offers a resend after a failed send only with the cookie', async () => {
    mockReadPending.mockResolvedValueOnce({ email: 'a@b.com', since: 1 });
    const withCookie = JSON.stringify(
      await VerifyEmailPage({ searchParams: Promise.resolve({ error: 'send-failed' }) }),
    );
    const withoutCookie = JSON.stringify(
      await VerifyEmailPage({ searchParams: Promise.resolve({ error: 'send-failed' }) }),
    );
    expect(withCookie).not.toContain('backToSignUp');
    expect(withoutCookie).toContain('backToSignUp');
    expect(mockFindUser).not.toHaveBeenCalled();
  });
});

describe('VerifyEmailPage rate-limited error', () => {
  it('shows a too-many-requests message instead of redirecting to signup', async () => {
    const page = await VerifyEmailPage({
      searchParams: Promise.resolve({ error: 'rate-limited' }),
    });
    const html = JSON.stringify(page);
    expect(html).toContain('rateLimitedHeading');
    expect(html).toContain('rateLimitedBody');
  });
});
