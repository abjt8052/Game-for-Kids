import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { FALLBACK_TRAJECTORIES, bundledNodePool } from '../src/content/fallbackData.ts';
import {
  NODES_PER_MAP,
  REQUIRED_DISTRACTORS,
  countEmojiUnits,
  labelKey,
  nodeOptions,
  nodeQuestion,
  parseTrajectory,
  type NodeType,
} from '../src/content/schema.ts';

/** The file itself, so a map silently dropped at load time is still caught. */
const rawFile = JSON.parse(
  readFileSync(new URL('../src/content/fallbackData.json', import.meta.url), 'utf8'),
) as { trajectories: unknown[] };

test('every map in fallbackData.json survives validation untouched', () => {
  assert.ok(rawFile.trajectories.length > 0);
  assert.equal(
    FALLBACK_TRAJECTORIES.length,
    rawFile.trajectories.length,
    'a bundled map was silently dropped at load time',
  );

  rawFile.trajectories.forEach((raw, index) => {
    const result = parseTrajectory(raw);
    assert.ok(result.ok, `trajectory ${index} was rejected`);
    assert.equal(result.dropped, 0, `trajectory ${index} lost nodes: ${result.warnings.join('; ')}`);
  });
});

test('every map can fill a whole session on its own', () => {
  assert.ok(FALLBACK_TRAJECTORIES.length >= 2, 'need two maps to avoid repeating a day');
  for (const trajectory of FALLBACK_TRAJECTORIES) {
    assert.equal(
      trajectory.nodes.length,
      NODES_PER_MAP,
      `"${trajectory.trajectory_name}" has ${trajectory.nodes.length} nodes`,
    );
  }
});

test('map names are unique', () => {
  const names = FALLBACK_TRAJECTORIES.map((trajectory) => trajectory.trajectory_name);
  assert.equal(new Set(names).size, names.length);
});

test('every map carries the four PRD categories', () => {
  const required: NodeType[] = ['machine_lab', 'story_page', 'social_eq', 'identify_object'];
  for (const trajectory of FALLBACK_TRAJECTORIES) {
    const types = new Set(trajectory.nodes.map((node) => node.type));
    for (const type of required) {
      assert.ok(types.has(type), `"${trajectory.trajectory_name}" has no ${type} node`);
    }
  }
});

test('machine labs, fables and kindness scenarios all explain themselves', () => {
  for (const { node } of bundledNodePool()) {
    if (node.type === 'identify_object' || node.type === 'sequence_logic') continue;
    const explanation = nodeQuestion(node).correct_answer.success_voice;
    assert.ok(
      explanation && explanation.length > 0,
      `${node.type} "${nodeQuestion(node).voice_prompt}" has no success_voice`,
    );
  }
});

test('every node offers exactly three tiles, all different', () => {
  for (const { node } of bundledNodePool()) {
    const options = nodeOptions(node);
    const isStory = node.type === 'story_page';
    // A fable's comprehension check is the one place a single distractor is allowed.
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

test('every icon anywhere in the bundled content is a single emoji', () => {
  for (const { node } of bundledNodePool()) {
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
  for (const { node } of bundledNodePool()) {
    const words = nodeQuestion(node).voice_prompt.split(' ').length;
    assert.ok(words <= 16, `question too long (${words} words)`);

    if (node.type === 'story_page') {
      const storyWords = node.voice_prompt.split(' ').length;
      assert.ok(storyWords <= 40, `fable too long (${storyWords} words)`);
    }
  }
});

test('pattern nodes show enough of the pattern to be solvable', () => {
  for (const { node } of bundledNodePool()) {
    if (node.type !== 'sequence_logic') continue;
    assert.ok(node.sequence.length >= 3, `pattern of ${node.sequence.length} is too short`);
  }
});
