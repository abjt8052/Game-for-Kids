import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
} from 'react-native-reanimated';

import { BouncyPressable } from '../components/BouncyPressable.tsx';
import {
  colors,
  emojiSize,
  fontFamily,
  fontSize,
  layout,
  radius,
  shadow,
  spacing,
  springs,
} from '../theme/tokens.ts';
import { countOf } from '../utils/text.ts';
import type { GameState } from '../state/gameReducer.ts';
import type { Progress } from '../state/progress.ts';

type RewardScreenProps = {
  game: GameState;
  stars: 1 | 2 | 3;
  progress: Progress;
  childName: string;
  onPlayAgain: () => void;
  onHome: () => void;
};

/**
 * The pay-off. Stars pop in one at a time, the theme is named, and the two
 * things a child might want next are the only two buttons on screen.
 */
export function RewardScreen({
  game,
  stars,
  progress,
  childName,
  onPlayAgain,
  onHome,
}: RewardScreenProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.title} numberOfLines={2}>
        You did it, {childName}!
      </Text>

      <View style={styles.stars}>
        {[0, 1, 2].map((index) => (
          <Star key={index} index={index} earned={index < stars} />
        ))}
      </View>

      <View style={styles.scoreCard}>
        <Text style={styles.scoreLine}>
          {game.solved} of {game.views.length} puzzles solved
        </Text>
        <Text style={styles.scoreTheme}>Today&apos;s theme: {game.theme}</Text>
        <Text style={styles.scoreFootnote}>
          ⭐ {countOf(progress.totalStars, 'star')} all together
        </Text>
      </View>

      <View style={styles.actions}>
        <BouncyPressable
          onPress={onPlayAgain}
          accessibilityLabel="Play again"
          style={[styles.button, styles.primaryButton]}
        >
          <Text style={styles.buttonIcon} allowFontScaling={false}>
            🔁
          </Text>
          <Text style={styles.primaryLabel}>Play again</Text>
        </BouncyPressable>

        <BouncyPressable
          onPress={onHome}
          accessibilityLabel="All done"
          style={[styles.button, styles.secondaryButton]}
        >
          <Text style={styles.buttonIcon} allowFontScaling={false}>
            🏠
          </Text>
          <Text style={styles.secondaryLabel}>All done</Text>
        </BouncyPressable>
      </View>
    </View>
  );
}

function Star({ index, earned }: { index: number; earned: boolean }) {
  const scale = useSharedValue(0);

  useEffect(() => {
    scale.value = withDelay(index * 220, withSpring(1, springs.release));
  }, [index, scale]);

  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <Animated.View style={animatedStyle}>
      <Text style={[styles.star, !earned && styles.starEmpty]} allowFontScaling={false}>
        {earned ? '⭐' : '☆'}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg,
    paddingHorizontal: spacing.lg,
  },
  title: {
    fontFamily: fontFamily.rounded,
    fontSize: fontSize.title,
    fontWeight: '900',
    color: colors.text,
    textAlign: 'center',
  },
  stars: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  star: {
    fontSize: emojiSize.accent,
    lineHeight: emojiSize.accent * 1.2,
  },
  starEmpty: {
    color: colors.border,
  },
  scoreCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    alignItems: 'center',
    gap: spacing.xs,
    ...shadow.card,
  },
  scoreLine: {
    fontFamily: fontFamily.rounded,
    fontSize: fontSize.body,
    fontWeight: '900',
    color: colors.text,
  },
  scoreTheme: {
    fontFamily: fontFamily.rounded,
    fontSize: fontSize.small,
    fontWeight: '800',
    color: colors.textMuted,
    textAlign: 'center',
  },
  scoreFootnote: {
    fontFamily: fontFamily.rounded,
    fontSize: fontSize.small,
    fontWeight: '800',
    color: colors.text,
  },
  actions: {
    width: '100%',
    gap: spacing.md,
    alignItems: 'stretch',
  },
  button: {
    minHeight: 96,
    borderRadius: radius.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    ...shadow.card,
  },
  primaryButton: {
    backgroundColor: colors.primary,
  },
  secondaryButton: {
    backgroundColor: colors.surface,
    borderWidth: 3,
    borderColor: colors.border,
  },
  buttonIcon: {
    fontSize: 36,
    lineHeight: 44,
  },
  primaryLabel: {
    fontFamily: fontFamily.rounded,
    fontSize: fontSize.body,
    fontWeight: '900',
    color: colors.surface,
  },
  secondaryLabel: {
    fontFamily: fontFamily.rounded,
    fontSize: fontSize.body,
    fontWeight: '900',
    color: colors.text,
  },
});
