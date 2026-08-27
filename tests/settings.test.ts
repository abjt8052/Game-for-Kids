import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_CHILD_NAME,
  MAX_NAME_LENGTH,
  defaultSettings,
  normaliseChildName,
  parseSettings,
} from '../src/state/settings.ts';

test('a normal name comes through untouched', () => {
  assert.equal(normaliseChildName('Ayushman'), 'Ayushman');
  assert.equal(normaliseChildName("Anne-Marie O'Neill"), "Anne-Marie O'Neill");
});

test('names are tidied rather than rejected', () => {
  assert.equal(normaliseChildName('  ayush   man  '), 'ayush man');
  assert.equal(normaliseChildName('Ayushman123'), 'Ayushman');
  assert.equal(normaliseChildName('<script>Ayu</script>'), 'scriptAyuscript');
});

test('an unusable name falls back to the default', () => {
  assert.equal(normaliseChildName(''), DEFAULT_CHILD_NAME);
  assert.equal(normaliseChildName('   '), DEFAULT_CHILD_NAME);
  assert.equal(normaliseChildName('12345'), DEFAULT_CHILD_NAME);
  assert.equal(normaliseChildName(null), DEFAULT_CHILD_NAME);
  assert.equal(normaliseChildName(42), DEFAULT_CHILD_NAME);
});

test('long names are cut to something a header can hold', () => {
  const long = normaliseChildName('Bartholomew Fitzgerald The Third');
  assert.ok(long.length <= MAX_NAME_LENGTH);
  assert.ok(!long.endsWith(' '), 'a trailing space would look like a typo');
});

test('settings fall back field by field', () => {
  assert.deepEqual(parseSettings(undefined), defaultSettings);
  assert.deepEqual(parseSettings('nope'), defaultSettings);
  assert.deepEqual(parseSettings([true]), defaultSettings);
  assert.deepEqual(parseSettings({ voiceEnabled: false }), {
    voiceEnabled: false,
    soundEnabled: true,
  });
  assert.deepEqual(parseSettings({ soundEnabled: 'yes' }), defaultSettings);
});

test('settings round-trip through JSON', () => {
  const settings = { voiceEnabled: false, soundEnabled: false };
  assert.deepEqual(parseSettings(JSON.stringify(settings)), settings);
});

test('countOf pluralises', async () => {
  const { countOf } = await import('../src/utils/text.ts');
  assert.equal(countOf(0, 'star'), '0 stars');
  assert.equal(countOf(1, 'star'), '1 star');
  assert.equal(countOf(4, 'star'), '4 stars');
  assert.equal(countOf(1, 'day'), '1 day');
  assert.equal(countOf(2, 'day'), '2 days');
});
