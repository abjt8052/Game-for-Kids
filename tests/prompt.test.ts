import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CONTENT_SYSTEM_PROMPT,
  CONTENT_TEMPERATURE,
  CONTENT_USER_PROMPT,
  PUZZLE_PACK_JSON_SCHEMA,
} from '../src/content/prompt.ts';
import {
  MAX_DISTRACTORS,
  MAX_SEQUENCE_LENGTH,
  PUZZLES_PER_SESSION,
  parsePack,
} from '../src/content/schema.ts';

const puzzleSchema = PUZZLE_PACK_JSON_SCHEMA.properties.puzzles;

test('the system prompt is the PRD wording, unaltered', () => {
  assert.ok(CONTENT_SYSTEM_PROMPT.startsWith('You are an expert early-childhood educator.'));
  assert.ok(CONTENT_SYSTEM_PROMPT.includes('Generate 5 visual puzzles for a 5-year-old'));
  assert.ok(CONTENT_SYSTEM_PROMPT.includes('patterns, living things, and object identification'));
  assert.ok(CONTENT_SYSTEM_PROMPT.includes('Pick a fun, random theme'));
  assert.ok(CONTENT_SYSTEM_PROMPT.includes("high-quality single emojis for the 'icon' fields"));
});

test('the PRD temperature is recorded for providers that accept one', () => {
  assert.equal(CONTENT_TEMPERATURE, 0.2);
});

test('the user prompt states the rules the validator enforces', () => {
  assert.ok(CONTENT_USER_PROMPT.includes('identify_object'));
  assert.ok(CONTENT_USER_PROMPT.includes('sequence_logic'));
  assert.ok(CONTENT_USER_PROMPT.includes('emoji only'));
  assert.ok(CONTENT_USER_PROMPT.includes('counting puzzle'));
});

test('the schema asks for exactly one session of puzzles', () => {
  assert.equal(puzzleSchema.minItems, PUZZLES_PER_SESSION);
  assert.equal(puzzleSchema.maxItems, PUZZLES_PER_SESSION);
});

test('the schema and the validator agree on the shape of a puzzle', () => {
  const item = puzzleSchema.items;
  assert.deepEqual([...item.required].sort(), [
    'correct_answer',
    'distractors',
    'sequence',
    'type',
    'voice_prompt',
  ]);
  assert.equal(item.additionalProperties, false);
  assert.deepEqual([...item.properties.type.enum], ['identify_object', 'sequence_logic']);
  assert.ok(item.properties.distractors.maxItems <= MAX_DISTRACTORS);
  assert.ok(item.properties.sequence.maxItems <= MAX_SEQUENCE_LENGTH);
  assert.deepEqual([...PUZZLE_PACK_JSON_SCHEMA.required].sort(), ['puzzles', 'theme']);
});

test('a payload built to the schema passes validation', () => {
  // Mirrors what a model returns when it follows the schema: identify puzzles
  // carry an empty `sequence`, which the validator has to ignore.
  const payload = {
    theme: 'Robot Workshop',
    puzzles: [
      {
        type: 'identify_object',
        voice_prompt: 'Which one of these is a robot?',
        sequence: [],
        correct_answer: { label: 'Robot', icon: '🤖' },
        distractors: [
          { label: 'Apple', icon: '🍎' },
          { label: 'Hat', icon: '🎩' },
        ],
      },
      {
        type: 'sequence_logic',
        voice_prompt: 'Look at the pattern. What comes next?',
        sequence: [
          { label: 'Bolt', icon: '🔩' },
          { label: 'Gear', icon: '⚙️' },
          { label: 'Bolt', icon: '🔩' },
        ],
        correct_answer: { label: 'Gear', icon: '⚙️' },
        distractors: [
          { label: 'Battery', icon: '🔋' },
          { label: 'Magnet', icon: '🧲' },
        ],
      },
      {
        type: 'identify_object',
        voice_prompt: 'Which one shows three batteries?',
        sequence: [],
        correct_answer: { label: 'Three batteries', icon: '🔋🔋🔋' },
        distractors: [
          { label: 'One battery', icon: '🔋' },
          { label: 'Two batteries', icon: '🔋🔋' },
        ],
      },
    ],
  };

  const result = parsePack(payload);
  assert.ok(result.ok);
  assert.equal(result.dropped, 0);
  assert.equal(result.pack.puzzles.length, 3);
});
