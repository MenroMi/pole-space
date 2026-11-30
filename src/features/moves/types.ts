import type { LocalizedMove, LocalizedTag } from '@/shared/lib/localize';
import type { LearnStatus } from '@/shared/types';

export type StepItem = { text: string; timestamp?: number };

export type MoveDetail = Omit<LocalizedMove, 'stepsData'> & {
  stepsData: StepItem[];
  tags: LocalizedTag[];
};

export type MoveUserState = {
  isFavourited: boolean;
  currentProgress: LearnStatus | null;
};
