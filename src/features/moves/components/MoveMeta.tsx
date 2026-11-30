'use client';
import type { Category, Difficulty } from '@prisma/client';
import { useTranslations } from 'next-intl';
import type { CSSProperties } from 'react';

const DIFFICULTY_BADGE: Record<Difficulty, { className: string; style?: CSSProperties }> = {
  BEGINNER: { className: 'bg-secondary-container text-on-secondary-container' },
  INTERMEDIATE: { className: 'bg-primary-container text-on-surface' },
  ADVANCED: { className: '', style: { backgroundColor: '#92400e', color: '#fef3c7' } },
};

type MoveMetaProps = {
  difficulty: Difficulty;
  category: Category;
  className?: string;
};

export default function MoveMeta({ difficulty, category, className = '' }: MoveMetaProps) {
  const te = useTranslations('enums');
  const badge = DIFFICULTY_BADGE[difficulty];

  return (
    <div className={`items-center gap-2 ${className}`}>
      <span
        className={`rounded-full px-2.5 py-1 font-sans text-[10px] font-semibold tracking-[0.18em] uppercase sm:px-3 ${badge.className}`}
        style={badge.style}
      >
        {te(`difficulty.${difficulty}`)}
      </span>
      <span className="text-on-surface-variant/40" aria-hidden="true">
        ·
      </span>
      <span className="font-sans text-xs text-on-surface-variant">
        {te(`category.${category}`)}
      </span>
    </div>
  );
}
