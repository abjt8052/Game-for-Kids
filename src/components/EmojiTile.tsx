import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { countEmojiUnits, type PuzzleItem } from '../content/schema.ts';
import {
  colors,
  durations,
  emojiSize,
  fontFamily,
  fontSize,
  radius,
  shadow,
  spacing,
  springs,
  touchTarget,
} from '../theme/tokens.ts';
import { BouncyPressable } from './BouncyPressable.tsx';

export type TileState = 'idle' | 'wrong' | 'correct';

type EmojiTileProps = {
  item: PuzzleItem;
  onPress: () => void;
  state: TileState;
  /** Edge length of the card, worked out from the screen width by the caller. */
  size: number;
  disabled?: boolean;
  /**
   * Changes every time this tile is tapped and found wrong. Watching a counter
   * rather than the state itself lets the shake replay on a second wrong tap.
   */
  shakeToken?: number;
};

/**
 * How big the emoji can be inside a tile of a given size. Counting icons hold
 * several emoji side by side, so they shrink as they get longer.
 *
 * The PRD asks for roughly 120px artwork; on a typical phone a two-column grid
 * gives a ~170px tile, which lands right about there. Deriving the size from
 * the tile rather than hard-coding it is what stops a narrow screen from
 * pushing the tiles off the edge.
 */
function iconFontSize(icon: string, size: number): number {
  const units = countEmojiUnits(icon);
  const base = Math.min(size * 0.55, emojiSize.tile);
  if (units <= 1) return base;
  if (units === 2) return base * 0.62;
  return base * 0.44;
}

/**
 * One answer tile: a big emoji on a card. This is the app's main interactive
 * element, so it is deliberately huge - far past the 80x80 floor in the PRD.
 */
export function EmojiTile({
  item,
  onPress,
  state,
  size,
  disabled = false,
  shakeToken = 0,
}: EmojiTileProps) {
  const shakeX = useSharedValue(0);
  const pop = useSharedValue(1);

  useEffect(() => {
    if (state !== 'wrong' || shakeToken === 0) return;
    // A short horizontal wobble: "not that one", said kindly.
    shakeX.value = withSequence(
      withTiming(-12, { duration: durations.shake }),
      withTiming(12, { duration: durations.shake }),
      withTiming(-7, { duration: durations.shake }),
      withTiming(0, { duration: durations.shake }),
    );
  }, [shakeToken, state, shakeX]);

  useEffect(() => {
    if (state !== 'correct') return;
    pop.value = withSequence(withSpring(1.12, springs.press), withSpring(1, springs.release));
  }, [state, pop]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.value }, { scale: pop.value }],
  }));

  const ruledOut = state === 'wrong';
  const iconSize = iconFontSize(item.icon, size);

  return (
    <Animated.View style={animatedStyle}>
      <BouncyPressable
        onPress={onPress}
        disabled={disabled || ruledOut}
        accessibilityLabel={item.label}
        style={[
          styles.tile,
          { width: size, minHeight: size },
          state === 'correct' && styles.tileCorrect,
          ruledOut && styles.tileRuledOut,
        ]}
      >
        <Text
          style={[styles.icon, { fontSize: iconSize, lineHeight: iconSize * 1.2 }]}
          // Emoji can render tall; give the glyph room rather than clipping it.
          allowFontScaling={false}
        >
          {item.icon}
        </Text>
        <View style={styles.labelRow}>
          <Text style={styles.label} numberOfLines={1}>
            {item.label}
          </Text>
        </View>
      </BouncyPressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  tile: {
    minWidth: touchTarget.min,
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 4,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.card,
  },
  tileCorrect: {
    borderColor: colors.success,
    backgroundColor: '#F0FDF4',
  },
  tileRuledOut: {
    opacity: 0.45,
    borderColor: colors.warning,
    backgroundColor: colors.warningSoft,
  },
  icon: {
    textAlign: 'center',
  },
  labelRow: {
    marginTop: spacing.xs,
  },
  label: {
    fontFamily: fontFamily.rounded,
    fontSize: fontSize.tiny,
    fontWeight: '800',
    color: colors.textMuted,
  },
});
