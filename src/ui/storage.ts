import { parseAppState } from '@/domain';
import type { AppState } from '@/domain';
import { generate } from '@/engine';
import sampleJson from '../../data/sample-2027-01.json';
import { saveAppToIndexedDb } from './indexedDb';

export const STORAGE_KEY = 'rosterpilot-state-v1';
export const DARK_MODE_KEY = 'rosterpilot-dark-v1';

export function getStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function parseAppImport(rawJson: string): AppState {
  const parsed: unknown = JSON.parse(rawJson);
  return parseAppState(parsed);
}

export function loadSampleApp(): AppState {
  return generate(parseAppState(sampleJson), 11);
}

export function loadInitialApp(): AppState {
  const storage = getStorage();
  const saved = storage?.getItem(STORAGE_KEY);
  if (saved) {
    try {
      return parseAppImport(saved);
    } catch {
      // Fall back to fresh sample if stored state is corrupt.
    }
  }
  return loadSampleApp();
}

export function persistApp(app: AppState): void {
  void saveAppToIndexedDb(app);
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(app));
  } catch {
    // Ignore storage quota errors in browser.
  }
}

export function loadDarkMode(): boolean {
  const storage = getStorage();
  return storage?.getItem(DARK_MODE_KEY) === '1';
}

export function persistDarkMode(dark: boolean): void {
  const storage = getStorage();
  storage?.setItem(DARK_MODE_KEY, dark ? '1' : '0');
}
