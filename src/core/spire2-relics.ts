import { hexDistance } from './hex';
import { getActiveSchoolId } from './schools';
import { withRng } from './state';
import { SPIRE2_RELICS_DATA, type Spire2RelicDef, type Spire2RelicPool } from '../data/spire-v2-schema';
import type { GameState, HexCoord } from './types';

export const SPIRE2_RELICS: readonly Spire2RelicDef[] = SPIRE2_RELICS_DATA.relics;
export const SPIRE2_RELIC_IDS: readonly string[] = SPIRE2_RELICS.map((r) => r.id);
export const SPIRE2_RELICS_BY_ID: Record<string, Spire2RelicDef> = Object.fromEntries(
  SPIRE2_RELICS.map((r) => [r.id, r]),
);

/**
 * Zero-dead-slot filter: returns only unowned Spire 2.0 relics eligible for the active school
 * and requested pool tier(s). Defaults to `['shared', 'school']`.
 */
export function getAvailableSpire2RelicIds(
  state: GameState,
  pools: readonly Spire2RelicPool[] = ['shared', 'school'],
): string[] {
  const school = getActiveSchoolId(state);
  const owned = new Set(state.relics);
  return SPIRE2_RELICS.filter((r) => {
    if (owned.has(r.id)) return false;
    if (!pools.includes(r.pool)) return false;
    if (r.pool === 'school' && r.schoolId !== school) return false;
    return true;
  }).map((r) => r.id);
}

/** Deterministically draws up to `count` distinct eligible Spire 2.0 relic IDs. */
export function drawSpire2RelicChoices(
  state: GameState,
  count: number,
  pools: readonly Spire2RelicPool[] = ['shared', 'school'],
): string[] {
  const pool = getAvailableSpire2RelicIds(state, pools);
  if (pool.length <= count) return pool;
  return withRng(state, (rng) => rng.sample(pool, count));
}

function hasS2Relic(state: GameState, id: string): boolean {
  return state.relics.includes(id);
}

// --- 12 Shared Relic Helpers (S2R-C01..C12) ---

/** S2R-C01 折角日晷: +18% vulnerability per 120° sharp turn (up to 5 stacks). */
export function getSharpTurnVulnBonus(state: GameState, sharpTurns: number): number {
  if (!hasS2Relic(state, 'S2R-C01') || sharpTurns <= 0) return 0;
  return Math.min(5, sharpTurns) * 0.18;
}

/** S2R-C02 裂隙測量儀: true if coord is within 2 hexes of start or goal gate. */
export function isNearGateBonusRange(state: GameState, coord: HexCoord): boolean {
  if (!hasS2Relic(state, 'S2R-C02')) return false;
  return (
    hexDistance(coord, state.map.start) <= 2 ||
    hexDistance(coord, state.map.goal) <= 2
  );
}

/** S2R-C03 拓荒羅盤: expands Act expansion draft from 3-pick-1 to 4-pick-1. */
export function getSpire2ExpansionOptionCount(state: GameState): number {
  return hasS2Relic(state, 'S2R-C03') ? 4 : 3;
}

/** S2R-C05 黃金砝碼: +12G interest if holding >= 60G at wave end. */
export function getGoldenWeightInterest(state: GameState): number {
  if (!hasS2Relic(state, 'S2R-C05')) return 0;
  return state.gold >= 60 ? 12 : 0;
}

/** Black market repair pack heal amount (Spire 2.0: +5 HP, reduced to +3 HP at Ascension 3+). */
export function getSpire2ShopHealAmount(state: GameState): number {
  return state.runConfig.ascension >= 3 ? 3 : 5;
}

/** Black market price multiplier (Ascension 4+: +20% surcharge). */
export function getBlackMarketPriceMult(state: GameState): number {
  return state.runConfig.ascension >= 4 ? 1.2 : 1;
}

/** S2R-C09 血色星軌: extra +15G on flawless wave clear. */
export function getFlawlessRelicExtraGold(state: GameState): number {
  return hasS2Relic(state, 'S2R-C09') ? 15 : 0;
}

/** S2R-C10 古塔拓印: halves Black Market spatial slate prices. */
export function getBlackMarketSlatePriceMult(state: GameState): number {
  return hasS2Relic(state, 'S2R-C10') ? 0.5 : 1;
}

/** Legacy alias for S2R-C10 price multiplier. */
export function getCopyCardPriceMult(state: GameState): number {
  return getBlackMarketSlatePriceMult(state);
}

/** S2R-C10 古塔拓印: +1 extra slate/terrain slot in black market. */
export function getBlackMarketExtraSlateCount(state: GameState): number {
  return hasS2Relic(state, 'S2R-C10') ? 1 : 0;
}

/** S2R-C11 蝕影標本: +1 maxHp (up to +6 per run) and +25G on elite/boss kill. */
export function applyEclipseSpecimenOnKill(
  state: GameState,
  isEliteOrBoss: boolean,
  alreadyGained: number,
): boolean {
  if (!hasS2Relic(state, 'S2R-C11') || !isEliteOrBoss) return false;
  state.gold += 25;
  if (alreadyGained < 6) {
    state.maxHp += 1;
    state.hp = Math.min(state.maxHp, state.hp + 1);
    return true;
  }
  return false;
}

/** S2R-C12 無垠邊界: +25% effect multiplier on outer ring hexes. */
export function getOuterRingEffectMult(state: GameState, isOuterRing: boolean): number {
  return hasS2Relic(state, 'S2R-C12') && isOuterRing ? 1.25 : 1;
}

// --- 4 Chapter Boss Sigil Helpers (S2R-B01..B04) ---

/** S2R-B01 裂光王冠: +35G at floor start; disables Black Market repair healing. */
export function getCrownFloorStartGold(state: GameState): number {
  return hasS2Relic(state, 'S2R-B01') ? 35 : 0;
}

export function isShopHealBlocked(state: GameState): boolean {
  return hasS2Relic(state, 'S2R-B01');
}

export function isCampfireHealBlocked(state: GameState): boolean {
  return isShopHealBlocked(state);
}

/** S2R-B02 無盡日晷: +40% altar slate potency, -20% path slate pulse cooldown; +18% enemy speed. */
export function getSundialAltarSlateMult(state: GameState): number {
  return hasS2Relic(state, 'S2R-B02') ? 1.4 : 1;
}

export function getSundialSlateCooldownMult(state: GameState): number {
  return hasS2Relic(state, 'S2R-B02') ? 0.8 : 1;
}

export function getSundialEnemySpeedMult(state: GameState): number {
  return hasS2Relic(state, 'S2R-B02') ? 1.18 : 1;
}

/** S2R-B03 碎塔者誓約: -3 maxHp immediately; +2 HP after each combat floor. */
export function applyShattererOathImmediate(state: GameState): void {
  if (!hasS2Relic(state, 'S2R-B03')) return;
  state.maxHp = Math.max(4, state.maxHp - 3);
  state.hp = Math.min(state.hp, state.maxHp);
}

export function applyShattererOathOnWaveClear(state: GameState): void {
  if (!hasS2Relic(state, 'S2R-B03')) return;
  state.hp = Math.min(state.maxHp, state.hp + 2);
}

/** S2R-B04 萬象折光體: removes school's primary downside; enemies gain +12 armor. */
export function hasOmniprismSigil(state: GameState): boolean {
  return hasS2Relic(state, 'S2R-B04');
}

export function getOmniprismEnemyArmorBonus(state: GameState): number {
  return hasS2Relic(state, 'S2R-B04') ? 12 : 0;
}
