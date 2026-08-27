import {
  MAX_TITLE_LENGTH,
  NODES_PER_MAP,
  cleanText,
  nodeKey,
  nodeTopic,
  type NodeType,
  type Trajectory,
  type TrajectoryNode,
} from './schema.ts';
import { topicTitle, type ContentLibrary } from './library.ts';
import { emptyHistory, seenNodes, type PlayHistory } from '../state/history.ts';
import { createRng, shuffle, type Rng } from '../utils/random.ts';

/**
 * Builds a day's Knowledge Map out of the content library.
 *
 * This is the answer to "the questions keep repeating". Rather than replaying a
 * fixed map, each session is assembled from the pool: one node per PRD category
 * plus a wildcard, choosing nodes the child has not seen and topics that have
 * come up least. With seventy-odd nodes that is thousands of distinct days, and
 * nothing repeats until the pool is genuinely exhausted.
 *
 * The result is deterministic for a given (library, seed, history), so the same
 * day reopened is the same day, and the whole thing is testable.
 */

/** The shape of every day: the PRD's four categories, then a wildcard. */
export const MAP_SHAPE: readonly NodeType[] = [
  'machine_lab',
  'story_page',
  'social_eq',
  'identify_object',
];

/**
 * What the fifth slot may hold. A second fable would make the session long, so
 * the wildcard is a pattern or another look at the world.
 */
const WILDCARD_TYPES: readonly NodeType[] = [
  'sequence_logic',
  'identify_object',
  'machine_lab',
  'social_eq',
];

export type AssembleOptions = {
  library: ContentLibrary;
  seed: number;
  history?: PlayHistory;
};

type Candidate = {
  node: TrajectoryNode;
  key: string;
  topic: string;
};

/**
 * Ranks candidates: never-seen first, then least-played topic, then a topic not
 * already used in today's map, then seeded randomness among equals.
 */
function pickBest(
  candidates: readonly Candidate[],
  seen: Set<string>,
  topicCounts: Record<string, number>,
  usedTopics: Set<string>,
  rng: Rng,
): Candidate | undefined {
  if (candidates.length === 0) return undefined;

  // Shuffling first is what breaks ties randomly; the sort below is stable.
  const shuffled = shuffle(candidates, rng);

  return [...shuffled].sort((a, b) => {
    const seenRank = Number(seen.has(a.key)) - Number(seen.has(b.key));
    if (seenRank !== 0) return seenRank;

    const repeatRank = Number(usedTopics.has(a.topic)) - Number(usedTopics.has(b.topic));
    if (repeatRank !== 0) return repeatRank;

    return (topicCounts[a.topic] ?? 0) - (topicCounts[b.topic] ?? 0);
  })[0];
}

function toCandidates(nodes: readonly TrajectoryNode[], taken: Set<string>): Candidate[] {
  const out: Candidate[] = [];
  for (const node of nodes) {
    const key = nodeKey(node);
    if (taken.has(key)) continue;
    out.push({ node, key, topic: nodeTopic(node) });
  }
  return out;
}

/**
 * Names the day after what is actually in it, so "Trains and Magnets" is a
 * promise the map keeps. Falls back gracefully when topics are missing.
 */
export function nameTrajectory(
  library: ContentLibrary,
  nodes: readonly TrajectoryNode[],
  avoidNames: readonly string[] = [],
): string {
  const titles: string[] = [];
  for (const node of nodes) {
    const title = topicTitle(library, nodeTopic(node));
    if (title.length > 0 && !titles.includes(title)) titles.push(title);
  }

  const candidates: string[] = [];
  for (let i = 0; i < titles.length; i += 1) {
    for (let j = i + 1; j < titles.length; j += 1) {
      const name = `${titles[i]} and ${titles[j]}`;
      if (name.length <= MAX_TITLE_LENGTH) candidates.push(name);
    }
  }

  const fresh = candidates.find((name) => !avoidNames.includes(name));
  return cleanText(fresh ?? candidates[0] ?? titles[0] ?? "Today's Discovery").slice(
    0,
    MAX_TITLE_LENGTH,
  );
}

/**
 * Assembles one map. Always returns `NODES_PER_MAP` nodes when the library can
 * supply them, and never fewer than the library actually holds.
 */
export function assembleTrajectory(options: AssembleOptions): Trajectory {
  const { library, seed } = options;
  const history = options.history ?? emptyHistory;
  const rng = createRng(seed);
  const seen = seenNodes(history);

  const taken = new Set<string>();
  const usedTopics = new Set<string>();
  const chosen: TrajectoryNode[] = [];

  const take = (candidate: Candidate | undefined): boolean => {
    if (!candidate) return false;
    taken.add(candidate.key);
    usedTopics.add(candidate.topic);
    chosen.push(candidate.node);
    return true;
  };

  // One node per PRD category, in a deliberate order: a machine to wake up the
  // curiosity, a story, a kindness, then something to spot.
  for (const type of MAP_SHAPE) {
    const pool = library.nodes.filter((node) => node.type === type);
    take(pickBest(toCandidates(pool, taken), seen, history.topicCounts, usedTopics, rng));
  }

  // The wildcard, then - if the library is lopsided - anything at all, so the
  // map is never short while nodes remain.
  while (chosen.length < NODES_PER_MAP) {
    const wildcardPool = library.nodes.filter((node) => WILDCARD_TYPES.includes(node.type));
    const candidates = toCandidates(wildcardPool, taken);
    const fallback = candidates.length > 0 ? candidates : toCandidates(library.nodes, taken);
    if (!take(pickBest(fallback, seen, history.topicCounts, usedTopics, rng))) break;
  }

  return {
    trajectory_name: nameTrajectory(library, chosen, history.recentMaps),
    nodes: chosen,
  };
}

/** Tops a short map up from the library without disturbing its order. */
export function topUpTrajectory(
  trajectory: Trajectory,
  library: ContentLibrary,
  seed: number,
  history: PlayHistory = emptyHistory,
): Trajectory {
  if (trajectory.nodes.length >= NODES_PER_MAP) {
    return { ...trajectory, nodes: trajectory.nodes.slice(0, NODES_PER_MAP) };
  }

  const rng = createRng(seed);
  const seen = seenNodes(history);
  const taken = new Set(trajectory.nodes.map(nodeKey));
  const usedTopics = new Set(trajectory.nodes.map(nodeTopic));
  const nodes = [...trajectory.nodes];

  while (nodes.length < NODES_PER_MAP) {
    const candidate = pickBest(
      toCandidates(library.nodes, taken),
      seen,
      history.topicCounts,
      usedTopics,
      rng,
    );
    if (!candidate) break;
    taken.add(candidate.key);
    usedTopics.add(candidate.topic);
    nodes.push(candidate.node);
  }

  return { ...trajectory, nodes };
}
