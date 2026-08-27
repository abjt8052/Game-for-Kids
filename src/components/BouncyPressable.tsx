import type { ReactNode } from 'react';
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { springs } from '../theme/tokens.ts';

type BouncyPressableProps = {
  children: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  /** How far down to squash on press. 1 is no movement. */
  pressedScale?: number;
};

/**
 * Every tappable thing in the app. Squashes to 0.95 under a finger and springs
 * back on release, which is what makes a touch target feel like a button to a
 * child who cannot read the label on it.
 */
export function BouncyPressable({
  children,
  onPress,
  disabled = false,
  style,
  accessibilityLabel,
  accessibilityHint,
  pressedScale = 0.95,
}: BouncyPressableProps) {
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Pressable
      onPressIn={() => {
        if (disabled) return;
        scale.value = withSpring(pressedScale, springs.press);
      }}
      onPressOut={() => {
        scale.value = withSpring(1, springs.release);
      }}
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      // Small fingers miss. Give every target a generous margin of error.
      hitSlop={8}
    >
      <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>
    </Pressable>
  );
}
