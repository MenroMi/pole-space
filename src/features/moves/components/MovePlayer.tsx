'use client';
import type { Category, Difficulty, PoleType } from '@prisma/client';
import { ArrowLeft } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

import { Link } from '@/i18n/navigation';
import type { LocalizedTag } from '@/shared/lib/localize';
import type { LearnStatus } from '@/shared/types';

import type { StepItem } from '../types';

import MoveBreakdown from './MoveBreakdown';
import MoveFavouriteButton from './MoveFavouriteButton';
import MoveHero from './MoveHero';
import MoveMeta from './MoveMeta';
import { MoveProgressPicker } from './MoveProgressPicker';
import MoveSpecs from './MoveSpecs';

type MovePlayerProps = {
  title: string;
  category: Category;
  youtubeUrl: string;
  imageUrl: string | null;
  focalX: number;
  focalY: number;
  stepsData: StepItem[];
  difficulty: Difficulty;
  description: string | null;
  tags: LocalizedTag[];
  poleTypes: PoleType[];
  moveId: string;
  isFavourited: boolean;
  isAuthenticated: boolean;
  currentProgress: LearnStatus | null;
  gripType: string | null;
  entry: string | null;
  duration: string | null;
  coachNote: string | null;
  coachNoteAuthor: string | null;
};

export default function MovePlayer({
  title,
  category,
  youtubeUrl,
  imageUrl,
  focalX,
  focalY,
  stepsData,
  difficulty,
  description,
  tags,
  poleTypes,
  moveId,
  isFavourited,
  isAuthenticated,
  currentProgress,
  gripType,
  entry,
  duration,
  coachNote,
  coachNoteAuthor,
}: MovePlayerProps) {
  const t = useTranslations('moves');
  const [seekRequest, setSeekRequest] = useState<{ seconds: number } | null>(null);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    };
  }, []);

  function handleSeek(seconds: number) {
    const request = { seconds };
    if (window.scrollY === 0) {
      setSeekRequest(request);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      scrollTimerRef.current = setTimeout(() => setSeekRequest(request), 400);
    }
  }

  return (
    <div className="mx-auto max-w-[1280px] px-4 pb-8 sm:px-8 sm:py-8">
      {/* Mobile page header: ← title ♡ — sticky below global Header (h-14) */}
      <div className="sticky top-14 z-40 -mx-4 mb-3 flex items-center gap-2 border-b border-outline-variant/15 bg-surface/80 px-4 py-2 backdrop-blur-md sm:hidden">
        <Link
          href="/catalog"
          aria-label={t('backToCatalog')}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-on-surface-variant transition-colors hover:text-on-surface"
        >
          <ArrowLeft size={20} aria-hidden="true" />
        </Link>
        <p className="flex-1 truncate font-display text-[17px] font-semibold tracking-[-0.02em] text-on-surface lowercase">
          {title}
        </p>
        <MoveFavouriteButton
          moveId={moveId}
          isFavourited={isFavourited}
          isAuthenticated={isAuthenticated}
          iconOnly
        />
      </div>

      {/* Hero grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.4fr_1fr] lg:gap-8">
        {/* Left: video player */}
        <MoveHero
          title={title}
          youtubeUrl={youtubeUrl}
          imageUrl={imageUrl}
          focalX={focalX}
          focalY={focalY}
          seekRequest={seekRequest ?? undefined}
        />

        {/* Right: info panel */}
        <div className="flex flex-col gap-5">
          {/* Desktop sits above the title; mobile repeats it below the description. */}
          <MoveMeta difficulty={difficulty} category={category} className="hidden sm:flex" />

          {/* Title — desktop only (mobile header has it) */}
          <h1 className="hidden font-display text-[28px] leading-[1.05] font-semibold tracking-[-0.04em] text-on-surface lowercase sm:block sm:text-[40px] sm:leading-[0.95] lg:text-[52px]">
            {title}
          </h1>

          {/* Description */}
          {description && (
            <p className="font-sans text-base leading-relaxed text-on-surface-variant">
              {description}
            </p>
          )}

          <MoveMeta difficulty={difficulty} category={category} className="flex sm:hidden" />

          {/* Tags — desktop only */}
          {tags.length > 0 && (
            <div className="hidden flex-wrap gap-1.5 sm:flex">
              {tags.map((tag) => (
                <span
                  key={tag.id}
                  className={`rounded-full px-3 py-1 font-sans text-[10px] font-semibold tracking-[0.18em] uppercase ${
                    tag.color ? '' : 'border border-outline-variant/30 text-on-surface-variant'
                  }`}
                  style={
                    tag.color ? { backgroundColor: `${tag.color}28`, color: tag.color } : undefined
                  }
                >
                  {tag.name}
                </span>
              ))}
            </div>
          )}

          {/* Actions */}
          <div className="mt-2 flex items-center gap-3">
            {/* Favourite button — desktop only (mobile header has icon-only version) */}
            <MoveFavouriteButton
              moveId={moveId}
              isFavourited={isFavourited}
              isAuthenticated={isAuthenticated}
            />
            {isAuthenticated ? (
              <div className="flex-1">
                <MoveProgressPicker moveId={moveId} initialStatus={currentProgress} />
              </div>
            ) : (
              <Link
                href="/login"
                className="h-full flex-1 rounded-lg border border-outline-variant/20 px-3 py-3 text-center font-sans text-xs font-semibold text-on-surface-variant transition-colors hover:border-outline-variant/40 hover:text-on-surface"
              >
                {t('loginToTrack')}
              </Link>
            )}
          </div>
        </div>
      </div>

      <MoveSpecs gripType={gripType} entry={entry} duration={duration} poleTypes={poleTypes} />

      <div className="mt-6 sm:mt-10">
        <MoveBreakdown
          stepsData={stepsData}
          onSeek={handleSeek}
          coachNote={coachNote}
          coachNoteAuthor={coachNoteAuthor}
        />
      </div>
    </div>
  );
}
