import { describe, expect, it, vi } from 'vitest';

vi.mock('@/shared/lib/prisma', () => ({ prisma: { user: { findUnique: vi.fn() } } }));

import { isSessionAccountActive, type SessionAccount } from './session-account';

const account = (overrides: Partial<SessionAccount> = {}): SessionAccount => ({
  role: 'USER',
  blockedAt: null,
  passwordChangedAt: null,
  firstName: null,
  lastName: null,
  image: null,
  ...overrides,
});

describe('isSessionAccountActive', () => {
  it('rejects a deleted account', () => {
    expect(isSessionAccountActive(null, 1)).toBe(false);
  });

  it('rejects a blocked account', () => {
    expect(isSessionAccountActive(account({ blockedAt: new Date() }), 1)).toBe(false);
  });

  it('rejects a session that signed in before the last password change', () => {
    expect(isSessionAccountActive(account({ passwordChangedAt: new Date(2000) }), 1000)).toBe(
      false,
    );
  });

  it('accepts an active account whose session signed in after the last change', () => {
    expect(isSessionAccountActive(account({ passwordChangedAt: new Date(1000) }), 2000)).toBe(true);
  });
});
