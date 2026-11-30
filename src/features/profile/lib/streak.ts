export type StreakUpdate = {
  shouldUpdate: boolean;
  newCurrentStreak: number;
  newLongestStreak: number;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function computeNewStreak(
  lastActiveDate: string | null,
  today: string,
  currentStreak: number,
  longestStreak: number,
): StreakUpdate {
  if (!DATE_RE.test(today)) throw new Error('Invalid date format');
  if (lastActiveDate !== null && !DATE_RE.test(lastActiveDate)) {
    throw new Error('Invalid date format');
  }

  if (lastActiveDate === today) {
    return {
      shouldUpdate: false,
      newCurrentStreak: currentStreak,
      newLongestStreak: longestStreak,
    };
  }

  if (lastActiveDate === null) {
    return {
      shouldUpdate: true,
      newCurrentStreak: 1,
      newLongestStreak: Math.max(longestStreak, 1),
    };
  }

  const lastMs = Date.UTC(
    Number(lastActiveDate.slice(0, 4)),
    Number(lastActiveDate.slice(5, 7)) - 1,
    Number(lastActiveDate.slice(8, 10)),
  );
  const todayMs = Date.UTC(
    Number(today.slice(0, 4)),
    Number(today.slice(5, 7)) - 1,
    Number(today.slice(8, 10)),
  );
  const diffDays = Math.round((todayMs - lastMs) / 86_400_000);

  if (diffDays < 0) {
    return {
      shouldUpdate: false,
      newCurrentStreak: currentStreak,
      newLongestStreak: longestStreak,
    };
  }

  const newCurrent = diffDays === 1 ? currentStreak + 1 : 1;
  const newLongest = Math.max(longestStreak, newCurrent);
  return { shouldUpdate: true, newCurrentStreak: newCurrent, newLongestStreak: newLongest };
}

/** Today's date (YYYY-MM-DD) in an IANA time zone, or null if the zone is unknown. */
export function localDateIn(timezone: string, now: Date = new Date()): string | null {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(now);
  } catch {
    return null;
  }
}

/**
 * Picks the day and zone for a streak ping. A new zone is adopted only when it gives the same date as the
 * stored one, so hopping between zones can't skip ahead or fill in a missed day.
 */
export function resolveStreakDay(
  requestedZone: string,
  storedZone: string | null,
  now: Date = new Date(),
): { today: string; timezone: string } | null {
  const requestedDay = localDateIn(requestedZone, now);
  if (!requestedDay) return null;
  const storedDay = storedZone ? localDateIn(storedZone, now) : null;
  if (!storedDay || storedDay === requestedDay) {
    return { today: requestedDay, timezone: requestedZone };
  }
  return { today: storedDay, timezone: storedZone! };
}
