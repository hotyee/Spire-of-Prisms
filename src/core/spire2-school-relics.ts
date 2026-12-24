import {
  EMBER_MORTAR_CRUCIBLE_BONUS,
  EMBER_MORTAR_MAX_CHAINS,
  EMBER_MORTAR_MAX_HITS_PER_ENEMY,
  PRISM_LENS_BOUNCE_BONUS,
  PRISM_LENS_MAX_BOUNCES,
  PRISM_LENS_MAX_HITS_PER_ENEMY,
  VOLT_CONDUCTOR_MAX_PYLON_HOPS,
  VOLT_CONDUCTOR_PYLON_BONUS,
  VOLT_CONDUCTOR_PYLON_RANGE,
  SCULPTOR_BOSS_BURN_PCT,
  SCULPTOR_RESONANCE_MAX_STACKS,
  SCULPTOR_RESONANCE_PER_STACK,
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

/** S2R-T02 雙重草圖: +12G bonus on the first elastic Melt per floor. */
export function getSketchMeltBonusGold(state: GameState): number {
  return hasS2Relic(state, 'S2R-T02') ? 12 : 0;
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

/** S2R-T05 黃金準線: upgrades the lowest-tier tower by +1 tier (max 5). */
export function upgradeLowestTierTower(state: GameState): Tower | null {
  if (!hasS2Relic(state, 'S2R-T05')) return null;
  const eligible = state.towers
    .filter((t) => t.tier < 5)
    .sort((a, b) => a.tier - b.tier || a.id - b.id);
  const target = eligible[0];
  if (!target) return null;
  target.tier = (target.tier + 1) as GemTier;
  return target;
}

// =========================================================================
// 🔷 Prism Lens (折光稜鏡師) — S2R-L01 .. S2R-L05
// =========================================================================

/** S2R-L01 高透光晶體: bounce damage bonus +25% -> +40% per refraction. */
export function getPrismLensBounceBonus(state: GameState): number {
  return hasS2Relic(state, 'S2R-L01') ? 0.4 : PRISM_LENS_BOUNCE_BONUS;
}

/** S2R-L02 環形折光鏡: max bounces 4 -> 6. */
export function getPrismLensMaxBounces(state: GameState): number {
  return hasS2Relic(state, 'S2R-L02') ? 6 : PRISM_LENS_MAX_BOUNCES;
}

/** S2R-L02 環形折光鏡: max distinct segment hits per enemy per shot 3 -> 5. */
export function getPrismLensMaxHitsPerEnemy(state: GameState): number {
  return hasS2Relic(state, 'S2R-L02') ? 5 : PRISM_LENS_MAX_HITS_PER_ENEMY;
}

/** S2R-L03 焦距脈衝: beam endpoint triggers a 1-hex pure-damage pulse (45% segment dmg). */
export function hasPrismLensEndpointPulse(state: GameState): boolean {
  return hasS2Relic(state, 'S2R-L03');
}

/** S2R-L04 雙向光軸: bounced segments (bounceIndex >= 1) apply 2s Vulnerable to elites/bosses. */
export function hasPrismLensBounceVuln(state: GameState): boolean {
  return hasS2Relic(state, 'S2R-L04');
}

/** S2R-L05 稜鏡工坊: grants +1 extra ancient_prism card on each Act expansion. */
export function hasPrismLensWorkshopRelic(state: GameState): boolean {
  return hasS2Relic(state, 'S2R-L05');
}

// =========================================================================
// 🔥 Ember Mortar (熔核砲匠) — S2R-E01 .. S2R-E03
// =========================================================================

/** S2R-E01 熔爐核心: ember crucible resonance bonus +30% -> +50%. */
export function getEmberCrucibleBonus(state: GameState): number {
  return hasS2Relic(state, 'S2R-E01') ? 0.5 : EMBER_MORTAR_CRUCIBLE_BONUS;
}

/** S2R-E02 連環火藥: max crucible chain count 3 -> 5. */
export function getEmberMortarMaxChains(state: GameState): number {
  return hasS2Relic(state, 'S2R-E02') ? 5 : EMBER_MORTAR_MAX_CHAINS;
}

/** S2R-E02 連環火藥: max crucible resonance hits per enemy per shot 2 -> 3. */
export function getEmberMortarMaxHitsPerEnemy(state: GameState): number {
  return hasS2Relic(state, 'S2R-E02') ? 3 : EMBER_MORTAR_MAX_HITS_PER_ENEMY;
}

/** S2R-E03 鑄造工坊: grants +1 extra ember_crucible card on each Act expansion. */
export function hasEmberMortarWorkshopRelic(state: GameState): boolean {
  return hasS2Relic(state, 'S2R-E03');
}

// =========================================================================
// ⚡ Volt Conductor (雷脈導師) — S2R-V01 .. S2R-V03
// =========================================================================

/** S2R-V01 超導線圈: pylon arc relay damage bonus +20% -> +35% per pylon. */
export function getVoltConductorPylonBonus(state: GameState): number {
  return hasS2Relic(state, 'S2R-V01') ? 0.35 : VOLT_CONDUCTOR_PYLON_BONUS;
}

/** S2R-V02 高壓矩陣: post-pylon arc jump range 3 -> 4 hexes. */
export function getVoltConductorPylonRange(state: GameState): number {
  return hasS2Relic(state, 'S2R-V02') ? 4 : VOLT_CONDUCTOR_PYLON_RANGE;
}

/** S2R-V02 高壓矩陣: max pylon relays per chain 3 -> 5. */
export function getVoltConductorMaxPylonHops(state: GameState): number {
  return hasS2Relic(state, 'S2R-V02') ? 5 : VOLT_CONDUCTOR_MAX_PYLON_HOPS;
}

/** S2R-V03 避雷工坊: grants +1 extra arc_pylon card on each Act expansion. */
export function hasVoltConductorWorkshopRelic(state: GameState): boolean {
  return hasS2Relic(state, 'S2R-V03');
}

// =========================================================================
// 🪨 Sculptor (萬象刻紋師 — 方案 B 空間石板專家) — S2R-S01 .. S2R-S05
// =========================================================================

/** S2R-S01 空間節拍: pulsing path slate cooldown multiplier (0.7x = -30%). */
export function getSpatialSlatePulseCooldownMult(state: GameState): number {
  return hasS2Relic(state, 'S2R-S01') ? 0.7 : 1.0;
}

/** S2R-S02 重力衝擊: repulse/vortex also applies 0.6s stun. */
export function hasGravityShockRelic(state: GameState): boolean {
  return hasS2Relic(state, 'S2R-S02');
}

/** S2R-S03 萬象刻紋: +6% global tower haste per distinct slate ID placed on board (cap +36%). */
export function getDistinctSlateHasteBonus(state: GameState): number {
  if (!hasS2Relic(state, 'S2R-S03') || !state.slates) return 0;
  const distinct = new Set(Object.values(state.slates)).size;
  return Math.min(0.36, distinct * 0.06);
}

/** S2R-S04 禁療失衡: 3.0s anti-heal duration on Boss/Elite during spatial imbalance. */
export function getSpatialImbalanceAntiHealSec(state: GameState): number {
  return hasS2Relic(state, 'S2R-S04') ? 3.0 : 0;
}

/** S2R-S05 匠心重鑄: upgrades Sculptor's bonus slate draft from 3-pick-1 to 4-pick-1. */
export function getSculptorDraftChoiceCountWithRelic(state: GameState): number {
  return hasS2Relic(state, 'S2R-S05') ? 4 : 3;
}

/** Legacy exports kept compile-safe until PR-2 cleans up unused references. */
export function getSculptorResonanceCapWithRelic(state: GameState): number {
  return hasS2Relic(state, 'S2R-S01') ? 35 : SCULPTOR_RESONANCE_MAX_STACKS;
}
export function getSculptorResonancePerStackWithRelic(state: GameState): number {
  return hasS2Relic(state, 'S2R-S01') ? 0.3 : SCULPTOR_RESONANCE_PER_STACK;
}
export function hasTerrainSpreadRelic(_state: GameState): boolean {
  return false;
}
export function getFusedTerrainDamageMult(_state: GameState): number {
  return 1;
}
export function getExtraCheckpointTrueDmgPct(_state: GameState, _checkpointIndex: number): number {
  return 0;
}
export function getSculptorBossBurnPctWithRelic(_state: GameState): number {
  return SCULPTOR_BOSS_BURN_PCT;
}
export function getTitanForgeAntiHealSec(state: GameState): number {
  return getSpatialImbalanceAntiHealSec(state);
}
