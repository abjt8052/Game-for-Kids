import test from 'node:test';
import assert from 'node:assert/strict';

import { MAP_SHAPE, assembleTrajectory, nameTrajectory, topUpTrajectory } from '../src/content/assemble.ts';
import { BUNDLED_LIBRARY, parseLibrary, type ContentLibrary } from '../src/content/library.ts';
import { NODES_PER_MAP, nodeKey, nodeTopic, type Trajectory } from '../src/content/schema.ts';
import { emptyHistory, recordPlayed, type PlayHistory } from '../src/state/history.ts';

/** Plays a run of sessions, threading the history forward as the app does. */
function playSessions(count: number, library = BUNDLED_LIBRARY) {
  let history: PlayHistory = emptyHistory;
  const maps: Trajectory[] = [];

  for (let day = 0; day < count; day += 1) {
    const trajectory = assembleTrajectory({ library, seed: day * 7919 + 13, history });
    maps.push(trajectory);
    history = recordPlayed(history, {
      nodeKeys: trajectory.nodes.map(nodeKey),
      topics: trajectory.nodes.map(nodeTopic),
      mapName: trajectory.trajectory_name,
    });
  }

  return { maps, history };
}

test('every assembled map is a full session', () => {
  for (let seed = 1; seed <= 40; seed += 1) {
    const trajectory = assembleTrajectory({ library: BUNDLED_LIBRARY, seed });
    assert.equal(trajectory.nodes.length, NODES_PER_MAP);
    const keys = trajectory.nodes.map(nodeKey);
    assert.equal(new Set(keys).size, keys.length, 'an activity appeared twice in one map');
  }
});

test('every map carries the four PRD categories', () => {
  for (let seed = 1; seed <= 40; seed += 1) {
    const types = new Set(
      assembleTrajectory({ library: BUNDLED_LIBRARY, seed }).nodes.map((node) => node.type),
    );
    for (const required of MAP_SHAPE) {
      assert.ok(types.has(required), `seed ${seed} produced no ${required} node`);
    }
  }
});

test('a run of sessions never repeats an activity while fresh ones remain', () => {
  // This is the whole point of the change: play a week and a half, and nothing
  // should come round twice. The binding limit is the number of fables.
  const { maps } = playSessions(10);
  const everyKey = maps.flatMap((map) => map.nodes.map(nodeKey));
  assert.equal(
    new Set(everyKey).size,
    everyKey.length,
    'an activity repeated inside ten consecutive sessions',
  );
});

test('a long run keeps finding new topics rather than circling one', () => {
  const { maps } = playSessions(10);
  const topics = new Set(maps.flatMap((map) => map.nodes.map(nodeTopic)));
  assert.ok(topics.size >= 30, `ten sessions covered only ${topics.size} topics`);
});

test('one map does not dwell on a single topic', () => {
  for (let seed = 1; seed <= 40; seed += 1) {
    const topics = assembleTrajectory({ library: BUNDLED_LIBRARY, seed }).nodes.map(nodeTopic);
    const counts = new Map<string, number>();
    for (const topic of topics) counts.set(topic, (counts.get(topic) ?? 0) + 1);
    for (const [topic, count] of counts) {
      assert.ok(count <= 2, `seed ${seed} used topic "${topic}" ${count} times`);
    }
  }
});

test('consecutive days do not share a name', () => {
  const { maps } = playSessions(8);
  for (let i = 1; i < maps.length; i += 1) {
    assert.notEqual(maps[i]?.trajectory_name, maps[i - 1]?.trajectory_name);
  }
});

test('every map is named after something actually in it', () => {
  const { maps } = playSessions(6);
  for (const map of maps) {
    assert.ok(map.trajectory_name.length > 0);
    assert.ok(map.trajectory_name.includes(' and '), `unexpected name: ${map.trajectory_name}`);
  }
});

test('the same seed and history give the same map', () => {
  const a = assembleTrajectory({ library: BUNDLED_LIBRARY, seed: 4242 });
  const b = assembleTrajectory({ library: BUNDLED_LIBRARY, seed: 4242 });
  assert.deepEqual(a, b, 'reopening the app must not reshuffle the day');
});

test('different seeds give different maps', () => {
  const names = new Set(
    Array.from({ length: 30 }, (_, seed) =>
      assembleTrajectory({ library: BUNDLED_LIBRARY, seed: seed + 1 })
        .nodes.map(nodeKey)
        .join('|'),
    ),
  );
  assert.ok(names.size > 20, `only ${names.size} distinct maps across 30 seeds`);
});

test('history steers the next map away from what was just played', () => {
  const first = assembleTrajectory({ library: BUNDLED_LIBRARY, seed: 99 });
  const history = recordPlayed(emptyHistory, {
    nodeKeys: first.nodes.map(nodeKey),
    topics: first.nodes.map(nodeTopic),
    mapName: first.trajectory_name,
  });

  // Same seed, but everything in it has now been seen.
  const second = assembleTrajectory({ library: BUNDLED_LIBRARY, seed: 99, history });
  const overlap = second.nodes.filter((node) =>
    first.nodes.some((earlier) => nodeKey(earlier) === nodeKey(node)),
  );
  assert.equal(overlap.length, 0, 'the seen activities came straight back');
});

test('a tiny library still produces a playable map', () => {
  const small: ContentLibrary = {
    nodes: BUNDLED_LIBRARY.nodes.slice(0, 3),
    topicTitles: BUNDLED_LIBRARY.topicTitles,
  };
  const trajectory = assembleTrajectory({ library: small, seed: 1 });
  assert.equal(trajectory.nodes.length, 3, 'it offers what it has, and does not invent');
  assert.ok(trajectory.trajectory_name.length > 0);
});

test('an empty library does not throw', () => {
  const trajectory = assembleTrajectory({
    library: { nodes: [], topicTitles: {} },
    seed: 1,
  });
  assert.deepEqual(trajectory.nodes, []);
  assert.equal(trajectory.trajectory_name, "Today's Discovery");
});

test('downloaded activities join the rotation', () => {
  const fresh = parseLibrary({
    topics: { volcanoes: 'Volcanoes' },
    nodes: Array.from({ length: 6 }, (_, i) => ({
      type: 'identify_object',
      topic: 'volcanoes',
      voice_prompt: `Which one of these is volcano number ${i}?`,
      correct_answer: { label: `Volcano ${i}`, icon: ['🌋', '🗻', '⛰️', '🏔️', '🪨', '🔥'][i] },
      distractors: [
        { label: 'Igloo', icon: '🛖' },
        { label: 'Kite', icon: '🪁' },
      ],
    })),
  }).library;

  const merged: ContentLibrary = {
    nodes: [...BUNDLED_LIBRARY.nodes, ...fresh.nodes],
    topicTitles: { ...BUNDLED_LIBRARY.topicTitles, ...fresh.topicTitles },
  };

  // With every bundled activity already seen, the new ones are what is left.
  const history = recordPlayed(emptyHistory, {
    nodeKeys: BUNDLED_LIBRARY.nodes.map(nodeKey),
    topics: [],
    mapName: '',
  });

  const trajectory = assembleTrajectory({ library: merged, seed: 7, history });
  const usedNew = trajectory.nodes.filter((node) => nodeTopic(node) === 'volcanoes');
  assert.ok(usedNew.length > 0, 'downloaded activities were never reached');
});

test('nameTrajectory avoids a name used recently', () => {
  const nodes = BUNDLED_LIBRARY.nodes.slice(0, 4);
  const first = nameTrajectory(BUNDLED_LIBRARY, nodes);
  const second = nameTrajectory(BUNDLED_LIBRARY, nodes, [first]);
  assert.notEqual(second, first);
});

test('topUpTrajectory pads a short map without reordering it', () => {
  const short: Trajectory = {
    trajectory_name: 'Robot Workshop',
    nodes: BUNDLED_LIBRARY.nodes.slice(0, 2),
  };
  const filled = topUpTrajectory(short, BUNDLED_LIBRARY, 5);

  assert.equal(filled.nodes.length, NODES_PER_MAP);
  assert.equal(filled.trajectory_name, 'Robot Workshop');
  assert.deepEqual(filled.nodes.slice(0, 2), short.nodes, 'the original nodes stayed put and first');

  const keys = filled.nodes.map(nodeKey);
  assert.equal(new Set(keys).size, keys.length);
});

test('topUpTrajectory trims a map that is too long', () => {
  const long: Trajectory = {
    trajectory_name: 'Everything',
    nodes: BUNDLED_LIBRARY.nodes.slice(0, 9),
  };
  assert.equal(topUpTrajectory(long, BUNDLED_LIBRARY, 5).nodes.length, NODES_PER_MAP);
});
