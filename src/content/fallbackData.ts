import fallbackData from './fallbackData.json' with { type: 'json' };
import { parseTrajectory, type Trajectory } from './schema.ts';

/**
 * The bundled Knowledge Maps.
 *
 * `fallbackData.json` is the source of truth - the PRD's "hardcoded
 * fallbackData.json" - and it is run through the same Zod validation as
 * anything the LLM produces. If a map here were ever edited into an invalid
 * shape it would be dropped exactly like a bad API response, and the test suite
 * fails on that rather than letting it reach a child.
 */
function loadBundledTrajectories(): Trajectory[] {
  const raw = (fallbackData as { trajectories?: unknown }).trajectories;
  if (!Array.isArray(raw)) return [];

  const trajectories: Trajectory[] = [];
  for (const entry of raw) {
    const parsed = parseTrajectory(entry);
    if (parsed.ok) trajectories.push(parsed.trajectory);
  }
  return trajectories;
}

export const FALLBACK_TRAJECTORIES: Trajectory[] = loadBundledTrajectories();

/** Every bundled node in one pool, remembering which map it came from. */
export function bundledNodePool(): { trajectory_name: string; node: Trajectory['nodes'][number] }[] {
  return FALLBACK_TRAJECTORIES.flatMap((trajectory) =>
    trajectory.nodes.map((node) => ({ trajectory_name: trajectory.trajectory_name, node })),
  );
}
