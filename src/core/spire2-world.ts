import { hexKey, hexNeighbors } from './hex';
import type { GameState, HexCoord, RunicSlateId, SchoolId } from './types';

// --- 1. 10 Dual-Mode Resonance Slates (Spire 2.0 Overhaul) ---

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
    name: '⚡ 異常共鳴石板',
    towerEffect: null,
    terrainEffect: '標記敵人 4s，每帶 1 種異常承受所有傷害 +12%（上限 +60%）',
    sculptorAllowed: true,
  },
  slate2_catalyze: {
    id: 'slate2_catalyze',
    category: 'path',
    name: '🔥 異常催化石板',
    towerEffect: null,
    terrainEffect: '引爆 40% 剩餘劇毒＋燃燒（真傷＋1 格 50% 濺射）並刷新時間（CD 2.5s）；無異常則疊 2 層劇毒',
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
    name: '🔨 破甲石板',
    towerEffect: null,
    terrainEffect: '踩過 4s 護甲 -40；若已破甲再踏入觸發碎甲真傷',
    sculptorAllowed: true,
  },
  slate2_rift_amp: {
    id: 'slate2_rift_amp',
    category: 'path',
    name: '裂谷倍增石板',
    towerEffect: null,
    terrainEffect: '依敵人已踏過地貌／融合層數（上限 8），額外 +15%/層 地形處決傷',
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
    terrainEffect: '【脈動碑】鄰環敵人受緩速／凍結／停頓時追加 35% 餘震傷',
    sculptorAllowed: true,
  },
  slate2_purity: {
    id: 'slate2_purity',
    category: 'altar',
    name: '💠 純度增幅板',
    towerEffect: '僅純單色塔生效，視為額外多鑲嵌 1 顆同階本色輔助',
    terrainEffect: '（刻紋師池排除）',
    sculptorAllowed: false,
  },
  slate2_echo: {
    id: 'slate2_echo',
    category: 'altar',
    name: '⛓️ 共振擴散板',
    towerEffect: '直擊對 1 名鄰敵折射 35% 傷',
    terrainEffect: '【擴散碑】鄰環地貌傷 +25% 並對 1 名鄰敵折射 45%',
    sculptorAllowed: true,
  },
  slate2_axis: {
    id: 'slate2_axis',
    category: 'altar',
    name: '🪞 折光樞紐板',
    towerEffect: '每鄰接 1 座塔／戰術建築 +12% 傷（上限 +36%）',
    terrainEffect: '【樞紐碑】鄰環每格融合地形／路徑石板 +15% 地貌傷（上限 +60%）',
    sculptorAllowed: true,
  },
};

export const DUAL_SLATE_IDS: readonly DualSlateId[] = Object.keys(DUAL_SLATE_DEFS) as DualSlateId[];

const LEGACY_TO_DUAL_SLATE: Record<RunicSlateId, DualSlateId> = {
  slate_vuln: 'slate2_vuln',
  slate_catalyze: 'slate2_catalyze',
  slate_alchemy: 'slate2_alchemy',
  slate_shatter: 'slate2_shatter',
  slate_rift_amp: 'slate2_rift_amp',
  slate_sniper: 'slate2_sniper',
  slate_path_haste: 'slate2_haste',
  slate_purity: 'slate2_purity',
  slate_echo: 'slate2_echo',
  slate_axis: 'slate2_axis',
};

/** Returns school-appropriate slate name and effect copy (tower copy for gem schools, monolith/path copy for Sculptor). */
export function getSlateDisplayForSchool(
  slateId: RunicSlateId,
  schoolId: SchoolId,
): { name: string; description: string } {
  const def = DUAL_SLATE_DEFS[LEGACY_TO_DUAL_SLATE[slateId]];
  if (schoolId === 'sculptor') {
    return { name: def.name, description: def.terrainEffect };
  }
  return {
    name: def.name,
    description: def.towerEffect ?? def.terrainEffect,
  };
}

/** Returns dual-mode slates legal for the given school (excludes tower-only for Sculptor and Sculptor-only for others). */
export function getAvailableDualSlatesForSchool(schoolId: SchoolId): DualSlateDef[] {
  return DUAL_SLATE_IDS.map((id) => DUAL_SLATE_DEFS[id]).filter((s) =>
    schoolId === 'sculptor' ? s.sculptorAllowed : !s.sculptorOnly,
  );
}

// --- 2. Merge Refraction Pulse & Unified Tier II Terrain Fusion ---

export type FusedTerrainKind = 'magma_core' | 'stasis_bog' | 'steam_vent';

export const FUSED_TERRAIN_META: Record<FusedTerrainKind, { name: string; summary: string }> = {
  magma_core: { name: '🌋 星核岩漿', summary: '1.5× 地形火傷＋強易傷 4s (+30%)＋強燃燒' },
  stasis_bog: { name: '🟣 時滯沼澤', summary: '緩速 40%＋2 層劇毒＋延長既有異常 1s' },
  steam_vent: { name: '💨 蒸汽裂口', summary: '踏入觸發熱震真傷＋1 格濺射＋易傷 3s（CD 2s）' },
};

/** Read-only preview of what Tier II terrain fusion would occur if `placedKind` is placed at `coord`. */
export function previewTerrainFusion(
  state: GameState,
  coord: HexCoord,
  placedKind: 'lava' | 'mire',
): { result: FusedTerrainKind; partners: HexCoord[] } | null {
  let result: FusedTerrainKind | null = null;
  const partners: HexCoord[] = [];
  for (const n of hexNeighbors(coord)) {
    const nKind = state.terrain?.[hexKey(n)];
    if (nKind !== 'lava' && nKind !== 'mire') continue;
    partners.push(n);
    const fused: FusedTerrainKind =
      placedKind !== nKind ? 'steam_vent' : placedKind === 'lava' ? 'magma_core' : 'stasis_bog';
    if (!result || fused === 'steam_vent') {
      result = fused;
    }
  }
  return result ? { result, partners } : null;
}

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
