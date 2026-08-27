import { assembleTrajectory, topUpTrajectory } from './assemble.ts';
import {
  BUNDLED_LIBRARY,
  EMPTY_LIBRARY,
  mergeLibraries,
  parseLibrary,
  topicCoverage,
  type ContentLibrary,
} from './library.ts';
import {
  MAX_SPARES,
  parseCachedDay,
  parseSpares,
  pushSpare,
  takeSpare,
  type CachedDay,
} from './mapCache.ts';
import { NODES_PER_MAP, nodeKey, parseTrajectory, type Trajectory } from './schema.ts';
import { emptyHistory, parseHistory, type PlayHistory } from '../state/history.ts';

/**
 * The Content Engine.
 *
 * Opening the app never waits on the network. Today's map is assembled on the
 * device from the content library, steered away from whatever was played
 * recently. The LLM is only ever asked for *tomorrow's* map in the background,
 * for a "Surprise me!", or - on demand from the grown-ups sheet - for a batch
 * of brand new material to add to the library permanently.
 *
 * Everything the engine downloads is saved to the device, so the app keeps
 * working with the network switched off, with more content than it shipped with.
 */

/** Where a map came from. Shown to a grown-up in the settings sheet. */
export type MapSource =
  /** Replayed from today's cache - the child reopened the app. */
  | 'today'
  /** A map the background pre-fetch had already generated. */
  | 'spare'
  /** Fetched from the content server just now. */
  | 'live'
  /** Assembled from the on-device library. */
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
  /** The library downloaded by "Update content", on top of the bundled one. */
  readLibrary: () => Promise<unknown>;
  writeLibrary: (value: ContentLibrary) => Promise<void>;
  readHistory: () => Promise<unknown>;
};

export type EngineOptions = {
  /** Local calendar day, YYYY-MM-DD. */
  day: string;
  /** Seed for assembling a map. Same seed and history, same map. */
  seed: number;
  endpoint?: string | undefined;
  /** Where "Update content" posts. Defaults to the endpoint's sibling /update. */
  updateEndpoint?: string | undefined;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  storage?: Partial<EngineStorage>;
};

export const DEFAULT_REQUEST_TIMEOUT_MS = 12000;
/** Generating a batch of new material takes longer than one map. */
export const DEFAULT_UPDATE_TIMEOUT_MS = 90000;

/* ------------------------------------------------------------ storage glue */

const NO_STORAGE: EngineStorage = {
  readToday: async () => null,
  writeToday: async () => undefined,
  readSpares: async () => null,
  writeSpares: async () => undefined,
  readLibrary: async () => null,
  writeLibrary: async () => undefined,
  readHistory: async () => null,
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
    readLibrary: () => merged.readLibrary().catch(() => null),
    writeLibrary: (value) => merged.writeLibrary(value).catch(() => undefined),
    readHistory: () => merged.readHistory().catch(() => null),
  };
}

/**
 * The library the app can actually draw on: what shipped inside it, plus
 * everything "Update content" has added since. Bundled nodes always win a
 * collision, so a download can never quietly replace them.
 */
export async function loadLibrary(storage: EngineStorage): Promise<ContentLibrary> {
  const learned = parseLibrary(await storage.readLibrary()).library;
  return learned.nodes.length > 0 ? mergeLibraries(BUNDLED_LIBRARY, learned) : BUNDLED_LIBRARY;
}

async function loadHistory(storage: EngineStorage): Promise<PlayHistory> {
  return parseHistory(await storage.readHistory());
}

/* ------------------------------------------------------------- the network */

export type FetchResult =
  | { ok: true; trajectory: Trajectory; warnings: string[] }
  | { ok: false; reason: string };

async function postJson(
  url: string,
  body: unknown,
  options: { timeoutMs: number; fetchImpl?: typeof fetch },
): Promise<{ ok: true; payload: unknown } | { ok: false; reason: string }> {
  const doFetch = options.fetchImpl ?? globalThis.fetch;
  if (typeof doFetch !== 'function') {
    return { ok: false, reason: 'no fetch implementation available' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs);

  try {
    const response = await doFetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) {
      return { ok: false, reason: `content server replied ${response.status}` };
    }
    return { ok: true, payload: (await response.json()) as unknown };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : 'unknown network error' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Asks the content server for a fresh map. Never throws: a slow, offline or
 * misbehaving server has to look exactly like "no server" to the caller.
 */
export async function fetchLiveTrajectory(
  endpoint: string,
  options: { timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<FetchResult> {
  const result = await postJson(
    endpoint,
    { nodes: NODES_PER_MAP },
    { timeoutMs: options.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS, fetchImpl: options.fetchImpl },
  );
  if (!result.ok) return result;

  const parsed = parseTrajectory(result.payload);
  if (!parsed.ok) return { ok: false, reason: parsed.reason };
  return { ok: true, trajectory: parsed.trajectory, warnings: parsed.warnings };
}

/**
 * Where "Update content" posts. One `EXPO_PUBLIC_CONTENT_API_URL` is enough for
 * the usual setup: `.../content` has a sibling `.../update`.
 */
export function deriveUpdateEndpoint(contentEndpoint: string): string {
  const trimmed = contentEndpoint.trim().replace(/\/+$/, '');
  if (trimmed.length === 0) return '';
  if (trimmed.endsWith('/content')) return `${trimmed.slice(0, -'/content'.length)}/update`;
  return `${trimmed}/update`;
}

/* --------------------------------------------------------- building a map */

/** Assembles a map from the on-device library. Needs nothing but the device. */
export async function offlineDailyMap(
  options: EngineOptions,
  library: ContentLibrary,
  history: PlayHistory,
): Promise<Trajectory> {
  return assembleTrajectory({ library, seed: options.seed, history });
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

  const [library, history] = await Promise.all([loadLibrary(storage), loadHistory(storage)]);
  const trajectory = assembleTrajectory({ library, seed: options.seed, history });
  await storage.writeToday({ day: options.day, trajectory });

  return {
    day: options.day,
    trajectory,
    source: 'offline',
    notes: [`Assembled from ${library.nodes.length} activities on this device.`],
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

  const [library, history] = await Promise.all([loadLibrary(storage), loadHistory(storage)]);
  const trajectory = topUpTrajectory(live.trajectory, library, options.seed, history);
  const next = pushSpare(spares, trajectory);
  await storage.writeSpares(next);

  return { fetched: true, spares: next.length, reason: `generated "${trajectory.trajectory_name}"` };
}

/**
 * One more map, right now. The spare queue is checked first so the usual case
 * is instant; an empty queue reaches the network, and if that fails the library
 * assembles one anyway. There is no dead end.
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

  const [library, history] = await Promise.all([loadLibrary(storage), loadHistory(storage)]);
  const endpoint = options.endpoint?.trim();

  if (endpoint) {
    const live = await fetchLiveTrajectory(endpoint, {
      timeoutMs: options.timeoutMs,
      fetchImpl: options.fetchImpl,
    });
    if (live.ok) {
      return {
        day: options.day,
        trajectory: topUpTrajectory(live.trajectory, library, options.seed, history),
        source: 'live',
        notes: ['Surprise map generated just now.', ...live.warnings],
      };
    }

    return {
      day: options.day,
      trajectory: assembleTrajectory({ library, seed: options.seed, history }),
      source: 'offline',
      notes: [`Content Engine unavailable (${live.reason}).`, 'Assembled one from the library.'],
    };
  }

  return {
    day: options.day,
    trajectory: assembleTrajectory({ library, seed: options.seed, history }),
    source: 'offline',
    notes: ['Assembled another map from the library.'],
  };
}

/* ----------------------------------------------------- growing the library */

export type UpdateResult = {
  ok: boolean;
  /** Nodes that were new and have been saved to the device. */
  added: number;
  /** Nodes the batch offered that were already known. */
  duplicates: number;
  /** Nodes that failed validation and were discarded. */
  rejected: number;
  /** Topics the library now covers. */
  topics: number;
  /** Total activities available offline after the update. */
  total: number;
  reason: string;
};

/**
 * "Update content": asks the Content Engine to reason about which topics the
 * child has already covered and generate genuinely new material for the ones
 * they have not.
 *
 * Everything that survives validation is merged into the device's library and
 * saved, so the new activities are available offline from then on. This is the
 * only flow in the app that a grown-up triggers by hand, and the only one that
 * is expected to take a while.
 */
export async function updateContentLibrary(options: EngineOptions): Promise<UpdateResult> {
  const storage = safeStorage(options.storage);
  const learned = parseLibrary(await storage.readLibrary()).library;
  const current = learned.nodes.length > 0 ? mergeLibraries(BUNDLED_LIBRARY, learned) : BUNDLED_LIBRARY;

  const base: UpdateResult = {
    ok: false,
    added: 0,
    duplicates: 0,
    rejected: 0,
    topics: topicCoverage(current).size,
    total: current.nodes.length,
    reason: '',
  };

  const endpoint =
    options.updateEndpoint?.trim() || deriveUpdateEndpoint(options.endpoint?.trim() ?? '');
  if (!endpoint) {
    return { ...base, reason: 'No content server is configured, so there is nothing to ask.' };
  }

  const knownTopics = [...topicCoverage(current).keys()].sort();
  const result = await postJson(
    endpoint,
    { knownTopics, have: current.nodes.length },
    {
      timeoutMs: options.timeoutMs ?? DEFAULT_UPDATE_TIMEOUT_MS,
      fetchImpl: options.fetchImpl,
    },
  );

  if (!result.ok) return { ...base, reason: result.reason };

  const parsed = parseLibrary(result.payload);
  if (parsed.library.nodes.length === 0) {
    return {
      ...base,
      rejected: parsed.dropped,
      reason: parsed.warnings[0] ?? 'the update contained nothing usable',
    };
  }

  // Merge against everything already known so a repeat of a bundled activity is
  // counted as a duplicate rather than saved twice.
  const before = current.nodes.length;
  const merged = mergeLibraries(current, parsed.library);
  const added = merged.nodes.length - before;

  if (added > 0) {
    // Only the downloaded half is persisted; the bundled half ships in the app,
    // so saving it again would just grow the file on disk for nothing. And a
    // batch that added nothing is not worth a write at all.
    const bundledKeys = new Set(BUNDLED_LIBRARY.nodes.map(nodeKey));
    const learnedNext = mergeLibraries(learned, parsed.library);
    await storage.writeLibrary({
      nodes: learnedNext.nodes.filter((node) => !bundledKeys.has(nodeKey(node))),
      topicTitles: { ...learned.topicTitles, ...parsed.library.topicTitles },
    });
  }

  return {
    ok: added > 0,
    added,
    duplicates: parsed.library.nodes.length - added,
    rejected: parsed.dropped,
    topics: topicCoverage(merged).size,
    total: merged.nodes.length,
    reason:
      added > 0
        ? `Added ${added} new activities.`
        : 'The server had nothing the app did not already know.',
  };
}

/** How much material is available offline right now. */
export async function libraryStats(
  storage: Partial<EngineStorage> | undefined,
): Promise<{ total: number; topics: number; downloaded: number }> {
  const safe = safeStorage(storage);
  const learned = parseLibrary(await safe.readLibrary()).library;
  const merged = learned.nodes.length > 0 ? mergeLibraries(BUNDLED_LIBRARY, learned) : BUNDLED_LIBRARY;
  return {
    total: merged.nodes.length,
    topics: topicCoverage(merged).size,
    downloaded: learned.nodes.length,
  };
}

export { EMPTY_LIBRARY, emptyHistory };
