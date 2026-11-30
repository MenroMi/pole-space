import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/i18n/navigation', () => ({
  redirect: vi.fn(() => {
    throw new Error('NEXT_REDIRECT');
  }),
}));
vi.mock('next-intl/server', () => ({ getLocale: vi.fn(async () => 'pl') }));

vi.mock('@/shared/lib/localize', () => ({
  localizeMove: vi.fn((m: unknown) => m),
  localizeTag: vi.fn((t: unknown) => t),
}));

vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    userProgress: {
      findMany: vi.fn(),
      upsert: vi.fn(),
      deleteMany: vi.fn(),
      count: vi.fn(),
      groupBy: vi.fn(),
    },
    userFavourite: {
      upsert: vi.fn(),
      deleteMany: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
    },
    user: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock('@/shared/lib/auth', () => ({
  auth: vi.fn(),
}));

// Keeps prisma.user.findUnique free for profile data: by default an authenticated
// session is an active user; DB-revocation cases override with mockResolvedValueOnce(null).
vi.mock('@/shared/lib/session-user', async () => {
  const { auth } = await import('@/shared/lib/auth');
  return {
    getActiveSessionUser: vi.fn(async () => {
      const s = (await auth()) as { user?: { id?: string } } | null;
      return s?.user?.id ? { id: s.user.id, role: 'USER' } : null;
    }),
  };
});

vi.mock('bcryptjs', () => ({
  default: {
    compare: vi.fn(),
    hash: vi.fn(),
  },
}));

vi.mock('@/shared/lib/ratelimit', () => ({
  avatarUploadRatelimit: { limit: vi.fn(async () => ({ success: true })) },
}));

vi.mock('@/shared/lib/cloudinary', () => ({
  cloudinary: {
    uploader: {
      upload_stream: vi.fn(),
    },
  },
}));

import { auth } from '@/shared/lib/auth';
import { redirect } from '@/i18n/navigation';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/shared/lib/prisma';
import bcrypt from 'bcryptjs';
import { cloudinary } from '@/shared/lib/cloudinary';
import { getActiveSessionUser } from '@/shared/lib/session-user';
import { avatarUploadRatelimit } from '@/shared/lib/ratelimit';
import { TOO_MANY_REQUESTS } from '@/shared/lib/error-codes';
import { BCRYPT_COST } from '@/shared/lib/password-hash';

const mockRevalidatePath = revalidatePath as ReturnType<typeof vi.fn>;

import {
  getUserProgressAction,
  updateProgressAction,
  removeProgressAction,
  updateProfileAction,
  changePasswordAction,
  uploadAvatarAction,
  removeAvatarAction,
  addFavouriteAction,
  removeFavouriteAction,
  getUserFavouritesAction,
  getProfileUserAction,
  getProfileSettingsAction,
  getProfileStatsAction,
  getProfileOverviewAction,
  recordStreakActivityAction,
} from './actions';

const mockAuth = auth as ReturnType<typeof vi.fn>;
const mockGetActiveSessionUser = getActiveSessionUser as ReturnType<typeof vi.fn>;
const mockFindMany = prisma.userProgress.findMany as ReturnType<typeof vi.fn>;
const mockUpsert = prisma.userProgress.upsert as ReturnType<typeof vi.fn>;
const mockProgressDeleteMany = prisma.userProgress.deleteMany as ReturnType<typeof vi.fn>;
const mockUserFindUnique = prisma.user.findUnique as ReturnType<typeof vi.fn>;
const mockUserUpdate = prisma.user.update as ReturnType<typeof vi.fn>;
const mockFavouriteUpsert = prisma.userFavourite.upsert as ReturnType<typeof vi.fn>;
const mockFavouriteDeleteMany = prisma.userFavourite.deleteMany as ReturnType<typeof vi.fn>;
const mockFavouriteFindMany = prisma.userFavourite.findMany as ReturnType<typeof vi.fn>;
const mockProgressCount = prisma.userProgress.count as ReturnType<typeof vi.fn>;
const mockProgressGroupBy = prisma.userProgress.groupBy as ReturnType<typeof vi.fn>;
const mockFavouriteCount = prisma.userFavourite.count as ReturnType<typeof vi.fn>;
const mockBcryptCompare = bcrypt.compare as ReturnType<typeof vi.fn>;
const mockBcryptHash = bcrypt.hash as ReturnType<typeof vi.fn>;
const mockUploadStream = cloudinary.uploader.upload_stream as ReturnType<typeof vi.fn>;

const mockAvatarLimit = avatarUploadRatelimit.limit as ReturnType<typeof vi.fn>;

const session = { user: { id: 'user-123' } };
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...Array(16).fill(0)]);

beforeEach(() => vi.clearAllMocks());

describe('requireAuth DB revocation', () => {
  it('redirects to the catalog when the user is blocked or deleted despite a valid JWT', async () => {
    mockAuth.mockResolvedValue(session);
    mockGetActiveSessionUser.mockResolvedValueOnce(null);
    await expect(updateProgressAction('move-1', 'IN_PROGRESS')).rejects.toThrow('NEXT_REDIRECT');
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it('blocks profile writes for a revoked user', async () => {
    mockAuth.mockResolvedValue(session);
    mockGetActiveSessionUser.mockResolvedValueOnce(null);
    await expect(addFavouriteAction('move-1')).rejects.toThrow('NEXT_REDIRECT');
    expect(mockFavouriteUpsert).not.toHaveBeenCalled();
    expect(redirect).toHaveBeenCalledWith({ href: '/catalog', locale: 'pl' });
  });
});

describe('getUserProgressAction', () => {
  it('redirects when not authenticated', async () => {
    mockAuth.mockResolvedValue(null);
    await expect(getUserProgressAction()).rejects.toThrow('NEXT_REDIRECT');
    expect(mockFindMany).not.toHaveBeenCalled();
  });

  it('returns progress for the authenticated user', async () => {
    mockAuth.mockResolvedValue(session);
    mockFindMany.mockResolvedValue([{ id: 'progress-1' }]);
    const result = await getUserProgressAction();
    expect(mockFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'user-123' } }),
    );
    expect(result).toEqual([{ id: 'progress-1' }]);
  });

  it('filters by status when status param is provided', async () => {
    mockAuth.mockResolvedValue(session);
    mockFindMany.mockResolvedValue([{ id: 'progress-2' }]);
    await getUserProgressAction('IN_PROGRESS');
    expect(mockFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'user-123', status: 'IN_PROGRESS' } }),
    );
  });
});

describe('updateProgressAction', () => {
  it('redirects when not authenticated', async () => {
    mockAuth.mockResolvedValue(null);
    await expect(updateProgressAction('move-1', 'IN_PROGRESS')).rejects.toThrow('NEXT_REDIRECT');
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it('upserts progress using session userId', async () => {
    mockAuth.mockResolvedValue(session);
    mockUpsert.mockResolvedValue({ id: 'progress-1' });
    const result = await updateProgressAction('move-1', 'IN_PROGRESS');
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId_moveId: { userId: 'user-123', moveId: 'move-1' } },
        create: expect.objectContaining({
          userId: 'user-123',
          moveId: 'move-1',
          status: 'IN_PROGRESS',
        }),
      }),
    );
    expect(result).toEqual({ id: 'progress-1' });
  });

  it('revalidates /profile, /profile/progress, and /moves/[id]', async () => {
    mockAuth.mockResolvedValue(session);
    mockUpsert.mockResolvedValue({ id: 'progress-1' });
    await updateProgressAction('move-1', 'IN_PROGRESS');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/pl/profile');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/en/profile');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/pl/moves/move-1');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/en/moves/move-1');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/pl/profile/progress');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/en/profile/progress');
  });
});

describe('removeProgressAction', () => {
  it('redirects when not authenticated', async () => {
    mockAuth.mockResolvedValue(null);
    await expect(removeProgressAction('move-1')).rejects.toThrow('NEXT_REDIRECT');
    expect(mockProgressDeleteMany).not.toHaveBeenCalled();
  });

  it('deletes progress record for the authenticated user', async () => {
    mockAuth.mockResolvedValue(session);
    await removeProgressAction('move-1');
    expect(mockProgressDeleteMany).toHaveBeenCalledWith({
      where: { userId: 'user-123', moveId: 'move-1' },
    });
  });

  it('revalidates /profile, /profile/progress, and /moves/[id]', async () => {
    mockAuth.mockResolvedValue(session);
    await removeProgressAction('move-1');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/pl/profile');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/en/profile');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/pl/moves/move-1');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/en/moves/move-1');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/pl/profile/progress');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/en/profile/progress');
  });
});

describe('updateProfileAction', () => {
  it('redirects when not authenticated', async () => {
    mockAuth.mockResolvedValue(null);
    await expect(updateProfileAction({ firstName: 'Alice', lastName: 'Pole' })).rejects.toThrow(
      'NEXT_REDIRECT',
    );
  });

  it('returns error for invalid input (empty firstName)', async () => {
    mockAuth.mockResolvedValue(session);
    const result = await updateProfileAction({ firstName: '', lastName: 'Pole' });
    expect(result).toEqual({ success: false, error: 'Invalid input' });
    expect(mockUserUpdate).not.toHaveBeenCalled();
  });

  it('updates firstName and lastName', async () => {
    mockAuth.mockResolvedValue(session);
    mockUserUpdate.mockResolvedValue({ id: 'user-123' });
    const result = await updateProfileAction({ firstName: 'Alice', lastName: 'Pole' });
    expect(mockUserUpdate).toHaveBeenCalledWith({
      where: { id: 'user-123' },
      data: { firstName: 'Alice', lastName: 'Pole' },
    });
    expect(result).toEqual({ success: true });
  });
});

describe('uploadAvatarAction', () => {
  it('redirects when not authenticated', async () => {
    mockAuth.mockResolvedValue(null);
    await expect(uploadAvatarAction(new FormData())).rejects.toThrow('NEXT_REDIRECT');
  });

  it('returns error when no file provided', async () => {
    mockAuth.mockResolvedValue(session);
    const result = await uploadAvatarAction(new FormData());
    expect(result).toEqual({ success: false, error: 'No file provided' });
  });

  it('returns error for non-image file type', async () => {
    mockAuth.mockResolvedValue(session);
    const formData = new FormData();
    formData.append('avatar', new File(['data'], 'doc.pdf', { type: 'application/pdf' }));
    const result = await uploadAvatarAction(formData);
    expect(result).toEqual({ success: false, error: 'Only image files are allowed' });
  });

  it('returns error when file exceeds 5MB', async () => {
    mockAuth.mockResolvedValue(session);
    const formData = new FormData();
    formData.append(
      'avatar',
      new File([new ArrayBuffer(6 * 1024 * 1024)], 'big.jpg', { type: 'image/jpeg' }),
    );
    const result = await uploadAvatarAction(formData);
    expect(result).toEqual({ success: false, error: 'File size must be under 5MB' });
  });

  it('uploads file and updates user image', async () => {
    mockAuth.mockResolvedValue(session);
    mockUploadStream.mockImplementation(
      (_opts: unknown, cb: (err: null, res: { secure_url: string }) => void) => {
        cb(null, { secure_url: 'https://res.cloudinary.com/test/image/upload/user-user-123' });
        return { end: vi.fn() };
      },
    );
    mockUserUpdate.mockResolvedValue({ id: 'user-123' });
    const formData = new FormData();
    formData.append('avatar', new File([JPEG_BYTES], 'photo.jpg', { type: 'image/jpeg' }));
    const result = await uploadAvatarAction(formData);
    expect(result).toEqual({
      success: true,
      imageUrl: 'https://res.cloudinary.com/test/image/upload/user-user-123',
    });
    expect(mockUserUpdate).toHaveBeenCalledWith({
      where: { id: 'user-123' },
      data: { image: 'https://res.cloudinary.com/test/image/upload/user-user-123' },
    });
  });
});

describe('uploadAvatarAction hardening', () => {
  it('rejects a file whose bytes are not an image, whatever its MIME type', async () => {
    mockAuth.mockResolvedValue(session);
    const formData = new FormData();
    formData.append('avatar', new File(['<svg onload=x>'], 'fake.jpg', { type: 'image/jpeg' }));
    const result = await uploadAvatarAction(formData);
    expect(result).toEqual({ success: false, error: 'Only image files are allowed' });
    expect(mockUploadStream).not.toHaveBeenCalled();
  });

  it('returns TOO_MANY_REQUESTS and skips the upload when the user is rate-limited', async () => {
    mockAuth.mockResolvedValue(session);
    mockAvatarLimit.mockResolvedValueOnce({ success: false });
    const formData = new FormData();
    formData.append('avatar', new File([JPEG_BYTES], 'photo.jpg', { type: 'image/jpeg' }));
    const result = await uploadAvatarAction(formData);
    expect(result).toEqual({ success: false, error: TOO_MANY_REQUESTS });
    expect(mockAvatarLimit).toHaveBeenCalledWith('user-123');
    expect(mockUploadStream).not.toHaveBeenCalled();
  });
});

describe('removeAvatarAction', () => {
  it('redirects when not authenticated', async () => {
    mockAuth.mockResolvedValue(null);
    await expect(removeAvatarAction()).rejects.toThrow('NEXT_REDIRECT');
  });

  it('sets image to null and revalidates paths', async () => {
    mockAuth.mockResolvedValue(session);
    mockUserUpdate.mockResolvedValue({});
    const result = await removeAvatarAction();
    expect(result).toEqual({ success: true });
    expect(mockUserUpdate).toHaveBeenCalledWith({
      where: { id: 'user-123' },
      data: { image: null },
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith('/', 'layout');
  });
});

describe('changePasswordAction', () => {
  it('redirects when not authenticated', async () => {
    mockAuth.mockResolvedValue(null);
    await expect(
      changePasswordAction({ currentPassword: 'old', newPassword: 'newpassword123' }),
    ).rejects.toThrow('NEXT_REDIRECT');
  });

  it('returns error when user has no password (OAuth account)', async () => {
    mockAuth.mockResolvedValue(session);
    mockUserFindUnique.mockResolvedValue({ password: null });
    const result = await changePasswordAction({
      currentPassword: 'old',
      newPassword: 'Newpassword123!',
    });
    expect(result).toEqual({ success: false, error: 'Password change is not available' });
    expect(mockBcryptCompare).not.toHaveBeenCalled();
  });

  it('returns Invalid input when new password does not meet complexity rules', async () => {
    mockAuth.mockResolvedValue(session);
    const result = await changePasswordAction({
      currentPassword: 'anything',
      newPassword: 'alllowercase1!',
    });
    expect(result).toEqual({ success: false, error: 'Invalid input' });
    expect(mockUserFindUnique).not.toHaveBeenCalled();
  });

  it('returns error when current password is incorrect', async () => {
    mockAuth.mockResolvedValue(session);
    mockUserFindUnique.mockResolvedValue({ password: 'hashed' });
    mockBcryptCompare.mockResolvedValue(false);
    const result = await changePasswordAction({
      currentPassword: 'wrong',
      newPassword: 'Newpassword123!',
    });
    expect(result).toEqual({ success: false, error: 'Current password is incorrect' });
    expect(mockUserUpdate).not.toHaveBeenCalled();
  });

  it('updates password and returns success when current password is correct', async () => {
    mockAuth.mockResolvedValue(session);
    mockUserFindUnique.mockResolvedValue({ password: 'hashed' });
    mockBcryptCompare.mockResolvedValue(true);
    mockBcryptHash.mockResolvedValue('newhashed');
    mockUserUpdate.mockResolvedValue({ id: 'user-123' });
    const result = await changePasswordAction({
      currentPassword: 'correct',
      newPassword: 'Newpassword123!',
    });
    expect(mockBcryptHash).toHaveBeenCalledWith('Newpassword123!', BCRYPT_COST);
    expect(mockUserUpdate).toHaveBeenCalledWith({
      where: { id: 'user-123' },
      data: { password: 'newhashed' },
    });
    expect(result).toEqual({ success: true });
  });
});

describe('addFavouriteAction', () => {
  it('redirects when not authenticated', async () => {
    mockAuth.mockResolvedValue(null);
    await expect(addFavouriteAction('move-1')).rejects.toThrow('NEXT_REDIRECT');
  });

  it('upserts favourite and returns success (idempotent)', async () => {
    mockAuth.mockResolvedValue(session);
    mockFavouriteUpsert.mockResolvedValue({ id: 'fav-1' });
    const result = await addFavouriteAction('move-1');
    expect(mockFavouriteUpsert).toHaveBeenCalledWith({
      where: { userId_moveId: { userId: 'user-123', moveId: 'move-1' } },
      create: { userId: 'user-123', moveId: 'move-1' },
      update: {},
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith('/pl/profile/favourite-moves');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/en/profile/favourite-moves');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/pl/profile');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/en/profile');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/pl/moves/move-1');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/en/moves/move-1');
    expect(result).toEqual({ success: true });
  });
});

describe('removeFavouriteAction', () => {
  it('redirects when not authenticated', async () => {
    mockAuth.mockResolvedValue(null);
    await expect(removeFavouriteAction('move-1')).rejects.toThrow('NEXT_REDIRECT');
  });

  it('deletes favourite and returns success', async () => {
    mockAuth.mockResolvedValue(session);
    mockFavouriteDeleteMany.mockResolvedValue({ count: 1 });
    const result = await removeFavouriteAction('move-1');
    expect(mockFavouriteDeleteMany).toHaveBeenCalledWith({
      where: { userId: 'user-123', moveId: 'move-1' },
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith('/pl/profile/favourite-moves');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/en/profile/favourite-moves');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/pl/profile');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/en/profile');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/pl/moves/move-1');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/en/moves/move-1');
    expect(result).toEqual({ success: true });
  });
});

describe('getUserFavouritesAction', () => {
  it('redirects when not authenticated', async () => {
    mockAuth.mockResolvedValue(null);
    await expect(getUserFavouritesAction()).rejects.toThrow('NEXT_REDIRECT');
  });

  it('returns favourites with move for the authenticated user', async () => {
    mockAuth.mockResolvedValue(session);
    mockFavouriteFindMany.mockResolvedValue([{ id: 'fav-1', move: { title: 'Spin', tags: [] } }]);
    const result = await getUserFavouritesAction();
    expect(mockFavouriteFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'user-123' },
        include: { move: { include: { tags: true } } },
        orderBy: { createdAt: 'desc' },
      }),
    );
    expect(result).toEqual([{ id: 'fav-1', move: { title: 'Spin', tags: [] } }]);
  });
});

describe('getProfileStatsAction', () => {
  it('redirects when not authenticated', async () => {
    mockAuth.mockResolvedValue(null);
    await expect(getProfileStatsAction()).rejects.toThrow('NEXT_REDIRECT');
    expect(mockProgressCount).not.toHaveBeenCalled();
    expect(mockFavouriteCount).not.toHaveBeenCalled();
  });

  it('returns mastered count and favourites count', async () => {
    mockAuth.mockResolvedValue(session);
    mockProgressCount.mockResolvedValue(7);
    mockFavouriteCount.mockResolvedValue(3);
    const result = await getProfileStatsAction();
    expect(mockProgressCount).toHaveBeenCalledWith({
      where: { userId: 'user-123', status: 'LEARNED' },
    });
    expect(mockFavouriteCount).toHaveBeenCalledWith({
      where: { userId: 'user-123' },
    });
    expect(result).toEqual({ masteredCount: 7, favouritesCount: 3 });
  });
});

describe('getProfileUserAction', () => {
  it('redirects when not authenticated', async () => {
    mockAuth.mockResolvedValue(null);
    await expect(getProfileUserAction()).rejects.toThrow('NEXT_REDIRECT');
  });

  it('returns null when user is not found', async () => {
    mockAuth.mockResolvedValue(session);
    mockUserFindUnique.mockResolvedValue(null);
    const result = await getProfileUserAction();
    expect(result).toBeNull();
  });

  it('returns user profile fields', async () => {
    mockAuth.mockResolvedValue(session);
    mockUserFindUnique.mockResolvedValue({
      firstName: 'Alice',
      lastName: 'Pole',
      username: 'alice_pole',
      image: null,
      location: 'Warsaw',
      createdAt: new Date('2024-01-01'),
    });
    const result = await getProfileUserAction();
    expect(result?.firstName).toBe('Alice');
  });
});

describe('getProfileSettingsAction', () => {
  it('redirects when not authenticated', async () => {
    mockAuth.mockResolvedValue(null);
    await expect(getProfileSettingsAction()).rejects.toThrow('NEXT_REDIRECT');
  });

  it('returns null when user is not found', async () => {
    mockAuth.mockResolvedValue(session);
    mockUserFindUnique.mockResolvedValue(null);
    const result = await getProfileSettingsAction();
    expect(result).toBeNull();
  });

  it('returns hasPassword: true and strips password hash when user has a password', async () => {
    mockAuth.mockResolvedValue(session);
    mockUserFindUnique.mockResolvedValue({
      firstName: 'Alice',
      lastName: 'Pole',
      image: null,
      location: 'Warsaw, Poland',
      password: 'hashed_pw',
    });
    const result = await getProfileSettingsAction();
    expect(result).toEqual({
      firstName: 'Alice',
      lastName: 'Pole',
      image: null,
      location: 'Warsaw, Poland',
      hasPassword: true,
    });
    expect(result).not.toHaveProperty('password');
  });

  it('returns hasPassword: false for OAuth accounts (no password)', async () => {
    mockAuth.mockResolvedValue(session);
    mockUserFindUnique.mockResolvedValue({
      firstName: 'Bob',
      lastName: 'OAuth',
      image: 'https://example.com/photo.jpg',
      location: null,
      password: null,
    });
    const result = await getProfileSettingsAction();
    expect(result).toEqual({
      firstName: 'Bob',
      lastName: 'OAuth',
      image: 'https://example.com/photo.jpg',
      location: null,
      hasPassword: false,
    });
    expect(result).not.toHaveProperty('password');
  });
});

describe('getProfileOverviewAction', () => {
  it('redirects when not authenticated', async () => {
    mockAuth.mockResolvedValue(null);
    await expect(getProfileOverviewAction()).rejects.toThrow('NEXT_REDIRECT');
  });

  it('returns aggregated overview data for authenticated user', async () => {
    mockAuth.mockResolvedValue(session);
    mockProgressGroupBy.mockResolvedValue([
      { status: 'LEARNED', _count: 5 },
      { status: 'IN_PROGRESS', _count: 3 },
      { status: 'WANT_TO_LEARN', _count: 2 },
    ]);
    mockFindMany.mockResolvedValue([{ id: 'p1', move: { title: 'Spin', tags: [] } }]);
    mockFavouriteFindMany.mockResolvedValue([{ id: 'f1', move: { title: 'Butterfly', tags: [] } }]);
    mockFavouriteCount.mockResolvedValue(12);
    mockUserFindUnique.mockResolvedValue({
      firstName: 'Alice',
      lastName: 'Pole',
      username: 'alice',
      image: null,
      location: 'Warsaw',
      createdAt: new Date('2024-01-01'),
    });

    const result = await getProfileOverviewAction();

    expect(result.stats).toEqual({ masteredCount: 5, inProgressCount: 3, favouritesCount: 12 });
    expect(result.breakdown).toEqual({ learned: 5, inProgress: 3, wantToLearn: 2 });
    expect(result.currentlyLearning).toHaveLength(1);
    expect(result.favouritesPreview).toHaveLength(1);
    expect(result.user?.firstName).toBe('Alice');
  });

  it('handles missing progress groups gracefully', async () => {
    mockAuth.mockResolvedValue(session);
    mockProgressGroupBy.mockResolvedValue([]);
    mockFindMany.mockResolvedValue([]);
    mockFavouriteFindMany.mockResolvedValue([]);
    mockFavouriteCount.mockResolvedValue(0);
    mockUserFindUnique.mockResolvedValue(null);

    const result = await getProfileOverviewAction();

    expect(result.stats).toEqual({ masteredCount: 0, inProgressCount: 0, favouritesCount: 0 });
    expect(result.breakdown).toEqual({ learned: 0, inProgress: 0, wantToLearn: 0 });
  });
});

describe('recordStreakActivityAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    // Noon UTC is 2026-05-29 in every zone the tests use (Warsaw, Los Angeles, UTC).
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-05-29T12:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('does nothing when session is unauthenticated', async () => {
    mockAuth.mockResolvedValue(null);
    await recordStreakActivityAction('UTC');
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
  it('does nothing for an unknown time zone', async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1' } } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      lastActiveDate: '2026-05-28',
      currentStreak: 5,
      longestStreak: 10,
      timezone: 'Europe/Warsaw',
    } as never);
    await recordStreakActivityAction('Not/AZone');
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
  it('does nothing when user row not found', async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1' } } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null);
    await recordStreakActivityAction('UTC');
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
  it('does nothing when user is blocked', async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1' } } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      lastActiveDate: null,
      currentStreak: 0,
      longestStreak: 0,
      timezone: null,
      blockedAt: new Date(),
    } as never);
    await recordStreakActivityAction('UTC');
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
  it('does nothing for a session signed in before the last password reset', async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1', authTime: 1_000 } } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      lastActiveDate: null,
      currentStreak: 0,
      longestStreak: 0,
      timezone: null,
      blockedAt: null,
      passwordChangedAt: new Date(2_000),
    } as never);
    await recordStreakActivityAction('UTC');
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
  it('initialises streak for first-visit user (lastActiveDate=null)', async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1' } } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      lastActiveDate: null,
      currentStreak: 0,
      longestStreak: 0,
      timezone: null,
    } as never);
    vi.mocked(prisma.user.update).mockResolvedValue({} as never);
    await recordStreakActivityAction('Europe/Warsaw');
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: {
        lastActiveDate: '2026-05-29',
        currentStreak: 1,
        longestStreak: 1,
        timezone: 'Europe/Warsaw',
      },
    });
  });
  it('is a no-op when lastActiveDate equals today AND tz unchanged', async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1' } } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      lastActiveDate: '2026-05-29',
      currentStreak: 5,
      longestStreak: 10,
      timezone: 'Europe/Warsaw',
    } as never);
    await recordStreakActivityAction('Europe/Warsaw');
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
  it('updates timezone only when same day but tz changed', async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1' } } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      lastActiveDate: '2026-05-29',
      currentStreak: 5,
      longestStreak: 10,
      timezone: 'Europe/Warsaw',
    } as never);
    vi.mocked(prisma.user.update).mockResolvedValue({} as never);
    await recordStreakActivityAction('America/Los_Angeles');
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: {
        lastActiveDate: '2026-05-29',
        currentStreak: 5,
        longestStreak: 10,
        timezone: 'America/Los_Angeles',
      },
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
  it('increments both current and longest on +1 day when tied', async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1' } } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      lastActiveDate: '2026-05-28',
      currentStreak: 10,
      longestStreak: 10,
      timezone: 'Europe/Warsaw',
    } as never);
    vi.mocked(prisma.user.update).mockResolvedValue({} as never);
    await recordStreakActivityAction('Europe/Warsaw');
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: {
        lastActiveDate: '2026-05-29',
        currentStreak: 11,
        longestStreak: 11,
        timezone: 'Europe/Warsaw',
      },
    });
  });
  it('resets current to 1 on gap, longest unchanged', async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1' } } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      lastActiveDate: '2026-05-25',
      currentStreak: 5,
      longestStreak: 10,
      timezone: 'Europe/Warsaw',
    } as never);
    vi.mocked(prisma.user.update).mockResolvedValue({} as never);
    await recordStreakActivityAction('Europe/Warsaw');
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: {
        lastActiveDate: '2026-05-29',
        currentStreak: 1,
        longestStreak: 10,
        timezone: 'Europe/Warsaw',
      },
    });
  });
  it('silently swallows DB errors (no throw)', async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1' } } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      lastActiveDate: null,
      currentStreak: 0,
      longestStreak: 0,
      timezone: null,
    } as never);
    vi.mocked(prisma.user.update).mockRejectedValue(new Error('DB down'));
    await expect(recordStreakActivityAction('Europe/Warsaw')).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalled();
  });
  it("uses the client's zone for the day boundary", async () => {
    // 2026-05-29T23:30Z is already May 30 in Warsaw.
    vi.setSystemTime(new Date('2026-05-29T23:30:00Z'));
    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1' } } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      lastActiveDate: '2026-05-29',
      currentStreak: 5,
      longestStreak: 10,
      timezone: 'Europe/Warsaw',
    } as never);
    vi.mocked(prisma.user.update).mockResolvedValue({} as never);
    await recordStreakActivityAction('Europe/Warsaw');
    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ lastActiveDate: '2026-05-30', currentStreak: 6 }),
      }),
    );
  });
  it('ignores a zone switch that would move the day forward', async () => {
    // 2026-05-29T11:00Z: Warsaw is May 29, Kiritimati (UTC+14) is already May 30.
    vi.setSystemTime(new Date('2026-05-29T11:00:00Z'));
    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1' } } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      lastActiveDate: '2026-05-29',
      currentStreak: 5,
      longestStreak: 10,
      timezone: 'Europe/Warsaw',
    } as never);
    await recordStreakActivityAction('Pacific/Kiritimati');
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
  it('ignores a zone switch that would fill in a missed day', async () => {
    // 2026-05-29T11:00Z: Warsaw is May 29, Etc/GMT+12 (UTC-12) is still May 28.
    vi.setSystemTime(new Date('2026-05-29T11:00:00Z'));
    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1' } } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      lastActiveDate: '2026-05-27',
      currentStreak: 5,
      longestStreak: 10,
      timezone: 'Europe/Warsaw',
    } as never);
    vi.mocked(prisma.user.update).mockResolvedValue({} as never);
    await recordStreakActivityAction('Etc/GMT+12');
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: {
        lastActiveDate: '2026-05-29',
        currentStreak: 1,
        longestStreak: 10,
        timezone: 'Europe/Warsaw',
      },
    });
  });
  it('calls revalidatePath only on real streak change', async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1' } } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      lastActiveDate: '2026-05-28',
      currentStreak: 5,
      longestStreak: 10,
      timezone: 'Europe/Warsaw',
    } as never);
    vi.mocked(prisma.user.update).mockResolvedValue({} as never);
    await recordStreakActivityAction('Europe/Warsaw');
    expect(revalidatePath).toHaveBeenCalledWith('/pl/profile');
    expect(revalidatePath).toHaveBeenCalledWith('/en/profile');
  });
});
