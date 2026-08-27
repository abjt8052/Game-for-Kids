/**
 * Everything the app remembers between launches.
 *
 * Storage is treated as untrusted and optional: every read has a defined
 * answer even when the device says no, and every write fails quietly. Losing a
 * preference is a small annoyance; crashing on launch is not.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { EngineStorage } from '../content/contentEngine.ts';
import { parseCachedDay, parseSpares, type CachedDay } from '../content/mapCache.ts';
import { parseLibrary, type ContentLibrary } from '../content/library.ts';
import { parseHistory, type PlayHistory } from '../state/history.ts';
import type { Trajectory } from '../content/schema.ts';
import { emptyProgress, parseProgress, type Progress } from '../state/progress.ts';
import { normaliseChildName, parseSettings, type Settings } from '../state/settings.ts';

export {
  DEFAULT_CHILD_NAME,
  MAX_NAME_LENGTH,
  defaultSettings,
  normaliseChildName,
  parseSettings,
  type Settings,
} from '../state/settings.ts';

const KEYS = {
  childName: 'dailyDiscovery.childName',
  settings: 'dailyDiscovery.settings',
  progress: 'dailyDiscovery.progress',
  todayMap: 'dailyDiscovery.map.today',
  spareMaps: 'dailyDiscovery.map.spares',
  library: 'dailyDiscovery.library',
  history: 'dailyDiscovery.history',
} as const;

async function readRaw(key: string): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(key);
  } catch {
    return null;
  }
}

async function writeRaw(key: string, value: string): Promise<void> {
  try {
    await AsyncStorage.setItem(key, value);
  } catch {
    // A device that cannot write is still perfectly playable.
  }
}

export async function loadChildName(): Promise<string> {
  return normaliseChildName(await readRaw(KEYS.childName));
}

export async function saveChildName(name: string): Promise<string> {
  const cleaned = normaliseChildName(name);
  await writeRaw(KEYS.childName, cleaned);
  return cleaned;
}

export async function loadSettings(): Promise<Settings> {
  return parseSettings(await readRaw(KEYS.settings));
}

export async function saveSettings(settings: Settings): Promise<void> {
  await writeRaw(KEYS.settings, JSON.stringify(settings));
}

export async function loadProgress(): Promise<Progress> {
  const raw = await readRaw(KEYS.progress);
  return raw === null ? emptyProgress : parseProgress(raw);
}

export async function saveProgress(progress: Progress): Promise<void> {
  await writeRaw(KEYS.progress, JSON.stringify(progress));
}

/* ------------------------------------------------------- Knowledge Map cache */

/**
 * The map the child is playing today, pinned to a calendar day, and the queue
 * of maps the background pre-fetch has generated ahead of time.
 */
export async function loadTodayMap(): Promise<CachedDay | null> {
  return parseCachedDay(await readRaw(KEYS.todayMap));
}

export async function saveTodayMap(value: CachedDay): Promise<void> {
  await writeRaw(KEYS.todayMap, JSON.stringify(value));
}

export async function loadSpareMaps(): Promise<Trajectory[]> {
  return parseSpares(await readRaw(KEYS.spareMaps));
}

export async function saveSpareMaps(value: Trajectory[]): Promise<void> {
  await writeRaw(KEYS.spareMaps, JSON.stringify(value));
}

/**
 * Activities downloaded by "Update content". Saved to the device so the app
 * keeps every new activity with the network switched off.
 */
export async function loadLearnedLibrary(): Promise<ContentLibrary> {
  return parseLibrary(await readRaw(KEYS.library)).library;
}

export async function saveLearnedLibrary(value: ContentLibrary): Promise<void> {
  await writeRaw(KEYS.library, JSON.stringify({ nodes: value.nodes, topics: value.topicTitles }));
}

/** What the child has played, so the next map can go somewhere new. */
export async function loadHistory(): Promise<PlayHistory> {
  return parseHistory(await readRaw(KEYS.history));
}

export async function saveHistory(value: PlayHistory): Promise<void> {
  await writeRaw(KEYS.history, JSON.stringify(value));
}

/** The storage bundle the content engine expects. */
export const engineStorage: EngineStorage = {
  readToday: () => readRaw(KEYS.todayMap),
  writeToday: saveTodayMap,
  readSpares: () => readRaw(KEYS.spareMaps),
  writeSpares: saveSpareMaps,
  readLibrary: () => readRaw(KEYS.library),
  writeLibrary: saveLearnedLibrary,
  readHistory: () => readRaw(KEYS.history),
};

/** Wipes everything. Offered in the grown-ups panel. */
export async function clearAll(): Promise<void> {
  try {
    await AsyncStorage.multiRemove(Object.values(KEYS));
  } catch {
    // Ignore.
  }
}
