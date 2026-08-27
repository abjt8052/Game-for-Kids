import { bundledNodePool, FALLBACK_TRAJECTORIES } from './fallbackData.ts';
import {
  MAX_SPARES,
  parseCachedDay,
  parseSpares,
  pushSpare,
  takeSpare,
  type CachedDay,
} from './mapCache.ts';
import {
  NODES_PER_MAP,
  labelKey,
  parseTrajectory,
  type Trajectory,
  type TrajectoryNode,
} from './schema.ts';
import { createRng, shuffle } from '../utils/random.ts';

/**
 * The Content Engine.
 *
 * Opening the app never waits on the network. Today's map comes from the cache,
 * from a map generated ahead of time, or from the bundled content - in that
 * order, all of it local. The LLM is only ever asked for *tomorrow's* map, in
 * the background, or for a "Surprise me!" when the cupboard is bare.
 */

/** Where a map came from. Shown to a grown-up in the settings sheet. */
export type MapSource =
  /** Replayed from today's cache - the child reopened the app. */
  | 'today'
  /** A map the background pre-fetch had already generated. */
  | 'spare'
  /** Fetched from the content server just now. */
  | 'live'
  /** The bundled offline content. */
  | 'offline';

export type DailyMap = {
  day: string;
  trajectory: Trajectory;
  source: MapSource;
  /** Human-readable trail of what happened while assembling the map. */
  notes: string[];
};

export type EngineStorage = {
  readToday: () => Promise<unknown>;
  writeToday: (value: CachedDay) => Promise<void>;
  readSpares: () => Promise<unknown>;
  writeSpares: (value: Trajectory[]) => Promise<void>;
};

export type EngineOptions = {
  /** Local calendar day, YYYY-MM-DD. */
  day: string;
  /** Seed for choosing bundled content. Same seed, same map. */
  seed: number;
  endpoint?: string | undefined;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  storage?: Partial<EngineStorage>;
  /** Map name played last, so a fresh one is picked where possible. */
  avoidName?: string | undefined;
};

export const DEFAULT_REQUEST_TIMEOUT_MS = 12000;

/* ------------------------------------------------------------ storage glue */

/** A storage layer that remembers nothing. Used when none is supplied. */
const NO_STORAGE: EngineStorage = {
  readToday: async () => null,
  writeToday: async () => undefined,
  readSpares: async () => null,
  writeSpares: async () => undefined,
};

/**
 * Storage lives on the device and can fail for reasons that have nothing to do
 * with us. Every call is wrapped so a broken cache costs the cache, not the day.
 */
function safeStorage(storage?: Partial<EngineStorage>): EngineStorage {
  const merged = { ...NO_STORAGE, ...storage };
  return {
    readToday: () => merged.readToday().catch(() => null),
    writeToday: (value) => merged.writeToday(value).catch(() => undefined),
    readSpares: () => merged.readSpares().catch(() => null),
    writeSpares: (value) => merged.writeSpares(value).catch(() => undefined),
  };
}

/* --------------------------------------------------------- building a map */

/** Identity of a node for de-duplication: its question plus its answer. */
function nodeKey(node: TrajectoryNode): string {
  const question = node.type === 'story_page' ? node.comprehension_question : node;
  return `${node.type}:${labelKey(question.voice_prompt)}:${labelKey(question.correct_answer.label)}`;
}

/**
 * Trims a map to one session and, if it is short, pads it from the bundled
 * pool. Node order is preserved: a trajectory is a deliberate progression, not
 * a bag of puzzles.
 */
export function completeTrajectory(
  trajectory: Trajectory,
  seed: number,
  notes: string[] = [],
): { trajectory: Trajectory; notes: string[] } {
  const seen = new Set<string>();
  const nodes: TrajectoryNode[] = [];

  for (const node of trajectory.nodes) {
    if (nodes.length >= NODES_PER_MAP) break;
    const key = nodeKey(node);
    if (seen.has(key)) continue;
    seen.add(key);
    nodes.push(node);
  }

  const out = [...notes];

  if (nodes.length < NODES_PER_MAP) {
    const missing = NODES_PER_MAP - nodes.length;
    for (const entry of shuffle(bundledNodePool(), createRng(seed))) {
      if (nodes.length >= NODES_PER_MAP) break;
      const key = nodeKey(entry.node);
      if (seen.has(key)) continue;
      seen.add(key);
      nodes.push(entry.node);
    }
    out.push(`Topped the map up with ${missing} built-in node(s).`);
  }

  return { trajectory: { trajectory_name: trajectory.trajectory_name, nodes }, notes: out };
}

/**
 * Picks a bundled map. This is the app's floor: it needs no network, no server
 * and no API key, and it can never come back short.
 */
export function offlineTrajectory(seed: number, avoidName?: string): Trajectory {
  const candidates = FALLBACK_TRAJECTORIES.filter(
    (trajectory) => trajectory.trajectory_name !== avoidName,
  );
  const pool = candidates.length > 0 ? candidates : FALLBACK_TRAJECTORIES;
  const picked = shuffle(pool, createRng(seed))[0];

  if (!picked) {
    // Unreachable while fallbackData.json holds a valid map, but a child must
    // never meet an empty screen.
    return { trajectory_name: 'Discovery', nodes: [] };
  }
  return completeTrajectory(picked, seed).trajectory;
}

/* ------------------------------------------------------------- the network */

export type FetchResult =
  | { ok: true; trajectory: Trajectory; warnings: string[] }
  | { ok: false; reason: string };

/**
 * Asks the content server for a fresh map. Never throws: a slow, offline or
 * misbehaving server has to look exactly like "no server" to the caller.
 */
export async function fetchLiveTrajectory(
  endpoint: string,
  options: { timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<FetchResult> {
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
      body: JSON.stringify({ nodes: NODES_PER_MAP }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return { ok: false, reason: `content server replied ${response.status}` };
    }

    const parsed = parseTrajectory((await response.json()) as unknown);
    if (!parsed.ok) return { ok: false, reason: parsed.reason };

    return { ok: true, trajectory: parsed.trajectory, warnings: parsed.warnings };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : 'unknown network error' };
  } finally {
    clearTimeout(timer);
  }
}

/* -------------------------------------------------------------- the flows */

/**
 * Today's map, resolved entirely from the device. This is what the app calls on
 * open, and it deliberately never touches the network - a child should never
 * watch a spinner to find out what today holds.
 */
export async function openDailyMap(options: EngineOptions): Promise<DailyMap> {
  const storage = safeStorage(options.storage);

  const cached = parseCachedDay(await storage.readToday());
  if (cached && cached.day === options.day) {
    return {
      day: options.day,
      trajectory: cached.trajectory,
      source: 'today',
      notes: ["Continued today's map from the cache."],
    };
  }

  const spares = parseSpares(await storage.readSpares());
  const { taken, rest } = takeSpare(spares);

  if (taken) {
    await storage.writeSpares(rest);
    await storage.writeToday({ day: options.day, trajectory: taken });
    return {
      day: options.day,
      trajectory: taken,
      source: 'spare',
      notes: ['Played the map generated ahead of time.'],
    };
  }

  const trajectory = offlineTrajectory(options.seed, options.avoidName);
  await storage.writeToday({ day: options.day, trajectory });
  return {
    day: options.day,
    trajectory,
    source: 'offline',
    notes: ['Played a built-in map.'],
  };
}

export type PrefetchResult = {
  fetched: boolean;
  spares: number;
  reason: string;
};

/**
 * Generates tomorrow's map in the background and parks it in the spare queue.
 * Called after the app has already handed the child something to play, so its
 * latency is invisible and its failure is harmless.
 */
export async function prefetchNextMap(options: EngineOptions): Promise<PrefetchResult> {
  const endpoint = options.endpoint?.trim();
  const storage = safeStorage(options.storage);
  const spares = parseSpares(await storage.readSpares());

  if (!endpoint) {
    return { fetched: false, spares: spares.length, reason: 'no content server configured' };
  }
  if (spares.length >= MAX_SPARES) {
    return { fetched: false, spares: spares.length, reason: 'the spare queue is full' };
  }
  if (spares.length >= 1) {
    return { fetched: false, spares: spares.length, reason: "tomorrow's map is already waiting" };
  }

  const live = await fetchLiveTrajectory(endpoint, {
    timeoutMs: options.timeoutMs,
    fetchImpl: options.fetchImpl,
  });
  if (!live.ok) {
    return { fetched: false, spares: spares.length, reason: live.reason };
  }

  const { trajectory } = completeTrajectory(live.trajectory, options.seed);
  const next = pushSpare(spares, trajectory);
  await storage.writeSpares(next);

  return { fetched: true, spares: next.length, reason: `generated "${trajectory.trajectory_name}"` };
}

/**
 * One more map, right now. The spare queue is checked first so the usual case
 * is instant; only an empty queue reaches the network, and that is the one
 * moment the app is allowed to show a blocking loading overlay.
 */
export async function requestSurpriseMap(options: EngineOptions): Promise<DailyMap> {
  const storage = safeStorage(options.storage);
  const spares = parseSpares(await storage.readSpares());
  const { taken, rest } = takeSpare(spares);

  if (taken) {
    await storage.writeSpares(rest);
    return {
      day: options.day,
      trajectory: taken,
      source: 'spare',
      notes: ['Surprise map came from the pre-fetched queue.'],
    };
  }

  const endpoint = options.endpoint?.trim();
  if (endpoint) {
    const live = await fetchLiveTrajectory(endpoint, {
      timeoutMs: options.timeoutMs,
      fetchImpl: options.fetchImpl,
    });
    if (live.ok) {
      const { trajectory, notes } = completeTrajectory(live.trajectory, options.seed, [
        'Surprise map generated just now.',
        ...live.warnings,
      ]);
      return { day: options.day, trajectory, source: 'live', notes };
    }

    return {
      day: options.day,
      trajectory: offlineTrajectory(options.seed, options.avoidName),
      source: 'offline',
      notes: [`Content Engine unavailable (${live.reason}).`, 'Played a built-in map.'],
    };
  }

  return {
    day: options.day,
    trajectory: offlineTrajectory(options.seed, options.avoidName),
    source: 'offline',
    notes: ['Played another built-in map.'],
  };
}
