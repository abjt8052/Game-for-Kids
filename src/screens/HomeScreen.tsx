import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { BouncyPressable } from '../components/BouncyPressable.tsx';
import { speak } from '../services/audioController.ts';
import {
  colors,
  emojiSize,
  fontFamily,
  fontSize,
  layout,
  radius,
  shadow,
  spacing,
  touchTarget,
} from '../theme/tokens.ts';
import { countOf } from '../utils/text.ts';
import type { Progress } from '../state/progress.ts';

type HomeScreenProps = {
  childName: string;
  progress: Progress;
  ready: boolean;
  onPlay: () => void;
  onOpenGrownUps: () => void;
};

/**
 * The front door. One enormous button, the child's name, and a quiet corner for
 * grown-ups. Nothing else: every extra control here is something a
 * five-year-old can get lost in.
 */
export function HomeScreen({
  childName,
  progress,
  ready,
  onPlay,
  onOpenGrownUps,
}: HomeScreenProps) {
  useEffect(() => {
    if (!ready) return;
    speak(`Hi ${childName}! Ready to play?`);
  }, [ready, childName]);

  return (
    <View style={styles.container}>
      <View style={styles.topBar}>
        <BouncyPressable
          onPress={onOpenGrownUps}
          accessibilityLabel="For grown-ups"
          accessibilityHint="Settings for a parent or carer"
          style={styles.grownUpsButton}
        >
          <Text style={styles.grownUpsIcon} allowFontScaling={false}>
            ⚙️
          </Text>
        </BouncyPressable>
      </View>

      <View style={styles.hero}>
        <Text style={styles.wave} allowFontScaling={false}>
          👋
        </Text>
        <Text style={styles.greeting} numberOfLines={2}>
          Hi {childName}!
        </Text>
        <Text style={styles.subtitle}>Today&apos;s map is ready.</Text>
      </View>

      <BouncyPressable
        onPress={onPlay}
        disabled={!ready}
        accessibilityLabel="Play"
        style={[styles.playButton, !ready && styles.playButtonWaiting]}
      >
        <Text style={styles.playIcon} allowFontScaling={false}>
          ▶️
        </Text>
        <Text style={styles.playLabel}>PLAY</Text>
      </BouncyPressable>

      <StreakBadge progress={progress} />
    </View>
  );
}

function StreakBadge({ progress }: { progress: Progress }) {
  if (progress.sessionsCompleted === 0) {
    return <Text style={styles.footnote}>Your first adventure starts here.</Text>;
  }

  return (
    <View style={styles.streak}>
      <Text style={styles.streakLine}>⭐ {countOf(progress.totalStars, 'star')}</Text>
      <Text style={styles.streakLine}>
        🔥 {countOf(progress.streak, 'day')} in a row
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
  },
  topBar: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  grownUpsButton: {
    width: touchTarget.min,
    height: touchTarget.min,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grownUpsIcon: {
    fontSize: 30,
  },
  hero: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  wave: {
    fontSize: emojiSize.accent,
    lineHeight: emojiSize.accent * 1.2,
  },
  greeting: {
    fontFamily: fontFamily.rounded,
    fontSize: fontSize.hero,
    fontWeight: '900',
    color: colors.text,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: fontFamily.rounded,
    fontSize: fontSize.small,
    fontWeight: '800',
    color: colors.textMuted,
    textAlign: 'center',
  },
  playButton: {
    minWidth: 240,
    minHeight: 140,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    ...shadow.card,
  },
  playButtonWaiting: {
    backgroundColor: colors.textMuted,
  },
  playIcon: {
    fontSize: 52,
    lineHeight: 60,
  },
  playLabel: {
    fontFamily: fontFamily.rounded,
    fontSize: fontSize.title,
    fontWeight: '900',
    color: colors.surface,
    letterSpacing: 2,
  },
  streak: {
    alignItems: 'center',
    gap: spacing.xs,
  },
  streakLine: {
    fontFamily: fontFamily.rounded,
    fontSize: fontSize.small,
    fontWeight: '800',
    color: colors.text,
  },
  footnote: {
    fontFamily: fontFamily.rounded,
    fontSize: fontSize.small,
    fontWeight: '800',
    color: colors.textMuted,
    textAlign: 'center',
  },
});
