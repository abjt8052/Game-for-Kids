/**
 * Design tokens for Daily Discovery.
 *
 * Everything visual reads from this file so the whole app stays consistent and
 * a single change re-themes every screen. Values come straight from the PRD's
 * design system.
 */

export const colors = {
  /** Bright Sky Blue - primary actions, highlights. */
  primary: '#3B82F6',
  primaryDark: '#2563EB',
  /** Cheerful Green - success states. */
  success: '#22C55E',
  successDark: '#16A34A',
  /** Soft Orange - gentle "try again" states. Never red: red reads as failure. */
  warning: '#F97316',
  warningSoft: '#FFEDD5',
  /** Off-white / cream page background - easier on young eyes than pure white. */
  background: '#F8FAFC',
  /** Cards and tiles sit slightly above the background. */
  surface: '#FFFFFF',
  /** Deep navy body text. */
  text: '#1E293B',
  textMuted: '#64748B',
  border: '#E2E8F0',
  shadow: '#0F172A',
} as const;

/**
 * Typography.
 *
 * The PRD asks for Nunito "or a system rounded equivalent". Nunito ships with
 * neither iOS nor Android and naming a font that is not installed is a runtime
 * hazard, so Version-0 uses each platform's own rounded-ish system face at
 * heavy weights. To switch to real Nunito, bundle the .ttf files, load them
 * with `expo-font`, and set `fontFamily.rounded` to 'Nunito' - every text style
 * in the app reads from this one token.
 */
export const fontFamily = {
  rounded: undefined as string | undefined,
} as const;

/** Weights. Everything in this app is heavy: it reads as friendly, not formal. */
export const fontWeight = {
  bold: '800',
  heavy: '900',
} as const;

export const fontSize = {
  tiny: 16,
  small: 20,
  body: 24,
  title: 34,
  hero: 44,
} as const;

/** Emoji are the app's only artwork, so they get their own scale. */
export const emojiSize = {
  /** Single emoji on an answer tile. */
  tile: 120,
  /** Items inside a pattern strip - smaller so a 4-item strip still fits. */
  sequence: 76,
  /** Decorative emoji in headers and the reward screen. */
  accent: 64,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

export const radius = {
  md: 24,
  lg: 32,
  pill: 999,
} as const;

/** Minimum touch target. The PRD floor is 96x96; answer tiles are far larger. */
export const touchTarget = {
  min: 96,
  tile: 148,
} as const;

/**
 * Layout ceilings. A phone uses the full width; a tablet centres the play area
 * in a column of this width instead of stranding small tiles in a sea of
 * whitespace, and lets each tile grow to `maxTile`.
 */
export const layout = {
  maxContentWidth: 560,
  maxTile: 240,
} as const;

/** Spring config shared by every bouncy press, so the app has one "feel". */
export const springs = {
  press: { damping: 15, stiffness: 400, mass: 0.6 },
  release: { damping: 12, stiffness: 260, mass: 0.7 },
} as const;

export const durations = {
  shake: 70,
  celebrate: 2200,
  /** Shortest pause on a correct answer, so the confetti is seen. */
  advanceDelay: 1400,
  /**
   * Longest pause. A `success_voice` explanation gets to finish before the next
   * node arrives, but a stuck or silent speech engine can never strand a child
   * on a celebration screen.
   */
  celebrateMax: 9000,
  /** How long a fable stays on screen before its question, if untapped. */
  storyHint: 6000,
} as const;

export const shadow = {
  card: {
    shadowColor: colors.shadow,
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
  },
} as const;
