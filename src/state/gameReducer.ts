import type { Puzzle, PuzzleItem } from '../content/schema.ts';
import type { PlaySession, SessionSource } from '../content/contentEngine.ts';
import { createRng, hashString, shuffle } from '../utils/random.ts';

/**
 * All of the session's arithmetic - scoring, progress, which tiles are spent -
 * lives in this reducer. It is a pure function with no React and no React
 * Native in sight, so the rules can be tested exhaustively.
 */

export type OptionTile = {
  /** Stable identity for React keys and for "this tile was already wrong". */
  key: string;
  item: PuzzleItem;
  isCorrect: boolean;
};

export type PuzzleView = {
  puzzle: Puzzle;
  options: OptionTile[];
};

export type GameStatus =
  /** Waiting on the content engine. */
  | 'loading'
  /** A puzzle is on screen and the child can tap. */
  | 'asking'
  /** The right tile was tapped; confetti is playing. */
  | 'celebrating'
  /** All five puzzles are done. */
  | 'finished';

export type GameState = {
  status: GameStatus;
  theme: string;
  source: SessionSource;
  notes: string[];
  views: PuzzleView[];
  index: number;
  /** Puzzles answered correctly. */
  solved: number;
  /** Puzzles solved without a single wrong tap. */
  perfect: number;
  /** Wrong taps on the puzzle currently on screen. */
  missesThisPuzzle: number;
  totalMisses: number;
  /** Keys of tiles already tapped and found wrong on this puzzle. */
  wrongKeys: string[];
  /** What just happened, so the UI knows which feedback to fire. Cleared on advance. */
  lastResult: 'correct' | 'wrong' | null;
  /** Bumped on every answer so effects re-run even for a repeated result. */
  eventId: number;
};

export type GameAction =
  | { type: 'session_loading' }
  | { type: 'session_ready'; session: PlaySession; seed: number }
  | { type: 'answer'; key: string }
  | { type: 'advance' }
  | { type: 'restart' };

export const initialGameState: GameState = {
  status: 'loading',
  theme: '',
  source: 'offline',
  notes: [],
  views: [],
  index: 0,
  solved: 0,
  perfect: 0,
  missesThisPuzzle: 0,
  totalMisses: 0,
  wrongKeys: [],
  lastResult: null,
  eventId: 0,
};

/**
 * Lays out one puzzle's answer tiles. The order is seeded rather than random so
 * that a re-render never moves a tile out from under a small finger.
 */
export function buildPuzzleView(puzzle: Puzzle, seed: number): PuzzleView {
  const tiles: OptionTile[] = [
    { key: 'answer', item: puzzle.correct_answer, isCorrect: true },
    ...puzzle.distractors.map((item, i) => ({
      key: `distractor-${i}`,
      item,
      isCorrect: false,
    })),
  ];
  return { puzzle, options: shuffle(tiles, createRng(seed)) };
}

export function buildPuzzleViews(session: PlaySession, seed: number): PuzzleView[] {
  return session.puzzles.map((puzzle, i) =>
    // Deriving each puzzle's seed from the session seed *and* its content keeps
    // tile order stable per puzzle while still varying between sessions.
    buildPuzzleView(puzzle, hashString(`${seed}:${i}:${puzzle.correct_answer.label}`)),
  );
}

export function gameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case 'session_loading':
      return { ...initialGameState, status: 'loading', eventId: state.eventId + 1 };

    case 'session_ready': {
      const views = buildPuzzleViews(action.session, action.seed);
      if (views.length === 0) {
        // Should be impossible - the content engine always returns puzzles -
        // but a child must never be dropped into an empty screen.
        return { ...initialGameState, status: 'loading', eventId: state.eventId + 1 };
      }
      return {
        ...initialGameState,
        status: 'asking',
        theme: action.session.theme,
        source: action.session.source,
        notes: action.session.notes,
        views,
        eventId: state.eventId + 1,
      };
    }

    case 'answer': {
      if (state.status !== 'asking') return state;

      const view = state.views[state.index];
      if (!view) return state;

      const option = view.options.find((candidate) => candidate.key === action.key);
      // An unknown tile, or one already ruled out, changes nothing at all.
      if (!option || state.wrongKeys.includes(option.key)) return state;

      if (option.isCorrect) {
        return {
          ...state,
          status: 'celebrating',
          solved: state.solved + 1,
          perfect: state.missesThisPuzzle === 0 ? state.perfect + 1 : state.perfect,
          lastResult: 'correct',
          eventId: state.eventId + 1,
        };
      }

      return {
        ...state,
        missesThisPuzzle: state.missesThisPuzzle + 1,
        totalMisses: state.totalMisses + 1,
        wrongKeys: [...state.wrongKeys, option.key],
        lastResult: 'wrong',
        eventId: state.eventId + 1,
      };
    }

    case 'advance': {
      if (state.status !== 'celebrating') return state;

      const nextIndex = state.index + 1;
      const finished = nextIndex >= state.views.length;

      return {
        ...state,
        status: finished ? 'finished' : 'asking',
        index: finished ? state.index : nextIndex,
        missesThisPuzzle: 0,
        wrongKeys: [],
        lastResult: null,
        eventId: state.eventId + 1,
      };
    }

    case 'restart':
      return { ...initialGameState, status: 'loading', eventId: state.eventId + 1 };

    default:
      return state;
  }
}

export function currentView(state: GameState): PuzzleView | undefined {
  return state.views[state.index];
}

/** 1-based position for the progress dots, clamped for safety. */
export function puzzleNumber(state: GameState): number {
  if (state.views.length === 0) return 0;
  return Math.min(state.index + 1, state.views.length);
}

/**
 * Reward stars. Finishing always earns at least one - the point is to come
 * back tomorrow, not to be graded.
 */
export function earnedStars(state: GameState): 1 | 2 | 3 {
  const total = state.views.length;
  if (total === 0) return 1;
  if (state.perfect >= total) return 3;
  if (state.perfect * 2 >= total) return 2;
  return 1;
}
