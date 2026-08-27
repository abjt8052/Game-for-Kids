/**
 * The little bit of memory the app keeps between days: how many sessions have
 * been finished, how many stars they earned, and whether the child came back
 * today. Pure functions only, so the date arithmetic can be tested properly.
 */

export type Progress = {
  sessionsCompleted: number;
  totalStars: number;
  /** Consecutive days played, counting today. */
  streak: number;
  bestStreak: number;
  /** Local calendar day of the last finished session, as YYYY-MM-DD. */
  lastPlayedDay: string | null;
  /** Name of the last map played, so a fresh one is picked where possible. */
  lastTrajectory: string | null;
};

export const emptyProgress: Progress = {
  sessionsCompleted: 0,
  totalStars: 0,
  streak: 0,
  bestStreak: 0,
  lastPlayedDay: null,
  lastTrajectory: null,
};

/**
 * The local calendar day. Deliberately local rather than UTC: "yesterday" has
 * to mean what it means in the child's kitchen, not in Greenwich.
 */
export function dayKey(date: Date): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Whole days between two YYYY-MM-DD keys, or null if either is unparseable. */
export function daysBetween(from: string, to: string): number | null {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  return Math.round((end - start) / 86400000);
}

export type SessionResult = {
  stars: number;
  trajectoryName: string;
  /** Defaults to now. Injected by the tests. */
  at?: Date;
};

/** Folds a finished session into the stored progress. */
export function recordSession(progress: Progress, result: SessionResult): Progress {
  const today = dayKey(result.at ?? new Date());
  const gap = progress.lastPlayedDay ? daysBetween(progress.lastPlayedDay, today) : null;

  let streak: number;
  if (gap === 0) {
    // A second session on the same day does not extend the streak.
    streak = Math.max(1, progress.streak);
  } else if (gap === 1) {
    streak = progress.streak + 1;
  } else {
    streak = 1;
  }

  const stars = Number.isFinite(result.stars) ? Math.max(0, Math.round(result.stars)) : 0;

  return {
    sessionsCompleted: progress.sessionsCompleted + 1,
    totalStars: progress.totalStars + stars,
    streak,
    bestStreak: Math.max(progress.bestStreak, streak),
    lastPlayedDay: today,
    lastTrajectory: result.trajectoryName || progress.lastTrajectory,
  };
}

function positiveInt(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

/**
 * Reads whatever was on disk. Storage can hold anything - an older build's
 * shape, a half-written value - so every field is rebuilt defensively.
 */
export function parseProgress(raw: unknown): Progress {
  if (typeof raw === 'string') {
    try {
      return parseProgress(JSON.parse(raw) as unknown);
    } catch {
      return emptyProgress;
    }
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return emptyProgress;

  const record = raw as Record<string, unknown>;
  const streak = positiveInt(record.streak);

  return {
    sessionsCompleted: positiveInt(record.sessionsCompleted),
    totalStars: positiveInt(record.totalStars),
    streak,
    bestStreak: Math.max(streak, positiveInt(record.bestStreak)),
    lastPlayedDay: nonEmptyString(record.lastPlayedDay),
    lastTrajectory: nonEmptyString(record.lastTrajectory),
  };
}
