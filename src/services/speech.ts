import * as Speech from 'expo-speech';

import { MAX_PROMPT_LENGTH } from '../content/schema.ts';

/**
 * Text-to-speech, tuned for a listener who cannot read.
 *
 * The app is spoken-first: every prompt, every nudge and every reward is read
 * aloud. Nothing here is allowed to throw - a device with no voice installed
 * should still be perfectly playable, just quieter.
 */

const CHILD_VOICE: Speech.SpeechOptions = {
  language: 'en-US',
  // A touch slower and a touch higher than default: clearer, and it reads as
  // friendly rather than robotic.
  rate: 0.92,
  pitch: 1.12,
};

let voiceEnabled = true;

export function setVoiceEnabled(enabled: boolean): void {
  voiceEnabled = enabled;
  if (!enabled) stopSpeaking();
}

export function isVoiceEnabled(): boolean {
  return voiceEnabled;
}

export function stopSpeaking(): void {
  try {
    void Speech.stop();
  } catch {
    // A platform without TTS simply has nothing to stop.
  }
}

/**
 * Speaks a line, interrupting whatever was being said. Interrupting is the
 * point: when a child taps ahead, the stale sentence has to get out of the way.
 */
export function speak(text: string, options: Speech.SpeechOptions = {}): void {
  const line = text.trim();
  if (!voiceEnabled || line.length === 0) return;

  try {
    void Speech.stop();
    Speech.speak(line.slice(0, MAX_PROMPT_LENGTH), { ...CHILD_VOICE, ...options });
  } catch {
    // Ignore: speech is an enhancement, never a dependency.
  }
}

/** Speaks several lines as one utterance, so they cannot interrupt each other. */
export function speakAll(lines: readonly string[], options: Speech.SpeechOptions = {}): void {
  const line = lines
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .join('. ');
  if (line.length === 0) return;
  speak(line, options);
}
