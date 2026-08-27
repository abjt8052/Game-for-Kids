/**
 * The Content Engine's prompt and output contract.
 *
 * Shared by the content server (`server/contentServer.ts`) and the tests so the
 * schema the model is held to and the schema the app validates against can
 * never drift apart.
 */

/**
 * The system prompt, verbatim from the PRD. Do not paraphrase it - the wording
 * is what keeps generated puzzles inside a four-year-old's world.
 */
export const CONTENT_SYSTEM_PROMPT =
  'You are an expert early-childhood educator. Generate 5 visual puzzles for a ' +
  '5-year-old covering patterns, living things, and object identification. Pick a fun, ' +
  'random theme (e.g., Farm, Space, Colors). Output strictly in JSON matching the exact ' +
  "provided schema. Use high-quality single emojis for the 'icon' fields.";

/**
 * Notes that travel with the request rather than being folded into the system
 * prompt, so the PRD's wording above stays untouched.
 */
export const CONTENT_USER_PROMPT = [
  "Generate today's set of 5 puzzles.",
  '',
  'Rules:',
  '- "type" is either "identify_object" or "sequence_logic".',
  '- For "identify_object", set "sequence" to an empty array.',
  '- For "sequence_logic", "sequence" holds 3 to 5 items that form an obvious repeating pattern,',
  '  and "correct_answer" is the item that continues it.',
  '- "voice_prompt" is one short spoken sentence, at most 12 words, that a child hears read aloud.',
  '  It must never refer to reading, colours of the tiles, or on-screen text.',
  '- Every "icon" is emoji only - no letters, digits or punctuation.',
  '- Give exactly 2 distractors. They must be clearly wrong, and never a synonym of the answer.',
  '- Include at least one counting puzzle (repeat one emoji, e.g. "icon": "🍎🍎🍎").',
].join('\n');

/**
 * Sampling temperature from the PRD. Only providers that still accept a
 * temperature use it - current Claude models reject the parameter outright.
 */
export const CONTENT_TEMPERATURE = 0.2;

const ITEM_SCHEMA = {
  type: 'object',
  properties: {
    label: { type: 'string', description: 'The English word for the emoji, e.g. "Butterfly".' },
    icon: { type: 'string', description: 'One emoji (or the same emoji repeated for counting).' },
  },
  required: ['label', 'icon'],
  additionalProperties: false,
} as const;

/** JSON Schema handed to the model as a structured-output format. */
export const PUZZLE_PACK_JSON_SCHEMA = {
  type: 'object',
  properties: {
    theme: { type: 'string', description: 'The fun theme tying the five puzzles together.' },
    puzzles: {
      type: 'array',
      minItems: 5,
      maxItems: 5,
      items: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['identify_object', 'sequence_logic'] },
          voice_prompt: { type: 'string' },
          sequence: {
            type: 'array',
            maxItems: 5,
            items: ITEM_SCHEMA,
            description: 'The pattern so far. Empty for identify_object puzzles.',
          },
          correct_answer: ITEM_SCHEMA,
          distractors: { type: 'array', minItems: 2, maxItems: 3, items: ITEM_SCHEMA },
        },
        required: ['type', 'voice_prompt', 'sequence', 'correct_answer', 'distractors'],
        additionalProperties: false,
      },
    },
  },
  required: ['theme', 'puzzles'],
  additionalProperties: false,
} as const;
