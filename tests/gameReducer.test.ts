import test from 'node:test';
import assert from 'node:assert/strict';

import type { PlaySession } from '../src/content/contentEngine.ts';
import type { Puzzle } from '../src/content/schema.ts';
import {
  buildPuzzleView,
  currentView,
  earnedStars,
  gameReducer,
  initialGameState,
  puzzleNumber,
  type GameState,
} from '../src/state/gameReducer.ts';

const ICONS = ['🦋', '🚗', '🌳', '🐝', '🍎'];

function puzzle(n: number): Puzzle {
  return {
    type: 'identify_object',
    voice_prompt: `Which one is number ${n}?`,
    correct_answer: { label: `Right ${n}`, icon: ICONS[n % ICONS.length] as string },
    distractors: [
      { label: `Wrong A ${n}`, icon: '🚙' },
      { label: `Wrong B ${n}`, icon: '🏠' },
    ],
  };
}

function session(count = 5): PlaySession {
  return {
    theme: 'Test Theme',
    puzzles: Array.from({ length: count }, (_, i) => puzzle(i)),
    source: 'offline',
    notes: ['test'],
  };
}

function started(count = 5): GameState {
  return gameReducer(initialGameState, { type: 'session_ready', session: session(count), seed: 42 });
}

function keyOf(state: GameState, correct: boolean): string {
  const view = currentView(state);
  assert.ok(view);
  const option = view.options.find((tile) => tile.isCorrect === correct);
  assert.ok(option, `no ${correct ? 'correct' : 'wrong'} tile on screen`);
  return option.key;
}

/** Answers the current puzzle correctly and moves on. */
function solve(state: GameState): GameState {
  const answered = gameReducer(state, { type: 'answer', key: keyOf(state, true) });
  return gameReducer(answered, { type: 'advance' });
}

test('session_ready lays out every puzzle and starts asking', () => {
  const state = started();
  assert.equal(state.status, 'asking');
  assert.equal(state.theme, 'Test Theme');
  assert.equal(state.views.length, 5);
  assert.equal(state.index, 0);
  assert.equal(state.solved, 0);
  assert.equal(puzzleNumber(state), 1);
  for (const view of state.views) {
    assert.equal(view.options.length, 3);
    assert.equal(view.options.filter((tile) => tile.isCorrect).length, 1);
    assert.equal(new Set(view.options.map((tile) => tile.key)).size, 3);
  }
});

test('an empty session never leaves the child on a blank screen', () => {
  const state = gameReducer(initialGameState, {
    type: 'session_ready',
    session: { theme: 'Empty', puzzles: [], source: 'offline', notes: [] },
    seed: 1,
  });
  assert.equal(state.status, 'loading');
  assert.equal(state.views.length, 0);
  assert.equal(currentView(state), undefined);
  assert.equal(puzzleNumber(state), 0);
});

test('a correct first tap scores one solved and one perfect', () => {
  const state = started();
  const next = gameReducer(state, { type: 'answer', key: keyOf(state, true) });
  assert.equal(next.status, 'celebrating');
  assert.equal(next.solved, 1);
  assert.equal(next.perfect, 1);
  assert.equal(next.totalMisses, 0);
  assert.equal(next.lastResult, 'correct');
  assert.equal(next.index, 0, 'the puzzle stays on screen while the confetti plays');
});

test('a wrong tap records the miss and keeps the puzzle open', () => {
  const state = started();
  const wrongKey = keyOf(state, false);
  const next = gameReducer(state, { type: 'answer', key: wrongKey });
  assert.equal(next.status, 'asking');
  assert.equal(next.solved, 0);
  assert.equal(next.missesThisPuzzle, 1);
  assert.equal(next.totalMisses, 1);
  assert.deepEqual(next.wrongKeys, [wrongKey]);
  assert.equal(next.lastResult, 'wrong');
});

test('solving after a miss counts as solved but not perfect', () => {
  const state = started();
  const missed = gameReducer(state, { type: 'answer', key: keyOf(state, false) });
  const solvedState = gameReducer(missed, { type: 'answer', key: keyOf(missed, true) });
  assert.equal(solvedState.solved, 1);
  assert.equal(solvedState.perfect, 0);
  assert.equal(solvedState.status, 'celebrating');
});

test('tapping the same wrong tile twice changes nothing', () => {
  const state = started();
  const wrongKey = keyOf(state, false);
  const once = gameReducer(state, { type: 'answer', key: wrongKey });
  const twice = gameReducer(once, { type: 'answer', key: wrongKey });
  assert.equal(twice, once, 'state object should be returned unchanged');
  assert.equal(twice.totalMisses, 1);
});

test('a second wrong tile is recorded separately', () => {
  const state = started();
  const view = currentView(state);
  assert.ok(view);
  const wrongKeys = view.options.filter((tile) => !tile.isCorrect).map((tile) => tile.key);
  const once = gameReducer(state, { type: 'answer', key: wrongKeys[0] as string });
  const twice = gameReducer(once, { type: 'answer', key: wrongKeys[1] as string });
  assert.equal(twice.totalMisses, 2);
  assert.equal(twice.missesThisPuzzle, 2);
  assert.deepEqual(twice.wrongKeys.slice().sort(), wrongKeys.slice().sort());
});

test('taps are ignored while the confetti is playing', () => {
  const state = started();
  const celebrating = gameReducer(state, { type: 'answer', key: keyOf(state, true) });
  const spam = gameReducer(celebrating, { type: 'answer', key: keyOf(celebrating, false) });
  assert.equal(spam, celebrating);
  assert.equal(spam.totalMisses, 0);
  assert.equal(spam.solved, 1, 'double-tapping cannot inflate the score');
});

test('an unknown tile key is ignored', () => {
  const state = started();
  assert.equal(gameReducer(state, { type: 'answer', key: 'no-such-tile' }), state);
});

test('advance clears the per-puzzle counters', () => {
  const state = started();
  const missed = gameReducer(state, { type: 'answer', key: keyOf(state, false) });
  const solvedState = gameReducer(missed, { type: 'answer', key: keyOf(missed, true) });
  const next = gameReducer(solvedState, { type: 'advance' });
  assert.equal(next.status, 'asking');
  assert.equal(next.index, 1);
  assert.equal(next.missesThisPuzzle, 0);
  assert.deepEqual(next.wrongKeys, []);
  assert.equal(next.lastResult, null);
  assert.equal(next.totalMisses, 1, 'the session total is kept');
  assert.equal(puzzleNumber(next), 2);
});

test('advance only works from the celebrating state', () => {
  const state = started();
  assert.equal(gameReducer(state, { type: 'advance' }), state);
});

test('a full clean run finishes with three stars', () => {
  let state = started();
  for (let i = 0; i < 5; i += 1) {
    assert.equal(state.status, 'asking');
    assert.equal(state.index, i);
    state = solve(state);
  }
  assert.equal(state.status, 'finished');
  assert.equal(state.solved, 5);
  assert.equal(state.perfect, 5);
  assert.equal(state.index, 4, 'the index never runs past the last puzzle');
  assert.equal(earnedStars(state), 3);
  assert.equal(puzzleNumber(state), 5);
});

test('advancing past the end is a no-op', () => {
  let state = started(1);
  state = gameReducer(state, { type: 'answer', key: keyOf(state, true) });
  state = gameReducer(state, { type: 'advance' });
  assert.equal(state.status, 'finished');
  const again = gameReducer(state, { type: 'advance' });
  assert.equal(again, state);
});

test('stars scale with how many puzzles were nailed first try', () => {
  const base = started();
  assert.equal(earnedStars({ ...base, perfect: 5 }), 3);
  assert.equal(earnedStars({ ...base, perfect: 3 }), 2);
  assert.equal(earnedStars({ ...base, perfect: 2 }), 1);
  assert.equal(earnedStars({ ...base, perfect: 0 }), 1);
  assert.equal(earnedStars({ ...initialGameState, perfect: 0 }), 1, 'no crash with no puzzles');
});

test('restart wipes the session back to loading', () => {
  let state = started();
  state = gameReducer(state, { type: 'answer', key: keyOf(state, true) });
  const restarted = gameReducer(state, { type: 'restart' });
  assert.equal(restarted.status, 'loading');
  assert.equal(restarted.solved, 0);
  assert.equal(restarted.views.length, 0);
});

test('tile order is stable for a seed and varies between seeds', () => {
  const p = puzzle(1);
  const a = buildPuzzleView(p, 12345).options.map((tile) => tile.key).join(',');
  const b = buildPuzzleView(p, 12345).options.map((tile) => tile.key).join(',');
  assert.equal(a, b);

  const orders = new Set(
    Array.from({ length: 30 }, (_, seed) =>
      buildPuzzleView(p, seed + 1).options.map((tile) => tile.key).join(','),
    ),
  );
  assert.ok(orders.size > 1, 'the answer sat in the same slot for every seed');
});

test('the correct answer does not always land in the same slot', () => {
  const positions = new Set(
    Array.from({ length: 30 }, (_, seed) =>
      buildPuzzleView(puzzle(2), seed + 1).options.findIndex((tile) => tile.isCorrect),
    ),
  );
  assert.ok(positions.size > 1, 'the answer is predictable from its position');
});

test('every action bumps eventId so repeated feedback still fires', () => {
  const state = started();
  const first = gameReducer(state, { type: 'answer', key: keyOf(state, false) });
  assert.equal(first.eventId, state.eventId + 1);
});
