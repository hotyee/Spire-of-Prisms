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
} from './schools';
import { getSundialSlateCooldownMult } from './spire2-relics';
import type { GameState, GemTier, Tower } from './types';

function hasS2Relic(state: GameState, id: string): boolean {
  return state.relics.includes(id);
}

// =========================================================================
// 🏛️ Tinker (原典修補匠) — S2R-T01 .. S2R-T05
// =========================================================================

/** S2R-T01 校準規尺: +11% total damage per placed checkpoint. */
export function getRulerDamageMult(state: GameState): number {
  if (!hasS2Relic(state, 'S2R-T01')) return 1;
  return 1 + state.map.checkpoints.length * 0.11;
}

/** S2R-T02 雙重草圖: 2 free wall demolishes per floor. */
export function getSketchFreeDemolishPerFloor(state: GameState): number {
  return hasS2Relic(state, 'S2R-T02') ? 2 : 0;
}

/** S2R-T02 雙重草圖: +12G bonus on the first elastic Melt per floor. */
export function getSketchMeltBonusGold(state: GameState): number {
  return hasS2Relic(state, 'S2R-T02') ? 12 : 0;
}

/** Legacy helper kept for test compatibility; runtime S2R-T03 triggers on every flawless clear in spire.ts. */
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
  return { haste: 0.18, damage: 0.18 };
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

/** S2R-L01 高透光晶體: bounce damage bonus +45% -> +65% per refraction. */
export function getPrismLensBounceBonus(state: GameState): number {
  return hasS2Relic(state, 'S2R-L01') ? 0.65 : PRISM_LENS_BOUNCE_BONUS;
}

/** S2R-L02 環形折光鏡: max bounces 5 -> 7. */
export function getPrismLensMaxBounces(state: GameState): number {
  return hasS2Relic(state, 'S2R-L02') ? 7 : PRISM_LENS_MAX_BOUNCES;
}

/** S2R-L02 環形折光鏡: max distinct segment hits per enemy per shot 4 -> 6. */
export function getPrismLensMaxHitsPerEnemy(state: GameState): number {
  return hasS2Relic(state, 'S2R-L02') ? 6 : PRISM_LENS_MAX_HITS_PER_ENEMY;
}

/** S2R-L03 焦距脈衝: beam endpoint triggers a 1-hex pure-damage pulse (65% segment dmg). */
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
// 🔥 Ember Mortar (熔核砲匠) — S2R-E01 .. S2R-E05
// =========================================================================

/** S2R-E01 熔爐核心: ember crucible resonance bonus +24% -> +50%. */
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

/** S2R-E04 餘燼引信: ember crucible blasts apply/refresh 3.0s burn (15% baseDmg/s). */
export function hasEmberFuseRelic(state: GameState): boolean {
  return hasS2Relic(state, 'S2R-E04');
}

/** S2R-E05 灰燼震波: ember crucible blasts apply 1.5s slow (-20%, Boss -12%). */
export function hasAshShockwaveRelic(state: GameState): boolean {
  return hasS2Relic(state, 'S2R-E05');
}

// =========================================================================
// ⚡ Volt Conductor (雷脈導師) — S2R-V01 .. S2R-V05
// =========================================================================

/** S2R-V01 超導線圈: pylon arc relay damage bonus +28% -> +50% per pylon. */
export function getVoltConductorPylonBonus(state: GameState): number {
  return hasS2Relic(state, 'S2R-V01') ? 0.5 : VOLT_CONDUCTOR_PYLON_BONUS;
}

/** S2R-V02 高壓矩陣: post-pylon arc jump range 3 -> 4 hexes. */
export function getVoltConductorPylonRange(state: GameState): number {
  return hasS2Relic(state, 'S2R-V02') ? 4 : VOLT_CONDUCTOR_PYLON_RANGE;
}

/** S2R-V02 高壓矩陣: max pylon relays per chain 4 -> 6. */
export function getVoltConductorMaxPylonHops(state: GameState): number {
  return hasS2Relic(state, 'S2R-V02') ? 6 : VOLT_CONDUCTOR_MAX_PYLON_HOPS;
}

/** S2R-V03 避雷工坊: grants +1 extra arc_pylon card on each Act expansion. */
export function hasVoltConductorWorkshopRelic(state: GameState): boolean {
  return hasS2Relic(state, 'S2R-V03');
}

/** S2R-V04 電離餘震: pylon-relayed lightning hits add +0.12s stun (Boss +0.05s). */
export function hasIonAftershockRelic(state: GameState): boolean {
  return hasS2Relic(state, 'S2R-V04');
}

/** S2R-V05 雷網共振: yellow towers within 2 hexes of an arc_pylon gain +16% attack speed. */
export function hasStormGridHasteRelic(state: GameState): boolean {
  return hasS2Relic(state, 'S2R-V05');
}

// =========================================================================
// 🪨 Sculptor (萬象刻紋師 — 方案 B 空間石板專家) — S2R-S01 .. S2R-S05
// =========================================================================

/** S2R-S01 空間節拍 & S2R-B02 無盡日晷: pulsing path slate cooldown multiplier. */
export function getSpatialSlatePulseCooldownMult(state: GameState): number {
  const s01 = hasS2Relic(state, 'S2R-S01') ? 0.7 : 1.0;
  return s01 * getSundialSlateCooldownMult(state);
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
