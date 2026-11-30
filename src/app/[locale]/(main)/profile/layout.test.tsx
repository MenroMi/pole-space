import { redirect } from 'next/navigation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getActiveSessionUser } from '@/shared/lib/session-user';

import ProfileLayout from './layout';

vi.mock('next/navigation', () => ({
  redirect: vi.fn(() => {
    throw new Error('NEXT_REDIRECT');
  }),
}));
vi.mock('next-intl/server', () => ({ getLocale: vi.fn(async () => 'pl') }));
vi.mock('@/shared/lib/session-user', () => ({ getActiveSessionUser: vi.fn() }));
vi.mock('@/features/profile/components/ProfileAside', () => ({ default: () => null }));
vi.mock('@/features/profile/components/ProfileMobileNav', () => ({ default: () => null }));
vi.mock('@/shared/components/PageShell', () => ({ default: () => null }));
vi.mock('@/shared/components/SessionGuard', () => ({ SessionGuard: () => null }));

const mockGetActiveSessionUser = vi.mocked(getActiveSessionUser);

describe('ProfileLayout', () => {
  beforeEach(() => vi.clearAllMocks());

  it('sends a session the server rejected to the session-ended login, which proxy lets through', async () => {
    mockGetActiveSessionUser.mockResolvedValue(null);
    await expect(ProfileLayout({ children: null })).rejects.toThrow('NEXT_REDIRECT');
    expect(redirect).toHaveBeenCalledWith('/pl/login?session=ended');
  });

  it('renders for an active user', async () => {
    mockGetActiveSessionUser.mockResolvedValue({ id: 'u1', role: 'USER' });
    await expect(ProfileLayout({ children: null })).resolves.toBeTruthy();
    expect(redirect).not.toHaveBeenCalled();
  });
});
