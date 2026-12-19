/**
 * Pure helpers for the Act 1 -> 2 -> 3 board expansion celebration banner (M5-D2).
 */

export const EXPANSION_BANNER_DURATION_MS = 2500;

export function formatBoardExpansionBanner(prevAct: number, nextAct: number): string | null {
  if (!Number.isFinite(prevAct) || !Number.isFinite(nextAct) || nextAct <= prevAct) {
    return null;
  }
  if (prevAct <= 1 && nextAct === 2) {
    return '🌌 星盤外環解封！11×9 → 13×11';
  }
  if (prevAct <= 2 && nextAct >= 3) {
    return '🌌 星盤外環解封！13×11 → 15×13';
  }
  return `🌌 星盤外環解封！Act ${nextAct}`;
}
