import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';

import {
  getMoveByIdAction,
  getMoveUserState,
  getRelatedMovesAction,
  MovePlayer,
} from '@/features/moves';
import MoveBreadcrumb from '@/features/moves/components/MoveBreadcrumb';
import RelatedMoves from '@/features/moves/components/RelatedMoves';
import { extractVideoId } from '@/features/moves/lib/youtube';
import type { Locale } from '@/i18n/routing';
import { getActiveSessionUser } from '@/shared/lib/session-user';

// The page reads the session (cookies), so it must render per request. Without this, a build
// with no moves marks the route static and the first visit to any move fails with a 500.
export const dynamic = 'force-dynamic';

// Shared by generateMetadata and the page, so the move is read once per request.
const getMove = cache(getMoveByIdAction);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string; locale: Locale }>;
}): Promise<Metadata> {
  const { id, locale } = await params;
  const move = await getMove(id, locale);
  if (!move) return {};

  const videoId = extractVideoId(move.youtubeUrl);
  const image =
    move.imageUrl ?? (videoId ? `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` : null);
  const description = move.description ?? `Learn the ${move.title} pole dance move.`;

  return {
    title: `${move.title} | Pole Dance Catalog`,
    description,
    openGraph: {
      title: move.title,
      description,
      ...(image && { images: [{ url: image }] }),
    },
  };
}

export default async function MoveDetailPage({
  params,
}: {
  params: Promise<{ id: string; locale: Locale }>;
}) {
  const { id, locale } = await params;
  // The DB-checked user, so a blocked or reset-password session doesn't read someone's progress.
  const userId = (await getActiveSessionUser())?.id;
  const [move, userState] = await Promise.all([
    getMove(id, locale),
    userId ? getMoveUserState(id, userId) : null,
  ]);

  if (!move) return notFound();

  const related = await getRelatedMovesAction(
    move.tags.map((t) => t.id),
    id,
    locale,
  );

  const isAuthenticated = !!userId;

  return (
    <main>
      <div className="hidden sm:block">
        <MoveBreadcrumb moveName={move.title} />
      </div>
      <MovePlayer
        title={move.title}
        category={move.category}
        youtubeUrl={move.youtubeUrl}
        imageUrl={move.imageUrl}
        focalX={move.focalX}
        focalY={move.focalY}
        stepsData={move.stepsData}
        difficulty={move.difficulty}
        description={move.description}
        tags={move.tags}
        poleTypes={move.poleTypes}
        moveId={move.id}
        isFavourited={userState?.isFavourited ?? false}
        isAuthenticated={isAuthenticated}
        currentProgress={userState?.currentProgress ?? null}
        gripType={move.gripType}
        entry={move.entry}
        duration={move.duration}
        coachNote={move.coachNote}
        coachNoteAuthor={move.coachNoteAuthor}
      />
      <RelatedMoves moves={related} />
    </main>
  );
}
