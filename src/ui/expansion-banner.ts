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

const ACT_LORE_SUBTITLES: Record<1 | 2 | 3, string> = {
  1: '暮光石基 — 蝕影自西北裂隙滲入，守住塔心第一道光。',
  2: '星穹迴廊 — 崩落板塊浮升拼接，星軌在裂縫間重鳴。',
  3: '蝕光之巔 — 逼近碎裂的原初大稜鏡，重聚五道原光。',
};

/** M6-C: poetic one-line lore caption per Act for《斷光紀》. */
export function getActLoreSubtitle(act: number): string {
  const clamped: 1 | 2 | 3 = act >= 3 ? 3 : act >= 2 ? 2 : 1;
  return ACT_LORE_SUBTITLES[clamped];
}
