import bcrypt from 'bcryptjs';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { EMAIL_NOT_VERIFIED } from './error-codes';
import { DUMMY_PASSWORD_HASH } from './password-hash';

vi.mock('@/shared/lib/ratelimit', () => ({
  signinRatelimit: { limit: vi.fn().mockResolvedValue({ success: true }) },
}));

vi.mock('next-auth', () => ({
  default: (_config: unknown) => ({
    handlers: {},
    auth: vi.fn(),
    signIn: vi.fn(),
    signOut: vi.fn(),
  }),
}));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
    },
  },
}));
vi.mock('bcryptjs', () => ({
  default: {
    hash: vi.fn(),
    compare: vi.fn(),
  },
}));

import { prisma } from '@/shared/lib/prisma';
import { signinRatelimit } from '@/shared/lib/ratelimit';

import { authConfig } from './auth';

const getJwt = () =>
  authConfig.callbacks?.jwt as unknown as (params: {
    token: Record<string, unknown>;
    user?: Record<string, unknown>;
    account?: Record<string, unknown>;
    profile?: Record<string, unknown>;
    trigger?: string;
    session?: unknown;
  }) => Promise<Record<string, unknown>>;

const getSession = () =>
  authConfig.callbacks?.session as unknown as (params: {
    session: { user: Record<string, unknown>; expires: string };
    token: Record<string, unknown>;
  }) => { user: Record<string, unknown> };

const mockRatelimit = signinRatelimit.limit as ReturnType<typeof vi.fn>;

const mockFindUnique = prisma.user.findUnique as ReturnType<typeof vi.fn>;
const mockUpdate = prisma.user.update as ReturnType<typeof vi.fn>;
const mockCompare = bcrypt.compare as ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.clearAllMocks();
  mockRatelimit.mockResolvedValue({ success: true });
});

describe('authConfig', () => {
  it('includes google, facebook, and credentials providers', () => {
    const ids = authConfig.providers.map((p: { id: string }) => p.id);
    expect(ids).toContain('google');
    expect(ids).toContain('facebook');
    expect(ids).toContain('credentials');
  });

  it('uses jwt session strategy', () => {
    expect(authConfig.session?.strategy).toBe('jwt');
  });
});

describe('jwt callback', () => {
  it('stamps authTime at sign-in', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    const token = await getJwt()({ token: {}, user: { role: 'USER' } });
    expect(token.authTime).toBe(1_700_000_000_000);
    vi.restoreAllMocks();
  });

  it('keeps authTime on refresh and ignores one sent through update()', async () => {
    const jwt = getJwt();
    expect((await jwt({ token: { authTime: 5 } })).authTime).toBe(5);
    const updated = await jwt({
      token: { authTime: 5 },
      trigger: 'update',
      session: { authTime: Date.now() },
    });
    expect(updated.authTime).toBe(5);
  });

  it('sets name from firstName and lastName on sign-in', async () => {
    const jwt = getJwt();
    const token = await jwt({
      token: {},
      user: { firstName: 'Alice', lastName: 'Pole', role: 'USER' },
    });
    expect(token.name).toBe('Alice Pole');
  });

  it('sets name to null when firstName and lastName are empty on sign-in', async () => {
    const jwt = getJwt();
    const token = await jwt({
      token: {},
      user: { firstName: null, lastName: null, role: 'USER' },
    });
    expect(token.name).toBeNull();
  });

  it('updates token.name when trigger is update and session.name is provided', async () => {
    const jwt = getJwt();
    const token = await jwt({
      token: { name: 'Old Name' },
      trigger: 'update',
      session: { name: 'New Name' },
    });
    expect(token.name).toBe('New Name');
  });

  it('leaves token.name unchanged when trigger is update but session.name is absent', async () => {
    const jwt = getJwt();
    const token = await jwt({
      token: { name: 'Old Name' },
      trigger: 'update',
      session: {},
    });
    expect(token.name).toBe('Old Name');
  });

  it('updates token.picture when trigger is update and session.picture is provided', async () => {
    const jwt = getJwt();
    const token = await jwt({
      token: { picture: 'https://old.jpg' },
      trigger: 'update',
      session: { picture: 'https://new.jpg' },
    });
    expect(token.picture).toBe('https://new.jpg');
  });

  it('clears token.picture when trigger is update and session.picture is null', async () => {
    const jwt = getJwt();
    const token = await jwt({
      token: { picture: 'https://old.jpg' },
      trigger: 'update',
      session: { picture: null },
    });
    expect(token.picture).toBeNull();
  });

  it('leaves token.picture unchanged when trigger is update but session.picture is absent', async () => {
    const jwt = getJwt();
    const token = await jwt({
      token: { picture: 'https://old.jpg' },
      trigger: 'update',
      session: {},
    });
    expect(token.picture).toBe('https://old.jpg');
  });
});

describe('jwt callback — session check', () => {
  const activeAccount = {
    role: 'USER',
    blockedAt: null,
    passwordChangedAt: null,
    firstName: null,
    lastName: null,
    image: null,
  };
  const existingToken = { sub: 'user-1', authTime: 1000 };

  it('keeps a session whose account is still active', async () => {
    mockFindUnique.mockResolvedValue({ ...activeAccount, passwordChangedAt: new Date(500) });
    expect(await getJwt()({ token: existingToken })).toEqual(existingToken);
    expect(mockFindUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'user-1' } }),
    );
  });

  it('takes the role from the account, since it may have changed after sign-in', async () => {
    mockFindUnique.mockResolvedValue({ ...activeAccount, role: 'ADMIN' });
    const token = await getJwt()({ token: { ...existingToken, role: 'USER' } });
    expect(token).toMatchObject({ sub: 'user-1', role: 'ADMIN' });
  });

  it('ends the session when the account was deleted', async () => {
    mockFindUnique.mockResolvedValue(null);
    expect(await getJwt()({ token: existingToken })).toBeNull();
  });

  it('ends the session when the account is blocked', async () => {
    mockFindUnique.mockResolvedValue({ ...activeAccount, blockedAt: new Date() });
    expect(await getJwt()({ token: existingToken })).toBeNull();
  });

  it('ends a session that signed in before the last password change', async () => {
    mockFindUnique.mockResolvedValue({ ...activeAccount, passwordChangedAt: new Date(2000) });
    expect(await getJwt()({ token: existingToken })).toBeNull();
  });

  it('ends a session on update() too', async () => {
    mockFindUnique.mockResolvedValue(null);
    expect(await getJwt()({ token: existingToken, trigger: 'update', session: {} })).toBeNull();
  });

  it('skips the lookup at sign-in, where the user was just checked', async () => {
    await getJwt()({ token: { sub: 'user-1' }, user: { role: 'USER' } });
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it('keeps the session when the lookup fails, so a DB outage signs nobody out', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockFindUnique.mockRejectedValue(new Error('db down'));
    expect(await getJwt()({ token: existingToken })).toEqual(existingToken);
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });
});

describe('jwt callback — OAuth branch', () => {
  it('sets name and picture from OAuth profile (type: oauth)', async () => {
    const jwt = getJwt();
    const token = await jwt({
      token: {},
      user: { role: 'USER' },
      account: { type: 'oauth' },
      profile: { name: 'Ania Kowalska', picture: 'https://example.com/photo.jpg' },
    });
    expect(token.name).toBe('Ania Kowalska');
    expect(token.picture).toBe('https://example.com/photo.jpg');
    expect(token.role).toBe('USER');
  });

  it('sets name and picture from Google profile (type: oidc)', async () => {
    const jwt = getJwt();
    const token = await jwt({
      token: {},
      user: { role: 'USER' },
      account: { type: 'oidc' },
      profile: { name: 'Ania Kowalska', picture: 'https://googleusercontent.com/photo.jpg' },
    });
    expect(token.name).toBe('Ania Kowalska');
    expect(token.picture).toBe('https://googleusercontent.com/photo.jpg');
  });

  it('sets picture to null when profile has no picture', async () => {
    const jwt = getJwt();
    const token = await jwt({
      token: {},
      user: { role: 'USER' },
      account: { type: 'oidc' },
      profile: { name: 'Ania' },
    });
    expect(token.name).toBe('Ania');
    expect(token.picture).toBeNull();
  });
});

describe('jwt callback — credentials branch', () => {
  it('sets picture from user.image', async () => {
    const jwt = getJwt();
    const token = await jwt({
      token: {},
      user: {
        firstName: 'Anna',
        lastName: 'Kowalska',
        role: 'USER',
        image: 'https://example.com/avatar.jpg',
      },
      account: { type: 'credentials' },
    });
    expect(token.name).toBe('Anna Kowalska');
    expect(token.picture).toBe('https://example.com/avatar.jpg');
  });

  it('sets picture to null when user.image is null', async () => {
    const jwt = getJwt();
    const token = await jwt({
      token: {},
      user: { firstName: 'Anna', lastName: null, role: 'USER', image: null },
      account: { type: 'credentials' },
    });
    expect(token.name).toBe('Anna');
    expect(token.picture).toBeNull();
  });
});

describe('session callback', () => {
  it('exposes authTime so server guards can compare it with passwordChangedAt', () => {
    const result = getSession()({
      session: { user: {}, expires: '' },
      token: { sub: 'user-1', authTime: 42 },
    });
    expect(result.user.authTime).toBe(42);
  });

  it('sets session.user.image from token.picture', () => {
    const session = getSession();
    const result = session({
      session: { user: { name: 'Test', email: 'test@test.com' }, expires: '' },
      token: { sub: 'user-1', role: 'USER', picture: 'https://example.com/photo.jpg' },
    });
    expect(result.user.image).toBe('https://example.com/photo.jpg');
  });

  it('does not set image when token.picture is absent', () => {
    const session = getSession();
    const result = session({
      session: { user: { name: 'Test', email: 'test@test.com' }, expires: '' },
      token: { sub: 'user-1', role: 'USER' },
    });
    expect(result.user.image).toBeUndefined();
  });
});

describe('signIn callback', () => {
  const getSignInCb = () =>
    authConfig.callbacks?.signIn as (params: {
      user: { email?: string | null };
      account?: { type?: string } | null;
      profile?: { name?: string; picture?: unknown } | null;
    }) => Promise<boolean>;

  beforeEach(() => {
    mockFindUnique.mockResolvedValue({ firstName: null, image: null });
    mockUpdate.mockResolvedValue({});
  });

  it('returns true for credentials sign-in without touching DB', async () => {
    const cb = getSignInCb();
    const result = await cb({
      user: { email: 'a@b.com' },
      account: { type: 'credentials' },
    });
    expect(result).toBe(true);
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it('sets firstName from profile.name when user has none', async () => {
    const cb = getSignInCb();
    await cb({
      user: { email: 'a@b.com' },
      account: { type: 'oauth' },
      profile: { name: 'Ania Kowalska', picture: 'https://example.com/photo.jpg' },
    });
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { email: 'a@b.com' },
        data: expect.objectContaining({ firstName: 'Ania Kowalska' }),
      }),
    );
  });

  it('skips firstName update when user already has one but syncs image when null', async () => {
    mockFindUnique.mockResolvedValue({ firstName: 'Already Set', image: null });
    const cb = getSignInCb();
    await cb({
      user: { email: 'a@b.com' },
      account: { type: 'oauth' },
      profile: { name: 'Ania', picture: 'https://example.com/photo.jpg' },
    });
    expect(mockUpdate).toHaveBeenCalled();
    expect(mockUpdate.mock.calls[0][0].data).not.toHaveProperty('firstName');
    expect(mockUpdate.mock.calls[0][0].data).toHaveProperty('image');
  });

  it('syncs image from profile.picture when image is not set', async () => {
    const cb = getSignInCb();
    await cb({
      user: { email: 'a@b.com' },
      account: { type: 'oauth' },
      profile: { name: 'Ania', picture: 'https://new-photo.jpg' },
    });
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ image: 'https://new-photo.jpg' }),
      }),
    );
  });

  it('skips image sync when user already has a manually set image', async () => {
    mockFindUnique.mockResolvedValue({ firstName: null, image: 'https://manual.jpg' });
    const cb = getSignInCb();
    await cb({
      user: { email: 'a@b.com' },
      account: { type: 'oauth' },
      profile: { name: 'Ania', picture: 'https://oauth-photo.jpg' },
    });
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.not.objectContaining({ image: expect.anything() }),
      }),
    );
  });

  it('extracts picture from Facebook nested object shape', async () => {
    const cb = getSignInCb();
    await cb({
      user: { email: 'a@b.com' },
      account: { type: 'oauth' },
      profile: { name: 'Ania', picture: { data: { url: 'https://fb-photo.jpg' } } },
    });
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ image: 'https://fb-photo.jpg' }),
      }),
    );
  });

  it('skips DB update when firstName is already set and no picture', async () => {
    mockFindUnique.mockResolvedValue({ firstName: 'Set', image: null });
    const cb = getSignInCb();
    await cb({
      user: { email: 'a@b.com' },
      account: { type: 'oauth' },
      profile: { name: 'Ania' },
    });
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('calls update for firstName only when user has none and picture is absent', async () => {
    // beforeEach sets firstName: null
    const cb = getSignInCb();
    await cb({
      user: { email: 'a@b.com' },
      account: { type: 'oauth' },
      profile: { name: 'New Name' },
    });
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { email: 'a@b.com' },
        data: { firstName: 'New Name' },
      }),
    );
  });

  it('syncs firstName and image for Google (type: oidc)', async () => {
    const cb = getSignInCb();
    await cb({
      user: { email: 'a@b.com' },
      account: { type: 'oidc' },
      profile: { name: 'Google User', picture: 'https://googleusercontent.com/photo.jpg' },
    });
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { email: 'a@b.com' },
        data: expect.objectContaining({
          firstName: 'Google User',
          image: 'https://googleusercontent.com/photo.jpg',
        }),
      }),
    );
  });

  it('skips update when user does not exist yet (new OAuth user)', async () => {
    mockFindUnique.mockResolvedValue(null);
    const cb = getSignInCb();
    await cb({
      user: { email: 'new@user.com' },
      account: { type: 'oidc' },
      profile: { name: 'New User', picture: 'https://pic.jpg' },
    });
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('looks up and updates the OAuth user by the normalized email', async () => {
    mockFindUnique.mockResolvedValue({ firstName: null, image: null, blockedAt: null });
    const cb = getSignInCb();
    await cb({
      user: { email: ' Anna@Example.COM ' },
      account: { type: 'oauth' },
      profile: { name: 'Anna' },
    });
    expect(mockFindUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { email: 'anna@example.com' } }),
    );
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ where: { email: 'anna@example.com' } }),
    );
  });

  it('blocks a mixed-case OAuth email whose lowercased account is blocked', async () => {
    mockFindUnique.mockResolvedValue({ firstName: 'Anna', image: null, blockedAt: new Date() });
    const cb = getSignInCb();
    const result = await cb({
      user: { email: 'Anna@Example.COM' },
      account: { type: 'oauth' },
      profile: { name: 'Anna' },
    });
    expect(result).toBe('/login?error=AccountBlocked');
  });

  it('returns true without touching DB when user.email is absent', async () => {
    const cb = getSignInCb();
    const result = await cb({
      user: { email: null },
      account: { type: 'oidc' },
      profile: { name: 'Ania', picture: 'https://pic.jpg' },
    });
    expect(result).toBe(true);
    expect(mockFindUnique).not.toHaveBeenCalled();
  });
});

describe('adapter email normalization', () => {
  const adapter = authConfig.adapter as unknown as {
    getUserByEmail: (email: string) => Promise<unknown>;
    createUser: (user: Record<string, unknown>) => Promise<unknown>;
  };
  const mockCreate = prisma.user.create as ReturnType<typeof vi.fn>;

  it('getUserByEmail looks up the normalized email', async () => {
    mockFindUnique.mockResolvedValue(null);
    await adapter.getUserByEmail(' Anna@Example.COM ');
    expect(mockFindUnique).toHaveBeenCalledWith({ where: { email: 'anna@example.com' } });
  });

  it('createUser stores the normalized email and maps name to firstName', async () => {
    mockCreate.mockResolvedValue({});
    await adapter.createUser({
      id: 'x',
      email: 'Anna@Example.COM',
      name: 'Anna',
      emailVerified: null,
    });
    expect(mockCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({ email: 'anna@example.com', firstName: 'Anna' }),
    });
    expect(mockCreate.mock.calls[0][0].data).not.toHaveProperty('name');
  });
});

describe('authorize', () => {
  const getAuthorize = () => {
    const provider = authConfig.providers.find(
      (p: { id: string }) => p.id === 'credentials',
    ) as unknown as { options: { authorize: (creds: Record<string, string>) => Promise<unknown> } };
    return provider.options.authorize;
  };

  it('returns null if credentials are missing', async () => {
    const authorize = getAuthorize();
    const result = await authorize({});
    expect(result).toBeNull();
  });

  it('throws TooManyRequests when signin limit is exceeded', async () => {
    mockRatelimit.mockResolvedValue({ success: false });
    const authorize = getAuthorize();
    await expect(authorize({ email: 'a@b.com', password: 'pass' })).rejects.toThrow(
      'TooManyRequests',
    );
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it('rate-limits and looks up the normalized email', async () => {
    mockRatelimit.mockResolvedValue({ success: true });
    mockFindUnique.mockResolvedValue(null);
    const authorize = getAuthorize();
    await authorize({ email: ' A@B.com ', password: 'pass' });
    expect(mockRatelimit).toHaveBeenCalledWith('a@b.com');
    expect(mockFindUnique).toHaveBeenCalledWith({ where: { email: 'a@b.com' } });
  });

  it('throws ServiceUnavailable when the rate limiter is unavailable', async () => {
    mockRatelimit.mockResolvedValue({ success: false, unavailable: true });
    const authorize = getAuthorize();
    await expect(authorize({ email: 'a@b.com', password: 'pass' })).rejects.toThrow(
      'ServiceUnavailable',
    );
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it('answers an unknown email like a wrong password, after the same bcrypt work', async () => {
    mockFindUnique.mockResolvedValue(null);
    mockCompare.mockResolvedValue(false);
    const authorize = getAuthorize();
    expect(await authorize({ email: 'a@b.com', password: 'pass' })).toBeNull();
    expect(mockCompare).toHaveBeenCalledWith('pass', DUMMY_PASSWORD_HASH);
  });

  it('throws EMAIL_NOT_VERIFIED only when the password is right', async () => {
    mockFindUnique.mockResolvedValue({ id: '1', password: 'hashed', emailVerified: null });
    mockCompare.mockResolvedValue(true);
    const authorize = getAuthorize();
    await expect(authorize({ email: 'a@b.com', password: 'pass' })).rejects.toThrow(
      EMAIL_NOT_VERIFIED,
    );
  });

  it('hides that the email is unverified when the password is wrong', async () => {
    mockFindUnique.mockResolvedValue({ id: '1', password: 'hashed', emailVerified: null });
    mockCompare.mockResolvedValue(false);
    const authorize = getAuthorize();
    expect(await authorize({ email: 'a@b.com', password: 'wrong' })).toBeNull();
  });

  it('hides a block when the password is wrong and reveals it when right', async () => {
    const blocked = {
      id: '1',
      password: 'hashed',
      emailVerified: new Date(),
      blockedAt: new Date(),
    };
    mockFindUnique.mockResolvedValue(blocked);
    const authorize = getAuthorize();
    mockCompare.mockResolvedValue(false);
    expect(await authorize({ email: 'a@b.com', password: 'wrong' })).toBeNull();
    mockCompare.mockResolvedValue(true);
    await expect(authorize({ email: 'a@b.com', password: 'right' })).rejects.toThrow(
      'AccountBlocked',
    );
  });

  it('returns null if password does not match', async () => {
    mockFindUnique.mockResolvedValue({ id: '1', password: 'hashed', emailVerified: new Date() });
    mockCompare.mockResolvedValue(false);
    const authorize = getAuthorize();
    const result = await authorize({ email: 'a@b.com', password: 'wrong' });
    expect(result).toBeNull();
  });

  it('returns user if credentials are valid and email is verified', async () => {
    const user = { id: '1', password: 'hashed', emailVerified: new Date() };
    mockFindUnique.mockResolvedValue(user);
    mockCompare.mockResolvedValue(true);
    const authorize = getAuthorize();
    const result = await authorize({ email: 'a@b.com', password: 'correct' });
    expect(result).toEqual(user);
  });

  it('answers an OAuth-only account like a wrong password', async () => {
    mockFindUnique.mockResolvedValue({ id: '1', password: null, emailVerified: new Date() });
    mockCompare.mockResolvedValue(false);
    const authorize = getAuthorize();
    expect(await authorize({ email: 'a@b.com', password: 'pass' })).toBeNull();
    expect(mockCompare).toHaveBeenCalledTimes(1);
  });
});
