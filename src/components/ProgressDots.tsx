import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useEffect } from 'react';

import { colors, radius, spacing, springs } from '../theme/tokens.ts';

type ProgressDotsProps = {
  total: number;
  /** How many puzzles are already solved. */
  completed: number;
  /** Zero-based index of the puzzle on screen. */
  current: number;
};

/**
 * Five dots across the top: solved ones fill in green, the current one is a
 * wide blue pill. No numerals - the audience cannot read them.
 */
export function ProgressDots({ total, completed, current }: ProgressDotsProps) {
  return (
    <View style={styles.row} accessibilityLabel={`Puzzle ${current + 1} of ${total}`}>
      {Array.from({ length: total }, (_, index) => (
        <Dot
          key={index}
          done={index < completed}
          active={index === current}
        />
      ))}
    </View>
  );
}

function Dot({ done, active }: { done: boolean; active: boolean }) {
  const width = useSharedValue(active ? 40 : 16);

  useEffect(() => {
    width.value = withSpring(active ? 40 : 16, springs.release);
  }, [active, width]);

  const animatedStyle = useAnimatedStyle(() => ({ width: width.value }));

  return (
    <Animated.View
      style={[
        styles.dot,
        done && styles.dotDone,
        active && styles.dotActive,
        animatedStyle,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  dot: {
    height: 16,
    borderRadius: radius.pill,
    backgroundColor: colors.border,
  },
  dotDone: {
    backgroundColor: colors.success,
  },
  dotActive: {
    backgroundColor: colors.primary,
  },
});
