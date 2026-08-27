import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MAX_SPARES,
  parseCachedDay,
  parseSpares,
  pushSpare,
  takeSpare,
} from '../src/content/mapCache.ts';
import { assembleTrajectory } from '../src/content/assemble.ts';
import { BUNDLED_LIBRARY } from '../src/content/library.ts';
import type { Trajectory } from '../src/content/schema.ts';

const maps = [1, 2, 3, 4].map((seed) =>
  assembleTrajectory({ library: BUNDLED_LIBRARY, seed: seed * 977 }),
);
const [first, second, third] = maps as [Trajectory, Trajectory, Trajectory];

test('a cached day round-trips through JSON', () => {
  const stored = JSON.stringify({ day: '2026-05-01', trajectory: first });
  const parsed = parseCachedDay(stored);
  assert.ok(parsed);
  assert.equal(parsed.day, '2026-05-01');
  assert.equal(parsed.trajectory.trajectory_name, first.trajectory_name);
});

test('a cached day with a broken shape is discarded, not repaired', () => {
  assert.equal(parseCachedDay(null), null);
  assert.equal(parseCachedDay('not json'), null);
  assert.equal(parseCachedDay([1, 2]), null);
  assert.equal(parseCachedDay({ trajectory: first }), null, 'no day');
  assert.equal(parseCachedDay({ day: 'yesterday', trajectory: first }), null, 'unparseable day');
  assert.equal(parseCachedDay({ day: '2026-05-01', trajectory: { nodes: [] } }), null);
});

test('spares are validated individually and short maps are dropped', () => {
  const short: Trajectory = { trajectory_name: 'Short', nodes: [first.nodes[0]!] };
  const spares = parseSpares([first, short, 'junk', second]);
  assert.deepEqual(
    spares.map((spare) => spare.trajectory_name),
    [first.trajectory_name, second.trajectory_name],
  );
});

test('a broken spare list reads as empty rather than throwing', () => {
  assert.deepEqual(parseSpares(null), []);
  assert.deepEqual(parseSpares('nope'), []);
  assert.deepEqual(parseSpares({ spares: [first] }), []);
});

test('pushSpare keeps the queue bounded', () => {
  let spares: Trajectory[] = [];
  for (const trajectory of maps) {
    spares = pushSpare(spares, trajectory);
  }
  assert.equal(spares.length, Math.min(MAX_SPARES, maps.length));
  assert.equal(
    spares[spares.length - 1]?.trajectory_name,
    maps[maps.length - 1]?.trajectory_name,
    'the newest map is kept',
  );
});

test('pushSpare replaces a map of the same name rather than queueing it twice', () => {
  const spares = pushSpare(pushSpare([first], second), first);
  assert.deepEqual(
    spares.map((spare) => spare.trajectory_name),
    [second.trajectory_name, first.trajectory_name],
  );
});

test('takeSpare pops the oldest and survives an empty queue', () => {
  const { taken, rest } = takeSpare([first, second, third]);
  assert.equal(taken?.trajectory_name, first.trajectory_name);
  assert.deepEqual(
    rest.map((spare) => spare.trajectory_name),
    [second.trajectory_name, third.trajectory_name],
  );

  const empty = takeSpare([]);
  assert.equal(empty.taken, null);
  assert.deepEqual(empty.rest, []);
});
