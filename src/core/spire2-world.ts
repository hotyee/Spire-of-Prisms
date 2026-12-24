import { hexKey, hexNeighbors } from './hex';
import type { GameState, HexCoord, SchoolId } from './types';

// --- 1. 10 Dual-Mode Resonance Slates (Spire 2.0 Master Spec §3.2) ---

export type DualSlateId =
  | 'slate2_vuln'
  | 'slate2_catalyze'
  | 'slate2_alchemy'
  | 'slate2_shatter'
  | 'slate2_rift_amp'
  | 'slate2_sniper'
  | 'slate2_haste'
  | 'slate2_purity'
  | 'slate2_echo'
  | 'slate2_axis';

export interface DualSlateDef {
  id: DualSlateId;
  category: 'path' | 'altar';
  name: string;
  towerEffect: string | null;
  terrainEffect: string;
  sculptorAllowed: boolean;
  sculptorOnly?: boolean;
}

export const DUAL_SLATE_DEFS: Record<DualSlateId, DualSlateDef> = {
  slate2_vuln: {
    id: 'slate2_vuln',
    category: 'path',
    name: '⚡ 易傷石板',
    towerEffect: null,
    terrainEffect: '踏過 3.5s 承受所有傷害 +35%',
    sculptorAllowed: true,
  },
  slate2_catalyze: {
    id: 'slate2_catalyze',
    category: 'path',
    name: '☠️ 劇毒催化石板',
    towerEffect: null,
    terrainEffect: '無毒時疊 2 層劇毒；有毒時引爆 40% 剩餘毒傷＋補 1 層（CD 2.5s）',
    sculptorAllowed: true,
  },
  slate2_alchemy: {
    id: 'slate2_alchemy',
    category: 'path',
    name: '💰 煉金石板',
    towerEffect: null,
    terrainEffect: '此格或鄰格擊殺 +4G',
    sculptorAllowed: true,
  },
  slate2_shatter: {
    id: 'slate2_shatter',
    category: 'path',
    name: '🌀 緩速石板',
    towerEffect: null,
    terrainEffect: '施加 3s 強效緩速 45%',
    sculptorAllowed: true,
  },
  slate2_rift_amp: {
    id: 'slate2_rift_amp',
    category: 'path',
    name: '裂谷倍增板',
    towerEffect: null,
    terrainEffect: '依敵人已踏過地貌／融合層數（上限 6），額外 +15%/層 地形傷',
    sculptorAllowed: true,
    sculptorOnly: true,
  },
  slate2_sniper: {
    id: 'slate2_sniper',
    category: 'altar',
    name: '🎯 重砲狙擊板',
    towerEffect: '射程 +2、傷 +40%、速 -15%',
    terrainEffect: '（刻紋師池排除）',
    sculptorAllowed: false,
  },
  slate2_haste: {
    id: 'slate2_haste',
    category: 'altar',
    name: '🛣️ 鄰路加速板',
    towerEffect: '鄰近每 1 格路徑 +14% 攻速',
    terrainEffect: '放大鄰近 1 環地貌與石板傷 +25%',
    sculptorAllowed: true,
  },
  slate2_purity: {
    id: 'slate2_purity',
    category: 'altar',
    name: '💠 三色純度板',
    towerEffect: '視為額外多鑲嵌 1 顆同色輔助',
    terrainEffect: '（刻紋師池排除）',
    sculptorAllowed: false,
  },
  slate2_echo: {
    id: 'slate2_echo',
    category: 'altar',
    name: '⛓️ 共振擴散板',
    towerEffect: '直擊對 1 名鄰敵折射 35% 傷',
    terrainEffect: '放大周圍 1 環地貌／陷阱傷 +35%',
    sculptorAllowed: true,
  },
  slate2_axis: {
    id: 'slate2_axis',
    category: 'altar',
    name: '🪞 折光樞紐板',
    towerEffect: '每鄰接 1 座塔／戰術建築 +12% 傷（上限 +36%）',
    terrainEffect: '鄰近 1 環地貌傷 +20% 並對 1 名鄰敵折射 40%',
    sculptorAllowed: true,
  },
};

export const DUAL_SLATE_IDS: readonly DualSlateId[] = Object.keys(DUAL_SLATE_DEFS) as DualSlateId[];

/** Returns dual-mode slates legal for the given school (excludes tower-only for Sculptor and Sculptor-only for others). */
export function getAvailableDualSlatesForSchool(schoolId: SchoolId): DualSlateDef[] {
  return DUAL_SLATE_IDS.map((id) => DUAL_SLATE_DEFS[id]).filter((s) =>
    schoolId === 'sculptor' ? s.sculptorAllowed : !s.sculptorOnly,
  );
}

// --- 2. 4 Cross-Terrain Reactions (Spire 2.0 Master Spec §3.2) ---

export type TerrainReactionId = 'thermal_shock' | 'venom_flare' | 'cryo_shatter' | 'astral_chain';

export interface TerrainReactionResult {
  id: TerrainReactionId;
  bonusTrueDamage: number;
  armorShred: number;
  splashRadius: number;
  chainTargets: number;
}

/** Resolves a deterministic cross-terrain reaction from active status flags & hex tile features. */
export function resolveTerrainReaction(params: {
  hasLavaOrMagma: boolean;
  hasMireOrStasis: boolean;
  hasSteamVent: boolean;
  hasPlateau: boolean;
  hasPrismOrAxis: boolean;
  isChilled: boolean;
  isFrozen?: boolean;
  isPoisoned: boolean;
  isBurning?: boolean;
  isShocked?: boolean;
  isVuln?: boolean;
  maxHp: number;
  isBoss: boolean;
}): TerrainReactionResult | null {
  const {
    hasLavaOrMagma,
    hasMireOrStasis,
    hasSteamVent,
    hasPlateau,
    hasPrismOrAxis,
    isChilled,
    isFrozen = false,
    isPoisoned,
    isBurning = false,
    isShocked = false,
    isVuln = false,
    maxHp,
    isBoss,
  } = params;

  if ((isChilled || isFrozen) && (hasPlateau || hasSteamVent)) {
    return {
      id: 'cryo_shatter',
      bonusTrueDamage: Math.round(Math.min(isBoss ? 1500 : maxHp, Math.max(30, maxHp * 0.05))),
      armorShred: 0,
      splashRadius: 0,
      chainTargets: 0,
    };
  }
  if (hasSteamVent || (hasLavaOrMagma && (isChilled || hasMireOrStasis))) {
    return {
      id: 'thermal_shock',
      bonusTrueDamage: Math.round(Math.min(isBoss ? 1200 : 400, Math.max(24, maxHp * 0.04))),
      armorShred: 0,
      splashRadius: 0,
      chainTargets: 0,
    };
  }
  if (isPoisoned && (hasLavaOrMagma || isBurning)) {
    return {
      id: 'venom_flare',
      bonusTrueDamage: Math.round(Math.min(isBoss ? 1000 : 350, Math.max(20, maxHp * 0.035))),
      armorShred: 0,
      splashRadius: 1,
      chainTargets: 0,
    };
  }
  if ((isVuln || isShocked) && hasPrismOrAxis) {
    return {
      id: 'astral_chain',
      bonusTrueDamage: Math.round(Math.min(isBoss ? 800 : 280, Math.max(18, maxHp * 0.03))),
      armorShred: 0,
      splashRadius: 0,
      chainTargets: 2,
    };
  }
  return null;
}

// --- 3. Merge Refraction Pulse & Sculptor Tier II Terrain Fusion ---

export type FusedTerrainKind = 'magma_core' | 'stasis_bog' | 'steam_vent';

export const FUSED_TERRAIN_META: Record<FusedTerrainKind, { name: string; summary: string }> = {
  magma_core: { name: '🌋 星核岩漿', summary: '1.5× 地形傷＋強易傷 4s' },
  stasis_bog: { name: '🟣 時滯沼澤', summary: '0.85× 地形傷＋緩速 40%＋多層劇毒' },
  steam_vent: { name: '💨 蒸汽裂口', summary: '1.15× 地形傷＋鄰格 60% 濺射真傷＋熱震易傷' },
};

/** Marks all 1-ring adjacent hexes around a merged tower as charged (+30% next wave). */
export function applyMergeRefractionPulse(state: GameState, center: HexCoord): number {
  if (!state.pulsedHexes) state.pulsedHexes = [];
  const seen = new Set(state.pulsedHexes);
  let added = 0;
  for (const n of hexNeighbors(center)) {
    const k = hexKey(n);
    if (!seen.has(k)) {
      seen.add(k);
      state.pulsedHexes.push(k);
      added++;
    }
  }
  return added;
}

/**
 * Checks all adjacent tiles when `lava` or `mire` is placed.
 * Every matching/complementary neighbor fuses into Tier II terrain (`magma_core`, `stasis_bog`, `steam_vent`).
 * If multiple fusion kinds occur around `coord`, `steam_vent` takes precedence on `coord`.
 */
export function tryFuseAdjacentTerrain(
  state: GameState,
  coord: HexCoord,
  placedKind: 'lava' | 'mire',
): FusedTerrainKind | null {
  if (!state.fusedTerrain) state.fusedTerrain = {};
  const placedKey = hexKey(coord);
  let placedFused: FusedTerrainKind | null = null;
  for (const n of hexNeighbors(coord)) {
    const nKey = hexKey(n);
    const nKind = state.terrain?.[nKey];
    if (nKind !== 'lava' && nKind !== 'mire') continue;
    const fused: FusedTerrainKind =
      placedKind !== nKind ? 'steam_vent' : placedKind === 'lava' ? 'magma_core' : 'stasis_bog';
    if (state.fusedTerrain[nKey] !== 'steam_vent' || fused === 'steam_vent') {
      state.fusedTerrain[nKey] = fused;
    }
    if (!placedFused || fused === 'steam_vent') {
      placedFused = fused;
    }
  }
  if (placedFused) {
    state.fusedTerrain[placedKey] = placedFused;
  }
  return placedFused;
}

/**
 * Removes orphan `fusedTerrain` entries whose underlying tile is no longer `lava`/`mire`
 * or that no longer have any adjacent `lava`/`mire` neighbor.
 */
export function pruneOrphanFusions(state: GameState): void {
  if (!state.fusedTerrain) return;
  for (const k of Object.keys(state.fusedTerrain)) {
    const t = state.terrain?.[k];
    if (t !== 'lava' && t !== 'mire') {
      delete state.fusedTerrain[k];
    }
  }
  for (const k of Object.keys(state.fusedTerrain)) {
    const [q, r] = k.split(',').map(Number);
    const hasAdj = hexNeighbors({ q: q!, r: r! }).some((n) => {
      const nt = state.terrain?.[hexKey(n)];
      return nt === 'lava' || nt === 'mire';
    });
    if (!hasAdj) {
      delete state.fusedTerrain[k];
    }
  }
}
