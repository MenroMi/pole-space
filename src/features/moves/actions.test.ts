import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    move: { findUnique: vi.fn() },
    userFavourite: { findFirst: vi.fn() },
    userProgress: { findFirst: vi.fn() },
  },
}));

vi.mock('@/shared/lib/localize', () => ({
  localizeMove: vi.fn((move: Record<string, unknown>) => move),
  localizeTag: vi.fn((tag: Record<string, unknown>) => tag),
}));

import { prisma } from '@/shared/lib/prisma';
import { getMoveByIdAction, getMoveUserState } from './actions';

const mockFindUnique = prisma.move.findUnique as ReturnType<typeof vi.fn>;
const mockFavouriteFindFirst = prisma.userFavourite.findFirst as ReturnType<typeof vi.fn>;
const mockProgressFindFirst = prisma.userProgress.findFirst as ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.clearAllMocks();
  mockFavouriteFindFirst.mockResolvedValue(null);
  mockProgressFindFirst.mockResolvedValue(null);
});

describe('getMoveByIdAction', () => {
  const move = {
    id: 'move-1',
    title: 'Test Move',
    tags: [],
    stepsData: [{ text: 'Grip the pole', timestamp: 10 }],
  };

  it('returns null when move is not found', async () => {
    mockFindUnique.mockResolvedValue(null);
    const result = await getMoveByIdAction('move-1', 'pl');
    expect(result).toBeNull();
  });

  it('returns stepsData as StepItem array', async () => {
    mockFindUnique.mockResolvedValue(move);
    const result = await getMoveByIdAction('move-1', 'pl');
    expect(result?.stepsData).toEqual([{ text: 'Grip the pole', timestamp: 10 }]);
  });

  it('returns empty stepsData when DB value is not an array', async () => {
    mockFindUnique.mockResolvedValue({ ...move, stepsData: null });
    const result = await getMoveByIdAction('move-1', 'pl');
    expect(result?.stepsData).toEqual([]);
  });

  it('filters out invalid entries from stepsData', async () => {
    mockFindUnique.mockResolvedValue({
      ...move,
      stepsData: [
        { text: 'Valid step' },
        { timestamp: 10 },
        null,
        'string entry',
        42,
        { text: 'Another valid', timestamp: 5 },
        { text: 'String timestamp', timestamp: 'not-a-number' },
      ],
    });
    const result = await getMoveByIdAction('move-1', 'pl');
    expect(result?.stepsData).toEqual([
      { text: 'Valid step' },
      { text: 'Another valid', timestamp: 5 },
    ]);
  });
});

describe('getMoveUserState', () => {
  it('reports no favourite and no progress when the user has none', async () => {
    await expect(getMoveUserState('move-1', 'user-1')).resolves.toEqual({
      isFavourited: false,
      currentProgress: null,
    });
    expect(mockFavouriteFindFirst).toHaveBeenCalledWith({
      where: { userId: 'user-1', moveId: 'move-1' },
      select: { id: true },
    });
    expect(mockProgressFindFirst).toHaveBeenCalledWith({
      where: { userId: 'user-1', moveId: 'move-1' },
      select: { status: true },
    });
  });

  it("returns the user's favourite and progress status", async () => {
    mockFavouriteFindFirst.mockResolvedValue({ id: 'fav-1' });
    mockProgressFindFirst.mockResolvedValue({ status: 'IN_PROGRESS' });
    await expect(getMoveUserState('move-1', 'user-1')).resolves.toEqual({
      isFavourited: true,
      currentProgress: 'IN_PROGRESS',
    });
  });
});
