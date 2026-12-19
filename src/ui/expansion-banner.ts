/**
 * Pure helpers for the Act 1 -> 2 -> 3 board expansion celebration banner (M5-D2; M5-E4 shows the chosen shape name).
 */

export const EXPANSION_BANNER_DURATION_MS = 2500;

export function formatBoardExpansionBanner(prevAct: number, nextAct: number, shapeName?: string): string | null {
  if (!Number.isFinite(prevAct) || !Number.isFinite(nextAct) || nextAct <= prevAct) {
    return null;
  }
  return shapeName ? `🌌 星盤擴張：${shapeName}！Act ${nextAct}` : `🌌 星盤擴張！Act ${nextAct}`;
}
