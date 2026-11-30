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
vi.mock('@/features/auth/lib/cooldown', () => ({ getResendCooldownRemaining: vi.fn() }));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: { user: { findUnique: vi.fn() }, verificationToken: { findFirst: vi.fn() } },
}));
vi.mock('./ResendForm', () => ({ ResendForm: () => null }));
vi.mock('./ExpiredEmailForm', () => ({ ExpiredEmailForm: () => null }));

import { prisma } from '@/shared/lib/prisma';

import VerifyEmailPage from './page';

const mockFindUser = prisma.user.findUnique as ReturnType<typeof vi.fn>;

beforeEach(() => vi.clearAllMocks());

describe('VerifyEmailPage email param', () => {
  it('looks the user up by the normalized email', async () => {
    mockFindUser.mockResolvedValue(null);

    await expect(
      VerifyEmailPage({
        searchParams: Promise.resolve({ sent: 'true', email: ' Anna@Example.COM ' }),
      }),
    ).rejects.toThrow('REDIRECT:/signup');

    expect(mockFindUser).toHaveBeenCalledWith({ where: { email: 'anna@example.com' } });
  });

  it('treats a repeated email param as missing instead of crashing', async () => {
    await expect(
      VerifyEmailPage({
        searchParams: Promise.resolve({ sent: 'true', email: ['a@b.com', 'c@d.com'] }),
      }),
    ).rejects.toThrow('REDIRECT:/signup');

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
