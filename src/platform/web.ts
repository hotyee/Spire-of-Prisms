import type { PlatformAdapter } from './types';

const STORAGE_PREFIX = 'spire_of_prisms_v1_';

export function createWebPlatformAdapter(isDemo = false): PlatformAdapter {
  return {
    kind: 'web',
    isDemo,
    loadSave(slotKey: string): string | null {
      try {
        return window.localStorage.getItem(`${STORAGE_PREFIX}${slotKey}`);
      } catch {
        return null;
      }
    },
    writeSave(slotKey: string, payload: string): boolean {
      try {
        window.localStorage.setItem(`${STORAGE_PREFIX}${slotKey}`, payload);
        return true;
      } catch {
        return false;
      }
    },
    clearSave(slotKey: string): void {
      try {
        window.localStorage.removeItem(`${STORAGE_PREFIX}${slotKey}`);
      } catch {
        // Ignore storage errors in restricted contexts
      }
    },
    unlockAchievement(_achievementId: string): void {
      // No-op on web demo build; implemented by ElectronSteamAdapter in M4
    },
  };
}
