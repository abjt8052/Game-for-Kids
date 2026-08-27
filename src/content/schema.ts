/**
 * The puzzle payload contract, plus the validator that everything - bundled
 * offline content and LLM output alike - has to pass before a child sees it.
 *
 * This module is deliberately dependency-free (no React, no React Native, no
 * Node built-ins) so the exact same validation runs inside the app, inside the
 * content server, and inside the unit tests.
 *
 * The guiding rule: never throw, never trust. Anything malformed is dropped and
 * reported, and the caller tops the session back up from offline content.
 */

/** A single emoji plus the word it stands for. Emoji are the app's only art. */
export type PuzzleItem = {
  label: string;
  icon: string;
};

export type PuzzleType = 'identify_object' | 'sequence_logic';

export type IdentifyObjectPuzzle = {
  type: 'identify_object';
  voice_prompt: string;
  correct_answer: PuzzleItem;
  distractors: PuzzleItem[];
};

export type SequenceLogicPuzzle = {
  type: 'sequence_logic';
  voice_prompt: string;
  sequence: PuzzleItem[];
  correct_answer: PuzzleItem;
  distractors: PuzzleItem[];
};

export type Puzzle = IdentifyObjectPuzzle | SequenceLogicPuzzle;

export type PuzzlePack = {
  theme: string;
  puzzles: Puzzle[];
};

export type PackParseSuccess = {
  ok: true;
  pack: PuzzlePack;
  /** How many puzzles were thrown away for being malformed. */
  dropped: number;
  warnings: string[];
};

export type PackParseFailure = {
  ok: false;
  reason: string;
};

export type PackParseResult = PackParseSuccess | PackParseFailure;

/** How many puzzles make up one play session. */
export const PUZZLES_PER_SESSION = 5;

/** One correct answer plus at most three distractors: four tiles, two rows. */
export const MAX_OPTIONS = 4;
export const MAX_DISTRACTORS = MAX_OPTIONS - 1;

export const MIN_SEQUENCE_LENGTH = 2;
export const MAX_SEQUENCE_LENGTH = 5;

/** Emoji-per-icon ceiling. More than one is only for counting puzzles. */
export const MAX_ICON_UNITS = 4;

export const MAX_LABEL_LENGTH = 24;
export const MAX_PROMPT_LENGTH = 160;
export const MIN_PROMPT_LENGTH = 4;
export const MAX_THEME_LENGTH = 40;

export const DEFAULT_THEME = 'Discovery Time';

const PUZZLE_TYPES: readonly PuzzleType[] = ['identify_object', 'sequence_logic'];

const CONTROL_CHAR_GLOBAL = /[\u0000-\u001f\u007f-\u009f]/g;
const CONTROL_CHAR = /[\u0000-\u001f\u007f-\u009f]/;
const WHITESPACE_RUN = /\s+/g;
const HAS_LETTER = /\p{L}/u;
const ASCII_TEXT = /[A-Za-z0-9]/;
const NON_ALPHANUMERIC = /[^\p{L}\p{N}]/gu;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(CONTROL_CHAR_GLOBAL, ' ').replace(WHITESPACE_RUN, ' ').trim();
}

/**
 * Counts how many emoji an icon string holds, treating ZWJ sequences, skin-tone
 * modifiers and variation selectors as part of the emoji they attach to. Used
 * to keep a tile from being handed a whole sentence of emoji.
 */
export function countEmojiUnits(icon: string): number {
  const codePoints = Array.from(icon);
  let units = 0;
  let joinPending = false;

  for (const point of codePoints) {
    const code = point.codePointAt(0) ?? 0;
    const isZeroWidthJoiner = code === 0x200d;
    const isVariationSelector = code === 0xfe0f || code === 0xfe0e;
    const isSkinTone = code >= 0x1f3fb && code <= 0x1f3ff;
    const isKeycap = code === 0x20e3;

    if (isZeroWidthJoiner) {
      joinPending = true;
      continue;
    }
    if (isVariationSelector || isSkinTone || isKeycap) {
      continue;
    }
    if (joinPending) {
      joinPending = false;
      continue;
    }
    units += 1;
  }

  return units;
}

/**
 * True when a string looks like emoji artwork rather than text. We reject ASCII
 * letters and digits outright - a tile showing the word "cat" is useless to a
 * child who cannot read yet.
 */
export function isEmojiIcon(icon: unknown): icon is string {
  if (typeof icon !== 'string') return false;
  const trimmed = icon.trim();
  if (trimmed.length === 0) return false;
  if (ASCII_TEXT.test(trimmed)) return false;
  if (CONTROL_CHAR.test(trimmed)) return false;

  const units = countEmojiUnits(trimmed);
  if (units < 1 || units > MAX_ICON_UNITS) return false;

  // Every code point has to sit above the Latin/punctuation range, which is
  // where emoji, dingbats and pictographs live.
  return Array.from(trimmed).every((point) => (point.codePointAt(0) ?? 0) >= 0x2000);
}

/** Normalises one `{ label, icon }` pair, or returns null if it is unusable. */
export function parseItem(raw: unknown): PuzzleItem | null {
  if (!isRecord(raw)) return null;

  const label = cleanText(raw.label);
  if (label.length === 0 || label.length > MAX_LABEL_LENGTH) return null;
  if (!HAS_LETTER.test(label)) return null;

  const icon = typeof raw.icon === 'string' ? raw.icon.trim() : '';
  if (!isEmojiIcon(icon)) return null;

  return { label, icon };
}

/** Case- and punctuation-insensitive key used to spot duplicate answers. */
export function labelKey(label: string): string {
  return label.trim().toLowerCase().normalize('NFKD').replace(NON_ALPHANUMERIC, '');
}

function parseItemList(raw: unknown, limit: number): PuzzleItem[] {
  if (!Array.isArray(raw)) return [];
  const out: PuzzleItem[] = [];
  for (const entry of raw) {
    if (out.length >= limit) break;
    const item = parseItem(entry);
    if (item) out.push(item);
  }
  return out;
}

/**
 * Validates a single puzzle. Returns null (rather than throwing) for anything
 * that would confuse or stall a child: missing prompts, text icons, an answer
 * that also appears among the distractors, and so on.
 */
export function parsePuzzle(raw: unknown): Puzzle | null {
  if (!isRecord(raw)) return null;

  const type = raw.type;
  if (typeof type !== 'string') return null;
  if (!PUZZLE_TYPES.includes(type as PuzzleType)) return null;

  const voicePrompt = cleanText(raw.voice_prompt);
  if (voicePrompt.length < MIN_PROMPT_LENGTH || voicePrompt.length > MAX_PROMPT_LENGTH) {
    return null;
  }

  const correct = parseItem(raw.correct_answer);
  if (!correct) return null;

  // Distractors must be genuinely different from the answer and from each
  // other - by word and by emoji - or the puzzle has more than one right tile.
  const seenLabels = new Set<string>([labelKey(correct.label)]);
  const seenIcons = new Set<string>([correct.icon]);
  const distractors: PuzzleItem[] = [];

  for (const candidate of parseItemList(raw.distractors, MAX_DISTRACTORS * 3)) {
    if (distractors.length >= MAX_DISTRACTORS) break;
    const key = labelKey(candidate.label);
    if (key.length === 0 || seenLabels.has(key) || seenIcons.has(candidate.icon)) continue;
    seenLabels.add(key);
    seenIcons.add(candidate.icon);
    distractors.push(candidate);
  }

  if (distractors.length === 0) return null;

  if (type === 'identify_object') {
    return {
      type: 'identify_object',
      voice_prompt: voicePrompt,
      correct_answer: correct,
      distractors,
    };
  }

  const sequence = parseItemList(raw.sequence, MAX_SEQUENCE_LENGTH);
  if (sequence.length < MIN_SEQUENCE_LENGTH) return null;

  return {
    type: 'sequence_logic',
    voice_prompt: voicePrompt,
    sequence,
    correct_answer: correct,
    distractors,
  };
}

/**
 * Validates a whole payload. Succeeds as long as at least one puzzle survives;
 * the caller decides how to top the session back up to `PUZZLES_PER_SESSION`.
 */
export function parsePack(raw: unknown): PackParseResult {
  if (typeof raw === 'string') {
    let decoded: unknown;
    try {
      decoded = JSON.parse(raw);
    } catch {
      return { ok: false, reason: 'payload was not valid JSON' };
    }
    return parsePack(decoded);
  }

  if (!isRecord(raw)) {
    return { ok: false, reason: 'payload was not a JSON object' };
  }
  if (!Array.isArray(raw.puzzles)) {
    return { ok: false, reason: 'payload had no "puzzles" array' };
  }

  const warnings: string[] = [];
  const puzzles: Puzzle[] = [];
  let dropped = 0;

  raw.puzzles.forEach((entry, index) => {
    const puzzle = parsePuzzle(entry);
    if (puzzle) {
      puzzles.push(puzzle);
    } else {
      dropped += 1;
      warnings.push(`puzzle ${index} was dropped as malformed`);
    }
  });

  if (puzzles.length === 0) {
    return { ok: false, reason: 'no puzzle in the payload was usable' };
  }

  const cleanedTheme = cleanText(raw.theme).slice(0, MAX_THEME_LENGTH);
  if (cleanedTheme.length === 0) {
    warnings.push('payload had no theme; used the default');
  }

  return {
    ok: true,
    pack: { theme: cleanedTheme || DEFAULT_THEME, puzzles },
    dropped,
    warnings,
  };
}

/** Every item a puzzle puts on screen, answer first. Handy for tests and TTS. */
export function puzzleOptions(puzzle: Puzzle): PuzzleItem[] {
  return [puzzle.correct_answer, ...puzzle.distractors];
}
