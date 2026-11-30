import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { notFound } from 'next/navigation';

vi.mock('next/navigation', () => ({ notFound: vi.fn() }));
vi.mock('@/shared/lib/auth', () => ({ auth: vi.fn() }));
vi.mock('@/shared/lib/session-user', () => ({ getActiveSessionUser: vi.fn() }));
vi.mock('@/features/moves', () => ({
  getMoveByIdAction: vi.fn(),
  getMoveUserState: vi.fn(),
  getRelatedMovesAction: vi.fn(),
  MovePlayer: vi.fn(({ title }: { title: string }) => <div data-testid="player">{title}</div>),
}));
vi.mock('@/features/moves/components/MoveBreadcrumb', () => ({
  default: vi.fn(() => <nav data-testid="breadcrumb" />),
}));
vi.mock('@/features/moves/components/RelatedMoves', () => ({
  default: vi.fn(() => <div data-testid="related" />),
}));

import { auth } from '@/shared/lib/auth';
import { getActiveSessionUser } from '@/shared/lib/session-user';
import {
  getMoveByIdAction,
  getMoveUserState,
  getRelatedMovesAction,
  MovePlayer,
} from '@/features/moves';
import * as pageModule from './page';
import MoveDetailPage, { generateMetadata } from './page';

const mockAuth = auth as ReturnType<typeof vi.fn>;
const mockActiveUser = getActiveSessionUser as ReturnType<typeof vi.fn>;
const mockGetMove = getMoveByIdAction as ReturnType<typeof vi.fn>;
const mockGetRelated = getRelatedMovesAction as ReturnType<typeof vi.fn>;
const mockGetUserState = getMoveUserState as ReturnType<typeof vi.fn>;

const move = {
  id: 'move-1',
  title: 'Fireman Spin',
  category: 'SPINS',
  difficulty: 'BEGINNER',
  poleTypes: [],
  description: 'A graceful move.',
  gripType: 'Twisted',
  entry: null,
  duration: 'Short',
  youtubeUrl: 'https://youtube.com/watch?v=dQw4w9WgXcQ',
  imageUrl: null,
  stepsData: [],
  tags: [],
  coachNote: null,
  coachNoteAuthor: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  mockAuth.mockResolvedValue(null);
  mockActiveUser.mockResolvedValue(null);
  mockGetMove.mockResolvedValue(move);
  mockGetRelated.mockResolvedValue([]);
});

describe('MoveDetailPage', () => {
  // A static route with no moves at build time 500s on first visit, because the page reads the session.
  it('renders per request instead of being statically generated', () => {
    expect(pageModule.dynamic).toBe('force-dynamic');
    expect('generateStaticParams' in pageModule).toBe(false);
  });

  it('calls notFound when move does not exist', async () => {
    mockGetMove.mockResolvedValue(null);
    await MoveDetailPage({ params: Promise.resolve({ id: 'bad-id', locale: 'pl' }) });
    expect(notFound).toHaveBeenCalled();
  });

  it('renders MovePlayer with title', async () => {
    render(await MoveDetailPage({ params: Promise.resolve({ id: 'move-1', locale: 'pl' }) }));
    expect(screen.getByTestId('player')).toHaveTextContent('Fireman Spin');
  });

  it("reads the user's state only when signed in", async () => {
    await MoveDetailPage({ params: Promise.resolve({ id: 'move-1', locale: 'pl' }) });
    expect(mockGetUserState).not.toHaveBeenCalled();

    mockActiveUser.mockResolvedValue({ id: 'user-1', role: 'USER' });
    mockGetUserState.mockResolvedValue({ isFavourited: true, currentProgress: 'LEARNED' });
    render(await MoveDetailPage({ params: Promise.resolve({ id: 'move-1', locale: 'pl' }) }));
    expect(mockGetUserState).toHaveBeenCalledWith('move-1', 'user-1');
    expect(MovePlayer).toHaveBeenLastCalledWith(
      expect.objectContaining({ isFavourited: true, currentProgress: 'LEARNED' }),
      undefined,
    );
  });

  it("hides the user's state from a session the DB no longer accepts (reset password, block)", async () => {
    mockAuth.mockResolvedValue({ user: { id: 'user-1' } });
    mockActiveUser.mockResolvedValue(null);
    await MoveDetailPage({ params: Promise.resolve({ id: 'move-1', locale: 'pl' }) });
    expect(mockGetUserState).not.toHaveBeenCalled();
  });

  it('passes an empty user state to MovePlayer when signed out', async () => {
    render(await MoveDetailPage({ params: Promise.resolve({ id: 'move-1', locale: 'pl' }) }));
    expect(MovePlayer).toHaveBeenLastCalledWith(
      expect.objectContaining({ isFavourited: false, currentProgress: null }),
      undefined,
    );
  });

  it('renders RelatedMoves', async () => {
    render(await MoveDetailPage({ params: Promise.resolve({ id: 'move-1', locale: 'pl' }) }));
    expect(screen.getByTestId('related')).toBeInTheDocument();
  });
});

describe('generateMetadata', () => {
  it('returns title and description from move data', async () => {
    const meta = await generateMetadata({
      params: Promise.resolve({ id: 'move-1', locale: 'pl' }),
    });
    expect(meta.title).toBe('Fireman Spin | Pole Dance Catalog');
    expect(meta.description).toBe('A graceful move.');
  });

  it('falls back to YouTube thumbnail for og:image when imageUrl is null', async () => {
    const meta = await generateMetadata({
      params: Promise.resolve({ id: 'move-1', locale: 'pl' }),
    });
    expect((meta.openGraph as { images?: { url: string }[] })?.images?.[0]?.url).toBe(
      'https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    );
  });

  it('returns empty metadata when move does not exist', async () => {
    mockGetMove.mockResolvedValueOnce(null);
    const meta = await generateMetadata({
      params: Promise.resolve({ id: 'bad-id', locale: 'pl' }),
    });
    expect(meta).toEqual({});
  });
});
