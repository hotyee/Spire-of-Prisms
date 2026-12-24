import { hexKey, hexNeighbors } from './hex';
import type { GameState, HexCoord, SchoolId } from './types';

// --- 1. 11 Zero-Damage Spatial Slates (Unified across all 6 schools) ---

export type DualSlateId =
  | 'slate2_repulse'
  | 'slate2_vortex'
  | 'slate2_stasis'
  | 'slate2_bend'
  | 'slate2_alchemy'
  | 'slate2_haste'
  | 'slate2_sniper'
  | 'slate2_solo'
  | 'slate2_axis'
  | 'slate2_purity'
  | 'slate2_prism_amp';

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
  slate2_repulse: {
    id: 'slate2_repulse',
    category: 'path',
    name: '💨 震盪回推板',
    towerEffect: null,
    terrainEffect: '每 3.5s 脈衝將格上敵人沿路徑回推 2 格（Boss 退 1 格，單怪 5s 抗推保護）',
    sculptorAllowed: true,
  },
  slate2_vortex: {
    id: 'slate2_vortex',
    category: 'path',
    name: '🧲 奇點聚怪板',
    towerEffect: null,
    terrainEffect: '每 4.0s 脈衝吸聚周圍 2 格敵人至中心並定身 0.6s（單怪 5s 保護）',
    sculptorAllowed: true,
  },
  slate2_stasis: {
    id: 'slate2_stasis',
    category: 'path',
    name: '⏳ 凝時沙漏板',
    towerEffect: null,
    terrainEffect: '敵人於格上時凍結所有寶石異常計時，踏入延長既有異常 +2.0s（上限 6s，CD 4s）',
    sculptorAllowed: true,
  },
  slate2_bend: {
    id: 'slate2_bend',
    category: 'path',
    name: '📐 急彎失衡板',
    towerEffect: null,
    terrainEffect: '敵人於此格轉彎（60°／120° 折角）時失衡 3.5s，承受寶石塔傷 +40%（直走無效）',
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
  slate2_haste: {
    id: 'slate2_haste',
    category: 'altar',
    name: '🛣️ 鄰路加速板',
    towerEffect: '鄰近每 1 格路徑攻速 +15%（最高 +90%）',
    terrainEffect: '鄰近每 1 格路徑攻速 +15%（最高 +90%）',
    sculptorAllowed: true,
  },
  slate2_sniper: {
    id: 'slate2_sniper',
    category: 'altar',
    name: '🎯 遠距狙擊板',
    towerEffect: '射程 +2，距目標 >1 格每格傷 +10%（上限 +60%）',
    terrainEffect: '射程 +2，距目標 >1 格每格傷 +10%（上限 +60%）',
    sculptorAllowed: true,
  },
  slate2_solo: {
    id: 'slate2_solo',
    category: 'altar',
    name: '🏝️ 孤島獨行板',
    towerEffect: '周圍 1 環無其他塔時傷 +45%、攻速 +15%',
    terrainEffect: '周圍 1 環無其他塔時傷 +45%、攻速 +15%',
    sculptorAllowed: true,
  },
  slate2_axis: {
    id: 'slate2_axis',
    category: 'altar',
    name: '🪞 鄰塔共振板',
    towerEffect: '每鄰接 1 座塔／戰術建築傷 +15%（上限 +45%）；滿 3 鄰射程 +1',
    terrainEffect: '每鄰接 1 座塔／戰術建築傷 +15%（上限 +45%）；滿 3 鄰射程 +1',
    sculptorAllowed: true,
  },
  slate2_purity: {
    id: 'slate2_purity',
    category: 'altar',
    name: '💠 純度共鳴板',
    towerEffect: '僅純單色塔生效，視為額外多鑲嵌 1 顆同階本色輔助',
    terrainEffect: '僅純單色塔生效，視為額外多鑲嵌 1 顆同階本色輔助',
    sculptorAllowed: true,
  },
  slate2_prism_amp: {
    id: 'slate2_prism_amp',
    category: 'altar',
    name: '🌈 稜鏡增幅板',
    towerEffect: '每含 1 種不同顏色（主塔＋輔助）傷 +18%（上限 +54%）',
    terrainEffect: '每含 1 種不同顏色（主塔＋輔助）傷 +18%（上限 +54%）',
    sculptorAllowed: true,
  },
};

export const DUAL_SLATE_IDS: readonly DualSlateId[] = Object.keys(DUAL_SLATE_DEFS) as DualSlateId[];

/** All 11 zero-damage spatial slates are legal for all 6 schools. */
export function getAvailableDualSlatesForSchool(_schoolId: SchoolId): DualSlateDef[] {
  return DUAL_SLATE_IDS.map((id) => DUAL_SLATE_DEFS[id]);
}

// --- 2. Merge Refraction Pulse & Legacy Fused Terrain Helpers ---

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
