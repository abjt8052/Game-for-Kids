/**
 * The Content Engine's prompt and output contract.
 *
 * Shared by the content server (`server/contentServer.ts`) and the tests so the
 * schema the model is held to and the schema the app validates against can
 * never drift apart.
 */

/**
 * The system prompt, verbatim from the PRD. Do not paraphrase it - the wording
 * is what keeps a generated map inside a five-year-old's world, and what makes
 * every map carry machines, a fable, a kindness scenario and some general
 * knowledge rather than five variations on one idea.
 */
export const CONTENT_SYSTEM_PROMPT =
  'You are an expert Montessori educator. Generate a JSON \'trajectory\' of 5 interactive ' +
  'nodes for a 5-year-old. You MUST include a mix of these exact categories: 1. Machine Lab ' +
  '(how trains, trucks, planes, or spacecraft work), 2. Story Page (a short interactive fable ' +
  'from Panchatantra, ancient history, or Chinese philosophy with a moral), 3. Social EQ (a ' +
  'scenario teaching kindness, sharing, or empathy), and 4. General Knowledge (geography, ' +
  'countries, or science). Output strictly matching the provided JSON schema using single ' +
  'emojis for visuals.';

/**
 * Notes that travel with the request rather than being folded into the system
 * prompt, so the PRD's wording above stays untouched. Every rule here is one
 * the Zod schema enforces on arrival - saying them twice is cheaper than
 * throwing a map away.
 */
export const CONTENT_USER_PROMPT = [
  "Generate today's trajectory of 5 nodes.",
  '',
  'Node types, mapped to the categories:',
  '- "machine_lab" for Machine Lab. Give "target" (the machine) and a "concept" slug.',
  '- "story_page" for Story Page. Give "story_title", the fable in "voice_prompt", one',
  '  "interaction_target" the child taps to act it out, and a "comprehension_question".',
  '- "social_eq" for Social EQ. Give a "scenario_icon" showing the feeling.',
  '- "identify_object" for General Knowledge.',
  '',
  'Hard rules - a node breaking any of these is thrown away:',
  '- Every "icon" and "scenario_icon" is EXACTLY ONE emoji. No letters, digits or punctuation.',
  '- "distractors" holds EXACTLY 2 items, except inside "comprehension_question" where 1 or 2',
  '  are allowed. They must be clearly wrong and never a synonym or repeated emoji of the answer.',
  '- "voice_prompt" is spoken aloud to a child who cannot read: at most 20 words, and never a',
  '  reference to reading, tile colours, or on-screen text. A story_page may use up to 40 words.',
  '- Give "correct_answer.success_voice" on machine_lab, story_page and social_eq nodes: one',
  '  short sentence explaining WHY the answer is right.',
  '- "labels" are at most 24 characters.',
  '',
  'The schema lists every field on every node so the shape is uniform. Fill the fields that do',
  'not apply to a node with empty strings (and "distractors": [] where it does not apply); they',
  'are ignored on arrival. Never invent filler content for them.',
].join('\n');

/**
 * Sampling temperature from the PRD. Only providers that still accept a
 * temperature use it - current Claude models reject the parameter outright.
 */
export const CONTENT_TEMPERATURE = 0.3;

const ITEM_SCHEMA = {
  type: 'object',
  properties: {
    label: { type: 'string', description: 'The English word for the emoji, e.g. "Butterfly".' },
    icon: { type: 'string', description: 'Exactly one emoji.' },
  },
  required: ['label', 'icon'],
  additionalProperties: false,
} as const;

const ANSWER_SCHEMA = {
  type: 'object',
  properties: {
    label: { type: 'string' },
    icon: { type: 'string', description: 'Exactly one emoji.' },
    success_voice: {
      type: 'string',
      description: 'One short sentence explaining why this answer is right.',
    },
  },
  required: ['label', 'icon', 'success_voice'],
  additionalProperties: false,
} as const;

const DISTRACTORS_SCHEMA = {
  type: 'array',
  minItems: 2,
  maxItems: 2,
  items: ITEM_SCHEMA,
} as const;

/** JSON Schema handed to the model as a structured-output format. */
export const TRAJECTORY_JSON_SCHEMA = {
  type: 'object',
  properties: {
    trajectory_name: {
      type: 'string',
      description: 'A short, warm name tying the five nodes together.',
    },
    nodes: {
      type: 'array',
      minItems: 5,
      maxItems: 5,
      items: {
        type: 'object',
        properties: {
          type: {
            type: 'string',
            enum: ['machine_lab', 'story_page', 'social_eq', 'identify_object'],
          },
          voice_prompt: { type: 'string' },
          concept: {
            type: 'string',
            description: 'machine_lab only: a slug such as "fuel_and_energy". Otherwise "".',
          },
          target: {
            ...ITEM_SCHEMA,
            description: 'machine_lab only: the machine being worked on.',
          },
          scenario_icon: {
            type: 'string',
            description: 'social_eq only: one emoji showing the feeling. Otherwise "".',
          },
          story_title: { type: 'string', description: 'story_page only. Otherwise "".' },
          interaction_target: {
            type: 'object',
            properties: {
              label: { type: 'string' },
              icon: { type: 'string' },
              action: { type: 'string', enum: ['tap'] },
            },
            required: ['label', 'icon', 'action'],
            additionalProperties: false,
            description: 'story_page only: the thing the child taps to act out the fable.',
          },
          comprehension_question: {
            type: 'object',
            properties: {
              voice_prompt: { type: 'string' },
              correct_answer: ANSWER_SCHEMA,
              distractors: { type: 'array', minItems: 1, maxItems: 2, items: ITEM_SCHEMA },
            },
            required: ['voice_prompt', 'correct_answer', 'distractors'],
            additionalProperties: false,
            description: 'story_page only: what the child is asked after the fable.',
          },
          correct_answer: ANSWER_SCHEMA,
          distractors: DISTRACTORS_SCHEMA,
        },
        required: [
          'type',
          'voice_prompt',
          'concept',
          'target',
          'scenario_icon',
          'story_title',
          'interaction_target',
          'comprehension_question',
          'correct_answer',
          'distractors',
        ],
        additionalProperties: false,
      },
    },
  },
  required: ['trajectory_name', 'nodes'],
  additionalProperties: false,
} as const;

/* ------------------------------------------------- the content update layer */

/** How many new topics one "Update content" run proposes. */
export const TOPICS_PER_UPDATE = 8;
/** How many new activities it then writes - two per PRD category. */
export const NODES_PER_UPDATE = 8;

/**
 * Stage one of "Update content": the reasoning step.
 *
 * The model is given every topic the child has already met and asked to work
 * out where the gaps are. Doing this as its own call - rather than folding it
 * into generation - is what keeps updates from drifting back to trains and
 * lions every time.
 */
export const TOPIC_PLAN_SYSTEM_PROMPT = [
  'You are an expert Montessori educator planning the next month of learning for a 5-year-old.',
  'You will be given the list of topics the child has already covered.',
  'Think about what a curious five-year-old has NOT met yet, and propose genuinely new ground.',
  'Spread your proposals across four categories: machine_lab (how a machine works), story_page',
  '(a fable from Panchatantra, ancient history, or Chinese philosophy), social_eq (kindness,',
  'sharing, empathy) and identify_object (geography, countries, nature, science).',
  'Never propose a topic that is already covered, and never propose two topics that a child',
  'would experience as the same thing. Prefer the concrete and the visible over the abstract.',
].join(' ');

export function buildTopicPlanPrompt(knownTopics: readonly string[]): string {
  const covered = knownTopics.length > 0 ? knownTopics.join(', ') : '(nothing yet)';
  return [
    `Propose ${TOPICS_PER_UPDATE} new topics.`,
    '',
    'Already covered, do not repeat any of these:',
    covered,
    '',
    'For each topic give:',
    '- "slug": lower-case-with-hyphens, at most 32 characters.',
    '- "title": two or three friendly words a parent would recognise, e.g. "Deep Sea Animals".',
    '- "category": one of machine_lab, story_page, social_eq, identify_object.',
    '- "why": one short sentence on what a five-year-old gains from it.',
  ].join('\n');
}

export const TOPIC_PLAN_JSON_SCHEMA = {
  type: 'object',
  properties: {
    topics: {
      type: 'array',
      minItems: TOPICS_PER_UPDATE,
      maxItems: TOPICS_PER_UPDATE,
      items: {
        type: 'object',
        properties: {
          slug: { type: 'string' },
          title: { type: 'string' },
          category: {
            type: 'string',
            enum: ['machine_lab', 'story_page', 'social_eq', 'identify_object'],
          },
          why: { type: 'string' },
        },
        required: ['slug', 'title', 'category', 'why'],
        additionalProperties: false,
      },
    },
  },
  required: ['topics'],
  additionalProperties: false,
} as const;

/** Stage two: write the activities for the topics stage one chose. */
export const LIBRARY_SYSTEM_PROMPT = [
  CONTENT_SYSTEM_PROMPT,
  'This time you are not building one day - you are writing new activities for a library, one',
  'for each topic you are given, each tagged with its topic slug.',
].join(' ');

export function buildLibraryPrompt(
  topics: readonly { slug: string; title: string; category: string; why: string }[],
): string {
  return [
    `Write exactly one activity for each of these ${topics.length} topics, in this order:`,
    ...topics.map(
      (topic) => `- "${topic.slug}" (${topic.category}, "${topic.title}"): ${topic.why}`,
    ),
    '',
    'Set each activity\'s "topic" to the slug exactly as written above.',
    '',
    CONTENT_USER_PROMPT.slice(CONTENT_USER_PROMPT.indexOf('Node types, mapped to the categories:')),
  ].join('\n');
}

const LIBRARY_NODE_SCHEMA = {
  ...TRAJECTORY_JSON_SCHEMA.properties.nodes.items,
  properties: {
    topic: { type: 'string', description: 'The topic slug this activity was written for.' },
    ...TRAJECTORY_JSON_SCHEMA.properties.nodes.items.properties,
  },
  required: ['topic', ...TRAJECTORY_JSON_SCHEMA.properties.nodes.items.required],
} as const;

/** The payload the app merges into its on-device library. */
export const LIBRARY_JSON_SCHEMA = {
  type: 'object',
  properties: {
    nodes: {
      type: 'array',
      minItems: NODES_PER_UPDATE,
      maxItems: NODES_PER_UPDATE,
      items: LIBRARY_NODE_SCHEMA,
    },
  },
  required: ['nodes'],
  additionalProperties: false,
} as const;
