import { ActivityIndicator, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { BouncyPressable } from '../components/BouncyPressable.tsx';
import { Confetti } from '../components/Confetti.tsx';
import { EmojiTile, type TileState } from '../components/EmojiTile.tsx';
import { KnowledgeMapTrail } from '../components/KnowledgeMapTrail.tsx';
import { MachineTarget, ScenarioIcon, StoryStage } from '../components/NodeStage.tsx';
import { SequenceStrip } from '../components/SequenceStrip.tsx';
import { speak } from '../services/audioController.ts';
import { activePrompt, currentView, type GameState } from '../state/gameReducer.ts';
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

type MapScreenProps = {
  game: GameState;
  onAnswer: (key: string) => void;
  onInteract: () => void;
  onQuit: () => void;
};

/** Answer tiles sit two to a row: with exactly two distractors, that is 2 + 1. */
const TILE_COLUMNS = 2;
const MAX_TILE_SIZE = layout.maxTile;
const MIN_TILE_SIZE = touchTarget.min;
const MAX_SEQUENCE_CARD = 84;
const MAX_STAGE_ICON = 120;

/** Rough vertical budget for everything that is not an answer tile. */
const HEADER_HEIGHT = touchTarget.min + spacing.md;
const TRAIL_HEIGHT = 44 + spacing.md;
const PROMPT_HEIGHT = 150;

/**
 * One stop on the Knowledge Map.
 *
 * Every node type shares the same frame - trail, spoken prompt, tiles - and
 * differs only in what sits between the prompt and the tiles: a machine waiting
 * for fuel, a feeling, a pattern, or a fable to act out.
 */
export function MapScreen({ game, onAnswer, onInteract, onQuit }: MapScreenProps) {
  const { width, height } = useWindowDimensions();
  const view = currentView(game);

  if (game.status === 'loading' || !view) {
    return (
      <View style={styles.loading}>
        <Text style={styles.loadingEmoji} allowFontScaling={false}>
          🔍
        </Text>
        <Text style={styles.loadingText}>Opening today&apos;s map…</Text>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const { node, options } = view;
  const celebrating = game.status === 'celebrating';
  // A fable is read and acted out before its question appears, so the tiles
  // stay away until the child has taken part.
  const tellingStory = node.type === 'story_page' && game.phase === 'story';

  // On a tablet the play area is a centred column rather than the whole screen.
  const contentWidth = Math.min(width, layout.maxContentWidth);
  const sequenceCards = node.type === 'sequence_logic' ? node.sequence.length + 1 : 0;
  const cardSize =
    sequenceCards > 0
      ? Math.floor(
          Math.min(
            MAX_SEQUENCE_CARD,
            (contentWidth - spacing.md * 2 - spacing.sm * (sequenceCards - 1)) / sequenceCards,
          ),
        )
      : 0;

  const hasStage = node.type !== 'identify_object';
  const stageIconSize = Math.round(
    Math.min(MAX_STAGE_ICON, contentWidth * (tellingStory ? 0.34 : 0.24)),
  );
  const stageHeight = tellingStory
    ? stageIconSize * 2.1
    : node.type === 'sequence_logic'
      ? cardSize + spacing.lg
      : hasStage
        ? stageIconSize * 1.7
        : 0;

  const rows = Math.ceil(options.length / TILE_COLUMNS);
  const widthBudget =
    (contentWidth - spacing.md * 2 - spacing.md * (TILE_COLUMNS - 1)) / TILE_COLUMNS;
  const reserved = HEADER_HEIGHT + TRAIL_HEIGHT + PROMPT_HEIGHT + stageHeight + spacing.xl;
  const heightBudget = (height - reserved - spacing.md * (rows - 1)) / rows;
  const tileSize = Math.max(
    MIN_TILE_SIZE,
    Math.floor(Math.min(MAX_TILE_SIZE, widthBudget, heightBudget)),
  );

  const prompt = activePrompt(game);

  return (
    <View style={styles.container}>
      {/* The controls and the map get their own rows: five stops plus two
          96px buttons cannot share a line on a phone without colliding. */}
      <View style={styles.header}>
        <BouncyPressable onPress={onQuit} accessibilityLabel="Back home" style={styles.headerButton}>
          <Text style={styles.headerIcon} allowFontScaling={false}>
            🏠
          </Text>
        </BouncyPressable>

        <BouncyPressable
          onPress={() => speak(prompt)}
          accessibilityLabel="Say it again"
          style={styles.headerButton}
        >
          <Text style={styles.headerIcon} allowFontScaling={false}>
            🔊
          </Text>
        </BouncyPressable>
      </View>

      <KnowledgeMapTrail
        types={game.views.map((entry) => entry.node.type)}
        completed={game.solved}
        current={game.index}
      />

      <View style={styles.promptCard}>
        <Text style={styles.prompt}>{prompt}</Text>
      </View>

      {node.type === 'machine_lab' ? (
        <MachineTarget target={node.target} size={stageIconSize} />
      ) : null}

      {node.type === 'social_eq' ? (
        <ScenarioIcon icon={node.scenario_icon} size={stageIconSize} />
      ) : null}

      {node.type === 'sequence_logic' ? (
        <SequenceStrip sequence={node.sequence} cardSize={cardSize} />
      ) : null}

      {node.type === 'story_page' ? (
        tellingStory ? (
          <StoryStage
            title={node.story_title}
            target={node.interaction_target}
            size={stageIconSize}
            onInteract={onInteract}
          />
        ) : (
          <ScenarioIcon icon={node.interaction_target.icon} size={stageIconSize} />
        )
      ) : null}

      {tellingStory ? (
        <View style={styles.tiles} />
      ) : (
        <View style={styles.tiles}>
          {options.map((option) => {
            const state: TileState = game.wrongKeys.includes(option.key)
              ? 'wrong'
              : celebrating && option.isCorrect
                ? 'correct'
                : 'idle';
            // Only the tile that was just tapped shakes; earlier wrong tiles
            // stay put, greyed out.
            const justMissed = game.wrongKeys[game.wrongKeys.length - 1] === option.key;

            return (
              <EmojiTile
                key={option.key}
                item={option.item}
                state={state}
                size={tileSize}
                // Locking the tiles during the celebration stops a delighted
                // double-tap from landing on the next node.
                disabled={celebrating}
                shakeToken={justMissed ? game.eventId : 0}
                onPress={() => onAnswer(option.key)}
              />
            );
          })}
        </View>
      )}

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
    paddingVertical: spacing.md,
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
