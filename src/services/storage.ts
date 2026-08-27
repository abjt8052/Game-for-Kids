/**
 * Everything the app remembers between launches.
 *
 * Storage is treated as untrusted and optional: every read has a defined
 * answer even when the device says no, and every write fails quietly. Losing a
 * preference is a small annoyance; crashing on launch is not.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { parsePack, type PuzzlePack } from '../content/schema.ts';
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
  cachedPack: 'dailyDiscovery.cachedPack',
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

/**
 * The last pack the Content Engine returned. Replayed when the engine is
 * unreachable, so a child on a plane still gets yesterday's fresh puzzles
 * rather than the built-in ones.
 */
export async function loadCachedPack(): Promise<PuzzlePack | null> {
  const raw = await readRaw(KEYS.cachedPack);
  if (raw === null) return null;
  const parsed = parsePack(raw);
  return parsed.ok ? parsed.pack : null;
}

export async function saveCachedPack(pack: PuzzlePack): Promise<void> {
  await writeRaw(KEYS.cachedPack, JSON.stringify(pack));
}

/** Wipes everything. Offered in the grown-ups panel. */
export async function clearAll(): Promise<void> {
  try {
    await AsyncStorage.multiRemove(Object.values(KEYS));
  } catch {
    // Ignore.
  }
}
