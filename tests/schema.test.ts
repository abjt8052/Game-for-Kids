import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_TRAJECTORY_NAME,
  MAX_LABEL_LENGTH,
  REQUIRED_DISTRACTORS,
  countEmojiUnits,
  isEmojiIcon,
  labelKey,
  nodeOptions,
  nodeQuestion,
  parseNode,
  parseTrajectory,
} from '../src/content/schema.ts';

const butterfly = { label: 'Butterfly', icon: '🦋' };
const car = { label: 'Car', icon: '🚗' };
const tree = { label: 'Tree', icon: '🌳' };

function identifyNode(overrides: Record<string, unknown> = {}) {
  return {
    type: 'identify_object',
    voice_prompt: 'Which one of these is an insect?',
    correct_answer: butterfly,
    distractors: [car, tree],
    ...overrides,
  };
}

function machineNode(overrides: Record<string, unknown> = {}) {
  return {
    type: 'machine_lab',
    concept: 'fuel_and_energy',
    voice_prompt: 'The steam engine needs energy to pull the train! What should we give it?',
    target: { label: 'Steam Engine', icon: '🚂' },
    correct_answer: {
      label: 'Coal',
      icon: '🪨',
      success_voice: 'Great! Coal burns to make steam, and steam pushes the wheels!',
    },
    distractors: [
      { label: 'Ice', icon: '🧊' },
      { label: 'Leaf', icon: '🍂' },
    ],
    ...overrides,
  };
}

function storyNode(overrides: Record<string, unknown> = {}) {
  return {
    type: 'story_page',
    story_title: 'The Oak and the Bamboo',
    voice_prompt:
      'A strong wind blew. The stiff oak tree broke, but the bamboo bent in the wind to stay safe. Tap the bamboo to help it bend!',
    interaction_target: { label: 'Bamboo', icon: '🎋', action: 'tap' },
    comprehension_question: {
      voice_prompt: 'What did the bamboo do to stay safe?',
      correct_answer: { label: 'Bend', icon: '↪️' },
      distractors: [{ label: 'Break', icon: '💥' }],
    },
    ...overrides,
  };
}

function socialNode(overrides: Record<string, unknown> = {}) {
  return {
    type: 'social_eq',
    voice_prompt: 'Your friend dropped his ice cream. He feels sad. What should we do?',
    scenario_icon: '😢',
    correct_answer: {
      label: 'Share',
      icon: '🍦',
      success_voice: 'That is so kind! Sharing makes our friends feel loved.',
    },
    distractors: [
      { label: 'Laugh', icon: '😂' },
      { label: 'Walk Away', icon: '🚶' },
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

test('an icon is exactly one emoji, and never text', () => {
  assert.ok(isEmojiIcon('🦋'));
  assert.ok(isEmojiIcon('↪️'));
  assert.ok(!isEmojiIcon('🍎🍎'), 'the PRD pins icons to a single emoji');
  assert.ok(!isEmojiIcon('cat'));
  assert.ok(!isEmojiIcon('3'));
  assert.ok(!isEmojiIcon('🦋 butterfly'));
  assert.ok(!isEmojiIcon(''));
  assert.ok(!isEmojiIcon('   '));
  assert.ok(!isEmojiIcon(42));
});

test('labelKey ignores case and punctuation', () => {
  assert.equal(labelKey('Butterfly'), labelKey('  butterfly! '));
  assert.notEqual(labelKey('Butterfly'), labelKey('Butter'));
});

test('all four PRD node types validate', () => {
  for (const raw of [identifyNode(), machineNode(), storyNode(), socialNode()]) {
    const node = parseNode(raw);
    assert.ok(node, `${(raw as { type: string }).type} was rejected`);
    assert.equal(node.type, (raw as { type: string }).type);
  }
});

test('a machine lab keeps its target and its explanation', () => {
  const node = parseNode(machineNode());
  assert.ok(node && node.type === 'machine_lab');
  assert.deepEqual(node.target, { label: 'Steam Engine', icon: '🚂' });
  assert.equal(node.concept, 'fuel_and_energy');
  assert.match(node.correct_answer.success_voice ?? '', /steam pushes the wheels/);
});

test('a machine lab survives an empty concept', () => {
  const node = parseNode(machineNode({ concept: '' }));
  assert.ok(node && node.type === 'machine_lab');
  assert.equal(node.concept, undefined);
});

test('a story page asks its comprehension question, not its narration', () => {
  const node = parseNode(storyNode());
  assert.ok(node && node.type === 'story_page');
  assert.equal(node.interaction_target.action, 'tap');
  assert.equal(nodeQuestion(node).voice_prompt, 'What did the bamboo do to stay safe?');
  assert.equal(nodeOptions(node).length, 2, 'the PRD example offers one distractor');
});

test('a story page defaults a missing action to a tap', () => {
  const node = parseNode(
    storyNode({ interaction_target: { label: 'Bamboo', icon: '🎋' } }),
  );
  assert.ok(node && node.type === 'story_page');
  assert.equal(node.interaction_target.action, 'tap');
});

test('distractors are exactly two', () => {
  assert.equal(nodeOptions(parseNode(identifyNode())!).length, REQUIRED_DISTRACTORS + 1);
  assert.equal(parseNode(identifyNode({ distractors: [car] })), null, 'one is too few');
  assert.equal(
    parseNode(identifyNode({ distractors: [car, tree, { label: 'Bus', icon: '🚌' }] })),
    null,
    'three is too many',
  );
});

test('a node whose wrong tiles are not wrong is rejected', () => {
  assert.equal(
    parseNode(identifyNode({ distractors: [{ label: 'butterfly!', icon: '🐛' }, car] })),
    null,
    'a distractor repeating the answer word leaves two right tiles',
  );
  assert.equal(
    parseNode(identifyNode({ distractors: [{ label: 'Moth', icon: '🦋' }, car] })),
    null,
    'a distractor repeating the answer emoji leaves two right tiles',
  );
  assert.equal(
    parseNode(identifyNode({ distractors: [car, { label: 'Auto', icon: '🚗' }] })),
    null,
    'two identical distractors',
  );
});

test('a node a child could not answer is rejected', () => {
  assert.equal(parseNode(identifyNode({ type: 'guess_the_word' })), null);
  assert.equal(parseNode(identifyNode({ voice_prompt: 'Hm' })), null);
  assert.equal(parseNode(identifyNode({ voice_prompt: 'x'.repeat(200) })), null);
  assert.equal(parseNode(identifyNode({ correct_answer: { label: 'Cat', icon: 'cat' } })), null);
  assert.equal(
    parseNode(identifyNode({ correct_answer: { label: 'x'.repeat(MAX_LABEL_LENGTH + 1), icon: '🦋' } })),
    null,
  );
  assert.equal(parseNode(machineNode({ target: { label: 'Train', icon: '' } })), null);
  assert.equal(parseNode(socialNode({ scenario_icon: 'sad' })), null);
  assert.equal(parseNode(storyNode({ story_title: '' })), null);
  assert.equal(parseNode(null), null);
  assert.equal(parseNode('identify_object'), null);
});

test('a story narration may run longer than a question', () => {
  const longStory = 'A strong wind blew across the valley. '.repeat(5).trim();
  assert.ok(longStory.length > 160 && longStory.length < 260, `length ${longStory.length}`);
  assert.ok(parseNode(storyNode({ voice_prompt: longStory })), 'a fable needs room');
  assert.equal(
    parseNode(identifyNode({ voice_prompt: longStory })),
    null,
    'a question does not',
  );
});

test('unknown fields are stripped rather than fatal', () => {
  const node = parseNode(identifyNode({ mood: 'happy', difficulty: 3, target: { junk: true } }));
  assert.ok(node);
  assert.deepEqual(Object.keys(node).sort(), [
    'correct_answer',
    'distractors',
    'type',
    'voice_prompt',
  ]);
});

test('text is tidied on the way in', () => {
  const node = parseNode(
    identifyNode({
      voice_prompt: '  Which  one   of these is an insect?  ',
      correct_answer: { label: ' Butter  fly ', icon: ' 🦋 ' },
    }),
  );
  assert.ok(node && node.type === 'identify_object');
  assert.equal(node.voice_prompt, 'Which one of these is an insect?');
  assert.deepEqual(node.correct_answer, { label: 'Butter fly', icon: '🦋' });
});

test('parseTrajectory keeps the good nodes and reports the bad ones', () => {
  const result = parseTrajectory({
    trajectory_name: 'Trains, Tales, and Kindness',
    nodes: [machineNode(), { type: 'machine_lab' }, storyNode(), socialNode()],
  });

  assert.ok(result.ok);
  assert.equal(result.trajectory.trajectory_name, 'Trains, Tales, and Kindness');
  assert.equal(result.trajectory.nodes.length, 3);
  assert.equal(result.dropped, 1);
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0] ?? '', /^node 1 dropped/);
});

test('parseTrajectory parses a JSON string as well as an object', () => {
  const result = parseTrajectory(
    JSON.stringify({ trajectory_name: 'Wheels', nodes: [identifyNode()] }),
  );
  assert.ok(result.ok);
  assert.equal(result.trajectory.trajectory_name, 'Wheels');
});

test('parseTrajectory fills in a missing name', () => {
  const result = parseTrajectory({ nodes: [identifyNode()] });
  assert.ok(result.ok);
  assert.equal(result.trajectory.trajectory_name, DEFAULT_TRAJECTORY_NAME);
  assert.ok(result.warnings.some((note) => note.includes('trajectory name')));
});

test('parseTrajectory fails loudly rather than returning junk', () => {
  for (const bad of [
    'not json',
    null,
    42,
    {},
    { nodes: 'nope' },
    { nodes: [] },
    { nodes: [{}] },
    { nodes: [identifyNode({ distractors: [] })] },
  ]) {
    assert.equal(parseTrajectory(bad).ok, false, `expected ${JSON.stringify(bad)} to be rejected`);
  }
});
