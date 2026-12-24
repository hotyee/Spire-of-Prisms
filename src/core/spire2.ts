import { POOL_LEVELS } from './data';
import { pushSound } from './state';
import type { GameState, GemColor, GemTier } from './types';

export interface PoolLevelDef {
  level: number;
  upgradeCost: number;
  odds: readonly number[];
}

/**
 * Spire 2.0: Three primary colors (red / yellow / blue).
 * Fusing two primaries yields a secondary awakening; fusing all three yields White Prism.
 */
export const PRIMARY_GEM_COLORS: readonly GemColor[] = ['red', 'yellow', 'blue'];

/** Spire 2.0: Tighter starting HP chip (per Master Spec §2). */
export const SPIRE2_STARTING_HP = 15;
/** Spire 2.0: Flawless wave-clear bonus gold reward (per Master Spec §2). */
export const SPIRE2_FLAWLESS_GOLD = 15;

/** Spire 2.0: 3 Act-aligned auto-advancing gem pool tiers (Act 1 -> Lv.1, Act 2 -> Lv.2, Act 3 -> Lv.3). */
export const SPIRE2_POOL_LEVELS: readonly PoolLevelDef[] = [
  { level: 1, upgradeCost: 0, odds: [38, 48, 14, 0, 0] }, // Act 1: reliable T2/T3 & T3 socket unlock
  { level: 2, upgradeCost: 0, odds: [10, 58, 32, 0, 0] }, // Act 2: reliable T3 & ~42% T4 merge
  { level: 3, upgradeCost: 0, odds: [0, 32, 52, 16, 0] }, // Act 3: reliable T4 & ~20% T5+ merge
];

export const SPIRE2_MAX_POOL_LEVEL = SPIRE2_POOL_LEVELS.length;

/** Sculptor counterpart to pool levels: auto-advancing Terrain Core Lv.1 -> Lv.3 (Act 1..3). */
export const SPIRE2_TERRAIN_CORE_COSTS: readonly number[] = [0, 0, 0];
export const SPIRE2_MAX_TERRAIN_CORE_LEVEL = 3;

export type RefractionFormId =
  | 'red'
  | 'yellow'
  | 'blue'
  | 'orange_flare'
  | 'green_blight'
  | 'purple_shatter'
  | 'white_prism';

export interface RefractionRecipe {
  id: RefractionFormId;
  name: string;
  requiredPrimaries: readonly GemColor[];
  minTier: GemTier;
  colorHex: string;
  summary: string;
}

export const REFRACTION_RECIPES: readonly RefractionRecipe[] = [
  {
    id: 'orange_flare',
    name: '橙焰 · 易傷折光',
    requiredPrimaries: ['red', 'yellow'],
    minTier: 3,
    colorHex: '#fb923c',
    summary: '全命中施加易傷（承傷提高，依寶石總階強化）',
  },
  {
    id: 'green_blight',
    name: '翠毒 · 劇毒折光',
    requiredPrimaries: ['blue', 'yellow'],
    minTier: 3,
    colorHex: '#4ade80',
    summary: '全命中疊加真傷劇毒並壓制回血（依塔傷與寶石總階強化）',
  },
  {
    id: 'purple_shatter',
    name: '紫晶 · 破甲折光',
    requiredPrimaries: ['red', 'blue'],
    minTier: 3,
    colorHex: '#c084fc',
    summary: '全命中大幅破甲（依寶石總階強化）',
  },
  {
    id: 'white_prism',
    name: '白光 · 稜鏡主宰',
    requiredPrimaries: ['red', 'yellow', 'blue'],
    minTier: 4,
    colorHex: '#f8fafc',
    summary: '全命中同時觸發燃燒＋停頓＋緩速＋易傷＋破甲＋中毒',
  },
];

export function isSpire2Mode(_state: GameState): boolean {
  return true;
}

/** Returns the active gem color pool: 3 primaries in Spire 2.0, 5 colors in legacy mode. */
export function getAvailablePoolColors(_state: GameState): readonly GemColor[] {
  return PRIMARY_GEM_COLORS;
}

/** Returns the active pool-level table: 3 Act tiers in Spire 2.0, 8 tiers in legacy mode. */
export function getPoolTableForState(state: GameState): readonly PoolLevelDef[] {
  return state.spire2Mode ? SPIRE2_POOL_LEVELS : POOL_LEVELS;
}

/** Resolves the optical Refraction Form from a tower's primary color + socketed colors + tier. */
export function resolveRefractionForm(
  colors: readonly GemColor[],
  tier: GemTier,
): RefractionRecipe | null {
  const present = new Set(colors);
  const hasR = present.has('red');
  const hasY = present.has('yellow');
  const hasB = present.has('blue');

  if (hasR && hasY && hasB && tier >= 4) {
    return REFRACTION_RECIPES[3]!;
  }
  if (tier >= 3) {
    if (hasR && hasY) return REFRACTION_RECIPES[0]!;
    if (hasB && hasY) return REFRACTION_RECIPES[1]!;
    if (hasR && hasB) return REFRACTION_RECIPES[2]!;
  }
  return null;
}

/** Terrain Core now auto-advances with each Act (Lv.1 -> Lv.3); manual upgrades are removed. */
export function getTerrainCoreUpgradeCost(_state: GameState): number | null {
  return null;
}

/** Damage/potency multiplier provided by Sculptor's Terrain Core level (Lv.1=1.40, Lv.2=1.55, Lv.3=1.70). */
export function getTerrainCoreMult(state: GameState): number {
  const lvl = state.terrainCoreLevel ?? 1;
  return 1.4 + Math.max(0, lvl - 1) * 0.15;
}

/** Disabled: Terrain Core auto-advances on Act expansion. */
export function upgradeTerrainCore(_state: GameState): boolean {
  return false;
}

// --- M8-B: Act pacing, Flawless Bonus & Melt ---

export const SPIRE2_FLOORS_PER_ACT = 7;
export const SPIRE2_MELT_GOLD_PER_GEM = 4;

/** Grants +15G flawless bonus when a Spire 2.0 combat wave ends without losing HP. */
export function grantFlawlessWaveBonus(state: GameState): boolean {
  if (state.waveStartHp === undefined || state.hp < state.waveStartHp) return false;
  state.gold += SPIRE2_FLAWLESS_GOLD;
  pushSound(state, 'merge');
  return true;
}
