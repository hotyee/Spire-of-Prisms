import { getSpireCenter } from './spire';
import { withRng } from './state';
import {
  MIRROR_ECHO_DAMAGE_MULT,
  RESONANCE_MAX_CHAINS_PER_WAVE,
  RESONANCE_REROLL_COST_MULT,
  SCULPTOR_BOSS_BURN_PCT,
  SCULPTOR_RESONANCE_MAX_STACKS,
  SCULPTOR_RESONANCE_PER_STACK,
  syncMirrorTowerForOwner,
} from './schools';
import type { GameState, GemTier, Tower } from './types';

function hasS2Relic(state: GameState, id: string): boolean {
  return state.relics.includes(id);
}

// =========================================================================
// 🏛️ Tinker (原典修補匠) — S2R-T01 .. S2R-T05
// =========================================================================

/** S2R-T01 校準規尺: +8% total damage per placed checkpoint. */
export function getRulerDamageMult(state: GameState): number {
  if (!hasS2Relic(state, 'S2R-T01')) return 1;
  return 1 + state.map.checkpoints.length * 0.08;
}

/** S2R-T02 雙重草圖: 2 free wall demolishes per floor. */
export function getSketchFreeDemolishPerFloor(state: GameState): number {
  return hasS2Relic(state, 'S2R-T02') ? 2 : 0;
}

/** S2R-T02 雙重草圖: +6G bonus on the first elastic Melt per floor. */
export function getSketchMeltBonusGold(state: GameState): number {
  return hasS2Relic(state, 'S2R-T02') ? 6 : 0;
}

/** S2R-T03 工匠備忘錄: grants reward every 2 flawless clears. */
export function shouldGrantMemoReward(state: GameState, flawlessStreak: number): boolean {
  return hasS2Relic(state, 'S2R-T03') && flawlessStreak >= 2;
}

/** S2R-T04 原典索引: true when red, yellow, and blue towers are all on board. */
export function hasAllThreePrimaries(state: GameState): boolean {
  const colors = new Set(state.towers.map((t) => t.color));
  return colors.has('red') && colors.has('yellow') && colors.has('blue');
}

export function getPrimaryIndexBonuses(state: GameState): { haste: number; damage: number } {
  if (!hasS2Relic(state, 'S2R-T04') || !hasAllThreePrimaries(state)) {
    return { haste: 0, damage: 0 };
  }
  return { haste: 0.18, damage: 0.12 };
}

/** S2R-T05 黃金準線: upgrades the lowest-tier non-echo tower by +1 tier (max 5). */
export function upgradeLowestTierTower(state: GameState): Tower | null {
  if (!hasS2Relic(state, 'S2R-T05')) return null;
  const eligible = state.towers
    .filter((t) => !t.isMirrorEcho && t.tier < 5)
    .sort((a, b) => a.tier - b.tier || a.id - b.id);
  const target = eligible[0];
  if (!target) return null;
  target.tier = (target.tier + 1) as GemTier;
  syncMirrorTowerForOwner(state, target);
  return target;
}

// =========================================================================
// 🪞 Mirror (鏡像對稱師) — S2R-M01 .. S2R-M05
// =========================================================================

/** S2R-M01 銀汞底塗: Echo tower damage mult 45% -> 65%. */
export function getMirrorEchoDmgMultWithRelic(state: GameState): number {
  return hasS2Relic(state, 'S2R-M01') ? 0.65 : MIRROR_ECHO_DAMAGE_MULT;
}

/** S2R-M02 雙生稜鏡: Axis tower (q === center.q) becomes self-mirror (135% dmg, +1 range). */
export function isSelfMirrorAxisTower(state: GameState, tower: Tower): boolean {
  if (!hasS2Relic(state, 'S2R-M02') || tower.isMirrorEcho) return false;
  return tower.coord.q === getSpireCenter().q;
}

export function getSelfMirrorBonuses(state: GameState, tower: Tower): { dmgMult: number; rangeBonus: number } {
  if (!isSelfMirrorAxisTower(state, tower)) return { dmgMult: 1, rangeBonus: 0 };
  return { dmgMult: 1.35, rangeBonus: 1 };
}

/** S2R-M03 碎影共振: dual-hit by owner + echo deals +30% true damage burst. */
export function getMirrorDualHitTrueDmg(state: GameState, rawDmg: number): number {
  if (!hasS2Relic(state, 'S2R-M03') || rawDmg <= 0) return 0;
  return Math.round(rawDmg * 0.3);
}

/** S2R-M04 倒影迴廊: +10% vulnerability per adjacent mirror wall (cap 3 stacks). */
export function getMirrorWallVulnBonus(state: GameState, adjacentMirrorWalls: number): number {
  if (!hasS2Relic(state, 'S2R-M04') || adjacentMirrorWalls <= 0) return 0;
  return Math.min(3, adjacentMirrorWalls) * 0.1;
}

/** S2R-M05 玻璃換位: Echo towers inherit 50% of owner slate/status effects. */
export function getMirrorEchoInheritRatio(state: GameState): number {
  return hasS2Relic(state, 'S2R-M05') ? 0.5 : 0;
}

// =========================================================================
// ✨ Resonance (共鳴鍊成師) — S2R-R01 .. S2R-R05
// =========================================================================

/** S2R-R01 超頻音叉: raises free bonus-draw chain cap 3 -> 5 per wave. */
export function getResonanceChainCapWithRelic(state: GameState): number {
  return hasS2Relic(state, 'S2R-R01') ? 5 : RESONANCE_MAX_CHAINS_PER_WAVE;
}

/** S2R-R02 鍊金回饋: +8G every time a merge bonus-draw triggers. */
export function getResonanceChainGold(state: GameState): number {
  return hasS2Relic(state, 'S2R-R02') ? 8 : 0;
}

/** S2R-R03 連鎖保險絲: refunds 50% of paid reroll cost when 0 merges exist. */
export function getResonanceEmptyRerollRefund(state: GameState, costPaid: number): number {
  if (!hasS2Relic(state, 'S2R-R03') || costPaid <= 0) return 0;
  return Math.floor(costPaid * 0.5);
}

/** S2R-R04 三晶共振核: buffs tower with +20% haste when >= 2 chains triggered this wave. */
export function applyResonanceCoreBuff(state: GameState, tower: Tower): boolean {
  if (!hasS2Relic(state, 'S2R-R04')) return false;
  if ((state.resonanceChainsThisWave ?? 0) < 2) return false;
  tower.mergeHasteBonus = (tower.mergeHasteBonus ?? 0) + 0.2;
  return true;
}

/** S2R-R05 賭徒稜鏡骰: cuts paid reroll tax from +50% to +25%. */
export function getResonanceRerollTaxMultWithRelic(state: GameState): number {
  return hasS2Relic(state, 'S2R-R05') ? 1.25 : RESONANCE_REROLL_COST_MULT;
}

/** S2R-R05 賭徒稜鏡骰: 20% deterministic chance to boost rolled tier by +1 on reroll. */
export function rollResonanceDieTierBoost(state: GameState): boolean {
  if (!hasS2Relic(state, 'S2R-R05')) return false;
  return withRng(state, (rng) => rng.next() < 0.2);
}

// =========================================================================
// 🪨 Sculptor (萬象刻紋師) — S2R-S01 .. S2R-S05
// =========================================================================

/** S2R-S01 地脈裂紋: raises resonance cap 20 -> 35. */
export function getSculptorResonanceCapWithRelic(state: GameState): number {
  return hasS2Relic(state, 'S2R-S01') ? 35 : SCULPTOR_RESONANCE_MAX_STACKS;
}

/** S2R-S01 地脈裂紋: raises resonance scaling 25% -> 30% per stack. */
export function getSculptorResonancePerStackWithRelic(state: GameState): number {
  return hasS2Relic(state, 'S2R-S01') ? 0.3 : SCULPTOR_RESONANCE_PER_STACK;
}

/** S2R-S02 熔岩蔓延: enables terrain spread on enemy death. */
export function hasTerrainSpreadRelic(state: GameState): boolean {
  return hasS2Relic(state, 'S2R-S02');
}

/** S2R-S03 無限刻痕: 3rd+ checkpoint deals extra 4% maxHp true damage. */
export function getExtraCheckpointTrueDmgPct(state: GameState, checkpointIndex: number): number {
  if (!hasS2Relic(state, 'S2R-S03') || checkpointIndex < 2) return 0;
  return 0.04;
}

/** S2R-S04 泰坦熔爐: raises Boss %HP trap burn 3% -> 5%. */
export function getSculptorBossBurnPctWithRelic(state: GameState): number {
  return hasS2Relic(state, 'S2R-S04') ? 0.05 : SCULPTOR_BOSS_BURN_PCT;
}

/** S2R-S04 泰坦熔爐: 2s anti-heal duration on Boss/Elite stepped on modified hex. */
export function getTitanForgeAntiHealSec(state: GameState): number {
  return hasS2Relic(state, 'S2R-S04') ? 2 : 0;
}

/** S2R-S05 匠心重鑄: upgrades Sculptor's free floor draft from 3-pick-1 to 4-pick-1. */
export function getSculptorDraftChoiceCountWithRelic(state: GameState): number {
  return hasS2Relic(state, 'S2R-S05') ? 4 : 3;
}
