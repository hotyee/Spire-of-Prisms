import { GEM_COLORS, POOL_LEVELS } from './data';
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

/** Spire 2.0: Streamlined 4-tier gem pool (replaces bloated 8-tier 30..420G pool). */
export const SPIRE2_POOL_LEVELS: readonly PoolLevelDef[] = [
  { level: 1, upgradeCost: 0, odds: [80, 20, 0, 0, 0] },
  { level: 2, upgradeCost: 25, odds: [40, 52, 8, 0, 0] },
  { level: 3, upgradeCost: 45, odds: [10, 60, 30, 0, 0] },
  { level: 4, upgradeCost: 70, odds: [0, 40, 48, 12, 0] },
];

export const SPIRE2_MAX_POOL_LEVEL = SPIRE2_POOL_LEVELS.length;

/** Sculptor counterpart to pool levels: Terrain Core Lv.1 -> Lv.4. */
export const SPIRE2_TERRAIN_CORE_COSTS: readonly number[] = [0, 25, 45, 70];
export const SPIRE2_MAX_TERRAIN_CORE_LEVEL = SPIRE2_TERRAIN_CORE_COSTS.length;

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
    name: '橙晶 · 烈焰爆燃',
    requiredPrimaries: ['red', 'yellow'],
    minTier: 3,
    colorHex: '#fb923c',
    summary: '範圍灼燒＋觸發毒爆／熱震傷害 +35%',
  },
  {
    id: 'green_blight',
    name: '綠晶 · 雷毒侵蝕',
    requiredPrimaries: ['blue', 'yellow'],
    minTier: 3,
    colorHex: '#4ade80',
    summary: '感電連鎖附帶腐蝕毒蝕與護甲剝離',
  },
  {
    id: 'purple_shatter',
    name: '紫晶 · 寒晶碎甲',
    requiredPrimaries: ['red', 'blue'],
    minTier: 3,
    colorHex: '#c084fc',
    summary: '凍結碎裂＋對高甲與 Boss 額外真傷',
  },
  {
    id: 'white_prism',
    name: '白光 · 稜鏡主宰',
    requiredPrimaries: ['red', 'yellow', 'blue'],
    minTier: 4,
    colorHex: '#f8fafc',
    summary: '全方向折光連鎖＋強化周圍 1 環地貌與石板',
  },
];

export function isSpire2Mode(state: GameState): boolean {
  return Boolean(state.spire2Mode);
}

/** Returns the active gem color pool: 3 primaries in Spire 2.0, 5 colors in legacy mode. */
export function getAvailablePoolColors(state: GameState): readonly GemColor[] {
  return isSpire2Mode(state) ? PRIMARY_GEM_COLORS : GEM_COLORS;
}

/** Returns the active pool-level table: 4 tiers in Spire 2.0, 8 tiers in legacy mode. */
export function getPoolTableForState(state: GameState): readonly PoolLevelDef[] {
  return isSpire2Mode(state) ? SPIRE2_POOL_LEVELS : POOL_LEVELS;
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

/** Returns the gold cost to upgrade Sculptor's Terrain Core (Lv.1 -> 4), or null if maxed/not applicable. */
export function getTerrainCoreUpgradeCost(state: GameState): number | null {
  if (!isSpire2Mode(state) || state.schoolId !== 'sculptor') return null;
  const lvl = state.terrainCoreLevel ?? 1;
  if (lvl >= SPIRE2_MAX_TERRAIN_CORE_LEVEL) return null;
  return SPIRE2_TERRAIN_CORE_COSTS[lvl] ?? null;
}

/** Damage/potency multiplier provided by Sculptor's Terrain Core level (Lv.1=1.0, Lv.4=1.60). */
export function getTerrainCoreMult(state: GameState): number {
  const lvl = state.terrainCoreLevel ?? 1;
  return 1 + Math.max(0, lvl - 1) * 0.2;
}

/** Upgrades Sculptor's Terrain Core by 1 level if affordable. */
export function upgradeTerrainCore(state: GameState): boolean {
  if (state.phase === 'VICTORY' || state.phase === 'DEFEAT') return false;
  const cost = getTerrainCoreUpgradeCost(state);
  if (cost === null || state.gold < cost) return false;
  state.gold -= cost;
  state.terrainCoreLevel = (state.terrainCoreLevel ?? 1) + 1;
  pushSound(state, 'awakening');
  return true;
}
