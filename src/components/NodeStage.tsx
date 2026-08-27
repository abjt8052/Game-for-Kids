import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import type { NodeItem } from '../content/schema.ts';
import {
  colors,
  emojiSize,
  fontFamily,
  fontSize,
  radius,
  shadow,
  spacing,
  springs,
} from '../theme/tokens.ts';
import { BouncyPressable } from './BouncyPressable.tsx';

/**
 * The area above the answer tiles: whatever the node is *about*.
 *
 * A machine lab shows the machine waiting for fuel. A social scenario shows the
 * feeling. A fable shows the thing to tap. Each is a single large emoji,
 * because emoji are the app's entire art direction - no images, no network.
 */

/** The machine being worked on, with a caption for the grown-up reading along. */
export function MachineTarget({ target, size }: { target: NodeItem; size: number }) {
  const hum = useSharedValue(0);

  useEffect(() => {
    // A slow rock, as if the machine is idling and waiting to be fed.
    hum.value = withRepeat(withSequence(withTiming(1, { duration: 900 }), withTiming(0, { duration: 900 })), -1, false);
  }, [hum]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${-2 + hum.value * 4}deg` }],
  }));

  return (
    <View style={styles.stage}>
      <Animated.View style={animatedStyle}>
        <Text
          style={[styles.icon, { fontSize: size, lineHeight: size * 1.18 }]}
          allowFontScaling={false}
        >
          {target.icon}
        </Text>
      </Animated.View>
      <Text style={styles.caption}>{target.label}</Text>
    </View>
  );
}

/** The feeling in a social scenario: one big face, and nothing else. */
export function ScenarioIcon({ icon, size }: { icon: string; size: number }) {
  return (
    <View style={styles.stage}>
      <Text
        style={[styles.icon, { fontSize: size, lineHeight: size * 1.18 }]}
        allowFontScaling={false}
      >
        {icon}
      </Text>
    </View>
  );
}

type StoryStageProps = {
  title: string;
  target: NodeItem;
  size: number;
  /** Fired once the child taps the thing the fable asks them to tap. */
  onInteract: () => void;
};

/**
 * A fable, waiting for its one interaction. The child taps the bamboo and it
 * bends; the pebble drops; the mouse nibbles. Nothing else on screen competes
 * with that tap, and the story does not move on until it happens.
 */
export function StoryStage({ title, target, size, onInteract }: StoryStageProps) {
  const tilt = useSharedValue(0);
  const nudge = useSharedValue(0);

  useEffect(() => {
    // A gentle heartbeat on the tappable thing, so it reads as "touch me".
    nudge.value = withRepeat(
      withSequence(withTiming(1, { duration: 700 }), withTiming(0, { duration: 700 })),
      -1,
      false,
    );
  }, [nudge]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { scale: 1 + nudge.value * 0.06 },
      { rotate: `${tilt.value}deg` },
    ],
  }));

  const handlePress = () => {
    tilt.value = withSequence(
      withTiming(-22, { duration: 180 }),
      withSpring(0, springs.release),
    );
    onInteract();
  };

  return (
    <View style={styles.stage}>
      <Text style={styles.storyTitle} numberOfLines={2}>
        {title}
      </Text>
      <BouncyPressable
        onPress={handlePress}
        accessibilityLabel={`Tap the ${target.label}`}
        style={styles.storyTarget}
      >
        <Animated.View style={animatedStyle}>
          <Text
            style={[styles.icon, { fontSize: size, lineHeight: size * 1.18 }]}
            allowFontScaling={false}
          >
            {target.icon}
          </Text>
        </Animated.View>
      </BouncyPressable>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  icon: {
    textAlign: 'center',
  },
  caption: {
    fontFamily: fontFamily.rounded,
    fontSize: fontSize.small,
    fontWeight: '800',
    color: colors.textMuted,
  },
  storyTitle: {
    fontFamily: fontFamily.rounded,
    fontSize: fontSize.small,
    fontWeight: '900',
    color: colors.primaryDark,
    textAlign: 'center',
  },
  storyTarget: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 4,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.card,
  },
});

export const stageEmojiSize = emojiSize.accent;
