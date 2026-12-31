import { DIFFICULTIES, type Difficulty } from './difficulty';
import { getStore } from './storage';

/**
 * What the player has chosen, as opposed to what they have done.
 *
 * Its own record under its own key, beside the save rather than in it:
 * resetting the save must not turn the music back on, and a settings record
 * that will not parse must not cost anybody their cars. Validated field by
 * field on the way in, the way `progress.ts` reads a save.
 *
 * Nothing here acts on a setting. The audio reads the levels, the renderer
 * the quality and the world is handed the difficulty (`main.ts`), all through
 * `onSettings`, so none of them knows a menu exists.
 */
const STORAGE_KEY = 'crosstown.settings.v1';

/** How hard the renderer should try. `auto` leaves it to the renderer. */
export type Quality = 'auto' | 'low' | 'medium' | 'high';

export const QUALITIES: readonly Quality[] = ['auto', 'low', 'medium', 'high'];

export interface Settings {
  /** Loudness of everything, 0..1. */
  master: number;
  /** Engine, sirens, crashes: everything that is not music. 0..1, under `master`. */
  effects: number;
  /** 0..1, under `master`. */
  music: number;
  quality: Quality;
  /** How hard events fight back. Here and not in the save, so changing it costs nobody anything. */
  difficulty: Difficulty;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = {
  master: 0.8,
  effects: 1,
  music: 0.7,
  quality: 'auto',
  difficulty: 'normal',
};

/** Read a record, taking the default for anything missing or out of range. */
export function decodeSettings(raw: string | null): Settings {
  let parsed: Partial<Record<keyof Settings, unknown>> | null = null;
  try {
    parsed = raw ? (JSON.parse(raw) as Partial<Record<keyof Settings, unknown>> | null) : null;
  } catch {
    // Not a record. The defaults are the answer.
  }
  const level = (key: 'master' | 'effects' | 'music'): number => {
    const value = parsed?.[key];
    return typeof value === 'number' && value >= 0 && value <= 1 ? value : DEFAULT_SETTINGS[key];
  };
  return {
    master: level('master'),
    effects: level('effects'),
    music: level('music'),
    quality: QUALITIES.find((q) => q === parsed?.quality) ?? DEFAULT_SETTINGS.quality,
    difficulty: DIFFICULTIES.find((d) => d === parsed?.difficulty) ?? DEFAULT_SETTINGS.difficulty,
  };
}

let current: Settings | null = null;
const listeners = new Set<(settings: Readonly<Settings>) => void>();

/** The settings as they stand. Read from the store the first time it is asked. */
export function getSettings(): Readonly<Settings> {
  current ??= decodeSettings(getStore().read(STORAGE_KEY));
  return current;
}

/** Change one or more, keep them, and tell whoever is listening. */
export function changeSettings(patch: Partial<Settings>): void {
  current = { ...getSettings(), ...patch };
  getStore().write(STORAGE_KEY, JSON.stringify(current));
  for (const listener of listeners) listener(current);
}

/** Hear the settings now and on every change. Returns the way to stop. */
export function onSettings(listener: (settings: Readonly<Settings>) => void): () => void {
  listeners.add(listener);
  listener(getSettings());
  return () => listeners.delete(listener);
}

/** Forget what was read, so the next look goes back to the store. For tests. */
export function forgetSettings(): void {
  current = null;
  listeners.clear();
}
