import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';

import { CONTENT_API_URL, CONTENT_TIMEOUT_MS } from '../config.ts';
import { loadSession } from '../content/contentEngine.ts';
import {
  loadCachedPack,
  loadChildName,
  loadProgress,
  loadSettings,
  saveCachedPack,
  saveChildName,
  saveProgress,
  saveSettings,
} from '../services/storage.ts';
import { playNudge, playSuccess, prepareAudio, setSoundEnabled } from '../services/sound.ts';
import { setVoiceEnabled, speak, stopSpeaking } from '../services/speech.ts';
import { durations } from '../theme/tokens.ts';
import { hashString } from '../utils/random.ts';
import {
  currentView,
  earnedStars,
  gameReducer,
  initialGameState,
  type GameState,
} from './gameReducer.ts';
import { emptyProgress, recordSession, type Progress } from './progress.ts';
import { DEFAULT_CHILD_NAME, defaultSettings, type Settings } from './settings.ts';

/** Which screen is on top. Deliberately not a router: three screens, one state. */
export type Phase = 'home' | 'playing' | 'reward';

const PRAISE = ['Yes!', 'You got it!', 'Well done!', 'That is right!', 'Brilliant!'];
const TRY_AGAIN = "Let's try another one!";

export type DailySession = {
  phase: Phase;
  /** False until the stored name, settings and progress have been read. */
  ready: boolean;
  childName: string;
  settings: Settings;
  progress: Progress;
  game: GameState;
  stars: 1 | 2 | 3;
  startSession: () => void;
  answer: (key: string) => void;
  goHome: () => void;
  updateName: (name: string) => void;
  updateSettings: (settings: Settings) => void;
  resetProgress: () => void;
};

/**
 * The one hook the screens talk to. It owns the session lifecycle and wires the
 * reducer's state changes to the things a child actually perceives: speech,
 * sound, haptics and the pause before the next puzzle.
 */
export function useDailySession(): DailySession {
  const [phase, setPhase] = useState<Phase>('home');
  const [ready, setReady] = useState(false);
  const [childName, setChildName] = useState(DEFAULT_CHILD_NAME);
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [progress, setProgress] = useState<Progress>(emptyProgress);
  const [game, dispatch] = useReducer(gameReducer, initialGameState);

  const mounted = useRef(true);
  /** Guards against a slow session load landing after the child went home. */
  const sessionToken = useRef(0);
  const gameRef = useRef(game);
  const nameRef = useRef(childName);
  const progressRef = useRef(progress);

  gameRef.current = game;
  nameRef.current = childName;
  progressRef.current = progress;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stopSpeaking();
    };
  }, []);

  // Load everything the app remembers, once, before the home screen greets anyone.
  useEffect(() => {
    let cancelled = false;

    void (async () => {
      void prepareAudio();
      const [storedName, storedSettings, storedProgress] = await Promise.all([
        loadChildName(),
        loadSettings(),
        loadProgress(),
      ]);
      if (cancelled) return;

      setChildName(storedName);
      setSettings(storedSettings);
      setProgress(storedProgress);
      setVoiceEnabled(storedSettings.voiceEnabled);
      setSoundEnabled(storedSettings.soundEnabled);
      setReady(true);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const startSession = useCallback(() => {
    const token = sessionToken.current + 1;
    sessionToken.current = token;

    stopSpeaking();
    dispatch({ type: 'session_loading' });
    setPhase('playing');

    const seed = hashString(`${Date.now()}:${Math.random()}`);

    void (async () => {
      const session = await loadSession({
        endpoint: CONTENT_API_URL,
        timeoutMs: CONTENT_TIMEOUT_MS,
        seed,
        lastTheme: progressRef.current.lastTheme ?? undefined,
        readCache: loadCachedPack,
        writeCache: saveCachedPack,
      });

      // A session that finished loading after the child left is thrown away.
      if (!mounted.current || sessionToken.current !== token) return;
      dispatch({ type: 'session_ready', session, seed });
    })();
  }, []);

  const answer = useCallback((key: string) => {
    dispatch({ type: 'answer', key });
  }, []);

  const goHome = useCallback(() => {
    sessionToken.current += 1;
    stopSpeaking();
    dispatch({ type: 'restart' });
    setPhase('home');
  }, []);

  const updateName = useCallback((name: string) => {
    void (async () => {
      const cleaned = await saveChildName(name);
      if (!mounted.current) return;
      setChildName(cleaned);
    })();
  }, []);

  const updateSettings = useCallback((next: Settings) => {
    setSettings(next);
    setVoiceEnabled(next.voiceEnabled);
    setSoundEnabled(next.soundEnabled);
    void saveSettings(next);
  }, []);

  const resetProgress = useCallback(() => {
    setProgress(emptyProgress);
    void saveProgress(emptyProgress);
  }, []);

  // Auto-read: the prompt is spoken the moment a puzzle appears.
  useEffect(() => {
    if (game.status !== 'asking') return;
    const view = currentView(gameRef.current);
    if (!view) return;
    speak(view.puzzle.voice_prompt);
  }, [game.status, game.index, game.views.length]);

  // Feedback for the tap that just happened. `eventId` changes on every answer,
  // so two wrong taps in a row both get their own boop.
  useEffect(() => {
    if (game.lastResult === null) return;

    if (game.lastResult === 'wrong') {
      playNudge();
      speak(TRY_AGAIN);
      return;
    }

    playSuccess();
    const praise = PRAISE[game.solved % PRAISE.length] ?? PRAISE[0] ?? 'Yes!';
    speak(praise);

    // Hold on the celebration, then move on by itself: nothing here asks a
    // pre-literate child to find and press "next".
    const timer = setTimeout(() => {
      if (!mounted.current) return;
      dispatch({ type: 'advance' });
    }, durations.advanceDelay);

    return () => clearTimeout(timer);
  }, [game.eventId, game.lastResult, game.solved]);

  // The session is over: bank the stars and move to the reward screen.
  useEffect(() => {
    if (game.status !== 'finished') return;

    const finished = gameRef.current;
    const stars = earnedStars(finished);
    const next = recordSession(progressRef.current, { stars, theme: finished.theme });

    setProgress(next);
    void saveProgress(next);
    setPhase('reward');
    speak(`Amazing work, ${nameRef.current}! You finished all five.`);
  }, [game.status]);

  const stars = useMemo(() => earnedStars(game), [game]);

  return {
    phase,
    ready,
    childName,
    settings,
    progress,
    game,
    stars,
    startSession,
    answer,
    goHome,
    updateName,
    updateSettings,
    resetProgress,
  };
}
