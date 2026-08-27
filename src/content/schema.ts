/**
 * The Knowledge Map contract, expressed as Zod schemas.
 *
 * Everything that reaches a child - the bundled `fallbackData.json`, whatever
 * the LLM returns, and whatever is sitting in the device cache from an older
 * build - is parsed through here first. Zod is the gate the PRD asks for; the
 * wrapper functions around it are what keep a bad payload from becoming a
 * broken screen.
 *
 * Two rules govern this file:
 *
 *  1. It is dependency-free apart from Zod - no React, no React Native, no Node
 *     built-ins - so the identical validation runs in the app, in the content
 *     server, and in the unit tests.
 *  2. Nothing throws. A malformed node is dropped and reported; the caller tops
 *     the map back up from the bundled fallback.
 *
 * Layout stability is enforced, not hoped for: every answerable node offers
 * exactly one correct answer and exactly two distractors (three tiles, always),
 * and every icon is exactly one emoji.
 */
import { z } from 'zod';

/* ------------------------------------------------------------------ limits */

/** How many nodes make up one daily map. */
export const NODES_PER_MAP = 5;

/**
 * Exactly two wrong tiles, per the PRD. Three tiles is a layout the screen can
 * guarantee at any size, which is the whole point of pinning it.
 */
export const REQUIRED_DISTRACTORS = 2;
export const MAX_OPTIONS = REQUIRED_DISTRACTORS + 1;

/** Icons are a single emoji. Anything longer is text, or clutter. */
export const MAX_ICON_UNITS = 1;

export const MAX_LABEL_LENGTH = 24;
export const MIN_PROMPT_LENGTH = 4;
export const MAX_PROMPT_LENGTH = 160;
/** A fable needs room to be told; a question does not. */
export const MAX_STORY_PROMPT_LENGTH = 260;
export const MAX_SUCCESS_VOICE_LENGTH = 160;
export const MAX_TITLE_LENGTH = 60;
export const MAX_CONCEPT_LENGTH = 40;
export const MAX_TOPIC_LENGTH = 32;

export const MIN_SEQUENCE_LENGTH = 2;
export const MAX_SEQUENCE_LENGTH = 5;

export const DEFAULT_TRAJECTORY_NAME = "Today's Discovery";

/* ------------------------------------------------------------- text tidying */

// Built from a string rather than a literal so no raw control characters are
// ever typed into this file.
const CONTROL_CHARS = new RegExp('[\\u0000-\\u001f\\u007f-\\u009f]', 'g');
const CONTROL_CHAR = new RegExp('[\\u0000-\\u001f\\u007f-\\u009f]');
const WHITESPACE_RUN = /\s+/g;
const HAS_LETTER = /\p{L}/u;
const ASCII_TEXT = /[A-Za-z0-9]/;
const NON_ALPHANUMERIC = /[^\p{L}\p{N}]/gu;

/** Strips control characters and collapses runs of whitespace. */
export function cleanText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(CONTROL_CHARS, ' ').replace(WHITESPACE_RUN, ' ').trim();
}

/** Case- and punctuation-insensitive key used to spot duplicate answers. */
export function labelKey(label: string): string {
  return label.trim().toLowerCase().normalize('NFKD').replace(NON_ALPHANUMERIC, '');
}

/**
 * Counts the emoji in a string, treating ZWJ sequences, skin-tone modifiers and
 * variation selectors as part of the emoji they attach to - so "👨‍👩‍👧" is one
 * emoji, not three.
 */
export function countEmojiUnits(icon: string): number {
  let units = 0;
  let joinPending = false;

  for (const point of Array.from(icon)) {
    const code = point.codePointAt(0) ?? 0;
    const isZeroWidthJoiner = code === 0x200d;
    const isModifier =
      code === 0xfe0f || code === 0xfe0e || code === 0x20e3 || (code >= 0x1f3fb && code <= 0x1f3ff);

    if (isZeroWidthJoiner) {
      joinPending = true;
      continue;
    }
    if (isModifier) continue;
    if (joinPending) {
      joinPending = false;
      continue;
    }
    units += 1;
  }

  return units;
}

/**
 * True when a string is exactly one emoji. ASCII letters and digits are
 * rejected outright: a tile reading "cat" is useless to a child who cannot
 * read yet, and the PRD pins icons to a single emoji for layout stability.
 */
export function isEmojiIcon(icon: unknown): icon is string {
  if (typeof icon !== 'string') return false;
  const trimmed = icon.trim();
  if (trimmed.length === 0) return false;
  if (ASCII_TEXT.test(trimmed)) return false;
  if (CONTROL_CHAR.test(trimmed)) return false;
  if (countEmojiUnits(trimmed) !== MAX_ICON_UNITS) return false;

  // Every code point sits above the Latin and punctuation ranges, which is
  // where emoji, dingbats and pictographs live.
  return Array.from(trimmed).every((point) => (point.codePointAt(0) ?? 0) >= 0x2000);
}

/* ----------------------------------------------------------- field schemas */

/** A tidied string of a bounded length. Whitespace is normalised first. */
function text(min: number, max: number, what: string) {
  return z
    .string()
    .transform(cleanText)
    .refine((value) => value.length >= min && value.length <= max, {
      message: `${what} must be ${min}-${max} characters once tidied`,
    });
}

const iconSchema = z
  .string()
  .transform((value) => value.trim())
  .refine(isEmojiIcon, { message: 'icon must be exactly one emoji' });

const labelSchema = text(1, MAX_LABEL_LENGTH, 'label').refine((value) => HAS_LETTER.test(value), {
  message: 'label must contain a letter',
});

const promptSchema = text(MIN_PROMPT_LENGTH, MAX_PROMPT_LENGTH, 'voice_prompt');
const storyPromptSchema = text(MIN_PROMPT_LENGTH, MAX_STORY_PROMPT_LENGTH, 'voice_prompt');

/** One emoji and the word it stands for: the app's entire art direction. */
export const NodeItemSchema = z.object({
  label: labelSchema,
  icon: iconSchema,
});

/**
 * The right answer. `success_voice` is the line spoken when the child gets it -
 * the moment the app gets to explain *why* coal makes a train move.
 */
export const AnswerSchema = NodeItemSchema.extend({
  success_voice: text(MIN_PROMPT_LENGTH, MAX_SUCCESS_VOICE_LENGTH, 'success_voice').optional(),
});

/** Exactly two wrong tiles. Not "at most two" - exactly, so layout is fixed. */
const distractorsSchema = z.array(NodeItemSchema).length(REQUIRED_DISTRACTORS);

/**
 * The comprehension check at the end of a fable. The PRD's own example offers a
 * single distractor here (bend vs. break), so this one place takes one or two.
 */
const comprehensionDistractorsSchema = z.array(NodeItemSchema).min(1).max(REQUIRED_DISTRACTORS);

/**
 * A short, optional slug that is never worth failing a node over: it is
 * metadata for grouping and reporting, not something a child ever sees.
 */
function optionalSlug(max: number) {
  return z
    .unknown()
    .transform((value) => {
      const cleaned = cleanText(value).slice(0, max);
      return cleaned.length > 0 ? cleaned : undefined;
    })
    .optional();
}

/* ------------------------------------------------------------ node schemas */

/**
 * What the node is *about* - "trains", "ancient-china", "sharing". The engine
 * uses topics to keep consecutive days from covering the same ground, and the
 * Content Engine uses them to know what has already been taught.
 */
const topicField = { topic: optionalSlug(MAX_TOPIC_LENGTH) };

const answerableFields = {
  voice_prompt: promptSchema,
  correct_answer: AnswerSchema,
  distractors: distractorsSchema,
};

/** "Which of these is a dump truck?" - general knowledge and observation. */
export const IdentifyObjectNodeSchema = z.object({
  type: z.literal('identify_object'),
  ...topicField,
  ...answerableFields,
});

/** A repeating pattern, with the tiles that might continue it. */
export const SequenceLogicNodeSchema = z.object({
  type: z.literal('sequence_logic'),
  ...topicField,
  sequence: z.array(NodeItemSchema).min(MIN_SEQUENCE_LENGTH).max(MAX_SEQUENCE_LENGTH),
  ...answerableFields,
});

/** How a machine works: feed the steam engine, and hear why coal moves it. */
export const MachineLabNodeSchema = z.object({
  type: z.literal('machine_lab'),
  ...topicField,
  concept: optionalSlug(MAX_CONCEPT_LENGTH),
  target: NodeItemSchema,
  ...answerableFields,
});

/** A fable, told in one page: tap to act it out, then answer for the moral. */
export const StoryPageNodeSchema = z.object({
  type: z.literal('story_page'),
  ...topicField,
  story_title: text(1, MAX_TITLE_LENGTH, 'story_title'),
  voice_prompt: storyPromptSchema,
  interaction_target: NodeItemSchema.extend({
    action: z.literal('tap').default('tap'),
  }),
  comprehension_question: z.object({
    voice_prompt: promptSchema,
    correct_answer: AnswerSchema,
    distractors: comprehensionDistractorsSchema,
  }),
});

/** A feelings scenario: someone is sad, and kindness is one of the tiles. */
export const SocialEqNodeSchema = z.object({
  type: z.literal('social_eq'),
  ...topicField,
  scenario_icon: iconSchema,
  ...answerableFields,
});

const NodeUnionSchema = z.discriminatedUnion('type', [
  IdentifyObjectNodeSchema,
  SequenceLogicNodeSchema,
  MachineLabNodeSchema,
  StoryPageNodeSchema,
  SocialEqNodeSchema,
]);

/**
 * A node is only playable if its wrong tiles are genuinely wrong. Two tiles
 * sharing a word or an emoji means two right answers, which is worse than a
 * missing node.
 */
export const NodeSchema = NodeUnionSchema.superRefine((node, ctx) => {
  const question = node.type === 'story_page' ? node.comprehension_question : node;
  const answer = question.correct_answer;

  const labels = new Set<string>([labelKey(answer.label)]);
  const icons = new Set<string>([answer.icon]);

  for (const distractor of question.distractors) {
    const key = labelKey(distractor.label);
    if (key.length === 0 || labels.has(key)) {
      ctx.addIssue({ code: 'custom', message: `"${distractor.label}" repeats the answer` });
      return;
    }
    if (icons.has(distractor.icon)) {
      ctx.addIssue({ code: 'custom', message: `"${distractor.icon}" repeats the answer's emoji` });
      return;
    }
    labels.add(key);
    icons.add(distractor.icon);
  }
});

export const TrajectorySchema = z.object({
  trajectory_name: text(1, MAX_TITLE_LENGTH, 'trajectory_name'),
  nodes: z.array(NodeSchema).min(1),
});

/* -------------------------------------------------------------------- types */

export type NodeItem = z.infer<typeof NodeItemSchema>;
export type Answer = z.infer<typeof AnswerSchema>;
export type IdentifyObjectNode = z.infer<typeof IdentifyObjectNodeSchema>;
export type SequenceLogicNode = z.infer<typeof SequenceLogicNodeSchema>;
export type MachineLabNode = z.infer<typeof MachineLabNodeSchema>;
export type StoryPageNode = z.infer<typeof StoryPageNodeSchema>;
export type SocialEqNode = z.infer<typeof SocialEqNodeSchema>;
export type TrajectoryNode = z.infer<typeof NodeSchema>;
export type NodeType = TrajectoryNode['type'];
export type Trajectory = z.infer<typeof TrajectorySchema>;

export const NODE_TYPES: readonly NodeType[] = [
  'identify_object',
  'sequence_logic',
  'machine_lab',
  'story_page',
  'social_eq',
];

export type TrajectoryParseSuccess = {
  ok: true;
  trajectory: Trajectory;
  /** How many nodes were thrown away for failing validation. */
  dropped: number;
  warnings: string[];
};

export type TrajectoryParseFailure = {
  ok: false;
  reason: string;
};

export type TrajectoryParseResult = TrajectoryParseSuccess | TrajectoryParseFailure;

/* ----------------------------------------------------------------- parsing */

function issueSummary(error: z.ZodError): string {
  const first = error.issues[0];
  if (!first) return 'failed validation';
  const path = first.path.join('.');
  return path ? `${path}: ${first.message}` : first.message;
}

/** Validates one node. Returns null rather than throwing. */
export function parseNode(raw: unknown): TrajectoryNode | null {
  return NodeSchema.safeParse(raw).data ?? null;
}

/** The question a node asks - for a fable, that is its comprehension check. */
export function nodeQuestion(node: TrajectoryNode): {
  voice_prompt: string;
  correct_answer: Answer;
  distractors: NodeItem[];
} {
  return node.type === 'story_page' ? node.comprehension_question : node;
}

/** The node's topic, or a fallback derived from its type. */
export function nodeTopic(node: TrajectoryNode): string {
  return node.topic ?? node.type;
}

/**
 * A stable identity for a node, used to spot repeats across sessions and to
 * merge a downloaded library with the bundled one.
 */
export function nodeKey(node: TrajectoryNode): string {
  const question = nodeQuestion(node);
  return `${node.type}:${labelKey(question.voice_prompt)}:${labelKey(question.correct_answer.label)}`;
}

/** Every tile a node puts on screen, answer first. */
export function nodeOptions(node: TrajectoryNode): NodeItem[] {
  const question = nodeQuestion(node);
  return [question.correct_answer, ...question.distractors];
}

/**
 * Validates a whole map, node by node, so one bad node costs one node rather
 * than the whole day. Succeeds while at least one node survives; the caller
 * decides how to top the map back up to `NODES_PER_MAP`.
 */
export function parseTrajectory(raw: unknown): TrajectoryParseResult {
  if (typeof raw === 'string') {
    let decoded: unknown;
    try {
      decoded = JSON.parse(raw);
    } catch {
      return { ok: false, reason: 'payload was not valid JSON' };
    }
    return parseTrajectory(decoded);
  }

  const shell = z
    .object({ trajectory_name: z.unknown().optional(), nodes: z.array(z.unknown()) })
    .safeParse(raw);

  if (!shell.success) {
    return {
      ok: false,
      reason:
        raw === null || typeof raw !== 'object'
          ? 'payload was not a JSON object'
          : 'payload had no "nodes" array',
    };
  }

  const warnings: string[] = [];
  const nodes: TrajectoryNode[] = [];
  let dropped = 0;

  shell.data.nodes.forEach((entry, index) => {
    const result = NodeSchema.safeParse(entry);
    if (result.success) {
      nodes.push(result.data);
    } else {
      dropped += 1;
      warnings.push(`node ${index} dropped - ${issueSummary(result.error)}`);
    }
  });

  if (nodes.length === 0) {
    return { ok: false, reason: 'no node in the payload was usable' };
  }

  const name = text(1, MAX_TITLE_LENGTH, 'trajectory_name').safeParse(shell.data.trajectory_name);
  if (!name.success) {
    warnings.push('payload had no usable trajectory name; used the default');
  }

  return {
    ok: true,
    trajectory: { trajectory_name: name.data ?? DEFAULT_TRAJECTORY_NAME, nodes },
    dropped,
    warnings,
  };
}
