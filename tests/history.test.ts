import test from 'node:test';
import assert from 'node:assert/strict';

import {
  RECENT_MAP_LIMIT,
  RECENT_NODE_LIMIT,
  coldestTopics,
  emptyHistory,
  parseHistory,
  recordPlayed,
  seenNodes,
} from '../src/state/history.ts';

const played = (n: number) => ({
  nodeKeys: [`node-${n}-a`, `node-${n}-b`],
  topics: ['trains', 'sharing'],
  mapName: `Map ${n}`,
});

test('a finished map is remembered', () => {
  const history = recordPlayed(emptyHistory, played(1));
  assert.deepEqual(history.recentNodes, ['node-1-a', 'node-1-b']);
  assert.deepEqual(history.topicCounts, { trains: 1, sharing: 1 });
  assert.deepEqual(history.recentMaps, ['Map 1']);
});

test('topic counts accumulate across sessions', () => {
  let history = emptyHistory;
  for (let i = 1; i <= 3; i += 1) history = recordPlayed(history, played(i));
  assert.deepEqual(history.topicCounts, { trains: 3, sharing: 3 });
  assert.equal(history.recentNodes.length, 6);
});

test('replaying an activity moves it to the front rather than duplicating it', () => {
  let history = recordPlayed(emptyHistory, played(1));
  history = recordPlayed(history, played(2));
  history = recordPlayed(history, played(1));

  assert.deepEqual(history.recentNodes, ['node-2-a', 'node-2-b', 'node-1-a', 'node-1-b']);
  assert.equal(history.topicCounts.trains, 3, 'it still counts as another play');
});

test('the node list stays bounded', () => {
  let history = emptyHistory;
  for (let i = 0; i < 60; i += 1) {
    history = recordPlayed(history, {
      nodeKeys: [`n${i}`],
      topics: [`t${i}`],
      mapName: `m${i}`,
    });
  }
  assert.equal(history.recentNodes.length, RECENT_NODE_LIMIT);
  assert.equal(history.recentMaps.length, RECENT_MAP_LIMIT);
  assert.equal(history.recentNodes.at(-1), 'n59', 'the newest is kept');
  assert.ok(!history.recentNodes.includes('n0'), 'the oldest is forgotten');
});

test('an empty map name is not remembered', () => {
  const history = recordPlayed(emptyHistory, { nodeKeys: [], topics: [], mapName: '  ' });
  assert.deepEqual(history.recentMaps, []);
});

test('seenNodes gives fast membership', () => {
  const seen = seenNodes(recordPlayed(emptyHistory, played(1)));
  assert.ok(seen.has('node-1-a'));
  assert.ok(!seen.has('node-2-a'));
});

test('coldestTopics puts the least-played first', () => {
  let history = emptyHistory;
  history = recordPlayed(history, { nodeKeys: [], topics: ['trains', 'trains'], mapName: '' });
  history = recordPlayed(history, { nodeKeys: [], topics: ['sharing'], mapName: '' });

  assert.deepEqual(coldestTopics(history, ['trains', 'sharing', 'volcanoes']), [
    'volcanoes',
    'sharing',
    'trains',
  ]);
});

test('parseHistory rebuilds anything that is not a clean record', () => {
  assert.deepEqual(parseHistory(null), emptyHistory);
  assert.deepEqual(parseHistory('nope'), emptyHistory);
  assert.deepEqual(parseHistory([1, 2]), emptyHistory);
  assert.deepEqual(
    parseHistory({ recentNodes: ['a', 'a', 42, ' '], topicCounts: { trains: -1, ' ': 3, ok: 2 } }),
    { recentNodes: ['a'], topicCounts: { ok: 2 }, recentMaps: [] },
  );
});

test('history round-trips through JSON', () => {
  const history = recordPlayed(recordPlayed(emptyHistory, played(1)), played(2));
  assert.deepEqual(parseHistory(JSON.stringify(history)), history);
});
