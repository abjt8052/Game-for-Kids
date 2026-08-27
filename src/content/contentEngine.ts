import { FALLBACK_PACKS } from './fallbackPacks.ts';
import {
  PUZZLES_PER_SESSION,
  labelKey,
  parsePack,
  type Puzzle,
  type PuzzlePack,
} from './schema.ts';
import { createRng, hashString, shuffle, type Rng } from '../utils/random.ts';

/**
 * Where a session's puzzles came from. Surfaced in the grown-ups panel so a
 * parent can tell at a glance whether the Content Engine is actually wired up.
 */
export type SessionSource = 'live' | 'cache' | 'offline';

export type PlaySession = {
  theme: string;
  puzzles: Puzzle[];
  source: SessionSource;
  /** Human-readable trail of what happened while building the session. */
  notes: string[];
};

export type LoadSessionOptions = {
  /**
   * URL of the content server (see `server/contentServer.ts`). When this is
   * empty the engine never touches the network and plays offline content -
   * which is exactly the Version-0 default.
   */
  endpoint?: string | undefined;
  /** Seed for every shuffle in this session. Same seed, same session. */
  seed?: number;
  /** Theme played last time, so a fresh session picks something different. */
  lastTheme?: string | undefined;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  readCache?: () => Promise<PuzzlePack | null>;
  writeCache?: (pack: PuzzlePack) => Promise<void>;
};

export const DEFAULT_REQUEST_TIMEOUT_MS = 8000;

/** Identity of a puzzle for de-duplication: the question plus its answer. */
function puzzleKey(puzzle: Puzzle): string {
  return `${puzzle.type}:${labelKey(puzzle.voice_prompt)}:${labelKey(puzzle.correct_answer.label)}`;
}

/** Flattens every offline puzzle into one pool, remembering its pack theme. */
function offlinePool(): { theme: string; puzzle: Puzzle }[] {
  const pool: { theme: string; puzzle: Puzzle }[] = [];
  for (const pack of FALLBACK_PACKS) {
    for (const puzzle of pack.puzzles) {
      pool.push({ theme: pack.theme, puzzle });
    }
  }
  return pool;
}

/**
 * Takes up to `PUZZLES_PER_SESSION` puzzles from a pack, shuffled, skipping
 * anything already chosen.
 */
function takePuzzles(candidates: readonly Puzzle[], rng: Rng, exclude: Set<string>): Puzzle[] {
  const chosen: Puzzle[] = [];
  for (const puzzle of shuffle(candidates, rng)) {
    if (chosen.length >= PUZZLES_PER_SESSION) break;
    const key = puzzleKey(puzzle);
    if (exclude.has(key)) continue;
    exclude.add(key);
    chosen.push(puzzle);
  }
  return chosen;
}

/**
 * Builds a complete offline session. This is the app's floor: it works with no
 * network, no server, no API key, and it can never come back short.
 */
export function buildOfflineSession(seed: number, lastTheme?: string): PlaySession {
  const rng = createRng(seed);
  const candidates = FALLBACK_PACKS.filter((pack) => pack.theme !== lastTheme);
  const packs = shuffle(candidates.length > 0 ? candidates : FALLBACK_PACKS, rng);
  const pack = packs[0] as PuzzlePack;

  const used = new Set<string>();
  const puzzles = takePuzzles(pack.puzzles, rng, used);

  if (puzzles.length < PUZZLES_PER_SESSION) {
    // A hand-authored pack is always big enough, but topping up from the wider
    // pool means an edited pack can never produce a short session.
    for (const entry of shuffle(offlinePool(), rng)) {
      if (puzzles.length >= PUZZLES_PER_SESSION) break;
      const key = puzzleKey(entry.puzzle);
      if (used.has(key)) continue;
      used.add(key);
      puzzles.push(entry.puzzle);
    }
  }

  return {
    theme: pack.theme,
    puzzles,
    source: 'offline',
    notes: ['Played the built-in puzzle pack.'],
  };
}

/**
 * Turns a validated pack into a full session, padding from offline content when
 * the pack is short. The child always gets five puzzles.
 */
export function buildSessionFromPack(
  pack: PuzzlePack,
  source: SessionSource,
  seed: number,
  notes: string[] = [],
): PlaySession {
  const rng = createRng(seed);
  const used = new Set<string>();
  const puzzles = takePuzzles(pack.puzzles, rng, used);
  const sessionNotes = [...notes];

  if (puzzles.length < PUZZLES_PER_SESSION) {
    const missing = PUZZLES_PER_SESSION - puzzles.length;
    for (const entry of shuffle(offlinePool(), rng)) {
      if (puzzles.length >= PUZZLES_PER_SESSION) break;
      const key = puzzleKey(entry.puzzle);
      if (used.has(key)) continue;
      used.add(key);
      puzzles.push(entry.puzzle);
    }
    sessionNotes.push(`Topped the session up with ${missing} built-in puzzle(s).`);
  }

  return { theme: pack.theme, puzzles, source, notes: sessionNotes };
}

export type FetchPackResult =
  | { ok: true; pack: PuzzlePack; warnings: string[] }
  | { ok: false; reason: string };

/**
 * Asks the content server for a fresh pack. Never throws: a slow, offline or
 * misbehaving server has to look exactly like "no server" to the caller.
 */
export async function fetchLivePack(
  endpoint: string,
  options: { timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<FetchPackResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
  const doFetch = options.fetchImpl ?? globalThis.fetch;

  if (typeof doFetch !== 'function') {
    return { ok: false, reason: 'no fetch implementation available' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await doFetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ count: PUZZLES_PER_SESSION }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return { ok: false, reason: `content server replied ${response.status}` };
    }

    const payload: unknown = await response.json();
    const parsed = parsePack(payload);
    if (!parsed.ok) {
      return { ok: false, reason: parsed.reason };
    }
    return { ok: true, pack: parsed.pack, warnings: parsed.warnings };
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'unknown network error';
    return { ok: false, reason };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The one call the UI makes. Tries the Content Engine, falls back to the last
 * good pack, then to bundled content - and always resolves with a playable
 * five-puzzle session.
 */
export async function loadSession(options: LoadSessionOptions = {}): Promise<PlaySession> {
  const seed = options.seed ?? hashString(String(Date.now()));
  const endpoint = options.endpoint?.trim();

  if (endpoint) {
    const live = await fetchLivePack(endpoint, {
      timeoutMs: options.timeoutMs,
      fetchImpl: options.fetchImpl,
    });

    if (live.ok) {
      if (options.writeCache) {
        // A failed cache write must never cost the child their session.
        await options.writeCache(live.pack).catch(() => undefined);
      }
      return buildSessionFromPack(live.pack, 'live', seed, [
        'Fresh puzzles from the Content Engine.',
        ...live.warnings,
      ]);
    }

    if (options.readCache) {
      const cached = await options.readCache().catch(() => null);
      if (cached) {
        const parsed = parsePack(cached);
        if (parsed.ok) {
          return buildSessionFromPack(parsed.pack, 'cache', seed, [
            `Content Engine unavailable (${live.reason}); replayed the last pack.`,
          ]);
        }
      }
    }

    const offline = buildOfflineSession(seed, options.lastTheme);
    offline.notes = [`Content Engine unavailable (${live.reason}).`, ...offline.notes];
    return offline;
  }

  return buildOfflineSession(seed, options.lastTheme);
}
