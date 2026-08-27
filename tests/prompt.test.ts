import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CONTENT_SYSTEM_PROMPT,
  CONTENT_TEMPERATURE,
  CONTENT_USER_PROMPT,
  LIBRARY_JSON_SCHEMA,
  NODES_PER_UPDATE,
  TOPICS_PER_UPDATE,
  TOPIC_PLAN_JSON_SCHEMA,
  TOPIC_PLAN_SYSTEM_PROMPT,
  TRAJECTORY_JSON_SCHEMA,
  buildLibraryPrompt,
  buildTopicPlanPrompt,
} from '../src/content/prompt.ts';
import { parseLibrary } from '../src/content/library.ts';
import {
  NODES_PER_MAP,
  REQUIRED_DISTRACTORS,
  parseTrajectory,
} from '../src/content/schema.ts';

const nodeSchema = TRAJECTORY_JSON_SCHEMA.properties.nodes;

test('the system prompt is the PRD wording, unaltered', () => {
  assert.ok(CONTENT_SYSTEM_PROMPT.startsWith('You are an expert Montessori educator.'));
  assert.ok(CONTENT_SYSTEM_PROMPT.includes("Generate a JSON 'trajectory' of 5 interactive nodes"));
  assert.ok(CONTENT_SYSTEM_PROMPT.includes('You MUST include a mix of these exact categories'));
  for (const category of [
    '1. Machine Lab (how trains, trucks, planes, or spacecraft work)',
    '2. Story Page (a short interactive fable from Panchatantra, ancient history, or Chinese philosophy with a moral)',
    '3. Social EQ (a scenario teaching kindness, sharing, or empathy)',
    '4. General Knowledge (geography, countries, or science)',
  ]) {
    assert.ok(CONTENT_SYSTEM_PROMPT.includes(category), `missing category: ${category}`);
  }
  assert.ok(CONTENT_SYSTEM_PROMPT.includes('using single emojis for visuals'));
});

test('the PRD temperature is recorded for providers that accept one', () => {
  assert.equal(CONTENT_TEMPERATURE, 0.3);
});

test('the user prompt states the rules the validator enforces', () => {
  for (const rule of [
    'machine_lab',
    'story_page',
    'social_eq',
    'identify_object',
    'EXACTLY ONE emoji',
    'EXACTLY 2 items',
    'success_voice',
  ]) {
    assert.ok(CONTENT_USER_PROMPT.includes(rule), `missing rule: ${rule}`);
  }
});

test('the schema asks for exactly one map of nodes', () => {
  assert.equal(nodeSchema.minItems, NODES_PER_MAP);
  assert.equal(nodeSchema.maxItems, NODES_PER_MAP);
  assert.deepEqual([...TRAJECTORY_JSON_SCHEMA.required].sort(), ['nodes', 'trajectory_name']);
});

test('the schema offers the model the four PRD categories', () => {
  assert.deepEqual(
    [...nodeSchema.items.properties.type.enum].sort(),
    ['identify_object', 'machine_lab', 'social_eq', 'story_page'],
  );
});

test('the schema pins distractors to the count the validator demands', () => {
  const distractors = nodeSchema.items.properties.distractors;
  assert.equal(distractors.minItems, REQUIRED_DISTRACTORS);
  assert.equal(distractors.maxItems, REQUIRED_DISTRACTORS);

  const comprehension =
    nodeSchema.items.properties.comprehension_question.properties.distractors;
  assert.equal(comprehension.minItems, 1, 'a fable may offer a single wrong answer');
  assert.equal(comprehension.maxItems, REQUIRED_DISTRACTORS);
});

test('a payload built to the schema passes validation', () => {
  // Mirrors what a model returns when it follows the schema: every node carries
  // every field, and the ones that do not apply are empty. The validator has to
  // strip those rather than choke on them.
  const empty = { label: '', icon: '' };
  const emptyStory = {
    story_title: '',
    interaction_target: { label: '', icon: '', action: 'tap' },
    comprehension_question: {
      voice_prompt: '',
      correct_answer: { label: '', icon: '', success_voice: '' },
      distractors: [],
    },
  };

  const payload = {
    trajectory_name: 'Wheels and Kindness',
    nodes: [
      {
        type: 'machine_lab',
        voice_prompt: 'The steam engine needs energy! What should we give it?',
        concept: 'fuel_and_energy',
        target: { label: 'Steam Engine', icon: '🚂' },
        scenario_icon: '',
        ...emptyStory,
        correct_answer: { label: 'Coal', icon: '🪨', success_voice: 'Coal makes steam!' },
        distractors: [
          { label: 'Ice', icon: '🧊' },
          { label: 'Leaf', icon: '🍂' },
        ],
      },
      {
        type: 'story_page',
        voice_prompt: 'The oak broke but the bamboo bent. Tap the bamboo to help it bend!',
        concept: '',
        target: empty,
        scenario_icon: '',
        story_title: 'The Oak and the Bamboo',
        interaction_target: { label: 'Bamboo', icon: '🎋', action: 'tap' },
        comprehension_question: {
          voice_prompt: 'What did the bamboo do to stay safe?',
          correct_answer: { label: 'Bend', icon: '↪️', success_voice: 'Bending kept it safe!' },
          distractors: [{ label: 'Break', icon: '💥' }],
        },
        correct_answer: { label: '', icon: '', success_voice: '' },
        distractors: [],
      },
      {
        type: 'social_eq',
        voice_prompt: 'Your friend dropped his ice cream. What should we do?',
        concept: '',
        target: empty,
        scenario_icon: '😢',
        ...emptyStory,
        correct_answer: { label: 'Share', icon: '🍦', success_voice: 'Sharing is kind!' },
        distractors: [
          { label: 'Laugh', icon: '😂' },
          { label: 'Walk away', icon: '🚶' },
        ],
      },
    ],
  };

  const result = parseTrajectory(payload);
  assert.ok(result.ok, JSON.stringify(result));
  assert.equal(result.dropped, 0);
  assert.equal(result.trajectory.nodes.length, 3);
  assert.deepEqual(
    result.trajectory.nodes.map((node) => node.type),
    ['machine_lab', 'story_page', 'social_eq'],
  );
});

/* ------------------------------------------------- the content update layer */

test('the reasoning prompt is told what has already been covered', () => {
  const prompt = buildTopicPlanPrompt(['trains', 'sharing', 'deep-sea']);
  assert.ok(prompt.includes('trains, sharing, deep-sea'));
  assert.ok(prompt.includes('do not repeat'));
  assert.ok(prompt.includes(String(TOPICS_PER_UPDATE)));
});

test('the reasoning prompt copes with a first run', () => {
  assert.ok(buildTopicPlanPrompt([]).includes('(nothing yet)'));
});

test('the reasoning system prompt asks for gaps across all four categories', () => {
  for (const category of ['machine_lab', 'story_page', 'social_eq', 'identify_object']) {
    assert.ok(TOPIC_PLAN_SYSTEM_PROMPT.includes(category), `missing ${category}`);
  }
  assert.ok(TOPIC_PLAN_SYSTEM_PROMPT.includes('has NOT met yet'));
});

test('the topic plan schema pins the shape of a proposal', () => {
  const item = TOPIC_PLAN_JSON_SCHEMA.properties.topics.items;
  assert.deepEqual([...item.required].sort(), ['category', 'slug', 'title', 'why']);
  assert.equal(TOPIC_PLAN_JSON_SCHEMA.properties.topics.minItems, TOPICS_PER_UPDATE);
});

test('the writing prompt names each planned topic and its slug', () => {
  const prompt = buildLibraryPrompt([
    { slug: 'volcanoes', title: 'Volcanoes', category: 'identify_object', why: 'They erupt.' },
    { slug: 'looms', title: 'Weaving Looms', category: 'machine_lab', why: 'They make cloth.' },
  ]);
  assert.ok(prompt.includes('"volcanoes" (identify_object, "Volcanoes"): They erupt.'));
  assert.ok(prompt.includes('"looms" (machine_lab, "Weaving Looms")'));
  assert.ok(prompt.includes('EXACTLY ONE emoji'), 'the hard rules travel with it');
});

test('the library schema requires a topic on every activity', () => {
  assert.ok([...LIBRARY_JSON_SCHEMA.properties.nodes.items.required].includes('topic'));
  assert.equal(LIBRARY_JSON_SCHEMA.properties.nodes.minItems, NODES_PER_UPDATE);
});

test('a batch built to the library schema is accepted by the app', () => {
  const result = parseLibrary({
    topics: { volcanoes: 'Volcanoes' },
    nodes: [
      {
        type: 'identify_object',
        topic: 'volcanoes',
        voice_prompt: 'Which one of these is a volcano?',
        concept: '',
        target: { label: '', icon: '' },
        scenario_icon: '',
        story_title: '',
        interaction_target: { label: '', icon: '', action: 'tap' },
        comprehension_question: {
          voice_prompt: '',
          correct_answer: { label: '', icon: '', success_voice: '' },
          distractors: [],
        },
        correct_answer: { label: 'Volcano', icon: '🌋', success_voice: 'It puffs out hot rock!' },
        distractors: [
          { label: 'Igloo', icon: '🛖' },
          { label: 'Kite', icon: '🪁' },
        ],
      },
    ],
  });

  assert.equal(result.dropped, 0);
  assert.equal(result.library.nodes.length, 1);
  assert.equal(result.library.nodes[0]?.topic, 'volcanoes');
});
