/**
 * What the child has already played.
 *
 * This is the memory that keeps the app from asking the same question twice in
 * a week. It records which nodes have been seen, how often each topic has come
 * up, and which map names have been used lately - and the assembler reads it to
 * steer the next day somewhere new.
 *
 * Pure and RN-free, so the rules can be tested directly.
 */

export type PlayHistory = {
  /** Node keys already played, oldest first. Bounded. */
  recentNodes: string[];
  /** Topic slug -> how many times it has come up. */
  topicCounts: Record<string, number>;
  /** Map names used lately, so two days running do not share a title. */
  recentMaps: string[];
};

export const emptyHistory: PlayHistory = {
  recentNodes: [],
  topicCounts: {},
  recentMaps: [],
};

/**
 * How many nodes to remember. Eight sessions' worth: long enough that a repeat
 * feels like a rediscovery rather than a rerun, short enough that a small
 * library still has something to offer.
 */
export const RECENT_NODE_LIMIT = 40;
export const RECENT_MAP_LIMIT = 6;

function positiveInt(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

function stringList(value: unknown, limit: number): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string') continue;
    const trimmed = entry.trim();
    if (trimmed.length === 0 || out.includes(trimmed)) continue;
    out.push(trimmed);
  }
  return out.slice(-limit);
}

/** Reads whatever was on disk, rebuilding every field defensively. */
export function parseHistory(raw: unknown): PlayHistory {
  if (typeof raw === 'string') {
    try {
      return parseHistory(JSON.parse(raw) as unknown);
    } catch {
      return emptyHistory;
    }
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return emptyHistory;

  const record = raw as Record<string, unknown>;
  const topicCounts: Record<string, number> = {};

  if (typeof record.topicCounts === 'object' && record.topicCounts !== null) {
    for (const [topic, count] of Object.entries(record.topicCounts as Record<string, unknown>)) {
      const cleaned = topic.trim();
      const value = positiveInt(count);
      if (cleaned.length > 0 && value > 0) topicCounts[cleaned] = value;
    }
  }

  return {
    recentNodes: stringList(record.recentNodes, RECENT_NODE_LIMIT),
    topicCounts,
    recentMaps: stringList(record.recentMaps, RECENT_MAP_LIMIT),
  };
}

export type PlayedMap = {
  nodeKeys: readonly string[];
  topics: readonly string[];
  mapName: string;
};

/** Folds a finished map into the history. */
export function recordPlayed(history: PlayHistory, played: PlayedMap): PlayHistory {
  const recentNodes = [...history.recentNodes];
  for (const key of played.nodeKeys) {
    const existing = recentNodes.indexOf(key);
    // Re-playing a node makes it the *most* recent, not a second entry.
    if (existing >= 0) recentNodes.splice(existing, 1);
    recentNodes.push(key);
  }

  const topicCounts = { ...history.topicCounts };
  for (const topic of played.topics) {
    const cleaned = topic.trim();
    if (cleaned.length === 0) continue;
    topicCounts[cleaned] = (topicCounts[cleaned] ?? 0) + 1;
  }

  const recentMaps = history.recentMaps.filter((name) => name !== played.mapName);
  if (played.mapName.trim().length > 0) recentMaps.push(played.mapName);

  return {
    recentNodes: recentNodes.slice(-RECENT_NODE_LIMIT),
    topicCounts,
    recentMaps: recentMaps.slice(-RECENT_MAP_LIMIT),
  };
}

/** Fast membership test for the assembler. */
export function seenNodes(history: PlayHistory): Set<string> {
  return new Set(history.recentNodes);
}

/** Topics ordered by how little they have been played. */
export function coldestTopics(history: PlayHistory, topics: Iterable<string>): string[] {
  return [...topics].sort(
    (a, b) => (history.topicCounts[a] ?? 0) - (history.topicCounts[b] ?? 0) || a.localeCompare(b),
  );
}
