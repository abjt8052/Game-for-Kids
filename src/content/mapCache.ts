import { NODES_PER_MAP, parseTrajectory, type Trajectory } from './schema.ts';

/**
 * The shape of the on-device cache, and the pure rules for moving maps in and
 * out of it. Storage itself lives in `services/storage.ts`; this file has no
 * dependencies so the caching logic can be tested directly.
 *
 * Two slots:
 *   - `today`  the map the child is playing, pinned to a calendar day.
 *   - `spares` maps generated ahead of time. The background pre-fetch fills
 *              this; tomorrow's open and "Surprise me!" both drain it.
 */

export type CachedDay = {
  /** Local calendar day, YYYY-MM-DD. */
  day: string;
  trajectory: Trajectory;
};

/** Enough to cover tomorrow plus a couple of "Surprise me!" taps. */
export const MAX_SPARES = 3;

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Reads the "today" slot. Anything unrecognisable comes back as null. */
export function parseCachedDay(raw: unknown): CachedDay | null {
  if (typeof raw === 'string') {
    try {
      return parseCachedDay(JSON.parse(raw) as unknown);
    } catch {
      return null;
    }
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;

  const record = raw as Record<string, unknown>;
  if (typeof record.day !== 'string' || !DAY_PATTERN.test(record.day)) return null;

  const parsed = parseTrajectory(record.trajectory);
  if (!parsed.ok) return null;

  return { day: record.day, trajectory: parsed.trajectory };
}

/** Reads the spare queue, dropping any entry that no longer validates. */
export function parseSpares(raw: unknown): Trajectory[] {
  if (typeof raw === 'string') {
    try {
      return parseSpares(JSON.parse(raw) as unknown);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(raw)) return [];

  const spares: Trajectory[] = [];
  for (const entry of raw) {
    if (spares.length >= MAX_SPARES) break;
    const parsed = parseTrajectory(entry);
    // A spare is only worth keeping if it can fill a whole map on its own.
    if (parsed.ok && parsed.trajectory.nodes.length >= NODES_PER_MAP) {
      spares.push(parsed.trajectory);
    }
  }
  return spares;
}

/**
 * Adds a freshly generated map to the queue. A map whose name is already
 * queued replaces it rather than stacking up - two identical days in a row is
 * the one thing the pre-fetch exists to avoid.
 */
export function pushSpare(
  spares: readonly Trajectory[],
  trajectory: Trajectory,
  max = MAX_SPARES,
): Trajectory[] {
  const withoutDuplicate = spares.filter(
    (spare) => spare.trajectory_name !== trajectory.trajectory_name,
  );
  return [...withoutDuplicate, trajectory].slice(-max);
}

/** Pops the oldest spare. Returns nulls rather than throwing on an empty queue. */
export function takeSpare(spares: readonly Trajectory[]): {
  taken: Trajectory | null;
  rest: Trajectory[];
} {
  if (spares.length === 0) return { taken: null, rest: [] };
  const [first, ...rest] = spares;
  return { taken: first ?? null, rest };
}
