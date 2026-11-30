'use server';
import bcrypt from 'bcryptjs';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { AuthError } from 'next-auth';
import { getLocale } from 'next-intl/server';
import { z } from 'zod';

import { checkedLocale, defaultLocale } from '@/i18n/routing';
import type { Locale } from '@/i18n/routing';
import { signIn } from '@/shared/lib/auth';
import { getClientIp } from '@/shared/lib/client-ip';
import {
  EMAIL_NOT_VERIFIED,
  SERVICE_UNAVAILABLE,
  TOO_MANY_REQUESTS,
} from '@/shared/lib/error-codes';
import { BCRYPT_COST } from '@/shared/lib/password-hash';
import { prisma } from '@/shared/lib/prisma';
import {
  emailStatusRatelimit,
  forgotPasswordRatelimit,
  resendRatelimit,
  resetPasswordRatelimit,
  signupRatelimit,
} from '@/shared/lib/ratelimit';

import { RESEND_COOLDOWN_MS } from './lib/cooldown-config';
import { sendVerificationEmail } from './lib/email';
import { readPendingVerification, writePendingVerification } from './lib/pending-verification';
import { sendPasswordResetEmail } from './lib/reset-email';
import {
  generateResetToken,
  deleteResetTokensByEmail,
  findResetToken,
  deleteResetToken,
} from './lib/reset-tokens';
import { generateVerificationToken, deleteUserTokens } from './lib/tokens';
import { applyPasswordComplexity, emailSchema, loginSchema, signupSchema } from './lib/validation';
import type { SignupFormData, LoginFormData } from './lib/validation';

export async function signupAction(data: SignupFormData) {
  const ip = getClientIp(await headers());
  const limit = await signupRatelimit.limit(ip);
  if (limit.unavailable) return { error: SERVICE_UNAVAILABLE };
  if (!limit.success) return { error: TOO_MANY_REQUESTS };

  const parsed = signupSchema.safeParse(data);
  if (!parsed.success) return { error: 'Invalid input' };

  const existing = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  if (existing) return { error: 'Email already in use' };

  const locale = checkedLocale(await getLocale());

  const hashed = await bcrypt.hash(parsed.data.password, BCRYPT_COST);
  await prisma.user.create({
    data: {
      firstName: parsed.data.firstName,
      lastName: parsed.data.lastName,
      email: parsed.data.email,
      password: hashed,
      location: parsed.data.location ?? null,
      emailVerified: null,
    },
  });

  const token = await generateVerificationToken(parsed.data.email, locale);

  try {
    await sendVerificationEmail(parsed.data.email, token, locale);
  } catch {
    await deleteUserTokens(parsed.data.email);
    await prisma.user.delete({ where: { email: parsed.data.email } });
    return { error: 'Failed to send email, please try again' };
  }

  await writePendingVerification(parsed.data.email, { sent: true });
  redirect(`/${locale}/verify-email?sent=true`);
}

export async function loginAction(data: LoginFormData) {
  // Server actions can be called with any payload, so malformed input gets the usual error, not a 500.
  const parsed = loginSchema.safeParse(data);
  if (!parsed.success) return { error: 'Invalid credentials' };
  const { email, password } = parsed.data;
  const locale = checkedLocale(await getLocale());
  try {
    await signIn('credentials', {
      email,
      password,
      redirectTo: `/${locale}/catalog`,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      const cause = error.cause as { err?: Error } | undefined;
      const message = cause?.err?.message ?? 'Invalid credentials';
      if (message === EMAIL_NOT_VERIFIED) {
        // authorize only says this after a correct password, so the email can go to /verify-email.
        await writePendingVerification(email, { sent: false });
      }
      return { error: message };
    }
    throw error;
  }
}

async function sendVerificationIfPending(email: string, locale: Locale) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (user?.emailVerified !== null) return;
  const existing = await prisma.verificationToken.findFirst({ where: { identifier: email } });
  if (existing && Date.now() - existing.createdAt.getTime() < RESEND_COOLDOWN_MS) return;

  await deleteUserTokens(email);
  const token = await generateVerificationToken(email, locale);
  try {
    await sendVerificationEmail(email, token, locale);
  } catch (err) {
    console.error('[resendVerificationAction] email send failed:', err);
    await deleteUserTokens(email);
  }
}

/**
 * Re-sends the link for `rawEmail` (typed on the expired screen) or the cookie's email. The account is
 * only looked up after the response, so neither the answer nor its timing tells accounts apart.
 */
export async function resendVerificationAction(rawEmail?: string) {
  const locale = checkedLocale(await getLocale());
  const parsed = emailSchema.safeParse(
    rawEmail === undefined ? (await readPendingVerification())?.email : rawEmail,
  );
  if (!parsed.success) redirect(`/${locale}/verify-email?error=invalid`);
  const email = parsed.data;
  const limit = await resendRatelimit.limit(email);
  if (limit.unavailable) redirect(`/${locale}/verify-email?error=unavailable`);
  if (!limit.success) redirect(`/${locale}/verify-email?error=rate-limited`);

  await writePendingVerification(email, { sent: true });
  after(() => sendVerificationIfPending(email, locale));
  redirect(`/${locale}/verify-email?sent=true`);
}

// Only a verification after this browser started waiting counts, so a typed-in address of an old account reads `false`.
export async function checkEmailVerifiedAction(): Promise<boolean> {
  const pending = await readPendingVerification();
  if (!pending) return false;
  const { success } = await emailStatusRatelimit.limit(getClientIp(await headers()));
  if (!success) return false;

  const user = await prisma.user.findUnique({
    where: { email: pending.email },
    select: { emailVerified: true },
  });
  return !!user?.emailVerified && user.emailVerified.getTime() >= pending.since;
}

const forgotPasswordSchema = z.object({ email: emailSchema });

const resetPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(100)
  .superRefine(applyPasswordComplexity);

export async function forgotPasswordAction(
  email: string,
): Promise<{ sent: true } | { error: string }> {
  const ip = getClientIp(await headers());
  const limit = await forgotPasswordRatelimit.limit(ip);
  // Unlike the silent rate-limit path, this leaks nothing about the account: it fails before any lookup.
  if (limit.unavailable) return { error: SERVICE_UNAVAILABLE };
  if (!limit.success) return { sent: true };

  const parsed = forgotPasswordSchema.safeParse({ email });
  if (!parsed.success) return { error: 'Invalid email' };

  const { email: normalizedEmail } = parsed.data;
  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true, password: true },
  });

  if (!user || user.password === null) return { sent: true };

  const locale = checkedLocale(await getLocale());

  await deleteResetTokensByEmail(normalizedEmail);
  const token = await generateResetToken(normalizedEmail, locale);

  try {
    await sendPasswordResetEmail(normalizedEmail, token, locale);
  } catch (err) {
    console.error('[forgotPasswordAction] email send failed:', err);
    await deleteResetToken(token);
    // intentional: return { sent: true } to prevent user enumeration
  }

  return { sent: true };
}

export async function resetPasswordAction(
  token: string,
  newPassword: string,
): Promise<{ error: string }> {
  const limit = await resetPasswordRatelimit.limit(getClientIp(await headers()));
  if (limit.unavailable) return { error: SERVICE_UNAVAILABLE };
  if (!limit.success) return { error: TOO_MANY_REQUESTS };

  const passwordResult = resetPasswordSchema.safeParse(newPassword);
  if (!passwordResult.success) return { error: 'Invalid password' };

  const record = await findResetToken(token);
  if (!record) return { error: 'invalid' };
  if (record.expiresAt < new Date()) return { error: 'expired' };

  const tokenLocale = (record.locale ?? defaultLocale) as Locale;

  const hashed = await bcrypt.hash(newPassword, BCRYPT_COST);
  // Many-variants don't throw: a double submit finds no token, and a deleted account updates no row.
  const [updated] = await prisma.$transaction([
    prisma.user.updateMany({
      where: { email: record.email },
      data: { password: hashed, passwordChangedAt: new Date() },
    }),
    prisma.passwordResetToken.deleteMany({ where: { email: record.email } }),
  ]);
  if (updated.count === 0) return { error: 'invalid' };

  redirect(`/${tokenLocale}/login?reset=true`);
}

export async function signInWithOAuthAction(provider: 'google' | 'facebook', callbackUrl?: string) {
  const locale = checkedLocale(await getLocale());
  const safeFallback = `/${locale}/catalog`;
  const redirectTo =
    callbackUrl && callbackUrl.startsWith('/') && !callbackUrl.startsWith('//')
      ? callbackUrl
      : safeFallback;
  await signIn(provider, { redirectTo });
}
