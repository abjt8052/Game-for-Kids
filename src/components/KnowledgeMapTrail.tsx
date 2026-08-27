import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import type { NodeType } from '../content/schema.ts';
import { colors, radius, spacing, springs } from '../theme/tokens.ts';

/**
 * The Knowledge Map itself, drawn as a trail of stops across the top.
 *
 * Each stop wears the emoji for what kind of thinking it asks for, so a child
 * who cannot read still gets a preview of the day - a machine, a story, a
 * kindness, a puzzle - and can see how far along the path they are.
 */

const TYPE_ICON: Record<NodeType, string> = {
  machine_lab: '🔧',
  story_page: '📖',
  social_eq: '💗',
  identify_object: '🔎',
  sequence_logic: '🔁',
};

const TYPE_NAME: Record<NodeType, string> = {
  machine_lab: 'Machine lab',
  story_page: 'Story',
  social_eq: 'Being kind',
  identify_object: 'Spot it',
  sequence_logic: 'Pattern',
};

type KnowledgeMapTrailProps = {
  types: readonly NodeType[];
  /** How many stops are already solved. */
  completed: number;
  /** Zero-based index of the stop on screen. */
  current: number;
};

export function KnowledgeMapTrail({ types, completed, current }: KnowledgeMapTrailProps) {
  const label = types
    .map((type, index) => `${index + 1}. ${TYPE_NAME[type]}${index < completed ? ', done' : ''}`)
    .join('; ');

  return (
    <View style={styles.row} accessibilityLabel={`Node ${current + 1} of ${types.length}. ${label}`}>
      {types.map((type, index) => (
        <View key={index} style={styles.stopWrapper}>
          {index > 0 ? <View style={[styles.link, index <= completed && styles.linkDone]} /> : null}
          <Stop type={type} done={index < completed} active={index === current} />
        </View>
      ))}
    </View>
  );
}

function Stop({ type, done, active }: { type: NodeType; done: boolean; active: boolean }) {
  const scale = useSharedValue(active ? 1 : 0.82);

  useEffect(() => {
    scale.value = withSpring(active ? 1 : 0.82, springs.release);
  }, [active, scale]);

  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <Animated.View
      style={[styles.stop, done && styles.stopDone, active && styles.stopActive, animatedStyle]}
    >
      <Text style={styles.stopIcon} allowFontScaling={false}>
        {done ? '⭐' : TYPE_ICON[type]}
      </Text>
    </Animated.View>
  );
}

const STOP_SIZE = 44;

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 1,
  },
  stopWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  link: {
    width: spacing.sm,
    height: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.border,
  },
  linkDone: {
    backgroundColor: colors.success,
  },
  stop: {
    width: STOP_SIZE,
    height: STOP_SIZE,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 3,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopDone: {
    backgroundColor: '#F0FDF4',
    borderColor: colors.success,
  },
  stopActive: {
    borderColor: colors.primary,
    borderWidth: 4,
  },
  stopIcon: {
    fontSize: 20,
    lineHeight: 26,
  },
});
