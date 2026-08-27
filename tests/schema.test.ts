import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_THEME,
  MAX_DISTRACTORS,
  countEmojiUnits,
  isEmojiIcon,
  labelKey,
  parseItem,
  parsePack,
  parsePuzzle,
  puzzleOptions,
} from '../src/content/schema.ts';

const butterfly = { label: 'Butterfly', icon: '🦋' };
const car = { label: 'Car', icon: '🚗' };
const tree = { label: 'Tree', icon: '🌳' };

function identifyPuzzle(overrides: Record<string, unknown> = {}) {
  return {
    type: 'identify_object',
    voice_prompt: 'Which one of these is an insect?',
    correct_answer: butterfly,
    distractors: [car, tree],
    ...overrides,
  };
}

function sequencePuzzle(overrides: Record<string, unknown> = {}) {
  return {
    type: 'sequence_logic',
    voice_prompt: 'Look at the pattern. What comes next?',
    sequence: [
      { label: 'Sun', icon: '☀️' },
      { label: 'Moon', icon: '🌙' },
      { label: 'Sun', icon: '☀️' },
    ],
    correct_answer: { label: 'Moon', icon: '🌙' },
    distractors: [
      { label: 'Star', icon: '⭐' },
      { label: 'Cloud', icon: '☁️' },
    ],
    ...overrides,
  };
}

test('countEmojiUnits treats modifiers and ZWJ sequences as one emoji', () => {
  assert.equal(countEmojiUnits('🦋'), 1);
  assert.equal(countEmojiUnits('☀️'), 1);
  assert.equal(countEmojiUnits('👍🏽'), 1);
  assert.equal(countEmojiUnits('👨‍👩‍👧'), 1);
  assert.equal(countEmojiUnits('🍎🍎🍎'), 3);
});

test('isEmojiIcon accepts emoji and rejects text', () => {
  assert.ok(isEmojiIcon('🦋'));
  assert.ok(isEmojiIcon('🍎🍎🍎'), 'counting icons are allowed');
  assert.ok(!isEmojiIcon('cat'));
  assert.ok(!isEmojiIcon('3'));
  assert.ok(!isEmojiIcon('🦋 butterfly'));
  assert.ok(!isEmojiIcon(''));
  assert.ok(!isEmojiIcon('   '));
  assert.ok(!isEmojiIcon(42));
  assert.ok(!isEmojiIcon('🍎🍎🍎🍎🍎'), 'more than four emoji is not artwork');
});

test('parseItem normalises whitespace and rejects unusable items', () => {
  assert.deepEqual(parseItem({ label: '  Butter  fly ', icon: ' 🦋 ' }), {
    label: 'Butter fly',
    icon: '🦋',
  });
  assert.equal(parseItem({ label: 'Butterfly', icon: 'butterfly' }), null);
  assert.equal(parseItem({ label: '', icon: '🦋' }), null);
  assert.equal(parseItem({ label: '123', icon: '🦋' }), null, 'labels need a letter');
  assert.equal(parseItem(null), null);
  assert.equal(parseItem('🦋'), null);
});

test('labelKey ignores case and punctuation', () => {
  assert.equal(labelKey('Butterfly'), labelKey('  butterfly! '));
  assert.notEqual(labelKey('Butterfly'), labelKey('Butter'));
});

test('parsePuzzle accepts the PRD example payloads', () => {
  const identify = parsePuzzle(identifyPuzzle());
  assert.ok(identify);
  assert.equal(identify.type, 'identify_object');
  assert.equal(identify.distractors.length, 2);

  const sequence = parsePuzzle(sequencePuzzle());
  assert.ok(sequence);
  assert.equal(sequence.type, 'sequence_logic');
  assert.equal(sequence.type === 'sequence_logic' ? sequence.sequence.length : 0, 3);
});

test('parsePuzzle rejects puzzles a child could not solve', () => {
  assert.equal(parsePuzzle(identifyPuzzle({ type: 'guess_the_word' })), null);
  assert.equal(parsePuzzle(identifyPuzzle({ voice_prompt: 'Hm' })), null);
  assert.equal(parsePuzzle(identifyPuzzle({ voice_prompt: 'x'.repeat(200) })), null);
  assert.equal(parsePuzzle(identifyPuzzle({ correct_answer: { label: 'Cat', icon: 'cat' } })), null);
  assert.equal(parsePuzzle(identifyPuzzle({ distractors: [] })), null);
  assert.equal(
    parsePuzzle(identifyPuzzle({ distractors: [{ label: 'butterfly!', icon: '🐛' }] })),
    null,
    'a distractor that repeats the answer word leaves no wrong tile',
  );
  assert.equal(
    parsePuzzle(sequencePuzzle({ sequence: [{ label: 'Sun', icon: '☀️' }] })),
    null,
    'a one-item sequence is not a pattern',
  );
});

test('parsePuzzle drops distractors that duplicate the answer emoji', () => {
  const puzzle = parsePuzzle(
    identifyPuzzle({ distractors: [{ label: 'Moth', icon: '🦋' }, car] }),
  );
  assert.ok(puzzle);
  assert.deepEqual(puzzle.distractors, [car]);
});

test('parsePuzzle caps the number of tiles', () => {
  const puzzle = parsePuzzle(
    identifyPuzzle({
      distractors: [
        car,
        tree,
        { label: 'Bus', icon: '🚌' },
        { label: 'Boat', icon: '⛵' },
        { label: 'Plane', icon: '✈️' },
      ],
    }),
  );
  assert.ok(puzzle);
  assert.equal(puzzle.distractors.length, MAX_DISTRACTORS);
  assert.equal(puzzleOptions(puzzle).length, MAX_DISTRACTORS + 1);
});

test('parsePack keeps the good puzzles and reports the bad ones', () => {
  const result = parsePack({
    theme: 'The Natural World',
    puzzles: [identifyPuzzle(), { type: 'identify_object' }, sequencePuzzle()],
  });

  assert.ok(result.ok);
  assert.equal(result.pack.theme, 'The Natural World');
  assert.equal(result.pack.puzzles.length, 2);
  assert.equal(result.dropped, 1);
  assert.deepEqual(result.warnings, ['puzzle 1 was dropped as malformed']);
});

test('parsePack parses a JSON string as well as an object', () => {
  const payload = JSON.stringify({ theme: 'Farm', puzzles: [identifyPuzzle()] });
  const result = parsePack(payload);
  assert.ok(result.ok);
  assert.equal(result.pack.theme, 'Farm');
});

test('parsePack fills in a missing theme', () => {
  const result = parsePack({ puzzles: [identifyPuzzle()] });
  assert.ok(result.ok);
  assert.equal(result.pack.theme, DEFAULT_THEME);
  assert.ok(result.warnings.some((note) => note.includes('theme')));
});

test('parsePack fails loudly rather than returning junk', () => {
  for (const bad of ['not json', null, 42, {}, { puzzles: 'nope' }, { puzzles: [] }, { puzzles: [{}] }]) {
    const result = parsePack(bad);
    assert.equal(result.ok, false, `expected ${JSON.stringify(bad)} to be rejected`);
  }
});
