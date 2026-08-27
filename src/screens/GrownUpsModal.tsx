import { useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';

import { BouncyPressable } from '../components/BouncyPressable.tsx';
import { CONTENT_API_URL, CONTENT_ENGINE_ENABLED } from '../config.ts';
import { MAX_NAME_LENGTH, type Settings } from '../state/settings.ts';
import type { GameState } from '../state/gameReducer.ts';
import { countOf } from '../utils/text.ts';
import type { Progress } from '../state/progress.ts';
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

type GrownUpsModalProps = {
  visible: boolean;
  onClose: () => void;
  childName: string;
  onNameChange: (name: string) => void;
  settings: Settings;
  onSettingsChange: (settings: Settings) => void;
  game: GameState;
  progress: Progress;
  onResetProgress: () => void;
};

const SOURCE_LABEL: Record<GameState['source'], string> = {
  live: 'Fresh from the Content Engine',
  cache: 'Replayed the last downloaded pack',
  offline: 'Built-in puzzle pack',
};

/**
 * The only screen written for an adult. Everything that would clutter the
 * child's world - the name field, mute switches, and what the Content Engine is
 * actually doing - lives behind the gear icon.
 */
export function GrownUpsModal({
  visible,
  onClose,
  childName,
  onNameChange,
  settings,
  onSettingsChange,
  game,
  progress,
  onResetProgress,
}: GrownUpsModalProps) {
  const [draftName, setDraftName] = useState(childName);

  // Re-sync whenever the sheet opens, so a half-typed name is not carried over.
  useEffect(() => {
    if (visible) setDraftName(childName);
  }, [visible, childName]);

  const commitName = () => {
    if (draftName.trim() !== childName) onNameChange(draftName);
  };

  const confirmReset = () => {
    Alert.alert('Start over?', 'This clears the stars and the daily streak.', [
      { text: 'Keep them', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: onResetProgress },
    ]);
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />

      <View style={styles.sheet}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>For grown-ups</Text>

          <View style={styles.section}>
            <Text style={styles.label}>Child&apos;s name</Text>
            <TextInput
              value={draftName}
              onChangeText={setDraftName}
              onBlur={commitName}
              onSubmitEditing={commitName}
              maxLength={MAX_NAME_LENGTH}
              autoCorrect={false}
              returnKeyType="done"
              style={styles.input}
              placeholder="Ayushman"
              placeholderTextColor={colors.textMuted}
              accessibilityLabel="Child's name"
            />
          </View>

          <ToggleRow
            label="Read questions aloud"
            hint="Every puzzle is spoken when it appears."
            value={settings.voiceEnabled}
            onChange={(voiceEnabled) => onSettingsChange({ ...settings, voiceEnabled })}
          />

          <ToggleRow
            label="Sound effects"
            hint="The chime and the try-again boop."
            value={settings.soundEnabled}
            onChange={(soundEnabled) => onSettingsChange({ ...settings, soundEnabled })}
          />

          <View style={styles.section}>
            <Text style={styles.label}>Content Engine</Text>
            <Text style={styles.body}>
              {CONTENT_ENGINE_ENABLED
                ? `Connected to ${CONTENT_API_URL}`
                : 'Not configured - the app is playing its built-in puzzles.'}
            </Text>
            {game.views.length > 0 ? (
              <Text style={styles.body}>Last session: {SOURCE_LABEL[game.source]}</Text>
            ) : null}
            {game.notes.map((note, index) => (
              <Text key={index} style={styles.note}>
                • {note}
              </Text>
            ))}
          </View>

          <View style={styles.section}>
            <Text style={styles.label}>Progress</Text>
            <Text style={styles.body}>
              {countOf(progress.sessionsCompleted, 'session')} ·{' '}
              {countOf(progress.totalStars, 'star')} · best streak{' '}
              {countOf(progress.bestStreak, 'day')}
            </Text>
            <BouncyPressable
              onPress={confirmReset}
              accessibilityLabel="Clear progress"
              style={styles.resetButton}
            >
              <Text style={styles.resetLabel}>Clear progress</Text>
            </BouncyPressable>
          </View>

          <BouncyPressable onPress={onClose} accessibilityLabel="Done" style={styles.doneButton}>
            <Text style={styles.doneLabel}>Done</Text>
          </BouncyPressable>
        </ScrollView>
      </View>
    </Modal>
  );
}

function ToggleRow({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <View style={styles.toggleRow}>
      <View style={styles.toggleText}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.note}>{hint}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        accessibilityLabel={label}
        trackColor={{ false: colors.border, true: colors.success }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  sheet: {
    marginTop: 'auto',
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
    maxHeight: '88%',
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    ...shadow.card,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
  title: {
    fontFamily: fontFamily.rounded,
    fontSize: fontSize.title,
    fontWeight: '900',
    color: colors.text,
  },
  section: {
    gap: spacing.xs,
  },
  label: {
    fontFamily: fontFamily.rounded,
    fontSize: fontSize.small,
    fontWeight: '800',
    color: colors.text,
  },
  body: {
    fontFamily: fontFamily.rounded,
    fontSize: fontSize.tiny,
    fontWeight: '600',
    color: colors.textMuted,
  },
  note: {
    fontFamily: fontFamily.rounded,
    fontSize: fontSize.tiny,
    fontWeight: '600',
    color: colors.textMuted,
  },
  input: {
    minHeight: touchTarget.min,
    borderRadius: radius.md,
    borderWidth: 3,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    fontFamily: fontFamily.rounded,
    fontSize: fontSize.body,
    fontWeight: '800',
    color: colors.text,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  toggleText: {
    flex: 1,
    gap: spacing.xs,
  },
  resetButton: {
    marginTop: spacing.sm,
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.warningSoft,
    borderWidth: 2,
    borderColor: colors.warning,
  },
  resetLabel: {
    fontFamily: fontFamily.rounded,
    fontSize: fontSize.tiny,
    fontWeight: '800',
    color: colors.warning,
  },
  doneButton: {
    minHeight: touchTarget.min,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneLabel: {
    fontFamily: fontFamily.rounded,
    fontSize: fontSize.body,
    fontWeight: '900',
    color: colors.surface,
  },
});
