// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const jar = new Map<string, { value: string; options?: Record<string, unknown> }>();

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)!.value } : undefined),
    set: (name: string, value: string, options?: Record<string, unknown>) =>
      jar.set(name, { value, options }),
  })),
}));

import {
  PENDING_VERIFICATION_COOKIE,
  readPendingVerification,
  resendCooldownRemaining,
  writePendingVerification,
} from './pending-verification';

beforeEach(() => {
  jar.clear();
  vi.stubEnv('AUTH_SECRET', 'test-secret-at-least-32-characters-long');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('pending verification cookie', () => {
  it('reads back the email it wrote, in an httpOnly cookie', async () => {
    await writePendingVerification('a@b.com', { sent: true });
    const cookie = jar.get(PENDING_VERIFICATION_COOKIE)!;
    expect(cookie.value).not.toContain('a@b.com');
    expect(cookie.options).toMatchObject({ httpOnly: true, sameSite: 'lax', path: '/' });
    expect(await readPendingVerification()).toMatchObject({ email: 'a@b.com' });
  });

  it('returns null without a cookie', async () => {
    expect(await readPendingVerification()).toBeNull();
  });

  it('returns null for a cookie it did not issue', async () => {
    jar.set(PENDING_VERIFICATION_COOKIE, { value: 'forged' });
    expect(await readPendingVerification()).toBeNull();
  });

  it('keeps the start of the flow when the same email is written again', async () => {
    vi.useFakeTimers({ now: 1_000_000 });
    await writePendingVerification('a@b.com', { sent: true });
    vi.setSystemTime(2_000_000);
    await writePendingVerification('a@b.com', { sent: true });
    expect(await readPendingVerification()).toMatchObject({ since: 1_000_000, sentAt: 2_000_000 });
  });

  it('restarts the flow for a different email', async () => {
    vi.useFakeTimers({ now: 1_000_000 });
    await writePendingVerification('a@b.com', { sent: true });
    vi.setSystemTime(2_000_000);
    await writePendingVerification('c@d.com', { sent: false });
    const pending = await readPendingVerification();
    expect(pending).toMatchObject({ email: 'c@d.com', since: 2_000_000 });
    expect(pending?.sentAt).toBeUndefined();
  });
});

describe('resendCooldownRemaining', () => {
  it('counts down from the last send', () => {
    vi.useFakeTimers({ now: 100_000 });
    expect(resendCooldownRemaining({ email: 'a', since: 0, sentAt: 100_000 - 15_000 })).toBe(45);
  });

  it('is zero when nothing was sent or the cooldown passed', () => {
    vi.useFakeTimers({ now: 100_000 });
    expect(resendCooldownRemaining({ email: 'a', since: 0 })).toBe(0);
    expect(resendCooldownRemaining({ email: 'a', since: 0, sentAt: 0 })).toBe(0);
  });
});
