import bundled from './fallbackData.json' with { type: 'json' };
import {
  MAX_TITLE_LENGTH,
  MAX_TOPIC_LENGTH,
  cleanText,
  nodeKey,
  nodeTopic,
  parseNode,
  type NodeType,
  type TrajectoryNode,
} from './schema.ts';

/**
 * The content library: every node the app can draw on, bundled and downloaded
 * alike, in one flat pool tagged by topic.
 *
 * Storing nodes flat rather than as fixed five-node maps is what makes the app
 * feel fresh. A pre-baked map is the same map every time it comes round; a pool
 * of seventy nodes assembles into thousands of different days, and the engine
 * can steer each one away from what was played recently.
 *
 * `fallbackData.json` is the PRD's hardcoded fallback and ships inside the app.
 * "Update content" adds a second library on top of it, saved to the device, so
 * new material keeps working with the network switched off forever after.
 */

export type ContentLibrary = {
  nodes: TrajectoryNode[];
  /** Topic slug -> the friendly name used when naming a day's map. */
  topicTitles: Record<string, string>;
};

export const EMPTY_LIBRARY: ContentLibrary = { nodes: [], topicTitles: {} };

export type LibraryParseResult = {
  library: ContentLibrary;
  dropped: number;
  warnings: string[];
};

function parseTopicTitles(raw: unknown): Record<string, string> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};

  const titles: Record<string, string> = {};
  for (const [slug, value] of Object.entries(raw as Record<string, unknown>)) {
    const key = cleanText(slug).slice(0, MAX_TOPIC_LENGTH);
    const title = cleanText(value).slice(0, MAX_TITLE_LENGTH);
    if (key.length > 0 && title.length > 0) titles[key] = title;
  }
  return titles;
}

/**
 * Validates a library payload node by node. Anything unusable is dropped and
 * reported; the rest is kept. Never throws.
 */
export function parseLibrary(raw: unknown): LibraryParseResult {
  if (typeof raw === 'string') {
    let decoded: unknown;
    try {
      decoded = JSON.parse(raw);
    } catch {
      return { library: EMPTY_LIBRARY, dropped: 0, warnings: ['library was not valid JSON'] };
    }
    return parseLibrary(decoded);
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { library: EMPTY_LIBRARY, dropped: 0, warnings: ['library was not a JSON object'] };
  }

  const record = raw as { nodes?: unknown; topics?: unknown };
  if (!Array.isArray(record.nodes)) {
    return { library: EMPTY_LIBRARY, dropped: 0, warnings: ['library had no "nodes" array'] };
  }

  const seen = new Set<string>();
  const nodes: TrajectoryNode[] = [];
  const warnings: string[] = [];
  let dropped = 0;

  record.nodes.forEach((entry, index) => {
    const node = parseNode(entry);
    if (!node) {
      dropped += 1;
      warnings.push(`node ${index} failed validation`);
      return;
    }
    const key = nodeKey(node);
    if (seen.has(key)) {
      dropped += 1;
      warnings.push(`node ${index} duplicates an earlier node`);
      return;
    }
    seen.add(key);
    nodes.push(node);
  });

  return {
    library: { nodes, topicTitles: parseTopicTitles(record.topics) },
    dropped,
    warnings,
  };
}

/**
 * Lays one library over another. Nodes already present keep their original
 * entry, so a downloaded batch can never quietly replace bundled content.
 */
export function mergeLibraries(base: ContentLibrary, extra: ContentLibrary): ContentLibrary {
  const seen = new Set(base.nodes.map(nodeKey));
  const nodes = [...base.nodes];

  for (const node of extra.nodes) {
    const key = nodeKey(node);
    if (seen.has(key)) continue;
    seen.add(key);
    nodes.push(node);
  }

  return { nodes, topicTitles: { ...extra.topicTitles, ...base.topicTitles } };
}

/** The nodes of one type, in library order. */
export function nodesOfType(library: ContentLibrary, type: NodeType): TrajectoryNode[] {
  return library.nodes.filter((node) => node.type === type);
}

/** Every topic in the library, with how many nodes cover it. */
export function topicCoverage(library: ContentLibrary): Map<string, number> {
  const counts = new Map<string, number>();
  for (const node of library.nodes) {
    const topic = nodeTopic(node);
    counts.set(topic, (counts.get(topic) ?? 0) + 1);
  }
  return counts;
}

/** The friendly name for a topic, falling back to a tidied slug. */
export function topicTitle(library: ContentLibrary, topic: string): string {
  const known = library.topicTitles[topic];
  if (known) return known;
  return topic
    .split(/[-_\s]+/)
    .filter((word) => word.length > 0)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

const bundledResult = parseLibrary(bundled);

/** The library that ships inside the app. Always available, always offline. */
export const BUNDLED_LIBRARY: ContentLibrary = bundledResult.library;

/** Reported by the test suite if a bundled node ever fails to load. */
export const BUNDLED_DROPPED = bundledResult.dropped;
export const BUNDLED_WARNINGS = bundledResult.warnings;
