'use server';
import bcrypt from 'bcryptjs';
import { revalidatePath } from 'next/cache';
import { getLocale } from 'next-intl/server';
import { z } from 'zod';

import { applyPasswordComplexity } from '@/features/auth/lib/validation';
import { redirect } from '@/i18n/navigation';
import { checkedLocale, locales } from '@/i18n/routing';
import { auth } from '@/shared/lib/auth';
import { cloudinary } from '@/shared/lib/cloudinary';
import { TOO_MANY_REQUESTS } from '@/shared/lib/error-codes';
import { isImageBuffer } from '@/shared/lib/image-buffer';
import { localizeMove, localizeTag } from '@/shared/lib/localize';
import { BCRYPT_COST } from '@/shared/lib/password-hash';
import { prisma } from '@/shared/lib/prisma';
import { avatarUploadRatelimit } from '@/shared/lib/ratelimit';
import { signedInBeforePasswordChange } from '@/shared/lib/session-freshness';
import { getActiveSessionUser } from '@/shared/lib/session-user';
import type { LearnStatus } from '@/shared/types';

import { computeNewStreak, resolveStreakDay } from './lib/streak';
import { profileSchema } from './lib/validation';
import type { FavouriteWithMove, ProgressWithMove } from './types';

async function requireAuth() {
  const user = await getActiveSessionUser();
  if (!user) {
    // A thrown error from a client-side call (e.g. favourites) lands in error.tsx, so a blocked
    // user is sent to the public catalog instead, matching the profile layout.
    return redirect({ href: '/catalog', locale: checkedLocale(await getLocale()) });
  }
  return user.id;
}

// Pages live under `/[locale]/…`, so an unprefixed path like `/profile` matches nothing.
function revalidateLocalized(path: string) {
  for (const locale of locales) revalidatePath(`/${locale}${path}`);
}

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(100).superRefine(applyPasswordComplexity),
});

export async function getUserProgressAction(status?: LearnStatus): Promise<ProgressWithMove[]> {
  const [userId, locale] = await Promise.all([requireAuth(), getLocale().then(checkedLocale)]);
  const results = await prisma.userProgress.findMany({
    where: { userId, ...(status ? { status } : {}) },
    include: { move: true },
  });
  return results.map((p) => ({
    ...p,
    move: localizeMove(p.move, locale),
  }));
}

export async function updateProgressAction(moveId: string, status: LearnStatus) {
  const userId = await requireAuth();
  const result = await prisma.userProgress.upsert({
    where: { userId_moveId: { userId, moveId } },
    create: { userId, moveId, status },
    update: { status },
  });
  revalidateLocalized('/profile');
  revalidateLocalized('/profile/progress');
  revalidateLocalized('/moves/' + moveId);
  return result;
}

export async function removeProgressAction(moveId: string) {
  const userId = await requireAuth();
  await prisma.userProgress.deleteMany({ where: { userId, moveId } });
  revalidateLocalized('/profile');
  revalidateLocalized('/profile/progress');
  revalidateLocalized('/moves/' + moveId);
}

export async function updateProfileAction(data: {
  firstName: string;
  lastName: string;
  location?: string | null;
}) {
  const userId = await requireAuth();
  const parsed = profileSchema.safeParse(data);
  if (!parsed.success) return { success: false as const, error: 'Invalid input' };

  const updateData: { firstName: string; lastName: string; location?: string | null } = {
    firstName: parsed.data.firstName,
    lastName: parsed.data.lastName,
  };
  if (parsed.data.location !== undefined) updateData.location = parsed.data.location;

  await prisma.user.update({ where: { id: userId }, data: updateData });
  revalidatePath('/', 'layout');
  return { success: true as const };
}

export async function uploadAvatarAction(formData: FormData) {
  const userId = await requireAuth();
  const limit = await avatarUploadRatelimit.limit(userId);
  if (!limit.success) return { success: false as const, error: TOO_MANY_REQUESTS };
  const file = formData.get('avatar') as File | null;
  if (!file) return { success: false as const, error: 'No file provided' };
  if (!file.type.startsWith('image/'))
    return { success: false as const, error: 'Only image files are allowed' };
  if (file.size > 5 * 1024 * 1024)
    return { success: false as const, error: 'File size must be under 5MB' };

  const buffer = Buffer.from(await file.arrayBuffer());
  if (!isImageBuffer(buffer))
    return { success: false as const, error: 'Only image files are allowed' };
  const result = await new Promise<{ secure_url: string }>((resolve, reject) => {
    cloudinary.uploader
      .upload_stream(
        { folder: 'pole-dance-catalog/avatars', public_id: `user-${userId}`, overwrite: true },
        (error, res) => {
          if (error || !res) reject(error ?? new Error('Upload failed'));
          else resolve(res as { secure_url: string });
        },
      )
      .end(buffer);
  });

  await prisma.user.update({ where: { id: userId }, data: { image: result.secure_url } });
  revalidatePath('/', 'layout');
  return { success: true as const, imageUrl: result.secure_url };
}

export async function removeAvatarAction() {
  const userId = await requireAuth();
  await prisma.user.update({ where: { id: userId }, data: { image: null } });
  revalidatePath('/', 'layout');
  return { success: true as const };
}

export async function changePasswordAction(data: { currentPassword: string; newPassword: string }) {
  const userId = await requireAuth();
  const parsed = changePasswordSchema.safeParse(data);
  if (!parsed.success) return { success: false as const, error: 'Invalid input' };

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { password: true },
  });
  if (!user?.password)
    return { success: false as const, error: 'Password change is not available' };

  const valid = await bcrypt.compare(parsed.data.currentPassword, user.password);
  if (!valid) return { success: false as const, error: 'Current password is incorrect' };

  const hashed = await bcrypt.hash(parsed.data.newPassword, BCRYPT_COST);
  await prisma.user.update({ where: { id: userId }, data: { password: hashed } });
  return { success: true as const };
}

export async function addFavouriteAction(moveId: string) {
  const userId = await requireAuth();
  await prisma.userFavourite.upsert({
    where: { userId_moveId: { userId, moveId } },
    create: { userId, moveId },
    update: {},
  });
  revalidateLocalized('/profile/favourite-moves');
  revalidateLocalized('/profile');
  revalidateLocalized('/moves/' + moveId);
  return { success: true as const };
}

export async function removeFavouriteAction(moveId: string) {
  const userId = await requireAuth();
  await prisma.userFavourite.deleteMany({
    where: { userId, moveId },
  });
  revalidateLocalized('/profile/favourite-moves');
  revalidateLocalized('/profile');
  revalidateLocalized('/moves/' + moveId);
  return { success: true as const };
}

export async function getUserFavouritesAction(): Promise<FavouriteWithMove[]> {
  const [userId, locale] = await Promise.all([requireAuth(), getLocale().then(checkedLocale)]);
  const results = await prisma.userFavourite.findMany({
    where: { userId },
    include: { move: { include: { tags: true } } },
    orderBy: { createdAt: 'desc' },
  });
  return results.map((f) => ({
    ...f,
    move: {
      ...localizeMove(f.move, locale),
      tags: f.move.tags.map((tag) => localizeTag(tag, locale)),
    },
  }));
}

export async function getProfileUserAction() {
  const userId = await requireAuth();
  return prisma.user.findUnique({
    where: { id: userId },
    select: {
      firstName: true,
      lastName: true,
      username: true,
      image: true,
      location: true,
      createdAt: true,
    },
  });
}

export async function getProfileSettingsAction() {
  const userId = await requireAuth();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { firstName: true, lastName: true, image: true, location: true, password: true },
  });
  if (!user) return null;
  const { password, ...profile } = user;
  return { ...profile, hasPassword: password != null };
}

export async function getProfileStatsAction() {
  const userId = await requireAuth();
  const [masteredCount, favouritesCount] = await Promise.all([
    prisma.userProgress.count({ where: { userId, status: 'LEARNED' } }),
    prisma.userFavourite.count({ where: { userId } }),
  ]);
  return { masteredCount, favouritesCount };
}

export async function getProfileOverviewAction() {
  const [userId, locale] = await Promise.all([requireAuth(), getLocale().then(checkedLocale)]);
  const [progressGroups, currentlyLearning, favouritesPreview, favouritesCount, user] =
    await Promise.all([
      prisma.userProgress.groupBy({ by: ['status'], where: { userId }, _count: true }),
      prisma.userProgress.findMany({
        where: { userId, status: 'IN_PROGRESS' },
        include: { move: { include: { tags: true } } },
        orderBy: { id: 'desc' },
      }),
      prisma.userFavourite.findMany({
        where: { userId },
        include: { move: { include: { tags: true } } },
        orderBy: { createdAt: 'desc' },
        take: 6,
      }),
      prisma.userFavourite.count({ where: { userId } }),
      prisma.user.findUnique({
        where: { id: userId },
        select: {
          firstName: true,
          lastName: true,
          username: true,
          image: true,
          location: true,
          createdAt: true,
          currentStreak: true,
          longestStreak: true,
        },
      }),
    ]);

  const breakdown = { learned: 0, inProgress: 0, wantToLearn: 0 };
  for (const g of progressGroups) {
    if (g.status === 'LEARNED') breakdown.learned = g._count;
    if (g.status === 'IN_PROGRESS') breakdown.inProgress = g._count;
    if (g.status === 'WANT_TO_LEARN') breakdown.wantToLearn = g._count;
  }

  return {
    user,
    stats: {
      masteredCount: breakdown.learned,
      inProgressCount: breakdown.inProgress,
      favouritesCount,
    },
    breakdown,
    currentlyLearning: currentlyLearning.map((p) => ({
      ...p,
      move: {
        ...localizeMove(p.move, locale),
        tags: p.move.tags.map((tag) => localizeTag(tag, locale)),
      },
    })),
    favouritesPreview: favouritesPreview.map((f) => ({
      ...f,
      move: {
        ...localizeMove(f.move, locale),
        tags: f.move.tags.map((tag) => localizeTag(tag, locale)),
      },
    })),
  };
}

// The day comes from server time; the client only names its zone, and zone changes can't shift the day.
export async function recordStreakActivityAction(timezone: string): Promise<void> {
  try {
    // silent no-op (not requireAuth) — this fire-and-forget action must never throw
    const session = await auth();
    const userId = session?.user?.id;
    if (!userId) return;

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        lastActiveDate: true,
        currentStreak: true,
        longestStreak: true,
        timezone: true,
        blockedAt: true,
        passwordChangedAt: true,
      },
    });
    if (!user || user.blockedAt) return;
    if (signedInBeforePasswordChange(session.user?.authTime, user.passwordChangedAt)) return;

    const day = resolveStreakDay(timezone, user.timezone);
    if (!day) return;
    const { today } = day;

    const update = computeNewStreak(
      user.lastActiveDate,
      today,
      user.currentStreak,
      user.longestStreak,
    );

    const tzChanged = user.timezone !== day.timezone;
    if (!update.shouldUpdate && !tzChanged) return;

    await prisma.user.update({
      where: { id: userId },
      data: {
        lastActiveDate: update.shouldUpdate ? today : user.lastActiveDate,
        currentStreak: update.newCurrentStreak,
        longestStreak: update.newLongestStreak,
        timezone: day.timezone,
      },
    });

    if (update.shouldUpdate) {
      revalidateLocalized('/profile');
    }
  } catch (err) {
    console.error('[streak] activity record failed:', err);
  }
}
