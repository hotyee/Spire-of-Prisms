import { SPIRE_DATA } from './data';
import { axialToUnitPixel, findFullPath, hexDistance, hexEquals, hexKey } from './hex';
import {
  DUAL_SLATE_DEFS,
  type DualSlateId,
  pruneOrphanFusions,
  tryFuseAdjacentTerrain,
} from './spire2-world';
import { getActiveWarpPair, pushSound, pushVisual, recomputePath, withRng } from './state';
import type {
  CheckpointAffixId,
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

export const CHECKPOINT_AFFIX_META: Record<
  CheckpointAffixId,
  { id: CheckpointAffixId; name: string; badge: string; color: string; description: string }
> = SPIRE_DATA.checkpointAffixes;

export const CHECKPOINT_AFFIX_IDS: readonly CheckpointAffixId[] = Object.keys(
  CHECKPOINT_AFFIX_META,
) as CheckpointAffixId[];

export function isAltarSlate(slateId: RunicSlateId | undefined): boolean {
  return Boolean(slateId && RUNIC_SLATE_META[slateId]?.category === 'altar');
}

export function isPathSlate(slateId: RunicSlateId | undefined): boolean {
  return Boolean(slateId && RUNIC_SLATE_META[slateId]?.category === 'path');
}

const RUNIC_SLATE_DUAL_MAP: Record<RunicSlateId, DualSlateId> = {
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

/** Returns false for tower-only slates when playing Sculptor. */
export function isSlateAllowedForState(state: GameState, slateId: RunicSlateId): boolean {
  if (state.schoolId !== 'sculptor') return true;
  return DUAL_SLATE_DEFS[RUNIC_SLATE_DUAL_MAP[slateId]].sculptorAllowed;
}

export function createTerraformCard(
  state: GameState,
  kind: TerraformCardKind,
  opts?: { checkpointAffix?: CheckpointAffixId; slateId?: RunicSlateId },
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
    const legalSlateIds = RUNIC_SLATE_IDS.filter((id) => isSlateAllowedForState(state, id));
    const slateId =
      opts?.slateId && isSlateAllowedForState(state, opts.slateId)
        ? opts.slateId
        : withRng(state, (r) => legalSlateIds[Math.floor(r.next() * legalSlateIds.length)]!);
    const meta = RUNIC_SLATE_META[slateId];
    const dual = DUAL_SLATE_DEFS[RUNIC_SLATE_DUAL_MAP[slateId]];
    const description = dual
      ? dual.towerEffect
        ? `塔：${dual.towerEffect} ｜ 地形：${dual.terrainEffect}`
        : `地形：${dual.terrainEffect}`
      : meta.description;
    return {
      uid,
      kind: 'slate',
      name: dual ? dual.name : meta.name,
      badge: meta.badge,
      description,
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

export const MAX_SPIRE_CHECKPOINTS = Number.POSITIVE_INFINITY;
export const CHECKPOINT_OVERFLOW_GOLD = 45;

export function isSpireCheckpointCapReached(_state: GameState): boolean {
  return false;
}

function createRandomAltarSlateCard(state: GameState): TerraformCard {
  const altarIds = RUNIC_SLATE_IDS.filter((id) => isAltarSlate(id) && isSlateAllowedForState(state, id));
  const slateId = withRng(state, (r) => altarIds[Math.floor(r.next() * altarIds.length)]!);
  return createTerraformCard(state, 'slate', { slateId });
}

/**
 * Grants a plain checkpoint terraform card (cap removed: never overflows).
 */
export function grantCheckpointOrOverflow(state: GameState): { converted: boolean; card: TerraformCard } {
  const sp = state.spire;
  const card = createTerraformCard(state, 'checkpoint');
  if (sp) sp.terraformHand.push(card);
  return { converted: false, card };
}

export function generateTerraformChoices(
  state: GameState,
  count = 3,
  bias?: 'checkpoint' | 'terrain' | 'slate',
): TerraformCard[] {
  const out: TerraformCard[] = [];
  const terrainPool: Array<Exclude<TerraformCardKind, 'checkpoint' | 'slate'>> =
    state.schoolId === 'sculptor'
      ? ['plateau', 'lava', 'mire', 'chasm', 'demolish_kit']
      : ['plateau', 'vein', 'lava', 'mire', 'chasm', 'ancient_prism', 'demolish_kit'];

  // Draft offers terrain & slate variety (plain checkpoints are now fixed 1 per Act start)
  for (let i = 0; i < count; i++) {
    let kind: TerraformCardKind;
    if (bias === 'slate' && i === 0) {
      kind = 'slate';
    } else if (bias === 'terrain' || i === 0 || i === 2) {
      kind = withRng(state, (r) => terrainPool[Math.floor(r.next() * terrainPool.length)]!);
    } else if (i === 1) {
      kind = 'slate';
    } else {
      kind = withRng(state, (r) => terrainPool[Math.floor(r.next() * terrainPool.length)]!);
    }
    if (kind === 'slate' && bias === 'checkpoint' && i === 0) {
      out.push(createRandomAltarSlateCard(state));
    } else {
      out.push(createTerraformCard(state, kind));
    }
  }
  return out;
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
  if (card.kind === 'plateau' || card.kind === 'chasm' || card.kind === 'ancient_prism') {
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
    if (card.checkpointAffix) {
      if (!state.checkpointAffixes) state.checkpointAffixes = {};
      state.checkpointAffixes[k] = card.checkpointAffix;
    }
  } else if (card.kind === 'plateau') {
    state.tiles[k] = 'plateau';
    state.elevation[k] = 1;
    delete state.terrain[k];
    if (state.fusedTerrain) delete state.fusedTerrain[k];
    pruneOrphanFusions(state);
  } else if (card.kind === 'chasm') {
    state.tiles[k] = 'chasm';
    delete state.terrain[k];
    if (state.fusedTerrain) delete state.fusedTerrain[k];
    pruneOrphanFusions(state);
    delete state.elevation[k];
    if (state.slates) delete state.slates[k];
  } else if (card.kind === 'ancient_prism') {
    state.tiles[k] = 'ancient_prism';
    if (!state.restoredPrisms.includes(k)) {
      state.restoredPrisms.push(k);
    }
    state.map = {
      ...state.map,
      ancientPrisms: [...(state.map.ancientPrisms ?? []), coord],
    };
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

  // Prevent orphan Mirror echo walls if terraform overwrote/cleared an owner OR echo wall
  if (prevTile === 'wall' && state.tiles[k] !== 'wall' && state.mirrorWalls) {
    if (state.mirrorWalls[k]) {
      delete state.mirrorWalls[k];
    }
    for (const [echoKey, ownerKey] of Object.entries(state.mirrorWalls)) {
      if (ownerKey === k) {
        delete state.mirrorWalls[echoKey];
        if (state.tiles[echoKey] === 'wall') state.tiles[echoKey] = 'empty';
      }
    }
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
