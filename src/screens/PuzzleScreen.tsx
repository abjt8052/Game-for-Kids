import { ActivityIndicator, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { BouncyPressable } from '../components/BouncyPressable.tsx';
import { Confetti } from '../components/Confetti.tsx';
import { EmojiTile, type TileState } from '../components/EmojiTile.tsx';
import { ProgressDots } from '../components/ProgressDots.tsx';
import { SequenceStrip } from '../components/SequenceStrip.tsx';
import { speak } from '../services/speech.ts';
import { currentView, type GameState } from '../state/gameReducer.ts';
import {
  colors,
  fontFamily,
  fontSize,
  layout,
  radius,
  shadow,
  spacing,
  touchTarget,
} from '../theme/tokens.ts';

type PuzzleScreenProps = {
  game: GameState;
  onAnswer: (key: string) => void;
  onQuit: () => void;
};

/**
 * The puzzle itself: a spoken question, an optional pattern strip, and two to
 * four enormous emoji tiles. The prompt is read aloud automatically; the
 * speaker button is there for "say it again", which is the request a
 * five-year-old makes most.
 */
/** Answer tiles always sit two to a row: four is the most a puzzle ever has. */
const TILE_COLUMNS = 2;
const MAX_TILE_SIZE = layout.maxTile;
const MIN_TILE_SIZE = touchTarget.min;
const MAX_SEQUENCE_CARD = 84;

/** Rough vertical budget for everything that is not an answer tile. */
const HEADER_HEIGHT = touchTarget.min + spacing.md;
const PROMPT_HEIGHT = 140;

export function PuzzleScreen({ game, onAnswer, onQuit }: PuzzleScreenProps) {
  const { width, height } = useWindowDimensions();
  const view = currentView(game);


  if (game.status === 'loading' || !view) {
    return (
      <View style={styles.loading}>
        <Text style={styles.loadingEmoji} allowFontScaling={false}>
          🔍
        </Text>
        <Text style={styles.loadingText}>Finding today&apos;s puzzles…</Text>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const { puzzle, options } = view;
  const celebrating = game.status === 'celebrating';

  // Everything on this screen is sized from the real window, so a two-by-two
  // grid and the whole pattern strip stay visible on a small phone instead of
  // sliding off the bottom or the side.
  // On a tablet the play area is a centred column rather than the whole screen.
  const contentWidth = Math.min(width, layout.maxContentWidth);
  const sequenceCards = puzzle.type === 'sequence_logic' ? puzzle.sequence.length + 1 : 0;
  const cardSize =
    sequenceCards > 0
      ? Math.floor(
          Math.min(
            MAX_SEQUENCE_CARD,
            (contentWidth - spacing.md * 2 - spacing.sm * (sequenceCards - 1)) / sequenceCards,
          ),
        )
      : 0;

  const rows = Math.ceil(options.length / TILE_COLUMNS);
  const widthBudget =
    (contentWidth - spacing.md * 2 - spacing.md * (TILE_COLUMNS - 1)) / TILE_COLUMNS;
  const reserved =
    HEADER_HEIGHT + PROMPT_HEIGHT + (cardSize > 0 ? cardSize + spacing.lg : 0) + spacing.xl;
  const heightBudget = (height - reserved - spacing.md * (rows - 1)) / rows;
  const tileSize = Math.max(
    MIN_TILE_SIZE,
    Math.floor(Math.min(MAX_TILE_SIZE, widthBudget, heightBudget)),
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <BouncyPressable
          onPress={onQuit}
          accessibilityLabel="Back home"
          style={styles.headerButton}
        >
          <Text style={styles.headerIcon} allowFontScaling={false}>
            🏠
          </Text>
        </BouncyPressable>

        <ProgressDots
          total={game.views.length}
          completed={game.solved}
          current={game.index}
        />

        <BouncyPressable
          onPress={() => speak(puzzle.voice_prompt)}
          accessibilityLabel="Say the question again"
          style={styles.headerButton}
        >
          <Text style={styles.headerIcon} allowFontScaling={false}>
            🔊
          </Text>
        </BouncyPressable>
      </View>

      <View style={styles.promptCard}>
        <Text style={styles.prompt}>{puzzle.voice_prompt}</Text>
      </View>

      {puzzle.type === 'sequence_logic' ? (
        <SequenceStrip sequence={puzzle.sequence} cardSize={cardSize} />
      ) : null}

      <View style={styles.tiles}>
        {options.map((option) => {
          const state: TileState = game.wrongKeys.includes(option.key)
            ? 'wrong'
            : celebrating && option.isCorrect
              ? 'correct'
              : 'idle';
          // Only the tile that was just tapped shakes; earlier wrong tiles stay
          // put, greyed out.
          const justMissed = game.wrongKeys[game.wrongKeys.length - 1] === option.key;

          return (
            <EmojiTile
              key={option.key}
              item={option.item}
              state={state}
              size={tileSize}
              // Locking the tiles during the celebration stops a delighted
              // double-tap from landing on the next puzzle.
              disabled={celebrating}
              shakeToken={justMissed ? game.eventId : 0}
              onPress={() => onAnswer(option.key)}
            />
          );
        })}
      </View>

      <Confetti visible={celebrating} token={game.eventId} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: spacing.md,
    gap: spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  headerButton: {
    width: touchTarget.min,
    height: touchTarget.min,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.card,
  },
  headerIcon: {
    fontSize: 34,
    lineHeight: 42,
  },
  promptCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
    ...shadow.card,
  },
  prompt: {
    fontFamily: fontFamily.rounded,
    fontSize: fontSize.body,
    fontWeight: '800',
    color: colors.text,
    textAlign: 'center',
  },
  tiles: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    // `alignContent` is what centres the *rows* of a wrapping grid;
    // `justifyContent` alone only centres within a row.
    alignContent: 'center',
    gap: spacing.md,
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  loadingEmoji: {
    fontSize: 72,
    lineHeight: 86,
  },
  loadingText: {
    fontFamily: fontFamily.rounded,
    fontSize: fontSize.body,
    fontWeight: '800',
    color: colors.text,
  },
});
