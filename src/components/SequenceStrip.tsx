import { StyleSheet, Text, View } from 'react-native';

import type { PuzzleItem } from '../content/schema.ts';
import { colors, fontFamily, radius, spacing } from '../theme/tokens.ts';

type SequenceStripProps = {
  sequence: readonly PuzzleItem[];
  /** Edge length of each card, worked out from the screen width by the caller. */
  cardSize: number;
};

/**
 * The pattern so far, ending in a question-mark card.
 *
 * The cards are sized to fit the screen rather than scrolled: the `?` is the
 * whole point of the puzzle, and a five-year-old will not discover it by
 * swiping sideways.
 */
export function SequenceStrip({ sequence, cardSize }: SequenceStripProps) {
  const iconSize = cardSize * 0.58;

  return (
    <View
      style={styles.strip}
      accessibilityLabel={`Pattern: ${sequence.map((item) => item.label).join(', ')}, then what?`}
    >
      {sequence.map((item, index) => (
        <View
          key={`${item.label}-${index}`}
          style={[styles.card, { width: cardSize, height: cardSize }]}
        >
          <Text
            style={[styles.icon, { fontSize: iconSize, lineHeight: iconSize * 1.2 }]}
            allowFontScaling={false}
          >
            {item.icon}
          </Text>
        </View>
      ))}

      <View style={[styles.card, styles.mysteryCard, { width: cardSize, height: cardSize }]}>
        <Text
          style={[styles.mystery, { fontSize: iconSize * 0.8, lineHeight: iconSize }]}
          allowFontScaling={false}
        >
          ?
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  card: {
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 3,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    textAlign: 'center',
  },
  mysteryCard: {
    backgroundColor: '#EFF6FF',
    borderColor: colors.primary,
    borderStyle: 'dashed',
  },
  mystery: {
    fontFamily: fontFamily.rounded,
    fontWeight: '900',
    color: colors.primary,
    textAlign: 'center',
  },
});
