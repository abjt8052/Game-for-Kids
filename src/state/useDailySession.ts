import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';

import {
  CONTENT_API_URL,
  CONTENT_TIMEOUT_MS,
  CONTENT_UPDATE_TIMEOUT_MS,
  CONTENT_UPDATE_URL,
} from '../config.ts';
import {
  libraryStats,
  openDailyMap,
  prefetchNextMap,
  requestSurpriseMap,
  updateContentLibrary,
  type DailyMap,
  type UpdateResult,
} from '../content/contentEngine.ts';
import { nodeKey, nodeTopic } from '../content/schema.ts';
import {
  engineStorage,
  loadChildName,
  loadHistory,
  loadProgress,
  loadSettings,
  loadSpareMaps,
  saveChildName,
  saveHistory,
  saveProgress,
  saveSettings,
} from '../services/storage.ts';
import { playNudge, playSuccess, prepareAudio, setSoundEnabled } from '../services/sound.ts';
import { setVoiceEnabled, speak, stopSpeaking } from '../services/audioController.ts';
import { durations } from '../theme/tokens.ts';
import { hashString } from '../utils/random.ts';
import {
  activePrompt,
  currentView,
  earnedStars,
  gameReducer,
  initialGameState,
  type GameState,
} from './gameReducer.ts';
import { dayKey, emptyProgress, recordSession, type Progress } from './progress.ts';
import { recordPlayed } from './history.ts';
import { DEFAULT_CHILD_NAME, defaultSettings, type Settings } from './settings.ts';

/** Which screen is on top. Deliberately not a router: three screens, one state. */
export type Phase = 'home' | 'playing' | 'reward';

const PRAISE = ['Yes!', 'You got it!', 'Well done!', 'That is right!', 'Brilliant!'];
const TRY_AGAIN = "Let's try another one!";
const SURPRISE_MESSAGE = 'Finding something new…';

/** How much material the app can play without a network. */
export type LibraryStats = { total: number; topics: number; downloaded: number };

const EMPTY_STATS: LibraryStats = { total: 0, topics: 0, downloaded: 0 };

/** How long to let the app settle before generating tomorrow's map. */
const PREFETCH_DELAY_MS = 2500;

export type DailySession = {
  phase: Phase;
  /** False until the stored name, settings and progress have been read. */
  ready: boolean;
  /** True while a surprise map is being generated and the UI is blocked. */
  busy: boolean;
  busyMessage: string;
  /** True while "Update content" is talking to the Content Engine. */
  updating: boolean;
  /** What the last content update did, for the grown-ups sheet. */
  lastUpdate: UpdateResult | null;
  library: LibraryStats;
  childName: string;
  settings: Settings;
  progress: Progress;
  game: GameState;
  stars: 1 | 2 | 3;
  startDay: () => void;
  surpriseMe: () => void;
  answer: (key: string) => void;
  interact: () => void;
  goHome: () => void;
  updateName: (name: string) => void;
  updateSettings: (settings: Settings) => void;
  updateContent: () => void;
  resetProgress: () => void;
};

/**
 * The one hook the screens talk to. It owns the map lifecycle and wires the
 * reducer's state changes to the things a child actually perceives: speech,
 * sound, haptics, and the pause before the next node.
 */
export function useDailySession(): DailySession {
  const [phase, setPhase] = useState<Phase>('home');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [lastUpdate, setLastUpdate] = useState<UpdateResult | null>(null);
  const [library, setLibrary] = useState<LibraryStats>(EMPTY_STATS);
  const [childName, setChildName] = useState(DEFAULT_CHILD_NAME);
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [progress, setProgress] = useState<Progress>(emptyProgress);
  const [game, dispatch] = useReducer(gameReducer, initialGameState);

  const mounted = useRef(true);
  /** Guards against a slow load landing after the child has moved on. */
  const sessionToken = useRef(0);
  /** Stops two pre-fetches racing each other for the same spare slot. */
  const prefetching = useRef(false);
  /** Stops a double tap on "Update content" spending two generations. */
  const updatingRef = useRef(false);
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

  const engineOptions = useCallback(
    (seedSuffix: string) => ({
      day: dayKey(new Date()),
      seed: hashString(`${Date.now()}:${Math.random()}:${seedSuffix}`),
      endpoint: CONTENT_API_URL,
      updateEndpoint: CONTENT_UPDATE_URL,
      timeoutMs: CONTENT_TIMEOUT_MS,
      storage: engineStorage,
    }),
    [],
  );

  /**
   * Generates tomorrow's map in the background, once the app has settled.
   * No-ops when a map is already waiting, so calling it more often than needed
   * costs nothing.
   */
  const schedulePrefetch = useCallback(() => {
    if (prefetching.current) return;
    prefetching.current = true;

    setTimeout(() => {
      if (!mounted.current) {
        prefetching.current = false;
        return;
      }
      void prefetchNextMap(engineOptions('tomorrow')).finally(() => {
        prefetching.current = false;
      });
    }, PREFETCH_DELAY_MS);
  }, [engineOptions]);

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
      setLibrary(await libraryStats(engineStorage));

      // The PRD's pre-fetch: on open, quietly generate tomorrow's map. It runs
      // whether or not the child taps Play, and it is never awaited by the UI.
      schedulePrefetch();
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  /** Hands the loaded map to the reducer, unless the child has moved on. */
  const present = useCallback((map: DailyMap, token: number) => {
    if (!mounted.current || sessionToken.current !== token) return;
    dispatch({ type: 'session_ready', map, seed: hashString(map.trajectory.trajectory_name) });
  }, []);

  /**
   * Opens today's map. Resolved entirely on-device, so this never waits on the
   * network - then tomorrow's map is generated quietly in the background.
   */
  const startDay = useCallback(() => {
    const token = sessionToken.current + 1;
    sessionToken.current = token;

    stopSpeaking();
    dispatch({ type: 'session_loading' });
    setPhase('playing');

    void (async () => {
      present(await openDailyMap(engineOptions('today')), token);
    })();
  }, [engineOptions, present]);

  /**
   * One more map. A pre-generated one plays instantly; only an empty queue
   * reaches the network, and only then does the blocking overlay appear.
   */
  const surpriseMe = useCallback(() => {
    const token = sessionToken.current + 1;
    sessionToken.current = token;

    stopSpeaking();

    void (async () => {
      const spares = await loadSpareMaps();
      const needsFetch = spares.length === 0 && CONTENT_API_URL.length > 0;

      if (needsFetch && mounted.current) {
        setBusy(true);
        speak(SURPRISE_MESSAGE);
      }

      const map = await requestSurpriseMap(engineOptions('surprise'));

      if (!mounted.current) return;
      setBusy(false);
      if (sessionToken.current !== token) return;

      dispatch({ type: 'session_loading' });
      setPhase('playing');
      present(map, token);

      // A surprise usually drains the queue, so start refilling it.
      schedulePrefetch();
    })();
  }, [engineOptions, present, schedulePrefetch]);

  const answer = useCallback((key: string) => {
    dispatch({ type: 'answer', key });
  }, []);

  const interact = useCallback(() => {
    dispatch({ type: 'interact' });
  }, []);

  const goHome = useCallback(() => {
    sessionToken.current += 1;
    stopSpeaking();
    setBusy(false);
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

  /**
   * "Update content": asks the Content Engine for material on topics the child
   * has not met yet, and saves whatever survives validation to the device.
   * Deliberately on demand - a grown-up decides when to spend a generation.
   */
  const updateContent = useCallback(() => {
    if (updatingRef.current) return;
    updatingRef.current = true;
    setUpdating(true);
    setLastUpdate(null);

    void (async () => {
      const result = await updateContentLibrary({
        ...engineOptions('update'),
        timeoutMs: CONTENT_UPDATE_TIMEOUT_MS,
      });
      const stats = await libraryStats(engineStorage);

      updatingRef.current = false;
      if (!mounted.current) return;
      setLastUpdate(result);
      setLibrary(stats);
      setUpdating(false);
    })();
  }, [engineOptions]);

  const resetProgress = useCallback(() => {
    setProgress(emptyProgress);
    void saveProgress(emptyProgress);
  }, []);

  // Auto-read: the prompt is spoken the moment a node appears, and again when a
  // fable turns into its question.
  useEffect(() => {
    if (game.status !== 'asking') return;
    const line = activePrompt(gameRef.current);
    if (line) speak(line);
  }, [game.status, game.index, game.phase, game.views.length]);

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

    // A node that explains itself gets to finish explaining. The floor keeps
    // the confetti on screen; the ceiling means a silent or stuck speech engine
    // can never strand the child here.
    const praise = PRAISE[game.solved % PRAISE.length] ?? 'Yes!';
    const line = game.successVoice ? `${praise} ${game.successVoice}` : praise;

    let done = false;
    let spoken = false;
    let floorPassed = false;

    const advance = () => {
      if (done || !mounted.current) return;
      done = true;
      dispatch({ type: 'advance' });
    };
    const advanceWhenReady = () => {
      if (spoken && floorPassed) advance();
    };

    const floorTimer = setTimeout(() => {
      floorPassed = true;
      advanceWhenReady();
    }, durations.advanceDelay);
    const ceilingTimer = setTimeout(advance, durations.celebrateMax);

    // `speak` returns false when nothing will be spoken - muted, or no voice on
    // the device - in which case there is no `onSettled` to wait for.
    spoken = !speak(line, {
      onSettled: () => {
        spoken = true;
        advanceWhenReady();
      },
    });

    return () => {
      clearTimeout(floorTimer);
      clearTimeout(ceilingTimer);
    };
  }, [game.eventId, game.lastResult, game.solved, game.successVoice]);

  // The map is finished: bank the stars and move to the reward screen.
  useEffect(() => {
    if (game.status !== 'finished') return;

    const finished = gameRef.current;
    const stars = earnedStars(finished);
    const next = recordSession(progressRef.current, {
      stars,
      trajectoryName: finished.trajectoryName,
    });

    setProgress(next);
    void saveProgress(next);

    // Remember what was played, so tomorrow's map goes somewhere else.
    void (async () => {
      const nodes = finished.views.map((view) => view.node);
      const updated = recordPlayed(await loadHistory(), {
        nodeKeys: nodes.map(nodeKey),
        topics: nodes.map(nodeTopic),
        mapName: finished.trajectoryName,
      });
      await saveHistory(updated);
    })();

    setPhase('reward');
    speak(`Amazing work, ${nameRef.current}! You finished the whole map.`);
  }, [game.status]);

  const stars = useMemo(() => earnedStars(game), [game]);

  return {
    phase,
    ready,
    busy,
    busyMessage: SURPRISE_MESSAGE,
    updating,
    lastUpdate,
    library,
    childName,
    settings,
    progress,
    game,
    stars,
    startDay,
    surpriseMe,
    answer,
    interact,
    goHome,
    updateName,
    updateSettings,
    updateContent,
    resetProgress,
  };
}

/** Re-exported so screens do not need to reach into the reducer. */
export { currentView };
