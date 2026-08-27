import test from 'node:test';
import assert from 'node:assert/strict';

import {
  completeTrajectory,
  fetchLiveTrajectory,
  offlineTrajectory,
  openDailyMap,
  prefetchNextMap,
  requestSurpriseMap,
  type EngineStorage,
} from '../src/content/contentEngine.ts';
import { FALLBACK_TRAJECTORIES } from '../src/content/fallbackData.ts';
import { NODES_PER_MAP, nodeQuestion, type Trajectory } from '../src/content/schema.ts';

const DAY = '2026-05-01';

const LIVE_MAP: Trajectory = {
  trajectory_name: 'Robot Workshop',
  nodes: [
    {
      type: 'identify_object',
      voice_prompt: 'Which one of these is a robot?',
      correct_answer: { label: 'Robot', icon: '🤖' },
      distractors: [
        { label: 'Apple', icon: '🍎' },
        { label: 'Hat', icon: '🎩' },
      ],
    },
  ],
};

/** A full live map, so the engine has no reason to top it up. */
const FULL_LIVE_MAP: Trajectory = {
  trajectory_name: 'Robot Factory',
  nodes: Array.from({ length: NODES_PER_MAP }, (_, i) => ({
    type: 'identify_object' as const,
    voice_prompt: `Which one is number ${i}?`,
    correct_answer: { label: `Right ${i}`, icon: ['🤖', '🚀', '🐙', '🍄', '🎈'][i] as string },
    distractors: [
      { label: `Wrong A ${i}`, icon: '🧦' },
      { label: `Wrong B ${i}`, icon: '🧱' },
    ],
  })),
};

/** An in-memory stand-in for AsyncStorage. */
function memoryStorage(seed: { today?: unknown; spares?: unknown } = {}) {
  const state = { today: seed.today ?? null, spares: seed.spares ?? null };
  const writes = { today: 0, spares: 0 };

  const storage: EngineStorage = {
    readToday: async () => state.today,
    writeToday: async (value) => {
      state.today = JSON.parse(JSON.stringify(value));
      writes.today += 1;
    },
    readSpares: async () => state.spares,
    writeSpares: async (value) => {
      state.spares = JSON.parse(JSON.stringify(value));
      writes.spares += 1;
    },
  };
  return { storage, state, writes };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function stubFetch(handler: (url: string) => Response | Promise<Response>) {
  const calls: string[] = [];
  const impl = (async (input: unknown) => {
    calls.push(String(input));
    return handler(String(input));
  }) as unknown as typeof fetch;
  return { impl, calls };
}

/* --------------------------------------------------------- building a map */

test('offlineTrajectory always returns a full map', () => {
  for (let seed = 1; seed <= 50; seed += 1) {
    const trajectory = offlineTrajectory(seed);
    assert.equal(trajectory.nodes.length, NODES_PER_MAP);
    assert.ok(trajectory.trajectory_name.length > 0);
    const ids = trajectory.nodes.map((node) => JSON.stringify(node));
    assert.equal(new Set(ids).size, ids.length, 'a node repeated inside one map');
  }
});

test("offlineTrajectory avoids replaying yesterday's map", () => {
  for (const trajectory of FALLBACK_TRAJECTORIES) {
    for (let seed = 1; seed <= 12; seed += 1) {
      assert.notEqual(offlineTrajectory(seed, trajectory.trajectory_name).trajectory_name, trajectory.trajectory_name);
    }
  }
});

test('offlineTrajectory varies across seeds', () => {
  const names = new Set(
    Array.from({ length: 30 }, (_, i) => offlineTrajectory(i + 1).trajectory_name),
  );
  assert.ok(names.size > 1, 'the same map came back for every seed');
});

test('a short live map is topped up from the bundled content', () => {
  const { trajectory, notes } = completeTrajectory(LIVE_MAP, 7);
  assert.equal(trajectory.nodes.length, NODES_PER_MAP);
  assert.equal(trajectory.trajectory_name, 'Robot Workshop');
  const firstNode = trajectory.nodes[0];
  assert.ok(firstNode);
  assert.equal(nodeQuestion(firstNode).correct_answer.icon, '🤖', 'the live node stays first');
  assert.ok(notes.some((note) => note.includes('Topped the map up')));
});

test('a full live map is used as-is, in order', () => {
  const { trajectory, notes } = completeTrajectory(FULL_LIVE_MAP, 3);
  assert.deepEqual(
    trajectory.nodes.map((node) => node.voice_prompt),
    FULL_LIVE_MAP.nodes.map((node) => node.voice_prompt),
    'a trajectory is a progression - the engine must not reshuffle it',
  );
  assert.deepEqual(notes, []);
});

/* -------------------------------------------------------------- the network */

test('fetchLiveTrajectory returns a validated map', async () => {
  const { impl, calls } = stubFetch(() => jsonResponse(FULL_LIVE_MAP));
  const result = await fetchLiveTrajectory('https://example.test/content', { fetchImpl: impl });
  assert.ok(result.ok);
  assert.equal(result.trajectory.trajectory_name, 'Robot Factory');
  assert.deepEqual(calls, ['https://example.test/content']);
});

test('fetchLiveTrajectory reports failures instead of throwing', async () => {
  const server = await fetchLiveTrajectory('https://example.test/content', {
    fetchImpl: stubFetch(() => jsonResponse({}, 500)).impl,
  });
  assert.equal(server.ok, false);
  assert.ok(!server.ok && server.reason.includes('500'));

  const malformed = await fetchLiveTrajectory('https://example.test/content', {
    fetchImpl: stubFetch(() => jsonResponse({ trajectory_name: 'X', nodes: [{ type: 'x' }] })).impl,
  });
  assert.equal(malformed.ok, false);

  const thrown = await fetchLiveTrajectory('https://example.test/content', {
    fetchImpl: (async () => {
      throw new Error('network down');
    }) as unknown as typeof fetch,
  });
  assert.equal(thrown.ok, false);
  assert.ok(!thrown.ok && thrown.reason.includes('network down'));
});

test('fetchLiveTrajectory gives up on a slow server', async () => {
  const impl = ((_input: unknown, init?: { signal?: AbortSignal }) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    })) as unknown as typeof fetch;

  const result = await fetchLiveTrajectory('https://example.test/content', {
    fetchImpl: impl,
    timeoutMs: 20,
  });
  assert.equal(result.ok, false);
});

/* ------------------------------------------------------------- opening a day */

test('opening the app never touches the network', async () => {
  const { impl, calls } = stubFetch(() => jsonResponse(FULL_LIVE_MAP));
  const { storage } = memoryStorage();

  const map = await openDailyMap({
    day: DAY,
    seed: 11,
    endpoint: 'https://example.test/content',
    fetchImpl: impl,
    storage,
  });

  assert.equal(map.source, 'offline');
  assert.equal(map.trajectory.nodes.length, NODES_PER_MAP);
  assert.deepEqual(calls, [], 'a child should never wait on a request to start playing');
});

test("today's map is pinned, so reopening the app continues the same day", async () => {
  const { storage, state } = memoryStorage();

  const first = await openDailyMap({ day: DAY, seed: 11, storage });
  const second = await openDailyMap({ day: DAY, seed: 999, storage });

  assert.equal(second.source, 'today');
  assert.equal(second.trajectory.trajectory_name, first.trajectory.trajectory_name);
  assert.ok(state.today, 'the day was written to storage');
});

test('a new day drops yesterday and plays a pre-generated map when one is waiting', async () => {
  const { storage, state } = memoryStorage({
    today: { day: '2026-04-30', trajectory: FALLBACK_TRAJECTORIES[0] },
    spares: [FULL_LIVE_MAP],
  });

  const map = await openDailyMap({ day: DAY, seed: 5, storage });

  assert.equal(map.source, 'spare');
  assert.equal(map.trajectory.trajectory_name, 'Robot Factory');
  assert.deepEqual(state.spares, [], 'the spare was consumed');
});

test('a corrupt cache falls back to bundled content rather than failing', async () => {
  const { storage } = memoryStorage({ today: '{{{', spares: 'nonsense' });
  const map = await openDailyMap({ day: DAY, seed: 5, storage });
  assert.equal(map.source, 'offline');
  assert.equal(map.trajectory.nodes.length, NODES_PER_MAP);
});

test('storage that throws costs the cache, not the day', async () => {
  const angry: EngineStorage = {
    readToday: async () => {
      throw new Error('storage unavailable');
    },
    writeToday: async () => {
      throw new Error('disk full');
    },
    readSpares: async () => {
      throw new Error('storage unavailable');
    },
    writeSpares: async () => {
      throw new Error('disk full');
    },
  };

  const map = await openDailyMap({ day: DAY, seed: 5, storage: angry });
  assert.equal(map.source, 'offline');
  assert.equal(map.trajectory.nodes.length, NODES_PER_MAP);
});

/* -------------------------------------------------------------- pre-fetching */

test("prefetch generates tomorrow's map and parks it", async () => {
  const { impl, calls } = stubFetch(() => jsonResponse(FULL_LIVE_MAP));
  const { storage, state } = memoryStorage();

  const result = await prefetchNextMap({
    day: DAY,
    seed: 1,
    endpoint: 'https://example.test/content',
    fetchImpl: impl,
    storage,
  });

  assert.equal(result.fetched, true);
  assert.equal(result.spares, 1);
  assert.equal(calls.length, 1);
  assert.equal((state.spares as Trajectory[])[0]?.trajectory_name, 'Robot Factory');
});

test('prefetch does nothing when a map is already waiting', async () => {
  const { impl, calls } = stubFetch(() => jsonResponse(FULL_LIVE_MAP));
  const { storage } = memoryStorage({ spares: [FALLBACK_TRAJECTORIES[0]] });

  const result = await prefetchNextMap({
    day: DAY,
    seed: 1,
    endpoint: 'https://example.test/content',
    fetchImpl: impl,
    storage,
  });

  assert.equal(result.fetched, false);
  assert.deepEqual(calls, [], 'no reason to spend a generation');
});

test('prefetch is a no-op without a content server', async () => {
  const { storage } = memoryStorage();
  const result = await prefetchNextMap({ day: DAY, seed: 1, storage });
  assert.equal(result.fetched, false);
  assert.match(result.reason, /no content server/);
});

test('a failed prefetch leaves the cache untouched', async () => {
  const { impl } = stubFetch(() => jsonResponse({}, 503));
  const { storage, writes } = memoryStorage();

  const result = await prefetchNextMap({
    day: DAY,
    seed: 1,
    endpoint: 'https://example.test/content',
    fetchImpl: impl,
    storage,
  });

  assert.equal(result.fetched, false);
  assert.equal(writes.spares, 0);
});

/* ------------------------------------------------------------- surprise me */

test('a surprise plays the pre-generated map first', async () => {
  const { impl, calls } = stubFetch(() => jsonResponse(FULL_LIVE_MAP));
  const { storage, state } = memoryStorage({ spares: [FALLBACK_TRAJECTORIES[1]] });

  const map = await requestSurpriseMap({
    day: DAY,
    seed: 3,
    endpoint: 'https://example.test/content',
    fetchImpl: impl,
    storage,
  });

  assert.equal(map.source, 'spare');
  assert.equal(map.trajectory.trajectory_name, FALLBACK_TRAJECTORIES[1]?.trajectory_name);
  assert.deepEqual(calls, [], 'the cache is checked before the network');
  assert.deepEqual(state.spares, []);
});

test('an empty queue reaches the network', async () => {
  const { impl, calls } = stubFetch(() => jsonResponse(FULL_LIVE_MAP));
  const { storage } = memoryStorage();

  const map = await requestSurpriseMap({
    day: DAY,
    seed: 3,
    endpoint: 'https://example.test/content',
    fetchImpl: impl,
    storage,
  });

  assert.equal(map.source, 'live');
  assert.equal(map.trajectory.trajectory_name, 'Robot Factory');
  assert.equal(calls.length, 1);
});

test('a surprise still arrives when the engine is down or absent', async () => {
  const { storage } = memoryStorage();

  const down = await requestSurpriseMap({
    day: DAY,
    seed: 3,
    endpoint: 'https://example.test/content',
    fetchImpl: stubFetch(() => jsonResponse({}, 503)).impl,
    storage,
  });
  assert.equal(down.source, 'offline');
  assert.equal(down.trajectory.nodes.length, NODES_PER_MAP);
  assert.ok(down.notes.some((note) => note.includes('503')));

  const absent = await requestSurpriseMap({ day: DAY, seed: 4, storage });
  assert.equal(absent.source, 'offline');
  assert.equal(absent.trajectory.nodes.length, NODES_PER_MAP);
});
