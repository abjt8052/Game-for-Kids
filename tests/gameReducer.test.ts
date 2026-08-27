import test from 'node:test';
import assert from 'node:assert/strict';

import type { DailyMap } from '../src/content/contentEngine.ts';
import type { TrajectoryNode } from '../src/content/schema.ts';
import {
  activePrompt,
  buildNodeView,
  currentView,
  earnedStars,
  gameReducer,
  initialGameState,
  nodeNumber,
  type GameState,
} from '../src/state/gameReducer.ts';

const ICONS = ['🦋', '🚗', '🌳', '🐝', '🍎'];

function identify(n: number): TrajectoryNode {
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

const STORY: TrajectoryNode = {
  type: 'story_page',
  story_title: 'The Oak and the Bamboo',
  voice_prompt: 'The oak broke but the bamboo bent. Tap the bamboo to help it bend!',
  interaction_target: { label: 'Bamboo', icon: '🎋', action: 'tap' },
  comprehension_question: {
    voice_prompt: 'What did the bamboo do to stay safe?',
    correct_answer: { label: 'Bend', icon: '↪️', success_voice: 'Bending kept it safe!' },
    distractors: [{ label: 'Break', icon: '💥' }],
  },
};

const MACHINE: TrajectoryNode = {
  type: 'machine_lab',
  concept: 'fuel_and_energy',
  voice_prompt: 'What should we give the steam engine?',
  target: { label: 'Steam Engine', icon: '🚂' },
  correct_answer: { label: 'Coal', icon: '🪨', success_voice: 'Coal burns to make steam!' },
  distractors: [
    { label: 'Ice', icon: '🧊' },
    { label: 'Leaf', icon: '🍂' },
  ],
};

function map(nodes: TrajectoryNode[]): DailyMap {
  return {
    day: '2026-05-01',
    trajectory: { trajectory_name: 'Test Map', nodes },
    source: 'offline',
    notes: ['test'],
  };
}

function started(nodes: TrajectoryNode[] = [0, 1, 2, 3, 4].map(identify)): GameState {
  return gameReducer(initialGameState, { type: 'session_ready', map: map(nodes), seed: 42 });
}

function keyOf(state: GameState, correct: boolean): string {
  const view = currentView(state);
  assert.ok(view);
  const option = view.options.find((tile) => tile.isCorrect === correct);
  assert.ok(option, `no ${correct ? 'correct' : 'wrong'} tile on screen`);
  return option.key;
}

function solve(state: GameState): GameState {
  const answered = gameReducer(state, { type: 'answer', key: keyOf(state, true) });
  return gameReducer(answered, { type: 'advance' });
}

test('session_ready lays out every node and starts asking', () => {
  const state = started();
  assert.equal(state.status, 'asking');
  assert.equal(state.trajectoryName, 'Test Map');
  assert.equal(state.views.length, 5);
  assert.equal(state.phase, 'question');
  assert.equal(nodeNumber(state), 1);
  for (const view of state.views) {
    assert.equal(view.options.length, 3);
    assert.equal(view.options.filter((tile) => tile.isCorrect).length, 1);
    assert.equal(new Set(view.options.map((tile) => tile.key)).size, 3);
  }
});

test('an empty map never leaves the child on a blank screen', () => {
  const state = gameReducer(initialGameState, { type: 'session_ready', map: map([]), seed: 1 });
  assert.equal(state.status, 'loading');
  assert.equal(currentView(state), undefined);
  assert.equal(nodeNumber(state), 0);
});

test('a correct first tap scores one solved and one perfect', () => {
  const state = started();
  const next = gameReducer(state, { type: 'answer', key: keyOf(state, true) });
  assert.equal(next.status, 'celebrating');
  assert.equal(next.solved, 1);
  assert.equal(next.perfect, 1);
  assert.equal(next.lastResult, 'correct');
  assert.equal(next.index, 0, 'the node stays on screen while the confetti plays');
});

test('a node that explains itself hands the explanation to the UI', () => {
  const state = started([MACHINE]);
  const next = gameReducer(state, { type: 'answer', key: keyOf(state, true) });
  assert.equal(next.successVoice, 'Coal burns to make steam!');

  const plain = gameReducer(started(), { type: 'answer', key: keyOf(started(), true) });
  assert.equal(plain.successVoice, null, 'a node without an explanation says nothing extra');
});

test('a wrong tap records the miss and keeps the node open', () => {
  const state = started();
  const wrongKey = keyOf(state, false);
  const next = gameReducer(state, { type: 'answer', key: wrongKey });
  assert.equal(next.status, 'asking');
  assert.equal(next.solved, 0);
  assert.equal(next.missesThisNode, 1);
  assert.deepEqual(next.wrongKeys, [wrongKey]);
  assert.equal(next.lastResult, 'wrong');
});

test('solving after a miss counts as solved but not perfect', () => {
  const state = started();
  const missed = gameReducer(state, { type: 'answer', key: keyOf(state, false) });
  const solved = gameReducer(missed, { type: 'answer', key: keyOf(missed, true) });
  assert.equal(solved.solved, 1);
  assert.equal(solved.perfect, 0);
});

test('tapping the same wrong tile twice changes nothing', () => {
  const state = started();
  const wrongKey = keyOf(state, false);
  const once = gameReducer(state, { type: 'answer', key: wrongKey });
  assert.equal(gameReducer(once, { type: 'answer', key: wrongKey }), once);
});

test('taps are ignored while the confetti is playing', () => {
  const state = started();
  const celebrating = gameReducer(state, { type: 'answer', key: keyOf(state, true) });
  const spam = gameReducer(celebrating, { type: 'answer', key: keyOf(celebrating, false) });
  assert.equal(spam, celebrating);
  assert.equal(spam.solved, 1, 'double-tapping cannot inflate the score');
});

test('an unknown tile key is ignored', () => {
  const state = started();
  assert.equal(gameReducer(state, { type: 'answer', key: 'no-such-tile' }), state);
});

/* ------------------------------------------------------------ story pages */

test('a fable opens on its story and reads the narration', () => {
  const state = started([STORY]);
  assert.equal(state.phase, 'story');
  assert.equal(activePrompt(state), STORY.voice_prompt);
});

test('the tiles are dead until the fable has been acted out', () => {
  const state = started([STORY]);
  const view = currentView(state);
  assert.ok(view);
  for (const option of view.options) {
    assert.equal(
      gameReducer(state, { type: 'answer', key: option.key }),
      state,
      'answering during the story would skip the fable',
    );
  }
});

test('tapping the fable target reveals its question', () => {
  const state = started([STORY]);
  const tapped = gameReducer(state, { type: 'interact' });
  assert.equal(tapped.phase, 'question');
  assert.equal(activePrompt(tapped), 'What did the bamboo do to stay safe?');

  const answered = gameReducer(tapped, { type: 'answer', key: keyOf(tapped, true) });
  assert.equal(answered.status, 'celebrating');
  assert.equal(answered.successVoice, 'Bending kept it safe!');
});

test('a second tap on the fable does nothing', () => {
  const tapped = gameReducer(started([STORY]), { type: 'interact' });
  assert.equal(gameReducer(tapped, { type: 'interact' }), tapped);
});

test('interact does nothing on a node that is not a fable', () => {
  const state = started();
  assert.equal(gameReducer(state, { type: 'interact' }), state);
});

test('a fable in the middle of a map resets to its story phase', () => {
  let state = started([identify(0), STORY, identify(1)]);
  assert.equal(state.phase, 'question');
  state = solve(state);
  assert.equal(state.index, 1);
  assert.equal(state.phase, 'story', 'arriving at a fable starts with the fable');
  state = gameReducer(state, { type: 'interact' });
  state = solve(state);
  assert.equal(state.index, 2);
  assert.equal(state.phase, 'question');
});

/* --------------------------------------------------------------- progress */

test('advance clears the per-node counters', () => {
  const state = started();
  const missed = gameReducer(state, { type: 'answer', key: keyOf(state, false) });
  const solved = gameReducer(missed, { type: 'answer', key: keyOf(missed, true) });
  const next = gameReducer(solved, { type: 'advance' });
  assert.equal(next.status, 'asking');
  assert.equal(next.index, 1);
  assert.equal(next.missesThisNode, 0);
  assert.deepEqual(next.wrongKeys, []);
  assert.equal(next.lastResult, null);
  assert.equal(next.successVoice, null);
  assert.equal(next.totalMisses, 1, 'the session total is kept');
});

test('advance only works from the celebrating state', () => {
  const state = started();
  assert.equal(gameReducer(state, { type: 'advance' }), state);
});

test('a full clean run finishes with three stars', () => {
  let state = started();
  for (let i = 0; i < 5; i += 1) {
    assert.equal(state.index, i);
    state = solve(state);
  }
  assert.equal(state.status, 'finished');
  assert.equal(state.solved, 5);
  assert.equal(state.index, 4, 'the index never runs past the last node');
  assert.equal(earnedStars(state), 3);
});

test('advancing past the end is a no-op', () => {
  let state = started([identify(0)]);
  state = gameReducer(state, { type: 'answer', key: keyOf(state, true) });
  state = gameReducer(state, { type: 'advance' });
  assert.equal(state.status, 'finished');
  assert.equal(gameReducer(state, { type: 'advance' }), state);
});

test('stars scale with how many nodes were nailed first try', () => {
  const base = started();
  assert.equal(earnedStars({ ...base, perfect: 5 }), 3);
  assert.equal(earnedStars({ ...base, perfect: 3 }), 2);
  assert.equal(earnedStars({ ...base, perfect: 2 }), 1);
  assert.equal(earnedStars({ ...initialGameState, perfect: 0 }), 1, 'no crash with no nodes');
});

test('restart wipes the session back to loading', () => {
  const state = gameReducer(started(), { type: 'restart' });
  assert.equal(state.status, 'loading');
  assert.equal(state.solved, 0);
  assert.equal(state.views.length, 0);
});

test('tile order is stable for a seed and varies between seeds', () => {
  const node = identify(1);
  const a = buildNodeView(node, 12345).options.map((tile) => tile.key).join(',');
  assert.equal(a, buildNodeView(node, 12345).options.map((tile) => tile.key).join(','));

  const orders = new Set(
    Array.from({ length: 30 }, (_, seed) =>
      buildNodeView(node, seed + 1).options.map((tile) => tile.key).join(','),
    ),
  );
  assert.ok(orders.size > 1, 'the answer sat in the same slot for every seed');
});

test('the correct answer does not always land in the same slot', () => {
  const positions = new Set(
    Array.from({ length: 30 }, (_, seed) =>
      buildNodeView(identify(2), seed + 1).options.findIndex((tile) => tile.isCorrect),
    ),
  );
  assert.ok(positions.size > 1, 'the answer is predictable from its position');
});

test('every action bumps eventId so repeated feedback still fires', () => {
  const state = started();
  const first = gameReducer(state, { type: 'answer', key: keyOf(state, false) });
  assert.equal(first.eventId, state.eventId + 1);
});
