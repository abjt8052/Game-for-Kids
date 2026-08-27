import test from 'node:test';
import assert from 'node:assert/strict';

import { FALLBACK_PACKS } from '../src/content/fallbackPacks.ts';
import {
  PUZZLES_PER_SESSION,
  countEmojiUnits,
  labelKey,
  parsePack,
} from '../src/content/schema.ts';

test('every bundled pack survives the validator untouched', () => {
  for (const pack of FALLBACK_PACKS) {
    const result = parsePack(pack);
    assert.ok(result.ok, `pack "${pack.theme}" was rejected`);
    assert.equal(result.dropped, 0, `pack "${pack.theme}" lost puzzles: ${result.warnings}`);
    assert.deepEqual(
      result.pack.puzzles.length,
      pack.puzzles.length,
      `pack "${pack.theme}" changed shape when validated`,
    );
  }
});

test('every pack can fill a whole session', () => {
  assert.ok(FALLBACK_PACKS.length >= 2, 'need at least two themes to avoid repeats');
  for (const pack of FALLBACK_PACKS) {
    assert.ok(
      pack.puzzles.length >= PUZZLES_PER_SESSION,
      `pack "${pack.theme}" has only ${pack.puzzles.length} puzzles`,
    );
  }
});

test('pack themes are unique', () => {
  const themes = FALLBACK_PACKS.map((pack) => pack.theme);
  assert.equal(new Set(themes).size, themes.length);
});

test('every pack mixes patterns with identification', () => {
  for (const pack of FALLBACK_PACKS) {
    const types = new Set(pack.puzzles.map((puzzle) => puzzle.type));
    assert.ok(types.has('identify_object'), `pack "${pack.theme}" has no identification puzzle`);
    assert.ok(types.has('sequence_logic'), `pack "${pack.theme}" has no pattern puzzle`);
  }
});

test('every pack includes a counting puzzle', () => {
  for (const pack of FALLBACK_PACKS) {
    const hasCounting = pack.puzzles.some(
      (puzzle) => countEmojiUnits(puzzle.correct_answer.icon) > 1,
    );
    assert.ok(hasCounting, `pack "${pack.theme}" has no counting puzzle`);
  }
});

test('no puzzle offers two tiles with the same word or emoji', () => {
  for (const pack of FALLBACK_PACKS) {
    for (const puzzle of pack.puzzles) {
      const options = [puzzle.correct_answer, ...puzzle.distractors];
      const labels = options.map((item) => labelKey(item.label));
      const icons = options.map((item) => item.icon);
      assert.equal(new Set(labels).size, labels.length, `duplicate word in "${puzzle.voice_prompt}"`);
      assert.equal(new Set(icons).size, icons.length, `duplicate emoji in "${puzzle.voice_prompt}"`);
    }
  }
});

test('voice prompts are short enough to hear in one breath', () => {
  for (const pack of FALLBACK_PACKS) {
    for (const puzzle of pack.puzzles) {
      const words = puzzle.voice_prompt.split(' ').length;
      assert.ok(words <= 12, `prompt too long (${words} words): "${puzzle.voice_prompt}"`);
      assert.ok(puzzle.voice_prompt.endsWith('?') || puzzle.voice_prompt.endsWith('.'));
    }
  }
});

test('pattern puzzles show at least three items so the pattern is visible', () => {
  for (const pack of FALLBACK_PACKS) {
    for (const puzzle of pack.puzzles) {
      if (puzzle.type !== 'sequence_logic') continue;
      assert.ok(
        puzzle.sequence.length >= 3,
        `pattern too short in "${pack.theme}": ${puzzle.sequence.length} items`,
      );
    }
  }
});
