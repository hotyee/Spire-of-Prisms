/**
 * Platform abstraction decoupling game logic & UI from storage/Steamworks backends.
 * Web Demo uses WebPlatformAdapter (localStorage); Steam build injects ElectronSteamAdapter.
 */
export interface PlatformAdapter {
  readonly kind: 'web' | 'electron_steam';
  readonly isDemo: boolean;
  loadSave(slotKey: string): string | null;
  writeSave(slotKey: string, payload: string): boolean;
  clearSave(slotKey: string): void;
  unlockAchievement(achievementId: string): void;
}
