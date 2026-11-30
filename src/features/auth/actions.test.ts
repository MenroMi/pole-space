import { redirect } from 'next/navigation';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { EMAIL_NOT_VERIFIED } from '@/shared/lib/error-codes';

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    const e = new Error('NEXT_REDIRECT');
    (e as unknown as Record<string, unknown>).digest = `NEXT_REDIRECT;replace;${url};307;`;
    throw e;
  }),
}));
vi.mock('next-intl/server', () => ({
  getLocale: vi.fn().mockResolvedValue('pl'),
}));
vi.mock('bcryptjs', () => ({
  default: {
    hash: vi.fn().mockResolvedValue('hashed_pw'),
    compare: vi.fn(),
  },
}));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: vi.fn(),
      create: vi.fn(),
      delete: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    $transaction: vi.fn(),
    verificationToken: {
      findFirst: vi.fn(),
    },
    passwordResetToken: {
      findUnique: vi.fn(),
      delete: vi.fn(),
      deleteMany: vi.fn(),
    },
  },
}));
vi.mock('next/headers', () => ({
  headers: vi.fn().mockResolvedValue({
    get: vi.fn((key: string) => (key === 'x-forwarded-for' ? '1.2.3.4' : null)),
  }),
}));
vi.mock('@/shared/lib/ratelimit', () => ({
  signupRatelimit: { limit: vi.fn().mockResolvedValue({ success: true }) },
  resendRatelimit: { limit: vi.fn().mockResolvedValue({ success: true }) },
  forgotPasswordRatelimit: { limit: vi.fn().mockResolvedValue({ success: true }) },
  resetPasswordRatelimit: { limit: vi.fn().mockResolvedValue({ success: true }) },
  emailStatusRatelimit: { limit: vi.fn().mockResolvedValue({ success: true }) },
}));
vi.mock('@/features/auth/lib/reset-tokens', () => ({
  generateResetToken: vi.fn().mockResolvedValue('reset-token-uuid'),
  deleteResetTokensByEmail: vi.fn(),
  findResetToken: vi.fn(),
  deleteResetToken: vi.fn(),
}));
vi.mock('@/features/auth/lib/reset-email', () => ({
  sendPasswordResetEmail: vi.fn(),
}));
vi.mock('@/features/auth/lib/tokens', () => ({
  generateVerificationToken: vi.fn().mockResolvedValue('mock-token'),
  deleteUserTokens: vi.fn(),
}));
vi.mock('@/features/auth/lib/email', () => ({
  sendVerificationEmail: vi.fn(),
}));
const afterCallbacks: Array<() => Promise<void> | void> = [];
vi.mock('next/server', () => ({
  after: vi.fn((cb: () => Promise<void> | void) => {
    afterCallbacks.push(cb);
  }),
}));

// Runs what the action deferred until after its response.
async function runAfter() {
  for (const cb of afterCallbacks.splice(0)) await cb();
}

vi.mock('./lib/pending-verification', () => ({
  readPendingVerification: vi.fn(async () => null),
  writePendingVerification: vi.fn(),
}));

vi.mock('@/shared/lib/auth', () => ({
  signIn: vi.fn(),
}));
vi.mock('next-auth', async () => {
  class AuthError extends Error {
    cause?: unknown;
    type?: string;
  }
  return { AuthError };
});

import {
  emailStatusRatelimit,
  forgotPasswordRatelimit,
  resendRatelimit,
  resetPasswordRatelimit,
  signupRatelimit,
} from '@/shared/lib/ratelimit';
import { sendVerificationEmail } from '@/features/auth/lib/email';
import {
  generateResetToken,
  deleteResetTokensByEmail,
  findResetToken,
  deleteResetToken,
} from '@/features/auth/lib/reset-tokens';
import { sendPasswordResetEmail } from '@/features/auth/lib/reset-email';
import { generateVerificationToken, deleteUserTokens } from '@/features/auth/lib/tokens';
import { signIn } from '@/shared/lib/auth';
import { readPendingVerification, writePendingVerification } from './lib/pending-verification';
import { prisma } from '@/shared/lib/prisma';
import type { LoginFormData } from './lib/validation';

import {
  signupAction,
  loginAction,
  resendVerificationAction,
  checkEmailVerifiedAction,
  forgotPasswordAction,
  resetPasswordAction,
  signInWithOAuthAction,
} from './actions';

const mockFindUnique = prisma.user.findUnique as ReturnType<typeof vi.fn>;
const mockCreate = prisma.user.create as ReturnType<typeof vi.fn>;
const mockDelete = prisma.user.delete as ReturnType<typeof vi.fn>;
const mockUserUpdate = prisma.user.update as ReturnType<typeof vi.fn>;
const mockFindFirstToken = prisma.verificationToken.findFirst as ReturnType<typeof vi.fn>;
const mockGenToken = generateVerificationToken as ReturnType<typeof vi.fn>;
const mockDeleteTokens = deleteUserTokens as ReturnType<typeof vi.fn>;
const mockSendEmail = sendVerificationEmail as ReturnType<typeof vi.fn>;
const mockRedirect = redirect as unknown as ReturnType<typeof vi.fn>;
const mockSignupLimit = signupRatelimit.limit as ReturnType<typeof vi.fn>;
const mockResendLimit = resendRatelimit.limit as ReturnType<typeof vi.fn>;
const mockForgotPasswordLimit = forgotPasswordRatelimit.limit as ReturnType<typeof vi.fn>;
const mockResetPasswordLimit = resetPasswordRatelimit.limit as ReturnType<typeof vi.fn>;
const mockEmailStatusLimit = emailStatusRatelimit.limit as ReturnType<typeof vi.fn>;
const mockTransaction = prisma.$transaction as unknown as ReturnType<typeof vi.fn>;
const mockUserUpdateMany = prisma.user.updateMany as ReturnType<typeof vi.fn>;
const mockDeleteManyResetTokens = prisma.passwordResetToken.deleteMany as ReturnType<typeof vi.fn>;
const mockGenResetToken = generateResetToken as ReturnType<typeof vi.fn>;
const mockDeleteResetTokensByEmail = deleteResetTokensByEmail as ReturnType<typeof vi.fn>;
const mockFindResetToken = findResetToken as ReturnType<typeof vi.fn>;
const mockDeleteResetToken = deleteResetToken as ReturnType<typeof vi.fn>;
const mockSendResetEmail = sendPasswordResetEmail as ReturnType<typeof vi.fn>;

const mockReadPending = readPendingVerification as ReturnType<typeof vi.fn>;
const mockWritePending = writePendingVerification as ReturnType<typeof vi.fn>;

const validData = {
  firstName: 'Alice',
  lastName: 'Smith',
  email: 'alice@example.com',
  password: 'Password1!',
};

beforeEach(() => {
  vi.clearAllMocks();
  mockSignupLimit.mockResolvedValue({ success: true });
  mockResendLimit.mockResolvedValue({ success: true });
  mockForgotPasswordLimit.mockResolvedValue({ success: true });
  mockResetPasswordLimit.mockResolvedValue({ success: true });
  mockEmailStatusLimit.mockResolvedValue({ success: true });
});

describe('signupAction', () => {
  it('returns TooManyRequests when rate limit is exceeded', async () => {
    mockSignupLimit.mockResolvedValue({ success: false });
    const result = await signupAction(validData);
    expect(result).toEqual({ error: 'TooManyRequests' });
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it('returns ServiceUnavailable when the rate limiter is unavailable', async () => {
    mockSignupLimit.mockResolvedValue({ success: false, unavailable: true });
    const result = await signupAction(validData);
    expect(result).toEqual({ error: 'ServiceUnavailable' });
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it('returns error if email is already in use', async () => {
    mockFindUnique.mockResolvedValue({ id: 'existing-user' });

    const result = await signupAction(validData);

    expect(result).toEqual({ error: 'Email already in use' });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('creates user, generates token, sends email, and redirects on success', async () => {
    mockFindUnique.mockResolvedValue(null);
    mockCreate.mockResolvedValue({ id: 'new-user' });
    mockSendEmail.mockResolvedValue(undefined);

    await expect(signupAction(validData)).rejects.toThrow('NEXT_REDIRECT');

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'alice@example.com',
          emailVerified: null,
        }),
      }),
    );
    expect(mockGenToken).toHaveBeenCalledWith('alice@example.com', 'pl');
    expect(mockSendEmail).toHaveBeenCalledWith('alice@example.com', 'mock-token', 'pl');
    expect(mockWritePending).toHaveBeenCalledWith('alice@example.com', { sent: true });
    expect(mockRedirect).toHaveBeenCalledWith('/pl/verify-email?sent=true');
  });

  it('deletes user and tokens if Resend fails', async () => {
    mockFindUnique.mockResolvedValue(null);
    mockCreate.mockResolvedValue({ id: 'new-user' });
    mockSendEmail.mockRejectedValue(new Error('Resend API error'));

    const result = await signupAction(validData);

    expect(mockDeleteTokens).toHaveBeenCalledWith('alice@example.com');
    expect(mockDelete).toHaveBeenCalledWith({ where: { email: 'alice@example.com' } });
    expect(result).toEqual({ error: 'Failed to send email, please try again' });
  });

  it('returns error for invalid input (Zod)', async () => {
    const result = await signupAction({
      firstName: '',
      lastName: '',
      email: 'bad',
      password: 'short',
    });
    expect(result).toEqual({ error: 'Invalid input' });
    expect(mockFindUnique).not.toHaveBeenCalled();
  });
});

const mockSignIn = signIn as ReturnType<typeof vi.fn>;

describe('loginAction', () => {
  it('returns the generic error instead of throwing for a malformed payload', async () => {
    const result = await loginAction({ password: 'x' } as unknown as LoginFormData);

    expect(result).toEqual({ error: 'Invalid credentials' });
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  it('signs in with the normalized email', async () => {
    mockSignIn.mockResolvedValue(undefined);

    await loginAction({ email: ' Anna@Example.COM ', password: 'pass' });

    expect(mockSignIn).toHaveBeenCalledWith(
      'credentials',
      expect.objectContaining({ email: 'anna@example.com' }),
    );
  });

  it('calls signIn with credentials and redirectTo /{locale}/catalog', async () => {
    mockSignIn.mockResolvedValue(undefined);

    const result = await loginAction({ email: 'a@b.com', password: 'pass' });

    expect(result).toBeUndefined();
    expect(mockSignIn).toHaveBeenCalledWith('credentials', {
      email: 'a@b.com',
      password: 'pass',
      redirectTo: '/pl/catalog',
    });
  });

  it('returns generic error for invalid credentials (AuthError without cause.err)', async () => {
    const authError = Object.assign(new Error('CredentialsSignin'), {
      type: 'CredentialsSignin',
      cause: undefined,
    });
    Object.setPrototypeOf(authError, (await import('next-auth')).AuthError.prototype);
    mockSignIn.mockRejectedValue(authError);

    const result = await loginAction({ email: 'a@b.com', password: 'wrong' });

    expect(result).toEqual({ error: 'Invalid credentials' });
  });

  it('remembers the unverified email in the cookie and returns only the error code', async () => {
    const authError = Object.assign(new Error('CredentialsSignin'), {
      type: 'CredentialsSignin',
      cause: { err: new Error(EMAIL_NOT_VERIFIED) },
    });
    Object.setPrototypeOf(authError, (await import('next-auth')).AuthError.prototype);
    mockSignIn.mockRejectedValue(authError);

    const result = await loginAction({ email: 'a@b.com', password: 'pass' });

    expect(result).toEqual({ error: EMAIL_NOT_VERIFIED });
    expect(mockWritePending).toHaveBeenCalledWith('a@b.com', { sent: false });
  });

  it('re-throws non-AuthError errors (e.g. NEXT_REDIRECT)', async () => {
    const redirectError = Object.assign(new Error('NEXT_REDIRECT'), { digest: 'NEXT_REDIRECT' });
    mockSignIn.mockRejectedValue(redirectError);

    await expect(loginAction({ email: 'a@b.com', password: 'pass' })).rejects.toThrow(
      'NEXT_REDIRECT',
    );
  });
});

describe('resendVerificationAction', () => {
  const unverified = { id: 'u1', emailVerified: null };

  beforeEach(() => {
    afterCallbacks.length = 0;
    mockSendEmail.mockResolvedValue(undefined);
  });

  it('redirects to invalid without touching the limiter for a non-string email', async () => {
    await expect(resendVerificationAction(42 as unknown as string)).rejects.toThrow(
      'NEXT_REDIRECT',
    );
    expect(mockRedirect).toHaveBeenCalledWith('/pl/verify-email?error=invalid');
    expect(mockResendLimit).not.toHaveBeenCalled();
  });

  it('redirects to invalid when called without an email and without a cookie', async () => {
    await expect(resendVerificationAction()).rejects.toThrow('NEXT_REDIRECT');
    expect(mockRedirect).toHaveBeenCalledWith('/pl/verify-email?error=invalid');
    expect(mockResendLimit).not.toHaveBeenCalled();
  });

  it('redirects to rate-limited when rate limit is exceeded', async () => {
    mockResendLimit.mockResolvedValue({ success: false });
    await expect(resendVerificationAction('alice@example.com')).rejects.toThrow('NEXT_REDIRECT');
    expect(mockRedirect).toHaveBeenCalledWith('/pl/verify-email?error=rate-limited');
  });

  it('redirects to unavailable when the rate limiter is unavailable', async () => {
    mockResendLimit.mockResolvedValue({ success: false, unavailable: true });
    await expect(resendVerificationAction('alice@example.com')).rejects.toThrow('NEXT_REDIRECT');
    expect(mockRedirect).toHaveBeenCalledWith('/pl/verify-email?error=unavailable');
  });

  it('answers before touching the account, so the response time says nothing about it', async () => {
    mockFindUnique.mockResolvedValue(unverified);

    await expect(resendVerificationAction(' Anna@Example.COM ')).rejects.toThrow('NEXT_REDIRECT');

    expect(mockResendLimit).toHaveBeenCalledWith('anna@example.com');
    expect(mockWritePending).toHaveBeenCalledWith('anna@example.com', { sent: true });
    expect(mockRedirect).toHaveBeenCalledWith('/pl/verify-email?sent=true');
    expect(mockFindUnique).not.toHaveBeenCalled();
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it('sends a new link after the response to an unverified account', async () => {
    mockFindUnique.mockResolvedValue(unverified);
    mockFindFirstToken.mockResolvedValue(null);

    await expect(resendVerificationAction('alice@example.com')).rejects.toThrow('NEXT_REDIRECT');
    await runAfter();

    expect(mockFindUnique).toHaveBeenCalledWith({ where: { email: 'alice@example.com' } });
    expect(mockDeleteTokens).toHaveBeenCalledWith('alice@example.com');
    expect(mockSendEmail).toHaveBeenCalledWith('alice@example.com', 'mock-token', 'pl');
  });

  it('uses the email from the cookie when called without one', async () => {
    mockReadPending.mockResolvedValueOnce({ email: 'alice@example.com', since: 1 });
    mockFindUnique.mockResolvedValue(unverified);
    mockFindFirstToken.mockResolvedValue(null);

    await expect(resendVerificationAction()).rejects.toThrow('NEXT_REDIRECT');
    await runAfter();

    expect(mockSendEmail).toHaveBeenCalledWith('alice@example.com', 'mock-token', 'pl');
  });

  it.each([
    ['unknown', null],
    ['already verified', { id: 'u1', emailVerified: new Date() }],
  ])('answers an %s email the same and sends nothing', async (_, user) => {
    mockFindUnique.mockResolvedValue(user);

    await expect(resendVerificationAction('someone@example.com')).rejects.toThrow('NEXT_REDIRECT');
    await runAfter();

    expect(mockRedirect).toHaveBeenCalledWith('/pl/verify-email?sent=true');
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it('does not send again within the cooldown', async () => {
    mockFindUnique.mockResolvedValue(unverified);
    mockFindFirstToken.mockResolvedValue({
      identifier: 'alice@example.com',
      createdAt: new Date(Date.now() - 10_000),
    });

    await expect(resendVerificationAction('alice@example.com')).rejects.toThrow('NEXT_REDIRECT');
    await runAfter();

    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it('allows resend if token was created more than 60s ago', async () => {
    mockFindUnique.mockResolvedValue(unverified);
    mockFindFirstToken.mockResolvedValue({
      identifier: 'alice@example.com',
      createdAt: new Date(Date.now() - 120_000),
    });

    await expect(resendVerificationAction('alice@example.com')).rejects.toThrow('NEXT_REDIRECT');
    await runAfter();

    expect(mockSendEmail).toHaveBeenCalled();
  });

  it('drops the unsent token and logs when sending fails, without surfacing it', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockFindUnique.mockResolvedValue(unverified);
    mockFindFirstToken.mockResolvedValue(null);
    mockSendEmail.mockRejectedValue(new Error('Resend error'));

    await expect(resendVerificationAction('alice@example.com')).rejects.toThrow('NEXT_REDIRECT');
    await expect(runAfter()).resolves.toBeUndefined();

    expect(mockRedirect).toHaveBeenCalledWith('/pl/verify-email?sent=true');
    expect(mockDeleteTokens).toHaveBeenLastCalledWith('alice@example.com');
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });
});

describe('checkEmailVerifiedAction', () => {
  const pending = { email: 'alice@example.com', since: 1_000 };

  it('returns false without a lookup when there is no pending cookie', async () => {
    await expect(checkEmailVerifiedAction()).resolves.toBe(false);
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it('returns true once the cookie email is verified after the flow started', async () => {
    mockReadPending.mockResolvedValueOnce(pending);
    mockFindUnique.mockResolvedValue({ emailVerified: new Date(2_000) });

    await expect(checkEmailVerifiedAction()).resolves.toBe(true);
    expect(mockFindUnique).toHaveBeenCalledWith({
      where: { email: 'alice@example.com' },
      select: { emailVerified: true },
    });
  });

  it('returns false for an account verified before the flow started, so it reveals nothing', async () => {
    mockReadPending.mockResolvedValueOnce(pending);
    mockFindUnique.mockResolvedValue({ emailVerified: new Date(500) });
    await expect(checkEmailVerifiedAction()).resolves.toBe(false);
  });

  it.each([
    ['unverified', { emailVerified: null }],
    ['unknown', null],
  ])('returns false for an %s account', async (_, user) => {
    mockReadPending.mockResolvedValueOnce(pending);
    mockFindUnique.mockResolvedValue(user);
    await expect(checkEmailVerifiedAction()).resolves.toBe(false);
  });

  it('returns false without a lookup when rate limited', async () => {
    mockReadPending.mockResolvedValueOnce(pending);
    mockEmailStatusLimit.mockResolvedValue({ success: false });

    await expect(checkEmailVerifiedAction()).resolves.toBe(false);
    expect(mockFindUnique).not.toHaveBeenCalled();
  });
});

describe('forgotPasswordAction', () => {
  it('returns { sent: true } silently when rate limit is exceeded', async () => {
    mockForgotPasswordLimit.mockResolvedValue({ success: false });

    const result = await forgotPasswordAction('user@example.com');

    expect(result).toEqual({ sent: true });
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it('returns ServiceUnavailable instead of { sent: true } when the rate limiter is unavailable', async () => {
    mockForgotPasswordLimit.mockResolvedValue({ success: false, unavailable: true });

    const result = await forgotPasswordAction('user@example.com');

    expect(result).toEqual({ error: 'ServiceUnavailable' });
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it('returns { sent: true } and does nothing when email not found', async () => {
    mockFindUnique.mockResolvedValue(null);

    const result = await forgotPasswordAction('nobody@example.com');

    expect(result).toEqual({ sent: true });
    expect(mockGenResetToken).not.toHaveBeenCalled();
    expect(mockSendResetEmail).not.toHaveBeenCalled();
  });

  it('returns { sent: true } and does nothing for OAuth user (no password)', async () => {
    mockFindUnique.mockResolvedValue({ id: 'u1', password: null });

    const result = await forgotPasswordAction('oauth@example.com');

    expect(result).toEqual({ sent: true });
    expect(mockGenResetToken).not.toHaveBeenCalled();
  });

  it('deletes old tokens, generates new token, sends email, returns { sent: true }', async () => {
    mockFindUnique.mockResolvedValue({ id: 'u1', password: 'hashed' });
    mockSendResetEmail.mockResolvedValue(undefined);

    const result = await forgotPasswordAction('user@example.com');

    expect(mockDeleteResetTokensByEmail).toHaveBeenCalledWith('user@example.com');
    expect(mockGenResetToken).toHaveBeenCalledWith('user@example.com', 'pl');
    expect(mockSendResetEmail).toHaveBeenCalledWith('user@example.com', 'reset-token-uuid', 'pl');
    expect(result).toEqual({ sent: true });
  });

  it('deletes token and returns { sent: true } even when email sending fails', async () => {
    mockFindUnique.mockResolvedValue({ id: 'u1', password: 'hashed' });
    mockSendResetEmail.mockRejectedValue(new Error('Resend down'));

    const result = await forgotPasswordAction('user@example.com');

    expect(mockDeleteResetToken).toHaveBeenCalledWith('reset-token-uuid');
    expect(result).toEqual({ sent: true });
  });

  it('looks up and emails the normalized address', async () => {
    mockFindUnique.mockResolvedValue({ id: 'u1', password: 'hashed' });

    await forgotPasswordAction(' User@Example.com ');

    expect(mockFindUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { email: 'user@example.com' } }),
    );
    expect(mockSendResetEmail).toHaveBeenCalledWith('user@example.com', 'reset-token-uuid', 'pl');
  });

  it('returns error for invalid email format', async () => {
    const result = await forgotPasswordAction('not-an-email');
    expect(result).toEqual({ error: 'Invalid email' });
    expect(mockFindUnique).not.toHaveBeenCalled();
  });
});

describe('resetPasswordAction', () => {
  it('returns TooManyRequests without touching the token when rate limited', async () => {
    mockResetPasswordLimit.mockResolvedValue({ success: false });

    const result = await resetPasswordAction('valid-token', 'NewPass1!');

    expect(result).toEqual({ error: 'TooManyRequests' });
    expect(mockFindResetToken).not.toHaveBeenCalled();
  });

  it('returns ServiceUnavailable when the rate limiter is unavailable', async () => {
    mockResetPasswordLimit.mockResolvedValue({ success: false, unavailable: true });

    const result = await resetPasswordAction('valid-token', 'NewPass1!');

    expect(result).toEqual({ error: 'ServiceUnavailable' });
    expect(mockFindResetToken).not.toHaveBeenCalled();
  });

  it('returns { error: "invalid" } when token not found', async () => {
    mockFindResetToken.mockResolvedValue(null);

    const result = await resetPasswordAction('missing-token', 'NewPass1!');

    expect(result).toEqual({ error: 'invalid' });
    expect(mockUserUpdateMany).not.toHaveBeenCalled();
  });

  it('returns { error: "expired" } when token is expired', async () => {
    mockFindResetToken.mockResolvedValue({
      id: '1',
      email: 'user@example.com',
      token: 'old-token',
      expiresAt: new Date(Date.now() - 1000),
    });

    const result = await resetPasswordAction('old-token', 'NewPass1!');

    expect(result).toEqual({ error: 'expired' });
    expect(mockUserUpdateMany).not.toHaveBeenCalled();
  });

  it('returns error for invalid password (fails complexity)', async () => {
    mockFindResetToken.mockResolvedValue({
      id: '1',
      email: 'user@example.com',
      token: 'valid-token',
      expiresAt: new Date(Date.now() + 60_000),
    });

    const result = await resetPasswordAction('valid-token', 'weakpassword');

    expect(result).toEqual({ error: 'Invalid password' });
    expect(mockUserUpdateMany).not.toHaveBeenCalled();
  });

  it('updates password and deletes all reset tokens in one transaction, then redirects', async () => {
    mockFindResetToken.mockResolvedValue({
      id: '1',
      email: 'user@example.com',
      token: 'valid-token',
      expiresAt: new Date(Date.now() + 60_000),
      locale: 'pl',
    });
    mockUserUpdateMany.mockReturnValue('update-op');
    mockDeleteManyResetTokens.mockReturnValue('delete-op');
    mockTransaction.mockResolvedValue([{ count: 1 }, { count: 1 }]);

    await expect(resetPasswordAction('valid-token', 'NewPass1!')).rejects.toThrow('NEXT_REDIRECT');

    expect(mockUserUpdateMany).toHaveBeenCalledWith({
      where: { email: 'user@example.com' },
      data: { password: 'hashed_pw', passwordChangedAt: expect.any(Date) },
    });
    expect(mockDeleteManyResetTokens).toHaveBeenCalledWith({
      where: { email: 'user@example.com' },
    });
    expect(mockTransaction).toHaveBeenCalledWith(['update-op', 'delete-op']);
    expect(mockRedirect).toHaveBeenCalledWith('/pl/login?reset=true');
  });

  it('returns invalid instead of throwing when the account no longer exists', async () => {
    mockFindResetToken.mockResolvedValue({
      id: '1',
      email: 'gone@example.com',
      token: 'valid-token',
      expiresAt: new Date(Date.now() + 60_000),
      locale: 'pl',
    });
    mockTransaction.mockResolvedValue([{ count: 0 }, { count: 1 }]);

    await expect(resetPasswordAction('valid-token', 'NewPass1!')).resolves.toEqual({
      error: 'invalid',
    });
    expect(mockRedirect).not.toHaveBeenCalled();
  });
});

describe('signInWithOAuthAction', () => {
  beforeEach(() => {
    mockSignIn.mockResolvedValue(undefined);
  });

  it('calls signIn with google and locale-prefixed catalog redirectTo', async () => {
    await signInWithOAuthAction('google');
    expect(mockSignIn).toHaveBeenCalledWith('google', { redirectTo: '/pl/catalog' });
  });

  it('preserves a safe relative callbackUrl', async () => {
    await signInWithOAuthAction('google', '/pl/profile');
    expect(mockSignIn).toHaveBeenCalledWith('google', { redirectTo: '/pl/profile' });
  });

  it('strips an external http callbackUrl to locale fallback', async () => {
    await signInWithOAuthAction('google', 'https://evil.com/steal');
    expect(mockSignIn).toHaveBeenCalledWith('google', { redirectTo: '/pl/catalog' });
  });

  it('strips a protocol-relative callbackUrl to locale fallback', async () => {
    await signInWithOAuthAction('google', '//evil.com');
    expect(mockSignIn).toHaveBeenCalledWith('google', { redirectTo: '/pl/catalog' });
  });

  it('strips an empty string callbackUrl to locale fallback', async () => {
    await signInWithOAuthAction('google', '');
    expect(mockSignIn).toHaveBeenCalledWith('google', { redirectTo: '/pl/catalog' });
  });
});
