import {
  nodeQuestion,
  type NodeItem,
  type TrajectoryNode,
} from '../content/schema.ts';
import type { DailyMap, MapSource } from '../content/contentEngine.ts';
import { createRng, hashString, shuffle } from '../utils/random.ts';

/**
 * All of a session's arithmetic - scoring, progress through the map, which
 * tiles are spent, and when a fable turns into its question - lives in this
 * reducer. It is a pure function with no React and no React Native in sight, so
 * every rule can be tested exhaustively.
 */

export type OptionTile = {
  /** Stable identity for React keys and for "this tile was already wrong". */
  key: string;
  item: NodeItem;
  isCorrect: boolean;
};

export type NodeView = {
  node: TrajectoryNode;
  options: OptionTile[];
};

export type GameStatus =
  /** Waiting on the content engine. */
  | 'loading'
  /** A node is on screen and the child can tap. */
  | 'asking'
  /** The right tile was tapped; confetti is playing. */
  | 'celebrating'
  /** Every node in the map is done. */
  | 'finished';

/**
 * A fable is read first and answered second. Every other node type is a
 * question from the moment it appears.
 */
export type NodePhase = 'story' | 'question';

export type GameState = {
  status: GameStatus;
  trajectoryName: string;
  source: MapSource;
  notes: string[];
  views: NodeView[];
  index: number;
  phase: NodePhase;
  /** Nodes answered correctly. */
  solved: number;
  /** Nodes solved without a single wrong tap. */
  perfect: number;
  /** Wrong taps on the node currently on screen. */
  missesThisNode: number;
  totalMisses: number;
  /** Keys of tiles already tapped and found wrong on this node. */
  wrongKeys: string[];
  /** What just happened, so the UI knows which feedback to fire. */
  lastResult: 'correct' | 'wrong' | null;
  /** The explanation to speak on success, when the node carries one. */
  successVoice: string | null;
  /** Bumped on every action so effects re-run even for a repeated result. */
  eventId: number;
};

export type GameAction =
  | { type: 'session_loading' }
  | { type: 'session_ready'; map: DailyMap; seed: number }
  | { type: 'interact' }
  | { type: 'answer'; key: string }
  | { type: 'advance' }
  | { type: 'restart' };

export const initialGameState: GameState = {
  status: 'loading',
  trajectoryName: '',
  source: 'offline',
  notes: [],
  views: [],
  index: 0,
  phase: 'question',
  solved: 0,
  perfect: 0,
  missesThisNode: 0,
  totalMisses: 0,
  wrongKeys: [],
  lastResult: null,
  successVoice: null,
  eventId: 0,
};

/** A fable opens on its story page; everything else opens on its question. */
export function phaseFor(node: TrajectoryNode | undefined): NodePhase {
  return node?.type === 'story_page' ? 'story' : 'question';
}

/**
 * Lays out one node's answer tiles. The order is seeded rather than random so
 * that a re-render never moves a tile out from under a small finger.
 */
export function buildNodeView(node: TrajectoryNode, seed: number): NodeView {
  const question = nodeQuestion(node);
  const tiles: OptionTile[] = [
    { key: 'answer', item: question.correct_answer, isCorrect: true },
    ...question.distractors.map((item, i) => ({
      key: `distractor-${i}`,
      item,
      isCorrect: false,
    })),
  ];
  return { node, options: shuffle(tiles, createRng(seed)) };
}

export function buildNodeViews(map: DailyMap, seed: number): NodeView[] {
  return map.trajectory.nodes.map((node, i) =>
    // Deriving each node's seed from the session seed *and* its content keeps
    // tile order stable per node while still varying between sessions.
    buildNodeView(node, hashString(`${seed}:${i}:${nodeQuestion(node).correct_answer.label}`)),
  );
}

export function gameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case 'session_loading':
      return { ...initialGameState, status: 'loading', eventId: state.eventId + 1 };

    case 'session_ready': {
      const views = buildNodeViews(action.map, action.seed);
      if (views.length === 0) {
        // Should be impossible - the content engine always returns nodes - but
        // a child must never be dropped into an empty screen.
        return { ...initialGameState, status: 'loading', eventId: state.eventId + 1 };
      }
      return {
        ...initialGameState,
        status: 'asking',
        trajectoryName: action.map.trajectory.trajectory_name,
        source: action.map.source,
        notes: action.map.notes,
        views,
        phase: phaseFor(views[0]?.node),
        eventId: state.eventId + 1,
      };
    }

    case 'interact': {
      // The one tap a fable asks for: bend the bamboo, drop the pebble.
      if (state.status !== 'asking' || state.phase !== 'story') return state;
      return { ...state, phase: 'question', eventId: state.eventId + 1 };
    }

    case 'answer': {
      if (state.status !== 'asking' || state.phase !== 'question') return state;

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
          perfect: state.missesThisNode === 0 ? state.perfect + 1 : state.perfect,
          lastResult: 'correct',
          successVoice: nodeQuestion(view.node).correct_answer.success_voice ?? null,
          eventId: state.eventId + 1,
        };
      }

      return {
        ...state,
        missesThisNode: state.missesThisNode + 1,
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
      const index = finished ? state.index : nextIndex;

      return {
        ...state,
        status: finished ? 'finished' : 'asking',
        index,
        phase: finished ? state.phase : phaseFor(state.views[index]?.node),
        missesThisNode: 0,
        wrongKeys: [],
        lastResult: null,
        successVoice: null,
        eventId: state.eventId + 1,
      };
    }

    case 'restart':
      return { ...initialGameState, status: 'loading', eventId: state.eventId + 1 };

    default:
      return state;
  }
}

export function currentView(state: GameState): NodeView | undefined {
  return state.views[state.index];
}

/** The line to read aloud right now: the fable, or the question. */
export function activePrompt(state: GameState): string {
  const view = currentView(state);
  if (!view) return '';
  if (view.node.type === 'story_page' && state.phase === 'story') {
    return view.node.voice_prompt;
  }
  return nodeQuestion(view.node).voice_prompt;
}

/** 1-based position along the map, clamped for safety. */
export function nodeNumber(state: GameState): number {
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
