import * as Speech from 'expo-speech';

import { MAX_STORY_PROMPT_LENGTH } from '../content/schema.ts';

/**
 * The one place text-to-speech is triggered from.
 *
 * The app is spoken-first: every prompt, nudge, explanation and reward is read
 * aloud. That makes overlapping speech the single most likely way to ruin it -
 * a child mashing the speaker button would otherwise stack four sentences on
 * top of each other.
 *
 * The interrupt rule is therefore absolute: **every** call cancels whatever is
 * currently speaking before it starts. Nothing in the app calls `expo-speech`
 * directly, so there is no way around it.
 *
 * Nothing here throws. A device with no voice installed stays perfectly
 * playable, just quieter.
 */

const CHILD_VOICE: Speech.SpeechOptions = {
  language: 'en-US',
  // A touch slower and a touch higher than default: clearer, and it reads as
  // friendly rather than robotic.
  rate: 0.92,
  pitch: 1.12,
};

export type SpeakHandlers = {
  /** Called when the line finishes, is interrupted, or fails. */
  onSettled?: () => void;
};

let voiceEnabled = true;
/** Bumped by every call so a late callback from an interrupted line is ignored. */
let utteranceId = 0;

export function setVoiceEnabled(enabled: boolean): void {
  voiceEnabled = enabled;
  if (!enabled) stopSpeaking();
}

export function isVoiceEnabled(): boolean {
  return voiceEnabled;
}

/** Cancels anything currently being spoken. Safe to call at any time. */
export function stopSpeaking(): void {
  utteranceId += 1;
  try {
    void Speech.stop();
  } catch {
    // A platform without TTS simply has nothing to stop.
  }
}

/**
 * Speaks a line, interrupting whatever was being said.
 *
 * Returns `false` when nothing will be spoken - voice is off, the line is
 * empty, or the platform has no speech - so a caller waiting on `onSettled`
 * knows not to wait. Callers must handle that: a UI that waits for speech that
 * never starts is a UI that never moves on.
 */
export function speak(text: string, handlers: SpeakHandlers = {}): boolean {
  const line = text.trim().slice(0, MAX_STORY_PROMPT_LENGTH);
  if (!voiceEnabled || line.length === 0) return false;

  // The interrupt rule, applied before every single utterance.
  stopSpeaking();
  const mine = utteranceId;

  const settle = () => {
    // A callback from a line that has already been interrupted is stale.
    if (mine !== utteranceId) return;
    handlers.onSettled?.();
  };

  try {
    Speech.speak(line, {
      ...CHILD_VOICE,
      onDone: settle,
      onStopped: settle,
      onError: settle,
    });
    return true;
  } catch {
    return false;
  }
}

/** Speaks several lines as one utterance, so they cannot interrupt each other. */
export function speakAll(lines: readonly string[], handlers: SpeakHandlers = {}): boolean {
  const line = lines
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .join('. ');
  return speak(line, handlers);
}
