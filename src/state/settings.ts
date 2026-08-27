/**
 * Grown-up preferences and the child's name. Pure and RN-free so the parsing
 * rules can be tested directly.
 */

/** The app is built for one particular five-year-old. */
export const DEFAULT_CHILD_NAME = 'Ayushman';

export const MAX_NAME_LENGTH = 20;

export type Settings = {
  voiceEnabled: boolean;
  soundEnabled: boolean;
};

export const defaultSettings: Settings = {
  voiceEnabled: true,
  soundEnabled: true,
};

/**
 * Trims a typed-in name down to something safe to display and to speak aloud.
 * Letters, spaces, apostrophes and hyphens survive; everything else does not.
 */
export function normaliseChildName(value: unknown): string {
  if (typeof value !== 'string') return DEFAULT_CHILD_NAME;
  const cleaned = value
    .replace(/[^\p{L}\p{M}\p{Zs}'-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME_LENGTH)
    .trim();
  return cleaned.length > 0 ? cleaned : DEFAULT_CHILD_NAME;
}

export function parseSettings(raw: unknown): Settings {
  if (typeof raw === 'string') {
    let decoded: unknown;
    try {
      decoded = JSON.parse(raw);
    } catch {
      return defaultSettings;
    }
    return parseSettings(decoded);
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return defaultSettings;

  const record = raw as Record<string, unknown>;
  return {
    voiceEnabled:
      typeof record.voiceEnabled === 'boolean' ? record.voiceEnabled : defaultSettings.voiceEnabled,
    soundEnabled:
      typeof record.soundEnabled === 'boolean' ? record.soundEnabled : defaultSettings.soundEnabled,
  };
}
