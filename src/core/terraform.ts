import { SPIRE_DATA } from './data';
import { axialToUnitPixel, findFullPath, hexDistance, hexEquals, hexKey } from './hex';
import {
  pruneOrphanFusions,
  tryFuseAdjacentTerrain,
} from './spire2-world';
import { getActiveWarpPair, pushSound, pushVisual, recomputePath, withRng } from './state';
import type {
  GameState,
  HexCoord,
  RunicSlateId,
  TerraformCard,
  TerraformCardKind,
} from './types';

export interface RunicSlateMeta {
  id: RunicSlateId;
  category: 'path' | 'altar';
  name: string;
  badge: string;
  color: string;
  description: string;
}

export const RUNIC_SLATE_META: Record<RunicSlateId, RunicSlateMeta> = SPIRE_DATA.runicSlates;

export const RUNIC_SLATE_IDS: readonly RunicSlateId[] = Object.keys(RUNIC_SLATE_META) as RunicSlateId[];

export function isAltarSlate(slateId: RunicSlateId | undefined): boolean {
  return Boolean(slateId && RUNIC_SLATE_META[slateId]?.category === 'altar');
}

export function isPathSlate(slateId: RunicSlateId | undefined): boolean {
  return Boolean(slateId && RUNIC_SLATE_META[slateId]?.category === 'path');
}

export function isSlateAllowedForState(_state: GameState, slateId: RunicSlateId): boolean {
  return Boolean(RUNIC_SLATE_META[slateId]);
}

export function createTerraformCard(
  state: GameState,
  kind: TerraformCardKind,
  opts?: { slateId?: RunicSlateId },
): TerraformCard {
  const uid = `tf_${state.nextEntityId++}`;
  if (kind === 'checkpoint') {
    return {
      uid,
      kind: 'checkpoint',
      name: '★ 中繼點',
      badge: '★',
      description: '純路徑折返中繼點，可自由插入怪物行進順序，無數量上限。',
      charges: 1,
    };
  }
  if (kind === 'slate') {
    const slateId =
      opts?.slateId && RUNIC_SLATE_META[opts.slateId]
        ? opts.slateId
        : withRng(state, (r) => RUNIC_SLATE_IDS[Math.floor(r.next() * RUNIC_SLATE_IDS.length)]!);
    const meta = RUNIC_SLATE_META[slateId];
    return {
      uid,
      kind: 'slate',
      name: meta.name,
      badge: meta.badge,
      description: meta.description,
      slateId,
      charges: 1,
    };
  }
  const td = SPIRE_DATA.terrainCards[kind];
  return {
    uid,
    kind,
    name: td.name,
    badge: td.badge,
    description: td.description,
    charges: td.charges,
  };
}

/**
 * Generates distinct Spatial Slate draft choices across all 6 schools (terrain cards retired).
 * Mixes path and altar slates without duplicates in a single offer.
 */
export function generateTerraformChoices(
  state: GameState,
  count = 3,
  _bias?: 'terrain' | 'slate',
): TerraformCard[] {
  const pathIds = RUNIC_SLATE_IDS.filter((id) => isPathSlate(id));
  const altarIds = RUNIC_SLATE_IDS.filter((id) => isAltarSlate(id));
  const picked = new Set<RunicSlateId>();
  const out: TerraformCard[] = [];

  for (let i = 0; i < count; i++) {
    const preferPath = i % 2 === 0;
    const primary = (preferPath ? pathIds : altarIds).filter((id) => !picked.has(id));
    const fallback = RUNIC_SLATE_IDS.filter((id) => !picked.has(id));
    const pool = primary.length > 0 ? primary : fallback.length > 0 ? fallback : RUNIC_SLATE_IDS;
    const chosen = withRng(state, (r) => pool[Math.floor(r.next() * pool.length)]!);
    picked.add(chosen);
    out.push(createTerraformCard(state, 'slate', { slateId: chosen }));
  }
  return out;
}

/** Validates whether Sculptor can relocate an existing slate during non-combat phases. */
export function canMoveSlate(
  state: GameState,
  from: HexCoord,
  to: HexCoord,
): { valid: boolean; reason?: string } {
  if (!state.spire) return { valid: false, reason: '僅限尖塔模式使用' };
  if (state.schoolId !== 'sculptor') return { valid: false, reason: '僅限萬象刻紋師免費搬移石板' };
  if (state.phase !== 'SPIRE_MAP' && state.phase !== 'PLACE_5' && state.phase !== 'PREP') {
    return { valid: false, reason: '僅限非戰鬥期搬移石板' };
  }
  const fromKey = hexKey(from);
  const toKey = hexKey(to);
  if (fromKey === toKey) return { valid: false, reason: '不可搬移至原格' };
  const slateId = state.slates?.[fromKey];
  if (!slateId) return { valid: false, reason: '起點沒有石板' };
  const toTile = state.tiles[toKey];
  if (!toTile || toTile === 'void') return { valid: false, reason: '此格尚未解封' };
  if (toTile === 'start' || toTile === 'goal' || toTile === 'checkpoint') {
    return { valid: false, reason: '無法搬移至起點、終點或中繼點' };
  }
  if (state.slates?.[toKey]) return { valid: false, reason: '目標格已有石板' };
  if (isPathSlate(slateId) && toTile !== 'empty') {
    return { valid: false, reason: '路徑石板只能搬移至空地' };
  }
  if (isAltarSlate(slateId) && toTile !== 'empty' && toTile !== 'plateau' && toTile !== 'tower') {
    return { valid: false, reason: '祭壇石板只能搬移至空地、高台或既有塔下' };
  }
  return { valid: true };
}

/** Relocates an existing slate for free (Sculptor only). */
export function moveSlate(state: GameState, from: HexCoord, to: HexCoord): boolean {
  const check = canMoveSlate(state, from, to);
  if (!check.valid || !state.slates) return false;
  const fromKey = hexKey(from);
  const toKey = hexKey(to);
  state.slates[toKey] = state.slates[fromKey]!;
  delete state.slates[fromKey];
  pushSound(state, 'click');
  return true;
}

function findBestCheckpointInsertIndex(
  state: GameState,
  coord: HexCoord,
  simulatedTiles: Record<string, GameState['tiles'][string]>,
): { insertIndex: number; pathLength: number } | null {
  const cps = state.map.checkpoints;
  const warp = getActiveWarpPair(state);
  let bestIdx = -1;
  let bestLen = -1;

  for (let idx = 0; idx <= cps.length; idx++) {
    const nextCps = [...cps.slice(0, idx), coord, ...cps.slice(idx)];
    const testPath = findFullPath(
      state.map.start,
      nextCps,
      state.map.goal,
      simulatedTiles,
      state.map.cols,
      state.map.rows,
      undefined,
      warp,
    );
    if (testPath && testPath.length > bestLen) {
      bestLen = testPath.length;
      bestIdx = idx;
    }
  }
  if (bestIdx < 0) return null;
  return { insertIndex: bestIdx, pathLength: bestLen };
}

export function canPlaceTerraformCard(
  state: GameState,
  cardUid: string,
  coord: HexCoord,
  insertIndex?: number,
): { valid: boolean; reason?: string; resolvedInsertIndex?: number; newPathLength?: number } {
  if (!state.spire) return { valid: false, reason: '僅限尖塔模式使用' };
  if (state.phase !== 'SPIRE_MAP' && state.phase !== 'PLACE_5' && state.phase !== 'PREP') {
    return { valid: false, reason: '僅限非戰鬥期雕塑地形' };
  }
  const card = state.spire.terraformHand.find((c) => c.uid === cardUid);
  if (!card) return { valid: false, reason: '找不到此地貌卡' };

  const k = hexKey(coord);
  const tile = state.tiles[k];
  if (!tile || tile === 'void') return { valid: false, reason: '此格尚未解封' };
  if (tile === 'start' || tile === 'goal' || tile === 'checkpoint') {
    return { valid: false, reason: '無法覆蓋起點、終點或既有中繼點' };
  }

  if (card.kind === 'demolish_kit') {
    if (tile !== 'wall') return { valid: false, reason: '只能拆除石牆' };
    return { valid: true };
  }

  if (card.kind === 'slate' && isAltarSlate(card.slateId)) {
    // Altar slates can be placed on empty, plateau, or directly under an existing tower (never on walls)
    if (tile !== 'empty' && tile !== 'plateau' && tile !== 'tower') {
      return { valid: false, reason: '祭壇石板只能鋪在空地、高台或既有塔下（不可蓋在石牆上）' };
    }
    return { valid: true };
  }

  if (card.kind === 'slate' && isPathSlate(card.slateId) && tile === 'wall') {
    return { valid: false, reason: '路徑石板只能鋪在空地上（如需拆牆請先拆除）' };
  }

  if ((card.kind === 'vein' || card.kind === 'lava' || card.kind === 'mire') && tile === 'wall') {
    return { valid: false, reason: '地貌卡只能鋪設於空地上（如需拆牆請先拆除）' };
  }

  if (card.kind === 'plateau') {
    if ((state.elevation[k] ?? 0) >= 1) {
      return { valid: false, reason: '此格已是高台' };
    }
    if (tile === 'tower') {
      return { valid: true };
    }
  }

  // Blocking cards (checkpoint/plateau/chasm/ancient_prism) support "點石成地貌" (empty or wall)
  if (tile !== 'empty' && tile !== 'wall') {
    return { valid: false, reason: '只能鋪設於空地或石牆上' };
  }
  if (state.candidates.some((c) => hexEquals(c.coord, coord))) {
    return { valid: false, reason: '此格有候選寶石，請先撤銷' };
  }

  const warp = getActiveWarpPair(state);

  if (card.kind === 'checkpoint') {
    if (
      hexDistance(coord, state.map.start) < 2 ||
      hexDistance(coord, state.map.goal) < 2 ||
      state.map.checkpoints.some((cp) => hexDistance(coord, cp) < 2)
    ) {
      return { valid: false, reason: '中繼點須距離起終點及其他中繼點至少 2 格' };
    }
    const simTiles = { ...state.tiles, [k]: 'checkpoint' as const };
    if (insertIndex !== undefined) {
      const clamped = Math.max(0, Math.min(state.map.checkpoints.length, insertIndex));
      const nextCps = [
        ...state.map.checkpoints.slice(0, clamped),
        coord,
        ...state.map.checkpoints.slice(clamped),
      ];
      const testPath = findFullPath(
        state.map.start,
        nextCps,
        state.map.goal,
        simTiles,
        state.map.cols,
        state.map.rows,
        undefined,
        warp,
      );
      if (!testPath) return { valid: false, reason: '放置此中繼點將導致路徑不通' };
      return { valid: true, resolvedInsertIndex: clamped, newPathLength: testPath.length };
    }
    const best = findBestCheckpointInsertIndex(state, coord, simTiles);
    if (!best) return { valid: false, reason: '無法連通此中繼點' };
    return { valid: true, resolvedInsertIndex: best.insertIndex, newPathLength: best.pathLength };
  }

  // Blocking terrains must not seal the maze path
  if (
    card.kind === 'plateau' ||
    card.kind === 'chasm' ||
    card.kind === 'ancient_prism' ||
    card.kind === 'ember_crucible' ||
    card.kind === 'arc_pylon'
  ) {
    const simTiles = { ...state.tiles, [k]: card.kind };
    const testPath = findFullPath(
      state.map.start,
      state.map.checkpoints,
      state.map.goal,
      simTiles,
      state.map.cols,
      state.map.rows,
      undefined,
      warp,
    );
    if (!testPath) return { valid: false, reason: '不可封死怪物路徑' };
    return { valid: true, newPathLength: testPath.length };
  }

  // Ground terrains (vein/lava/mire) or Path Slates clear wall -> empty so path is always valid
  return { valid: true };
}

export function applyTerraformCard(
  state: GameState,
  cardUid: string,
  coord: HexCoord,
  insertIndex?: number,
): boolean {
  const check = canPlaceTerraformCard(state, cardUid, coord, insertIndex);
  if (!check.valid || !state.spire) return false;

  const idx = state.spire.terraformHand.findIndex((c) => c.uid === cardUid);
  if (idx < 0) return false;
  const card = state.spire.terraformHand[idx]!;
  const k = hexKey(coord);
  const prevTile = state.tiles[k];

  if (card.kind === 'demolish_kit') {
    state.tiles[k] = 'empty';
  } else if (card.kind === 'checkpoint') {
    state.tiles[k] = 'checkpoint';
    delete state.terrain[k];
    if (state.fusedTerrain) delete state.fusedTerrain[k];
    pruneOrphanFusions(state);
    const ins = check.resolvedInsertIndex ?? state.map.checkpoints.length;
    state.map = {
      ...state.map,
      checkpoints: [
        ...state.map.checkpoints.slice(0, ins),
        coord,
        ...state.map.checkpoints.slice(ins),
      ],
    };
  } else if (card.kind === 'plateau') {
    state.elevation[k] = 1;
    if (prevTile !== 'tower') {
      state.tiles[k] = 'plateau';
      delete state.terrain[k];
      if (state.fusedTerrain) delete state.fusedTerrain[k];
      pruneOrphanFusions(state);
    }
  } else if (card.kind === 'chasm') {
    state.tiles[k] = 'chasm';
    delete state.terrain[k];
    if (state.fusedTerrain) delete state.fusedTerrain[k];
    pruneOrphanFusions(state);
    delete state.elevation[k];
    if (state.slates) delete state.slates[k];
  } else if (card.kind === 'ancient_prism') {
    state.tiles[k] = 'ancient_prism';
    delete state.terrain[k];
    if (state.fusedTerrain) delete state.fusedTerrain[k];
    pruneOrphanFusions(state);
    if (state.slates) delete state.slates[k];
    if (!state.restoredPrisms.includes(k)) {
      state.restoredPrisms.push(k);
    }
    state.map = {
      ...state.map,
      ancientPrisms: [...(state.map.ancientPrisms ?? []), coord],
    };
  } else if (card.kind === 'ember_crucible') {
    state.tiles[k] = 'ember_crucible';
    delete state.terrain[k];
    if (state.fusedTerrain) delete state.fusedTerrain[k];
    pruneOrphanFusions(state);
    if (state.slates) delete state.slates[k];
  } else if (card.kind === 'arc_pylon') {
    state.tiles[k] = 'arc_pylon';
    delete state.terrain[k];
    if (state.fusedTerrain) delete state.fusedTerrain[k];
    pruneOrphanFusions(state);
    if (state.slates) delete state.slates[k];
  } else if (card.kind === 'vein' || card.kind === 'lava' || card.kind === 'mire') {
    state.terrain[k] = card.kind;
    if (card.kind === 'lava' || card.kind === 'mire') {
      tryFuseAdjacentTerrain(state, coord, card.kind);
    } else if (state.fusedTerrain?.[k]) {
      delete state.fusedTerrain[k];
      pruneOrphanFusions(state);
    }
  } else if (card.kind === 'slate' && card.slateId) {
    if (!state.slates) state.slates = {};
    state.slates[k] = card.slateId;
    if (state.relics.includes('S2R-C10')) {
      state.gold += 12;
    }
  }

  // Prevent orphan prismDirs entry if terraform replaced an ancient_prism tile
  if (prevTile === 'ancient_prism' && state.tiles[k] !== 'ancient_prism' && state.prismDirs?.[k] !== undefined) {
    delete state.prismDirs[k];
  }

  recomputePath(state);

  const rem = (card.charges ?? 1) - 1;
  if (rem <= 0) {
    state.spire.terraformHand.splice(idx, 1);
  } else {
    card.charges = rem;
  }

  const p = axialToUnitPixel(coord);
  pushVisual(state, {
    kind: 'burst',
    color: '#fde047',
    x1: p.x,
    y1: p.y,
    duration: 0.65,
  });
  pushVisual(state, {
    kind: 'float_text',
    color: '#fde047',
    x1: p.x,
    y1: p.y - 0.5,
    text: `${card.badge} ${card.name}！`,
    duration: 1.3,
  });
  pushSound(state, 'awakening');
  return true;
}

export function pickSpireShrineCard(state: GameState, choiceIndex: number): boolean {
  const sp = state.spire;
  if (!sp || !sp.pendingShrineChoices || sp.pendingShrineChoices.length === 0) return false;
  if (!Number.isInteger(choiceIndex) || choiceIndex < 0 || choiceIndex >= sp.pendingShrineChoices.length) {
    return false;
  }
  const picked = sp.pendingShrineChoices[choiceIndex]!;
  sp.terraformHand.push(picked);
  sp.pendingShrineChoices = undefined;
  sp.totalFloorsCleared++;
  state.phase = 'SPIRE_MAP';
  pushSound(state, 'merge');
  return true;
}
