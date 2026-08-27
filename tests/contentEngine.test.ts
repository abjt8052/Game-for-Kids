import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildOfflineSession,
  buildSessionFromPack,
  fetchLivePack,
  loadSession,
} from '../src/content/contentEngine.ts';
import { FALLBACK_PACKS } from '../src/content/fallbackPacks.ts';
import { PUZZLES_PER_SESSION, type PuzzlePack } from '../src/content/schema.ts';

const LIVE_PACK: PuzzlePack = {
  theme: 'Robot Workshop',
  puzzles: [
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

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** A fetch stub that records what it was called with. */
function stubFetch(handler: (url: string) => Response | Promise<Response>) {
  const calls: string[] = [];
  const impl = (async (input: unknown) => {
    const url = String(input);
    calls.push(url);
    return handler(url);
  }) as unknown as typeof fetch;
  return { impl, calls };
}

test('buildOfflineSession always returns a full session', () => {
  for (let seed = 1; seed <= 50; seed += 1) {
    const session = buildOfflineSession(seed);
    assert.equal(session.puzzles.length, PUZZLES_PER_SESSION);
    assert.equal(session.source, 'offline');
    assert.ok(session.theme.length > 0);
    // Two pattern puzzles legitimately share a prompt, so identity is the whole
    // puzzle: the same puzzle must never appear twice in one session.
    const ids = session.puzzles.map((puzzle) => JSON.stringify(puzzle));
    assert.equal(new Set(ids).size, ids.length, 'a puzzle repeated inside one session');
  }
});

test('buildOfflineSession avoids replaying yesterday\'s theme', () => {
  for (const pack of FALLBACK_PACKS) {
    for (let seed = 1; seed <= 12; seed += 1) {
      const session = buildOfflineSession(seed, pack.theme);
      assert.notEqual(session.theme, pack.theme);
    }
  }
});

test('buildOfflineSession still works when every theme is excluded', () => {
  const session = buildOfflineSession(5, 'Nothing Matches This');
  assert.equal(session.puzzles.length, PUZZLES_PER_SESSION);
});

test('buildOfflineSession varies across seeds', () => {
  const themes = new Set(Array.from({ length: 30 }, (_, i) => buildOfflineSession(i + 1).theme));
  assert.ok(themes.size > 1, 'the same theme came back for every seed');
});

test('a short live pack is topped up from the built-in content', () => {
  const session = buildSessionFromPack(LIVE_PACK, 'live', 7);
  assert.equal(session.puzzles.length, PUZZLES_PER_SESSION);
  assert.equal(session.source, 'live');
  assert.equal(session.theme, 'Robot Workshop');
  assert.ok(session.puzzles.some((puzzle) => puzzle.correct_answer.icon === '🤖'));
  assert.ok(session.notes.some((note) => note.includes('Topped the session up')));
});

test('a full live pack is used as-is', () => {
  const pack: PuzzlePack = {
    theme: 'Big Pack',
    puzzles: Array.from({ length: 5 }, (_, i) => ({
      type: 'identify_object' as const,
      voice_prompt: `Which one is number ${i}?`,
      correct_answer: { label: `Right ${i}`, icon: ['🤖', '🚀', '🐙', '🍄', '🎈'][i] as string },
      distractors: [{ label: `Wrong ${i}`, icon: '🧦' }],
    })),
  };
  const session = buildSessionFromPack(pack, 'live', 3);
  assert.equal(session.puzzles.length, 5);
  assert.ok(!session.notes.some((note) => note.includes('Topped')));
});

test('fetchLivePack returns a validated pack', async () => {
  const { impl, calls } = stubFetch(() => jsonResponse(LIVE_PACK));
  const result = await fetchLivePack('https://example.test/content', { fetchImpl: impl });
  assert.ok(result.ok);
  assert.equal(result.pack.theme, 'Robot Workshop');
  assert.deepEqual(calls, ['https://example.test/content']);
});

test('fetchLivePack reports a server error instead of throwing', async () => {
  const { impl } = stubFetch(() => jsonResponse({ error: 'boom' }, 500));
  const result = await fetchLivePack('https://example.test/content', { fetchImpl: impl });
  assert.equal(result.ok, false);
  assert.ok(!result.ok && result.reason.includes('500'));
});

test('fetchLivePack rejects a malformed payload', async () => {
  const { impl } = stubFetch(() => jsonResponse({ theme: 'Broken', puzzles: [{ type: 'x' }] }));
  const result = await fetchLivePack('https://example.test/content', { fetchImpl: impl });
  assert.equal(result.ok, false);
});

test('fetchLivePack swallows a thrown network error', async () => {
  const impl = (async () => {
    throw new Error('network down');
  }) as unknown as typeof fetch;
  const result = await fetchLivePack('https://example.test/content', { fetchImpl: impl });
  assert.equal(result.ok, false);
  assert.ok(!result.ok && result.reason.includes('network down'));
});

test('fetchLivePack gives up on a slow server', async () => {
  const impl = ((_input: unknown, init?: { signal?: AbortSignal }) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    })) as unknown as typeof fetch;

  const result = await fetchLivePack('https://example.test/content', {
    fetchImpl: impl,
    timeoutMs: 20,
  });
  assert.equal(result.ok, false);
});

test('loadSession plays offline when no endpoint is configured', async () => {
  const session = await loadSession({ seed: 11 });
  assert.equal(session.source, 'offline');
  assert.equal(session.puzzles.length, PUZZLES_PER_SESSION);
});

test('loadSession uses live content and caches it', async () => {
  const { impl } = stubFetch(() => jsonResponse(LIVE_PACK));
  let cached: PuzzlePack | null = null;

  const session = await loadSession({
    endpoint: 'https://example.test/content',
    seed: 11,
    fetchImpl: impl,
    writeCache: async (pack) => {
      cached = pack;
    },
  });

  assert.equal(session.source, 'live');
  assert.equal(session.puzzles.length, PUZZLES_PER_SESSION);
  assert.equal((cached as PuzzlePack | null)?.theme, 'Robot Workshop');
});

test('a failed cache write does not break the session', async () => {
  const { impl } = stubFetch(() => jsonResponse(LIVE_PACK));
  const session = await loadSession({
    endpoint: 'https://example.test/content',
    seed: 11,
    fetchImpl: impl,
    writeCache: async () => {
      throw new Error('disk full');
    },
  });
  assert.equal(session.source, 'live');
});

test('loadSession replays the cached pack when the engine is down', async () => {
  const { impl } = stubFetch(() => jsonResponse({}, 503));
  const session = await loadSession({
    endpoint: 'https://example.test/content',
    seed: 11,
    fetchImpl: impl,
    readCache: async () => LIVE_PACK,
  });

  assert.equal(session.source, 'cache');
  assert.equal(session.theme, 'Robot Workshop');
  assert.equal(session.puzzles.length, PUZZLES_PER_SESSION);
  assert.ok(session.notes.some((note) => note.includes('503')));
});

test('loadSession falls back to offline when the cache is empty or broken', async () => {
  const { impl } = stubFetch(() => jsonResponse({}, 503));

  for (const readCache of [
    async () => null,
    async () => ({ theme: 'Junk', puzzles: [] }) as PuzzlePack,
    async () => {
      throw new Error('storage unavailable');
    },
  ]) {
    const session = await loadSession({
      endpoint: 'https://example.test/content',
      seed: 11,
      fetchImpl: impl,
      readCache: readCache as () => Promise<PuzzlePack | null>,
    });
    assert.equal(session.source, 'offline');
    assert.equal(session.puzzles.length, PUZZLES_PER_SESSION);
  }
});

test('an all-whitespace endpoint counts as no endpoint', async () => {
  const { impl, calls } = stubFetch(() => jsonResponse(LIVE_PACK));
  const session = await loadSession({ endpoint: '   ', seed: 2, fetchImpl: impl });
  assert.equal(session.source, 'offline');
  assert.deepEqual(calls, []);
});
