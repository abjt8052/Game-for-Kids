import test from 'node:test';
import assert from 'node:assert/strict';

import {
  deriveUpdateEndpoint,
  fetchLiveTrajectory,
  libraryStats,
  loadLibrary,
  openDailyMap,
  prefetchNextMap,
  requestSurpriseMap,
  updateContentLibrary,
  type EngineStorage,
} from '../src/content/contentEngine.ts';
import { BUNDLED_LIBRARY } from '../src/content/library.ts';
import { assembleTrajectory } from '../src/content/assemble.ts';
import { NODES_PER_MAP, nodeKey, type Trajectory } from '../src/content/schema.ts';

const DAY = '2026-05-01';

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
function memoryStorage(
  seed: { today?: unknown; spares?: unknown; library?: unknown; history?: unknown } = {},
) {
  const state: Record<'today' | 'spares' | 'library' | 'history', unknown> = {
    today: seed.today ?? null,
    spares: seed.spares ?? null,
    library: seed.library ?? null,
    history: seed.history ?? null,
  };
  const writes = { today: 0, spares: 0, library: 0 };
  const clone = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown;

  const storage: EngineStorage = {
    readToday: async () => state.today,
    writeToday: async (value) => {
      state.today = clone(value);
      writes.today += 1;
    },
    readSpares: async () => state.spares,
    writeSpares: async (value) => {
      state.spares = clone(value);
      writes.spares += 1;
    },
    readLibrary: async () => state.library,
    writeLibrary: async (value) => {
      state.library = clone({ nodes: value.nodes, topics: value.topicTitles });
      writes.library += 1;
    },
    readHistory: async () => state.history,
  };
  return { storage, state, writes };
}

/** A library payload of brand new activities, as the update endpoint returns. */
function updatePayload(count = 3) {
  const icons = ['🌋', '🗻', '🛖', '🪁', '🧭', '🔭'];
  return {
    topics: { volcanoes: 'Volcanoes' },
    nodes: Array.from({ length: count }, (_, i) => ({
      type: 'identify_object',
      topic: 'volcanoes',
      voice_prompt: `Which one of these is volcano number ${i}?`,
      correct_answer: { label: `Volcano ${i}`, icon: icons[i] },
      distractors: [
        { label: `Igloo ${i}`, icon: '🏠' },
        { label: `Kite ${i}`, icon: '🎈' },
      ],
    })),
  };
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

test('the bundled library alone can fill a session', () => {
  for (let seed = 1; seed <= 30; seed += 1) {
    const trajectory = assembleTrajectory({ library: BUNDLED_LIBRARY, seed });
    assert.equal(trajectory.nodes.length, NODES_PER_MAP);
  }
});

test('loadLibrary merges downloaded activities on top of the bundled ones', async () => {
  const { storage } = memoryStorage({ library: updatePayload(2) });
  const library = await loadLibrary(storage);
  assert.equal(library.nodes.length, BUNDLED_LIBRARY.nodes.length + 2);
  assert.equal(library.topicTitles.volcanoes, 'Volcanoes');
});

test('loadLibrary ignores a corrupt downloaded library', async () => {
  const { storage } = memoryStorage({ library: '{{{ not json' });
  const library = await loadLibrary(storage);
  assert.equal(library.nodes.length, BUNDLED_LIBRARY.nodes.length);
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
    today: { day: '2026-04-30', trajectory: assembleTrajectory({ library: BUNDLED_LIBRARY, seed: 1 }) },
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
  const boom = async (): Promise<never> => {
    throw new Error('storage unavailable');
  };
  const angry: EngineStorage = {
    readToday: boom,
    writeToday: boom,
    readSpares: boom,
    writeSpares: boom,
    readLibrary: boom,
    writeLibrary: boom,
    readHistory: boom,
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
  const { storage } = memoryStorage({
    spares: [assembleTrajectory({ library: BUNDLED_LIBRARY, seed: 2 })],
  });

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
  const spare = assembleTrajectory({ library: BUNDLED_LIBRARY, seed: 3 });
  const { storage, state } = memoryStorage({ spares: [spare] });

  const map = await requestSurpriseMap({
    day: DAY,
    seed: 3,
    endpoint: 'https://example.test/content',
    fetchImpl: impl,
    storage,
  });

  assert.equal(map.source, 'spare');
  assert.equal(map.trajectory.trajectory_name, spare.trajectory_name);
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

/* ----------------------------------------------------- growing the library */

test('the update endpoint is derived from the content endpoint', () => {
  assert.equal(deriveUpdateEndpoint('http://host:8787/content'), 'http://host:8787/update');
  assert.equal(deriveUpdateEndpoint('http://host:8787/content/'), 'http://host:8787/update');
  assert.equal(deriveUpdateEndpoint('http://host:8787/api'), 'http://host:8787/api/update');
  assert.equal(deriveUpdateEndpoint('  '), '');
});

test('an update saves new activities to the device', async () => {
  const { impl, calls } = stubFetch(() => jsonResponse(updatePayload(3)));
  const { storage, state, writes } = memoryStorage();

  const result = await updateContentLibrary({
    day: DAY,
    seed: 1,
    endpoint: 'https://example.test/content',
    fetchImpl: impl,
    storage,
  });

  assert.equal(result.ok, true);
  assert.equal(result.added, 3);
  assert.equal(result.total, BUNDLED_LIBRARY.nodes.length + 3);
  assert.deepEqual(calls, ['https://example.test/update'], 'it posts to the update endpoint');
  assert.equal(writes.library, 1);

  // And they are there for the next session, with no network at all.
  const stats = await libraryStats(storage);
  assert.equal(stats.downloaded, 3);
  assert.equal(stats.total, BUNDLED_LIBRARY.nodes.length + 3);
  assert.ok((state.library as { nodes: unknown[] }).nodes.length === 3);
});

test('updates accumulate rather than replacing each other', async () => {
  const { storage } = memoryStorage();
  const options = {
    day: DAY,
    seed: 1,
    endpoint: 'https://example.test/content',
    storage,
  };

  await updateContentLibrary({
    ...options,
    fetchImpl: stubFetch(() => jsonResponse(updatePayload(2))).impl,
  });

  const second = {
    topics: { rivers: 'Rivers' },
    nodes: [
      {
        type: 'identify_object',
        topic: 'rivers',
        voice_prompt: 'Which one of these is a river?',
        correct_answer: { label: 'River', icon: '🏞️' },
        distractors: [
          { label: 'Desert', icon: '🏜️' },
          { label: 'Igloo', icon: '🛖' },
        ],
      },
    ],
  };
  const result = await updateContentLibrary({
    ...options,
    fetchImpl: stubFetch(() => jsonResponse(second)).impl,
  });

  assert.equal(result.added, 1);
  assert.equal((await libraryStats(storage)).downloaded, 3, 'the first batch was kept');
});

test('an update that repeats what the app knows adds nothing', async () => {
  const known = {
    topics: {},
    nodes: [BUNDLED_LIBRARY.nodes[0], BUNDLED_LIBRARY.nodes[1]],
  };
  const { impl } = stubFetch(() => jsonResponse(known));
  const { storage, writes } = memoryStorage();

  const result = await updateContentLibrary({
    day: DAY,
    seed: 1,
    endpoint: 'https://example.test/content',
    fetchImpl: impl,
    storage,
  });

  assert.equal(result.ok, false);
  assert.equal(result.added, 0);
  assert.equal(result.duplicates, 2);
  assert.match(result.reason, /already know/);
  assert.equal(writes.library, 0, 'nothing new means nothing written');
});

test('an update reports what it had to throw away', async () => {
  const mixed = {
    topics: { volcanoes: 'Volcanoes' },
    nodes: [
      ...updatePayload(1).nodes,
      { type: 'identify_object', voice_prompt: 'broken' },
      { type: 'nonsense' },
    ],
  };
  const { impl } = stubFetch(() => jsonResponse(mixed));
  const { storage } = memoryStorage();

  const result = await updateContentLibrary({
    day: DAY,
    seed: 1,
    endpoint: 'https://example.test/content',
    fetchImpl: impl,
    storage,
  });

  assert.equal(result.added, 1);
  assert.equal(result.rejected, 2);
});

test('an update failure leaves the library exactly as it was', async () => {
  const { storage, writes } = memoryStorage();

  for (const impl of [
    stubFetch(() => jsonResponse({}, 503)).impl,
    stubFetch(() => jsonResponse({ nodes: 'nope' })).impl,
    (async () => {
      throw new Error('network down');
    }) as unknown as typeof fetch,
  ]) {
    const result = await updateContentLibrary({
      day: DAY,
      seed: 1,
      endpoint: 'https://example.test/content',
      fetchImpl: impl,
      storage,
    });
    assert.equal(result.ok, false);
    assert.equal(result.added, 0);
    assert.equal(result.total, BUNDLED_LIBRARY.nodes.length);
  }

  assert.equal(writes.library, 0);
});

test('updating without a content server says so plainly', async () => {
  const { storage } = memoryStorage();
  const result = await updateContentLibrary({ day: DAY, seed: 1, storage });
  assert.equal(result.ok, false);
  assert.match(result.reason, /No content server/);
});

test('downloaded activities are played offline afterwards', async () => {
  const { storage } = memoryStorage({ library: updatePayload(6) });

  // Every bundled activity has already been seen, so only the download is left.
  const history = {
    recentNodes: BUNDLED_LIBRARY.nodes.map(nodeKey),
    topicCounts: {},
    recentMaps: [],
  };
  const { storage: primed } = memoryStorage({ library: updatePayload(6), history });

  const map = await openDailyMap({ day: DAY, seed: 5, storage: primed });
  assert.equal(map.source, 'offline');
  assert.deepEqual(await loadLibrary(storage).then((lib) => lib.topicTitles.volcanoes), 'Volcanoes');
  assert.ok(
    map.trajectory.nodes.some((node) => node.topic === 'volcanoes'),
    'the downloaded activities were never reached',
  );
});
