import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  BUNDLED_DROPPED,
  BUNDLED_LIBRARY,
  BUNDLED_WARNINGS,
  EMPTY_LIBRARY,
  mergeLibraries,
  nodesOfType,
  parseLibrary,
  topicCoverage,
  topicTitle,
} from '../src/content/library.ts';
import {
  REQUIRED_DISTRACTORS,
  countEmojiUnits,
  labelKey,
  nodeKey,
  nodeOptions,
  nodeQuestion,
  nodeTopic,
  type NodeType,
} from '../src/content/schema.ts';
import { MAP_SHAPE } from '../src/content/assemble.ts';

const rawFile = JSON.parse(
  readFileSync(new URL('../src/content/fallbackData.json', import.meta.url), 'utf8'),
) as { nodes: unknown[]; topics: Record<string, string> };

test('every activity in fallbackData.json loads', () => {
  assert.equal(BUNDLED_DROPPED, 0, `bundled activities were dropped: ${BUNDLED_WARNINGS.join('; ')}`);
  assert.equal(BUNDLED_LIBRARY.nodes.length, rawFile.nodes.length);
});

test('the library is big enough to stop repeating itself', () => {
  // The complaint this library exists to answer is "the questions repeat".
  // Every category needs enough depth that a week of play never comes round.
  for (const type of MAP_SHAPE) {
    assert.ok(
      nodesOfType(BUNDLED_LIBRARY, type).length >= 7,
      `only ${nodesOfType(BUNDLED_LIBRARY, type).length} ${type} activities`,
    );
  }
  assert.ok(BUNDLED_LIBRARY.nodes.length >= 60, `library holds only ${BUNDLED_LIBRARY.nodes.length}`);
});

test('the library spans a wide spread of topics', () => {
  const coverage = topicCoverage(BUNDLED_LIBRARY);
  assert.ok(coverage.size >= 40, `only ${coverage.size} distinct topics`);

  // No single topic should dominate, or "variety" is just one subject repeated.
  for (const [topic, count] of coverage) {
    assert.ok(count <= 4, `topic "${topic}" covers ${count} activities`);
  }
});

test('every activity is tagged with a topic that has a friendly name', () => {
  for (const node of BUNDLED_LIBRARY.nodes) {
    const topic = nodeTopic(node);
    assert.notEqual(topic, node.type, `an activity has no topic: ${nodeQuestion(node).voice_prompt}`);
    assert.ok(
      BUNDLED_LIBRARY.topicTitles[topic],
      `topic "${topic}" has no title in the topics map`,
    );
  }
});

test('no two activities are the same question', () => {
  const keys = BUNDLED_LIBRARY.nodes.map(nodeKey);
  assert.equal(new Set(keys).size, keys.length, 'a question appears twice in the library');

  const prompts = BUNDLED_LIBRARY.nodes.map((node) => labelKey(nodeQuestion(node).voice_prompt));
  const duplicates = prompts.filter((prompt, index) => prompts.indexOf(prompt) !== index);
  // Pattern nodes legitimately share "Look at the pattern. What comes next?".
  for (const duplicate of new Set(duplicates)) {
    const sharing = BUNDLED_LIBRARY.nodes.filter(
      (node) => labelKey(nodeQuestion(node).voice_prompt) === duplicate,
    );
    assert.ok(
      sharing.every((node) => node.type === 'sequence_logic'),
      `a non-pattern question is duplicated: ${duplicate}`,
    );
  }
});

test('machine labs, fables and kindness scenarios all explain themselves', () => {
  for (const node of BUNDLED_LIBRARY.nodes) {
    if (node.type === 'identify_object' || node.type === 'sequence_logic') continue;
    const explanation = nodeQuestion(node).correct_answer.success_voice;
    assert.ok(explanation && explanation.length > 0, `${node.type} has no success_voice`);
  }
});

test('every activity offers three different tiles', () => {
  for (const node of BUNDLED_LIBRARY.nodes) {
    const options = nodeOptions(node);
    const isStory = node.type === 'story_page';
    assert.ok(
      isStory ? options.length >= 2 : options.length === REQUIRED_DISTRACTORS + 1,
      `${nodeQuestion(node).voice_prompt} offers ${options.length} tiles`,
    );

    const labels = options.map((item) => labelKey(item.label));
    const icons = options.map((item) => item.icon);
    assert.equal(new Set(labels).size, labels.length, `duplicate word in "${node.type}"`);
    assert.equal(new Set(icons).size, icons.length, `duplicate emoji in "${node.type}"`);
  }
});

test('every icon anywhere in the library is a single emoji', () => {
  for (const node of BUNDLED_LIBRARY.nodes) {
    const icons = nodeOptions(node).map((item) => item.icon);
    if (node.type === 'machine_lab') icons.push(node.target.icon);
    if (node.type === 'social_eq') icons.push(node.scenario_icon);
    if (node.type === 'story_page') icons.push(node.interaction_target.icon);
    if (node.type === 'sequence_logic') icons.push(...node.sequence.map((item) => item.icon));

    for (const icon of icons) {
      assert.equal(countEmojiUnits(icon), 1, `"${icon}" is not a single emoji`);
    }
  }
});

test('prompts are short enough to hear in one breath', () => {
  for (const node of BUNDLED_LIBRARY.nodes) {
    const words = nodeQuestion(node).voice_prompt.split(' ').length;
    assert.ok(words <= 16, `question too long (${words} words)`);
    if (node.type === 'story_page') {
      assert.ok(node.voice_prompt.split(' ').length <= 40, 'fable too long');
    }
  }
});

test('parseLibrary drops what it cannot use and keeps the rest', () => {
  const good = BUNDLED_LIBRARY.nodes[0];
  const result = parseLibrary({
    topics: { made_up: 'Made Up', '': 'ignored', bad: '' },
    nodes: [good, { type: 'machine_lab' }, good],
  });

  assert.equal(result.library.nodes.length, 1, 'the duplicate was dropped');
  assert.equal(result.dropped, 2);
  assert.deepEqual(result.library.topicTitles, { made_up: 'Made Up' });
});

test('parseLibrary survives anything that is not a library', () => {
  for (const bad of [null, 'nope', 42, [], {}, { nodes: 'nope' }]) {
    const result = parseLibrary(bad);
    assert.deepEqual(result.library.nodes, []);
    assert.ok(result.warnings.length > 0);
  }
});

test('merging never lets a download replace bundled content', () => {
  const downloaded = parseLibrary({
    topics: { trains: 'Choo Choos', brand_new: 'Brand New' },
    nodes: [BUNDLED_LIBRARY.nodes[0], BUNDLED_LIBRARY.nodes[1]],
  }).library;

  const merged = mergeLibraries(BUNDLED_LIBRARY, downloaded);
  assert.equal(merged.nodes.length, BUNDLED_LIBRARY.nodes.length, 'duplicates were not re-added');
  assert.equal(merged.topicTitles.trains, BUNDLED_LIBRARY.topicTitles.trains);
  assert.equal(merged.topicTitles.brand_new, 'Brand New', 'new topics still arrive');
});

test('merging adds genuinely new activities', () => {
  const fresh = parseLibrary({
    topics: { volcanoes: 'Volcanoes' },
    nodes: [
      {
        type: 'identify_object',
        topic: 'volcanoes',
        voice_prompt: 'Which one of these is a volcano?',
        correct_answer: { label: 'Volcano', icon: '🌋' },
        distractors: [
          { label: 'Igloo', icon: '🛖' },
          { label: 'Kite', icon: '🪁' },
        ],
      },
    ],
  }).library;

  const merged = mergeLibraries(BUNDLED_LIBRARY, fresh);
  assert.equal(merged.nodes.length, BUNDLED_LIBRARY.nodes.length + 1);
  assert.equal(topicTitle(merged, 'volcanoes'), 'Volcanoes');
});

test('topicTitle falls back to a readable version of the slug', () => {
  assert.equal(topicTitle(EMPTY_LIBRARY, 'deep-sea-animals'), 'Deep Sea Animals');
  assert.equal(topicTitle(EMPTY_LIBRARY, 'trains'), 'Trains');
});

test('nodesOfType only returns that type', () => {
  for (const type of ['machine_lab', 'story_page', 'social_eq'] as NodeType[]) {
    for (const node of nodesOfType(BUNDLED_LIBRARY, type)) {
      assert.equal(node.type, type);
    }
  }
});
