import { axialToUnitPixel, findFullPath, hexDistance, hexKey } from './hex';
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

export const RUNIC_SLATE_META: Record<RunicSlateId, RunicSlateMeta> = {
  slate_vuln: {
    id: 'slate_vuln',
    category: 'path',
    name: '⚡ 易傷石板',
    badge: '⚡',
    color: '#facc15',
    description: '路徑石板：怪物踩過時 3 秒內承受所有傷害 +25%',
  },
  slate_catalyze: {
    id: 'slate_catalyze',
    category: 'path',
    name: '🔥 催化石板',
    badge: '🔥',
    color: '#f97316',
    description: '路徑石板：踩過時立即引爆 25% 剩餘毒／火總傷為真傷（每怪 CD 3s）',
  },
  slate_alchemy: {
    id: 'slate_alchemy',
    category: 'path',
    name: '💰 煉金石板',
    badge: '💰',
    color: '#fbbf24',
    description: '路徑石板：於此格或鄰格被擊殺的敵人額外掉落 +3G',
  },
  slate_shatter: {
    id: 'slate_shatter',
    category: 'path',
    name: '🌀 碎甲緩速石板',
    badge: '🌀',
    color: '#38bdf8',
    description: '路徑石板：踩過時施加 2.5 秒 35% 緩速與 -15 破甲',
  },
  slate_sniper: {
    id: 'slate_sniper',
    category: 'altar',
    name: '🎯 重砲狙擊石板',
    badge: '🎯',
    color: '#c084fc',
    description: '祭壇石板（可鋪於空地或塔下）：此格上的塔射程 +2、傷害 +40%、攻速 -15%',
  },
  slate_path_haste: {
    id: 'slate_path_haste',
    category: 'altar',
    name: '🛣️ 鄰路加速石板',
    badge: '🛣',
    color: '#4ade80',
    description: '祭壇石板（可鋪於空地或塔下）：周圍每有 1 格路徑，攻速 +14%（上限 5 格 +70%）',
  },
  slate_purity: {
    id: 'slate_purity',
    category: 'altar',
    name: '💠 純度增幅石板',
    badge: '💠',
    color: '#f472b6',
    description: '祭壇石板（可鋪於空地或塔下）：此格上的塔視為額外多鑲嵌 1 顆同階本色輔助寶石',
  },
  slate_echo: {
    id: 'slate_echo',
    category: 'altar',
    name: '⛓️ 共振擴散石板',
    badge: '⛓',
    color: '#60a5fa',
    description: '祭壇石板（可鋪於空地或塔下）：此格上的塔每次直擊額外對 1 名鄰近敵人造成 35% 折射傷',
  },
};

export const RUNIC_SLATE_IDS: readonly RunicSlateId[] = Object.keys(RUNIC_SLATE_META) as RunicSlateId[];

export const CHECKPOINT_AFFIX_META: Record<
  CheckpointAffixId,
  { id: CheckpointAffixId; name: string; badge: string; color: string; description: string }
> = {
  shred: {
    id: 'shred',
    name: '★ 碎甲中繼點',
    badge: '★甲',
    color: '#c084fc',
    description: '新增必經中繼點（自動插在最長路徑區間）；怪物經過時護甲永久 -12',
  },
  gold: {
    id: 'gold',
    name: '★ 黃金中繼點',
    badge: '★金',
    color: '#fde047',
    description: '新增必經中繼點（自動插在最長路徑區間）；每隻怪物經過掉落 +2G',
  },
  frost: {
    id: 'frost',
    name: '★ 寒霜中繼點',
    badge: '★霜',
    color: '#38bdf8',
    description: '新增必經中繼點（自動插在最長路徑區間）；怪物經過時施加 3 秒 40% 緩速',
  },
  poison: {
    id: 'poison',
    name: '★ 劇毒中繼點',
    badge: '★毒',
    color: '#4ade80',
    description: '新增必經中繼點（自動插在最長路徑區間）；怪物經過時施加 3 層劇毒',
  },
  burn: {
    id: 'burn',
    name: '★ 燃燼中繼點',
    badge: '★焰',
    color: '#fb923c',
    description: '新增必經中繼點（自動插在最長路徑區間）；怪物經過時施加 4 秒灼燒（反治療）',
  },
};

export const CHECKPOINT_AFFIX_IDS: readonly CheckpointAffixId[] = Object.keys(
  CHECKPOINT_AFFIX_META,
) as CheckpointAffixId[];

export function isAltarSlate(slateId: RunicSlateId | undefined): boolean {
  return Boolean(slateId && RUNIC_SLATE_META[slateId]?.category === 'altar');
}

export function isPathSlate(slateId: RunicSlateId | undefined): boolean {
  return Boolean(slateId && RUNIC_SLATE_META[slateId]?.category === 'path');
}

export function createTerraformCard(
  state: GameState,
  kind: TerraformCardKind,
  opts?: { checkpointAffix?: CheckpointAffixId; slateId?: RunicSlateId },
): TerraformCard {
  const uid = `tf_${state.nextEntityId++}`;
  if (kind === 'checkpoint') {
    const affix =
      opts?.checkpointAffix ??
      withRng(state, (r) => CHECKPOINT_AFFIX_IDS[Math.floor(r.next() * CHECKPOINT_AFFIX_IDS.length)]!);
    const meta = CHECKPOINT_AFFIX_META[affix];
    return {
      uid,
      kind: 'checkpoint',
      name: meta.name,
      badge: meta.badge,
      description: meta.description,
      checkpointAffix: affix,
      charges: 1,
    };
  }
  if (kind === 'slate') {
    const slateId =
      opts?.slateId ??
      withRng(state, (r) => RUNIC_SLATE_IDS[Math.floor(r.next() * RUNIC_SLATE_IDS.length)]!);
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
  const terrainDefs: Record<
    Exclude<TerraformCardKind, 'checkpoint' | 'slate'>,
    { name: string; badge: string; description: string; charges: number }
  > = {
    plateau: {
      name: '⛰ 隆起高台',
      badge: '⛰',
      description: '將空地或石牆隆起為 2.5D 戰術高台（+1 射程、+10% 傷、阻擋地面怪）',
      charges: 2,
    },
    vein: {
      name: '✨ 晶脈湧泉',
      badge: '✨',
      description: '創造靈脈地基（建塔 +8% 攻速、+5% 元素效應，可使用 2 次）',
      charges: 2,
    },
    lava: {
      name: '🌋 熔岩裂隙',
      badge: '🌋',
      description: '鋪設熔岩帶（敵人每秒承受 2.5% 最大生命火傷，可使用 2 次）',
      charges: 2,
    },
    mire: {
      name: '🟣 晶化泥沼',
      badge: '🟣',
      description: '鋪設泥沼帶（敵人移動速度 -25%，可使用 2 次）',
      charges: 2,
    },
    chasm: {
      name: '🕳 深淵裂隙',
      badge: '🕳',
      description: '挖出深淵（阻擋地面怪，藍光貫穿延距 +2 並 +15% 聚焦傷）',
      charges: 1,
    },
    ancient_prism: {
      name: '◇ 古代稜鏡',
      badge: '✦',
      description: '直接立起已覺醒古代稜鏡（2 格內塔 +15% 傷 / +1 射程 / 折射藍光）',
      charges: 1,
    },
    demolish_kit: {
      name: '⛏️ 爆破開山',
      badge: '⛏',
      description: '免費拆除 3 顆既有石牆，自由重塑迷宮路線',
      charges: 3,
    },
  };
  const td = terrainDefs[kind];
  return {
    uid,
    kind,
    name: td.name,
    badge: td.badge,
    description: td.description,
    charges: td.charges,
  };
}

export const MAX_SPIRE_CHECKPOINTS = 3;
export const CHECKPOINT_OVERFLOW_GOLD = 45;

export function isSpireCheckpointCapReached(state: GameState): boolean {
  return state.map.checkpoints.length >= MAX_SPIRE_CHECKPOINTS;
}

function createRandomAltarSlateCard(state: GameState): TerraformCard {
  const altarIds = RUNIC_SLATE_IDS.filter((id) => isAltarSlate(id));
  const slateId = withRng(state, (r) => altarIds[Math.floor(r.next() * altarIds.length)]!);
  return createTerraformCard(state, 'slate', { slateId });
}

/**
 * Grants a checkpoint terraform card, or if the board is already at MAX_SPIRE_CHECKPOINTS,
 * converts it into a random altar slate + CHECKPOINT_OVERFLOW_GOLD so it is never a dead reward.
 */
export function grantCheckpointOrOverflow(state: GameState): { converted: boolean; card: TerraformCard } {
  const sp = state.spire;
  if (isSpireCheckpointCapReached(state)) {
    const card = createRandomAltarSlateCard(state);
    if (sp) sp.terraformHand.push(card);
    state.gold += CHECKPOINT_OVERFLOW_GOLD;
    return { converted: true, card };
  }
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
  const cpFull = isSpireCheckpointCapReached(state);
  const terrainPool: Array<Exclude<TerraformCardKind, 'checkpoint' | 'slate'>> = [
    'plateau',
    'vein',
    'lava',
    'mire',
    'chasm',
    'ancient_prism',
    'demolish_kit',
  ];

  // Guarantee variety in 3-card shrine draft: 1 checkpoint/terrain + 1 slate + 1 wild
  for (let i = 0; i < count; i++) {
    let kind: TerraformCardKind;
    if (bias === 'checkpoint' && i === 0) {
      kind = cpFull ? 'slate' : 'checkpoint';
    } else if (bias === 'slate' && i === 0) {
      kind = 'slate';
    } else if (bias === 'terrain' && i === 0) {
      kind = withRng(state, (r) => terrainPool[Math.floor(r.next() * terrainPool.length)]!);
    } else if (i === 0) {
      kind = cpFull ? 'slate' : 'checkpoint';
    } else if (i === 1) {
      kind = 'slate';
    } else {
      kind = withRng(state, (r) => terrainPool[Math.floor(r.next() * terrainPool.length)]!);
    }
    if (kind === 'slate' && cpFull && (bias === 'checkpoint' || i === 0)) {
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
    // Altar slates can be placed on empty, wall, plateau, or directly under an existing tower!
    if (tile !== 'empty' && tile !== 'wall' && tile !== 'plateau' && tile !== 'tower') {
      return { valid: false, reason: '祭壇石板只能鋪在空地、石牆、高台或既有塔下' };
    }
    return { valid: true };
  }

  // Non-altar cards support "點石成地貌" (empty or wall)
  if (tile !== 'empty' && tile !== 'wall') {
    return { valid: false, reason: '只能鋪設於空地或石牆上' };
  }

  const warp = getActiveWarpPair(state);

  if (card.kind === 'checkpoint') {
    if (isSpireCheckpointCapReached(state)) {
      return { valid: false, reason: `中繼點已達上限（最多 ${MAX_SPIRE_CHECKPOINTS} 個）` };
    }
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

  if (card.kind === 'demolish_kit') {
    state.tiles[k] = 'empty';
  } else if (card.kind === 'checkpoint') {
    state.tiles[k] = 'checkpoint';
    delete state.terrain[k];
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
  } else if (card.kind === 'chasm') {
    state.tiles[k] = 'chasm';
    delete state.terrain[k];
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
    if (state.tiles[k] === 'wall') state.tiles[k] = 'empty';
    state.terrain[k] = card.kind;
  } else if (card.kind === 'slate' && card.slateId) {
    if (!state.slates) state.slates = {};
    if (isPathSlate(card.slateId) && state.tiles[k] === 'wall') {
      state.tiles[k] = 'empty';
    }
    state.slates[k] = card.slateId;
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
