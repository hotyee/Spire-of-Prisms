import {
  ECONOMY,
  GEM_SPECS,
  LORDS_BY_ID,
  MAX_GEM_TIER,
  POOL_LEVELS,
  RULE_CORES,
} from './data';
import {
  axialToUnitPixel,
  findFullPath,
  hexDistance,
  hexEquals,
  hexKey,
  isInBounds,
} from './hex';
import {
  getSchoolRerollCostMult,
  isSculptorMode,
  removeMirrorTowerForOwner,
  removeMirrorWallForDemolish,
  syncMirrorTowerForOwner,
  syncMirrorWallForPlacement,
  tryGrantResonanceBonusDraw,
} from './schools';
import {
  getAvailablePoolColors,
  getPoolTableForState,
  isSpire2Mode,
  SPIRE2_MELT_GOLD_PER_GEM,
} from './spire2';
import { applyMergeRefractionPulse } from './spire2-world';
import {
  canExpandTowerSlot,
  getActiveWarpPair,
  getAwakeningDef,
  getAwakeningMasteryCost,
  getAwakeningUpgradeCost,
  getExtractTowerCost,
  getMaxRuleCoreSockets,
  getTowerEffectiveRange,
  getTowerMaxElementSockets,
  hasFeature,
  hasRelic,
  isSocketColorLockedByAwakening,
  pushSound,
  pushVisual,
  recomputePath,
  withRng,
} from './state';
import type {
  GameState,
  GemColor,
  GemTier,
  HexCoord,
  SocketedGem,
  TargetingMode,
  TileKind,
  Tower,
} from './types';

export const WALL_DEMOLISH_COST = ECONOMY.wallDemolishCost;
export const EXCAVATE_MINE_COST = ECONOMY.excavateMineCost;
export const RESTORE_PRISM_COST = ECONOMY.restorePrismCost;

export interface PlacementPreview {
  valid: boolean;
  onExistingWall?: boolean;
  onPlateau?: boolean;
  reason?: string;
  newPath: HexCoord[] | null;
  deltaSteps: number;
  deltaSeconds: number;
}

export interface MergeOutcome {
  matchCount: number;
  mergedTier: GemTier;
  overcharge: number;
  didUpgrade: boolean;
  matchedIndices: number[];
}

function rollSingleGem(
  state: GameState,
  forceAboveMinTier: boolean,
  priorGems: ReadonlyArray<{ color: GemColor; tier: GemTier }> = state.candidates,
): { color: GemColor; tier: GemTier } {
  return withRng(state, (rng) => {
    const lord = LORDS_BY_ID[state.runConfig.lordId];
    const poolTable = getPoolTableForState(state);
    const poolDef = poolTable[Math.min(poolTable.length - 1, state.poolLevel - 1)]!;
    const tiers: GemTier[] = [1, 2, 3, 4, 5];
    const odds = [...poolDef.odds];

    let minTierIdx = 0;
    for (let i = 0; i < odds.length; i++) {
      if (odds[i]! > 0) {
        minTierIdx = i;
        break;
      }
    }
    const minTier = (minTierIdx + 1) as GemTier;

    // Gambler Lord: 18% extra chance on 2nd-5th draw to match an existing candidate's color & tier
    if (lord && lord.samePairBoostChance > 0 && priorGems.length > 0) {
      const eligible = forceAboveMinTier ? priorGems.filter((g) => g.tier > minTier) : priorGems;
      if (eligible.length > 0 && rng.next() < lord.samePairBoostChance) {
        const picked = eligible[rng.int(eligible.length)]!;
        return { color: picked.color, tier: picked.tier };
      }
    }

    if (forceAboveMinTier && minTierIdx < odds.length - 1) {
      odds[minTierIdx] = 0;
      let hasHigher = false;
      for (let i = minTierIdx + 1; i < odds.length; i++) {
        if (odds[i]! > 0) hasHigher = true;
      }
      if (!hasHigher) odds[minTierIdx + 1] = 100;
    }

    const tier = rng.pickWeighted(tiers, odds);
    const activeColors = getAvailablePoolColors(state);
    const colorWeights = activeColors.map((c) => {
      let w = state.colorDryStreak[c] >= 2 ? 1.35 : 1.0;
      if (lord?.colorWeightBonus && lord.colorWeightBonus.color === c) {
        w *= lord.colorWeightBonus.mult;
      }
      return w;
    });
    const color = rng.pickWeighted(activeColors, colorWeights);

    return { color, tier };
  });
}

function updatePrdCountersAfterFiveDraw(state: GameState): void {
  const poolTable = getPoolTableForState(state);
  const poolDef = poolTable[Math.min(poolTable.length - 1, state.poolLevel - 1)]!;
  let minTier: GemTier = 1;
  for (let i = 0; i < poolDef.odds.length; i++) {
    if (poolDef.odds[i]! > 0) {
      minTier = (i + 1) as GemTier;
      break;
    }
  }
  const anyAboveMin = state.candidates.some((c) => c.tier > minTier);
  state.lowTierDryStreak = anyAboveMin ? 0 : state.lowTierDryStreak + 1;

  for (const col of getAvailablePoolColors(state)) {
    const appeared = state.candidates.some((c) => c.color === col);
    state.colorDryStreak[col] = appeared ? 0 : state.colorDryStreak[col] + 1;
  }
}

export function previewCandidatePlacement(state: GameState, coord: HexCoord): PlacementPreview {
  const baseSteps = Math.max(0, state.path.length - 1);
  if (state.phase !== 'PLACE_5') {
    return { valid: false, reason: '非放置階段', newPath: null, deltaSteps: 0, deltaSeconds: 0 };
  }
  if (state.candidates.length >= 5) {
    return { valid: false, reason: '已放置 5 顆候選寶石', newPath: null, deltaSteps: 0, deltaSeconds: 0 };
  }
  if (!isInBounds(coord, state.map.cols, state.map.rows)) {
    return { valid: false, reason: '超出地圖範圍', newPath: null, deltaSteps: 0, deltaSeconds: 0 };
  }
  const key = hexKey(coord);
  const kind = state.tiles[key];
  if (kind !== 'empty' && kind !== 'wall' && kind !== 'plateau') {
    return { valid: false, reason: '此格不可建造', newPath: null, deltaSteps: 0, deltaSeconds: 0 };
  }
  if (kind === 'empty') {
    const tKind = state.terrain[key];
    if (tKind && tKind !== 'vein') {
      return { valid: false, reason: '特殊地形上不可建塔', newPath: null, deltaSteps: 0, deltaSeconds: 0 };
    }
  }
  if (state.candidates.some((c) => hexEquals(c.coord, coord))) {
    return { valid: false, reason: '已在此格放置候選寶石', newPath: null, deltaSteps: 0, deltaSeconds: 0 };
  }

  // Placing on a natural high-ground plateau already blocks ground enemies (+0 maze extension)
  if (kind === 'plateau') {
    return {
      valid: true,
      onExistingWall: false,
      onPlateau: true,
      newPath: state.path,
      deltaSteps: 0,
      deltaSeconds: 0,
    };
  }

  // Placing on an existing stone wall ("點石成寶") requires Alchemy Workshop unlock
  if (kind === 'wall') {
    if (!hasFeature(state, 'alchemy_workshop')) {
      return {
        valid: false,
        reason: '需先於星圖解鎖館解鎖「煉金工坊」才可點石成寶',
        newPath: null,
        deltaSteps: 0,
        deltaSeconds: 0,
      };
    }
    return {
      valid: true,
      onExistingWall: true,
      newPath: state.path,
      deltaSteps: 0,
      deltaSeconds: 0,
    };
  }

  const extra = new Set<string>();
  for (const c of state.candidates) extra.add(hexKey(c.coord));
  extra.add(key);

  const newPath = findFullPath(
    state.map.start,
    state.map.checkpoints,
    state.map.goal,
    state.tiles,
    state.map.cols,
    state.map.rows,
    extra,
    getActiveWarpPair(state),
  );
  if (!newPath) {
    return { valid: false, reason: '會封死怪物路徑！', newPath: null, deltaSteps: 0, deltaSeconds: 0 };
  }
  const newSteps = Math.max(0, newPath.length - 1);
  const deltaSteps = newSteps - baseSteps;
  return {
    valid: true,
    onExistingWall: false,
    newPath,
    deltaSteps,
    deltaSeconds: deltaSteps / ECONOMY.baselineGruntSpeed,
  };
}

export function countWalls(state: GameState): number {
  let count = 0;
  for (const kind of Object.values(state.tiles)) {
    if (kind === 'wall') count++;
  }
  return count;
}

export function previewDemolishWall(state: GameState, coord: HexCoord): PlacementPreview {
  const baseSteps = Math.max(0, state.path.length - 1);
  if (state.phase !== 'PLACE_5' && state.phase !== 'PREP') {
    return { valid: false, reason: '戰鬥中不可拆牆', newPath: null, deltaSteps: 0, deltaSeconds: 0 };
  }
  if (!isInBounds(coord, state.map.cols, state.map.rows)) {
    return { valid: false, reason: '超出地圖範圍', newPath: null, deltaSteps: 0, deltaSeconds: 0 };
  }
  const key = hexKey(coord);
  if (state.tiles[key] !== 'wall') {
    return { valid: false, reason: '僅可拆除玩家建立的石牆', newPath: null, deltaSteps: 0, deltaSeconds: 0 };
  }
  if (state.mirrorWalls?.[key]) {
    return { valid: false, reason: '鏡像虛影牆隨本體同步消散', newPath: null, deltaSteps: 0, deltaSeconds: 0 };
  }
  if (state.candidates.some((c) => hexEquals(c.coord, coord))) {
    return { valid: false, reason: '此石牆上有候選寶石，請先撤銷', newPath: null, deltaSteps: 0, deltaSeconds: 0 };
  }
  if (state.gold < WALL_DEMOLISH_COST) {
    return { valid: false, reason: `金幣不足（需 ${WALL_DEMOLISH_COST}G）`, newPath: null, deltaSteps: 0, deltaSeconds: 0 };
  }

  const testTiles = { ...state.tiles, [key]: 'empty' as TileKind };
  const extra = new Set<string>();
  for (const c of state.candidates) extra.add(hexKey(c.coord));
  const newPath = findFullPath(
    state.map.start,
    state.map.checkpoints,
    state.map.goal,
    testTiles,
    state.map.cols,
    state.map.rows,
    extra,
    getActiveWarpPair(state),
  );
  const newSteps = newPath ? Math.max(0, newPath.length - 1) : baseSteps;
  const deltaSteps = newSteps - baseSteps;
  return {
    valid: true,
    newPath,
    deltaSteps,
    deltaSeconds: deltaSteps / ECONOMY.baselineGruntSpeed,
  };
}

export function demolishWall(state: GameState, coord: HexCoord): boolean {
  const preview = previewDemolishWall(state, coord);
  if (!preview.valid) return false;
  const key = hexKey(coord);
  const demolishCost =
    isSpire2Mode(state) && state.relics.includes('S2R-C07') ? 0 : WALL_DEMOLISH_COST;
  state.gold -= demolishCost;
  state.tiles[key] = 'empty';
  removeMirrorWallForDemolish(state, coord);
  recomputePath(state);
  const p = axialToUnitPixel(coord);
  pushVisual(state, {
    kind: 'burst',
    color: '#fbbf24',
    x1: p.x,
    y1: p.y,
    duration: 0.45,
  });
  pushVisual(state, {
    kind: 'float_text',
    color: '#fbbf24',
    x1: p.x,
    y1: p.y - 0.35,
    text: demolishCost === 0 ? '⛏️ 碎鏡免拆 0G' : `⛏️ 拆牆 -${demolishCost}G`,
    duration: 0.9,
  });
  pushSound(state, 'demolish');
  return true;
}

export function previewExcavateMine(state: GameState, coord: HexCoord): { valid: boolean; reason?: string } {
  if (!hasFeature(state, 'ancient_leylines')) {
    return { valid: false, reason: '需先解鎖「古代地脈」' };
  }
  if (state.phase !== 'PLACE_5' && state.phase !== 'PREP') {
    return { valid: false, reason: '僅可於建造或整備階段開採晶礦' };
  }
  if (!Number.isInteger(coord.q) || !Number.isInteger(coord.r) || !isInBounds(coord, state.map.cols, state.map.rows)) {
    return { valid: false, reason: '超出地圖範圍' };
  }
  const key = hexKey(coord);
  if (state.tiles[key] !== 'mine') {
    return { valid: false, reason: '此格非可開採晶礦' };
  }
  if (state.gold < EXCAVATE_MINE_COST) {
    return { valid: false, reason: `金幣不足（需 ${EXCAVATE_MINE_COST}G）` };
  }
  return { valid: true };
}

export function excavateMine(state: GameState, coord: HexCoord): boolean {
  const preview = previewExcavateMine(state, coord);
  if (!preview.valid) return false;
  const key = hexKey(coord);
  state.gold -= EXCAVATE_MINE_COST;
  state.tiles[key] = 'empty';
  state.terrain[key] = 'vein';
  state.freeRerollsLeftThisMap++;
  const grantTransmute = hasFeature(state, 'alchemy_workshop');
  if (grantTransmute) {
    state.freeTransmutesLeftThisMap++;
  }
  recomputePath(state);
  const p = axialToUnitPixel(coord);
  pushVisual(state, {
    kind: 'burst',
    color: '#34d399',
    x1: p.x,
    y1: p.y,
    duration: 0.7,
  });
  pushVisual(state, {
    kind: 'float_text',
    color: '#6ee7b7',
    x1: p.x,
    y1: p.y - 0.45,
    text: grantTransmute
      ? '⛏️ 開採晶礦！轉化靈脈 +1重抽 +1變色'
      : '⛏️ 開採晶礦！轉化靈脈 +1重抽',
    duration: 1.4,
  });
  pushSound(state, 'merge');
  return true;
}

export function previewRestoreAncientPrism(state: GameState, coord: HexCoord): { valid: boolean; reason?: string } {
  if (!hasFeature(state, 'ancient_leylines')) {
    return { valid: false, reason: '需先解鎖「古代地脈」' };
  }
  if (state.phase !== 'PLACE_5' && state.phase !== 'PREP') {
    return { valid: false, reason: '僅可於建造或整備階段修復稜鏡' };
  }
  if (!Number.isInteger(coord.q) || !Number.isInteger(coord.r) || !isInBounds(coord, state.map.cols, state.map.rows)) {
    return { valid: false, reason: '超出地圖範圍' };
  }
  const key = hexKey(coord);
  if (state.tiles[key] !== 'ancient_prism') {
    return { valid: false, reason: '此格非古代稜鏡' };
  }
  if (state.restoredPrisms.includes(key)) {
    return { valid: false, reason: '此古代稜鏡已完成修復' };
  }
  if (state.gold < RESTORE_PRISM_COST) {
    return { valid: false, reason: `金幣不足（需 ${RESTORE_PRISM_COST}G）` };
  }
  return { valid: true };
}

export function restoreAncientPrism(state: GameState, coord: HexCoord): boolean {
  const preview = previewRestoreAncientPrism(state, coord);
  if (!preview.valid) return false;
  const key = hexKey(coord);
  state.gold -= RESTORE_PRISM_COST;
  state.restoredPrisms.push(key);
  const p = axialToUnitPixel(coord);
  pushVisual(state, {
    kind: 'burst',
    color: '#e879f9',
    x1: p.x,
    y1: p.y,
    duration: 0.9,
  });
  pushVisual(state, {
    kind: 'float_text',
    color: '#f0abfc',
    x1: p.x,
    y1: p.y - 0.5,
    text: '✦ 古代稜鏡覺醒！周圍 2 格 +15% 傷害 / +1 射程',
    duration: 1.5,
  });
  pushSound(state, 'victory');
  return true;
}

export function placeCandidate(state: GameState, coord: HexCoord): boolean {
  if (isSculptorMode(state)) return false;
  const preview = previewCandidatePlacement(state, coord);
  if (!preview.valid) return false;

  const isFifth = state.candidates.length === 4;
  const poolDef = POOL_LEVELS[state.poolLevel - 1]!;
  let minTier: GemTier = 1;
  for (let i = 0; i < poolDef.odds.length; i++) {
    if (poolDef.odds[i]! > 0) {
      minTier = (i + 1) as GemTier;
      break;
    }
  }
  const alreadyAboveMin = state.candidates.some((c) => c.tier > minTier);
  const forcePity = isFifth && state.lowTierDryStreak >= 2 && !alreadyAboveMin;

  const rolled = rollSingleGem(state, forcePity);
  const idx = state.candidates.length;
  state.candidates.push({
    index: idx,
    coord,
    color: rolled.color,
    tier: rolled.tier,
    locked: false,
  });
  recomputePath(state);

  if (state.candidates.length === 5) {
    updatePrdCountersAfterFiveDraw(state);
    let bestIdx = 0;
    let bestScore = -1;
    for (let i = 0; i < 5; i++) {
      const m = getMergeOutcome(state, i);
      const score = (m.mergedTier + m.overcharge) * 10 + (m.didUpgrade ? 5 : 0);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    state.selectedCandidateIndex = bestIdx;
    pushSound(state, bestScore >= 25 ? 'merge_ready' : 'place_done');
  } else {
    pushSound(state, 'place');
  }
  return true;
}

export function undoLastCandidate(state: GameState): boolean {
  if (state.phase !== 'PLACE_5' || state.candidates.length === 0) return false;
  state.candidates.pop();
  for (const c of state.candidates) {
    c.locked = false;
  }
  state.selectedCandidateIndex = null;
  recomputePath(state);
  pushSound(state, 'click');
  return true;
}

export function clearCandidates(state: GameState): boolean {
  if (state.phase !== 'PLACE_5' || state.candidates.length === 0) return false;
  state.candidates = [];
  state.selectedCandidateIndex = null;
  recomputePath(state);
  pushSound(state, 'click');
  return true;
}

export function getMergeOutcome(state: GameState, candidateIndex: number): MergeOutcome {
  const target = state.candidates[candidateIndex];
  if (!target) {
    return { matchCount: 0, mergedTier: 1, overcharge: 0, didUpgrade: false, matchedIndices: [] };
  }
  const matchedIndices: number[] = [];
  for (const c of state.candidates) {
    if (c.color === target.color && c.tier === target.tier) {
      matchedIndices.push(c.index);
    }
  }
  const count = matchedIndices.length;
  // Plan A universal ladder: 2 -> +1, 3 -> +2, 4 -> +3, 5 -> +4; overflow above T7 becomes overcharge!
  const rawTier = target.tier + Math.max(0, count - 1);
  const mergedTier = Math.min(MAX_GEM_TIER, rawTier) as GemTier;
  const overcharge = Math.max(0, rawTier - MAX_GEM_TIER);
  const didUpgrade = mergedTier > target.tier || overcharge > 0;
  return { matchCount: count, mergedTier, overcharge, didUpgrade, matchedIndices };
}

function finishFivePickResolution(state: GameState): void {
  state.candidates = [];
  state.selectedCandidateIndex = null;
  state.drawsRemainingThisWave = Math.max(0, state.drawsRemainingThisWave - 1);
  recomputePath(state);
  if (state.drawsRemainingThisWave > 0) {
    state.phase = 'PLACE_5';
  } else {
    state.phase = 'PREP';
  }
}

export function confirmBuildTower(
  state: GameState,
  candidateIndex: number,
  meltUnused = false,
): boolean {
  if (isSculptorMode(state)) return false;
  if (state.phase !== 'PLACE_5' || state.candidates.length !== 5) return false;
  if (!Number.isInteger(candidateIndex)) return false;
  const chosen = state.candidates[candidateIndex];
  if (!chosen) return false;

  const merge = getMergeOutcome(state, candidateIndex);
  const finalTier = merge.mergedTier;
  const overcharge = merge.overcharge;
  const doMelt = isSpire2Mode(state) && meltUnused;
  let meltedCount = 0;

  for (const c of state.candidates) {
    const key = hexKey(c.coord);
    if (c.index === candidateIndex) {
      state.tiles[key] = 'tower';
    } else if (doMelt) {
      meltedCount++;
    } else {
      state.tiles[key] = (state.elevation?.[key] ?? 0) >= 1 ? 'plateau' : 'wall';
    }
  }
  if (meltedCount > 0) {
    const sketchBonus = state.relics.includes('S2R-T02') ? 6 : 0;
    state.gold += meltedCount * SPIRE2_MELT_GOLD_PER_GEM + sketchBonus;
  }

  const tower: Tower = {
    id: state.nextEntityId++,
    coord: chosen.coord,
    color: chosen.color,
    tier: finalTier,
    overcharge,
    elementSockets: [],
    ruleCoreIds: [],
    targeting:
      chosen.color === 'purple'
        ? 'elite'
        : chosen.color === 'green' || chosen.color === 'yellow'
          ? 'smart_spread'
          : 'first',
    pinnedDir: null,
    pinnedHex: null,
    cooldown: 0,
    mergeHasteBonus:
      (merge.didUpgrade && hasRelic(state, 'RL-08') ? 0.15 : 0) +
      (isSpire2Mode(state) && state.relics.includes('S2R-R04') && (state.resonanceChainsThisWave ?? 0) >= 2
        ? 0.2
        : 0),
    totalDamage: 0,
    kills: 0,
    lastFireAngle: 0,
    lastFireTime: -99,
  };
  state.towers.push(tower);
  state.selectedTowerId = tower.id;
  if (
    isSpire2Mode(state) &&
    state.relics.includes('S2R-C02') &&
    (hexDistance(chosen.coord, state.map.start) <= 2 || hexDistance(chosen.coord, state.map.goal) <= 2)
  ) {
    state.gold += 15;
  }
  if (state.schoolId === 'mirror') {
    if (state.mirrorWalls) {
      const chosenKey = hexKey(chosen.coord);
      for (const [echoKey, ownerKey] of Object.entries(state.mirrorWalls)) {
        if (ownerKey === chosenKey || echoKey === chosenKey) {
          delete state.mirrorWalls[echoKey];
          if (state.tiles[echoKey] === 'wall') state.tiles[echoKey] = 'empty';
        }
      }
    }
    for (const c of state.candidates) {
      if (c.index !== candidateIndex && state.tiles[hexKey(c.coord)] === 'wall') {
        syncMirrorWallForPlacement(state, c.coord);
      }
    }
    syncMirrorTowerForOwner(state, tower);
  }

  const p = axialToUnitPixel(chosen.coord);
  if (merge.didUpgrade) {
    state.totalMerges++;
    pushVisual(state, {
      kind: 'burst',
      color: overcharge >= 2 ? '#ffffff' : overcharge >= 1 ? '#fde047' : GEM_SPECS[chosen.color].hexGlow,
      x1: p.x,
      y1: p.y,
      duration: overcharge > 0 ? 0.95 : 0.65,
    });
    const mergeLabel =
      overcharge >= 2
        ? `🌈 五晶稜鏡大滿貫 T${finalTier}+${overcharge}！`
        : overcharge >= 1
          ? `★ 超載合成 T${finalTier}+${overcharge}（雙規則核）！`
          : `★ 跳階合成 T${finalTier}！`;
    pushVisual(state, {
      kind: 'float_text',
      color: overcharge >= 2 ? '#f472b6' : '#fde047',
      x1: p.x,
      y1: p.y - 0.4,
      text: mergeLabel,
      duration: overcharge > 0 ? 1.8 : 1.25,
    });
    pushSound(state, overcharge >= 2 ? 'victory' : 'merge');
  } else {
    pushSound(state, 'build');
  }

  if (merge.didUpgrade) {
    tryGrantResonanceBonusDraw(state, true, p.x, p.y);
    if (isSpire2Mode(state)) {
      applyMergeRefractionPulse(state, chosen.coord);
    }
  }
  finishFivePickResolution(state);
  return true;
}

function isTerminalPhase(state: GameState): boolean {
  return state.phase === 'VICTORY' || state.phase === 'DEFEAT';
}

function tryInsertSupportGem(
  target: Tower,
  gemToSocket: SocketedGem,
  slotIndex?: number,
  state?: GameState,
): { ok: true; displaced: SocketedGem | null } | { ok: false } {
  const maxSlots = getTowerMaxElementSockets(target, state);
  const isBaseColor = gemToSocket.color === target.color;

  // M3.24: Base-color support gems can stack across multiple open slots for Same-Color Purity scaling!
  if (isBaseColor) {
    if (target.elementSockets.length < maxSlots) {
      target.elementSockets.push(gemToSocket);
      return { ok: true, displaced: null };
    }
    let replaceIdx =
      slotIndex !== undefined &&
      slotIndex >= 0 &&
      slotIndex < target.elementSockets.length &&
      !isSocketColorLockedByAwakening(target, target.elementSockets[slotIndex]!.color, state)
        ? slotIndex
        : -1;
    if (replaceIdx < 0) {
      // Prefer replacing the lowest-tier existing base-color socket, else first unlocked slot
      let lowestTier = Infinity;
      for (let i = 0; i < target.elementSockets.length; i++) {
        const s = target.elementSockets[i]!;
        if (s.color === target.color && s.tier < lowestTier) {
          lowestTier = s.tier;
          replaceIdx = i;
        }
      }
    }
    if (replaceIdx < 0) {
      replaceIdx = target.elementSockets.findIndex(
        (s) => !isSocketColorLockedByAwakening(target, s.color, state),
      );
    }
    if (replaceIdx < 0) return { ok: false };
    const displaced = target.elementSockets[replaceIdx]!;
    target.elementSockets[replaceIdx] = gemToSocket;
    return { ok: true, displaced };
  }

  const existingSameColorIdx = target.elementSockets.findIndex((s) => s.color === gemToSocket.color);
  if (existingSameColorIdx >= 0) {
    if (isSocketColorLockedByAwakening(target, gemToSocket.color, state)) {
      const awDef = getAwakeningDef(target.awakeningId);
      if (awDef && gemToSocket.tier < awDef.minSocketTier) {
        return { ok: false };
      }
    }
    const displaced = target.elementSockets[existingSameColorIdx]!;
    target.elementSockets[existingSameColorIdx] = gemToSocket;
    return { ok: true, displaced };
  }
  if (target.elementSockets.length < maxSlots) {
    target.elementSockets.push(gemToSocket);
    return { ok: true, displaced: null };
  }
  // Full slots & new color: pick requested slot if unlocked, else first unlocked slot
  const replaceIdx =
    slotIndex !== undefined &&
    slotIndex >= 0 &&
    slotIndex < target.elementSockets.length &&
    !isSocketColorLockedByAwakening(target, target.elementSockets[slotIndex]!.color, state)
      ? slotIndex
      : target.elementSockets.findIndex((s) => !isSocketColorLockedByAwakening(target, s.color, state));
  if (replaceIdx < 0) return { ok: false };
  const displaced = target.elementSockets[replaceIdx]!;
  target.elementSockets[replaceIdx] = gemToSocket;
  return { ok: true, displaced };
}

export function confirmSocketIntoTower(
  state: GameState,
  candidateIndex: number,
  targetTowerId: number,
  slotIndex?: number,
): boolean {
  if (state.phase !== 'PLACE_5' || state.candidates.length !== 5) return false;
  if (!Number.isInteger(candidateIndex)) return false;
  if (slotIndex !== undefined && (!Number.isInteger(slotIndex) || slotIndex < 0)) return false;
  const chosen = state.candidates[candidateIndex];
  const target = state.towers.find((t) => t.id === targetTowerId);
  if (!chosen || !target) return false;

  const merge = getMergeOutcome(state, candidateIndex);
  const finalTier = merge.mergedTier;
  const gemToSocket: SocketedGem = {
    color: chosen.color,
    tier: finalTier,
    overcharge: merge.overcharge > 0 ? merge.overcharge : undefined,
  };

  const inserted = tryInsertSupportGem(target, gemToSocket, slotIndex, state);
  if (!inserted.ok) return false;
  if (inserted.displaced) {
    state.gemBag.push(inserted.displaced);
  }

  for (const c of state.candidates) {
    const key = hexKey(c.coord);
    state.tiles[key] = (state.elevation?.[key] ?? 0) >= 1 ? 'plateau' : 'wall';
  }

  state.totalSockets++;
  if (merge.didUpgrade) state.totalMerges++;

  if (hasRelic(state, 'RL-06')) {
    state.gold += 12;
  }
  if (hasRelic(state, 'RL-25')) {
    state.gold += 8;
    state.hp = Math.min(state.maxHp, state.hp + 1);
  }

  const tp = axialToUnitPixel(target.coord);
  const isSameColor = chosen.color === target.color;
  pushVisual(state, {
    kind: 'burst',
    color: GEM_SPECS[chosen.color].hexGlow,
    x1: tp.x,
    y1: tp.y,
    duration: 0.6,
  });
  pushVisual(state, {
    kind: 'float_text',
    color: GEM_SPECS[chosen.color].hexGlow,
    x1: tp.x,
    y1: tp.y - 0.5,
    text: isSameColor
      ? `💎 本色強化 T${finalTier}！`
      : `💎 鑲嵌 ${GEM_SPECS[chosen.color].elementName} T${finalTier}`,
    duration: 1.25,
  });
  pushSound(state, 'socket');
  state.selectedTowerId = target.id;

  finishFivePickResolution(state);
  return true;
}

export function unequipElementSocket(
  state: GameState,
  towerId: number,
  slotIndex: number,
): boolean {
  if (isTerminalPhase(state) || state.phase === 'REWARD') return false;
  if (!Number.isInteger(towerId) || !Number.isInteger(slotIndex)) return false;
  const tower = state.towers.find((t) => t.id === towerId);
  if (!tower || slotIndex < 0 || slotIndex >= tower.elementSockets.length) return false;
  const gem = tower.elementSockets[slotIndex]!;
  if (isSocketColorLockedByAwakening(tower, gem.color, state)) return false;

  tower.elementSockets.splice(slotIndex, 1);
  state.gemBag.push(gem);
  pushSound(state, 'unequip');
  return true;
}

export const EXTRACT_TOWER_MAX_TIER = 3;

export function canExtractTowerGem(state: GameState, tower: Tower): boolean {
  if (state.phase !== 'PLACE_5' && state.phase !== 'PREP') return false;
  if (tower.awakeningId) return false;
  if (tower.tier > EXTRACT_TOWER_MAX_TIER) return false;
  if (state.gold < getExtractTowerCost(state)) return false;
  return true;
}

export function extractTowerToGemBag(state: GameState, towerId: number): boolean {
  if (state.phase !== 'PLACE_5' && state.phase !== 'PREP') return false;
  if (!Number.isInteger(towerId)) return false;
  const cost = getExtractTowerCost(state);
  if (state.gold < cost) return false;

  const idx = state.towers.findIndex((t) => t.id === towerId);
  if (idx < 0) return false;
  const tower = state.towers[idx]!;
  if (tower.isMirrorEcho || tower.awakeningId || tower.tier > EXTRACT_TOWER_MAX_TIER) return false;

  state.gold -= cost;
  if (hasRelic(state, 'RL-25')) {
    state.gold += 8;
    state.hp = Math.min(state.maxHp, state.hp + 1);
  }

  // Return base gem + all socketed support gems into gemBag
  state.gemBag.push({
    color: tower.color,
    tier: tower.tier,
    overcharge: tower.overcharge > 0 ? tower.overcharge : undefined,
  });
  for (const sock of tower.elementSockets) {
    state.gemBag.push(sock);
  }

  state.towers.splice(idx, 1);
  removeMirrorTowerForOwner(state, tower.id);

  // Preserve maze path: tile becomes stone wall (or plateau if elevated)
  const key = hexKey(tower.coord);
  state.tiles[key] = (state.elevation?.[key] ?? 0) >= 1 ? 'plateau' : 'wall';

  if (state.selectedTowerId === tower.id) {
    state.selectedTowerId = null;
  }
  if (state.overloadTowerId === tower.id) {
    state.overloadTowerId = null;
  }

  const p = axialToUnitPixel(tower.coord);
  pushVisual(state, {
    kind: 'burst',
    color: GEM_SPECS[tower.color].hexGlow,
    x1: p.x,
    y1: p.y,
    duration: 0.55,
  });
  pushVisual(state, {
    kind: 'float_text',
    color: GEM_SPECS[tower.color].hexGlow,
    x1: p.x,
    y1: p.y - 0.5,
    text: `💎 拔晶回收 T${tower.tier}`,
    duration: 1.2,
  });
  pushSound(state, 'unequip');
  return true;
}

export function equipElementSocketFromBag(
  state: GameState,
  towerId: number,
  bagIndex: number,
  slotIndex?: number,
): boolean {
  if (isTerminalPhase(state) || state.phase === 'REWARD') return false;
  if (!Number.isInteger(towerId) || !Number.isInteger(bagIndex)) return false;
  if (slotIndex !== undefined && (!Number.isInteger(slotIndex) || slotIndex < 0)) return false;
  const tower = state.towers.find((t) => t.id === towerId);
  if (!tower || bagIndex < 0 || bagIndex >= state.gemBag.length) return false;

  const gem = state.gemBag[bagIndex]!;
  const inserted = tryInsertSupportGem(tower, gem, slotIndex, state);
  if (!inserted.ok) return false;

  state.gemBag.splice(bagIndex, 1);
  if (inserted.displaced) {
    state.gemBag.push(inserted.displaced);
  }
  if (gem.color !== tower.color && state.relics.includes('S2R-P05')) {
    const used = state.prismWeaverShiftsThisWave ?? 0;
    if (used < 3) {
      state.gold += 10;
      state.prismWeaverShiftsThisWave = used + 1;
    }
  }
  const p = axialToUnitPixel(tower.coord);
  pushVisual(state, {
    kind: 'burst',
    color: GEM_SPECS[gem.color].hexGlow,
    x1: p.x,
    y1: p.y,
    duration: 0.4,
  });
  pushSound(state, 'socket');
  return true;
}

export const MAX_LOCKED_CANDIDATES = 4;

export function countLockedCandidates(state: GameState): number {
  let count = 0;
  for (const c of state.candidates) {
    if (c.locked) count++;
  }
  return count;
}

export function toggleCandidateLock(state: GameState, candidateIndex: number): boolean {
  if (!hasFeature(state, 'alchemy_workshop')) return false;
  if (state.phase !== 'PLACE_5' || state.candidates.length !== 5) return false;
  if (!Number.isInteger(candidateIndex) || candidateIndex < 0 || candidateIndex >= state.candidates.length) {
    return false;
  }
  const c = state.candidates[candidateIndex]!;
  if (c.locked) {
    c.locked = false;
    pushSound(state, 'click');
    return true;
  }
  if (countLockedCandidates(state) >= MAX_LOCKED_CANDIDATES) {
    return false;
  }
  c.locked = true;
  pushSound(state, 'click');
  return true;
}

export function getRerollBaseCost(state: GameState): number {
  if (state.rerollsThisWave === 0 && hasRelic(state, 'RL-05')) return 0;
  if (state.freeRerollsLeftThisMap > 0) return 0;
  const lord = LORDS_BY_ID[state.runConfig.lordId];
  const asc = state.runConfig.ascension;
  const mult = getSchoolRerollCostMult(state);
  if (lord && lord.fixedRerollCost !== null) {
    const fixed = asc >= 9 ? 15 : lord.fixedRerollCost;
    return Math.ceil(fixed * mult);
  }
  const baseCost = asc >= 9 ? 20 : ECONOMY.rerollBaseCost;
  return Math.ceil((baseCost + state.rerollsThisWave * ECONOMY.rerollIncrementCost) * mult);
}

export function getRerollCost(state: GameState): number {
  const lockedCount = countLockedCandidates(state);
  const surcharge = lockedCount * ECONOMY.lockRerollSurchargePerGem;
  return getRerollBaseCost(state) + surcharge;
}

export function rerollCandidates(state: GameState): boolean {
  if (state.phase !== 'PLACE_5' || state.candidates.length !== 5) return false;
  if (countLockedCandidates(state) >= state.candidates.length) return false;

  const usesRelicFree = state.rerollsThisWave === 0 && hasRelic(state, 'RL-05');
  const usesMapFree = !usesRelicFree && state.freeRerollsLeftThisMap > 0;
  const cost = getRerollCost(state);
  if (state.gold < cost) return false;
  state.gold -= cost;
  if (usesMapFree) {
    state.freeRerollsLeftThisMap--;
  }
  state.rerollsThisWave++;

  // Seed priorGems with locked candidates so Gambler pair-boost naturally synergizes with locked gems
  const poolSoFar: Array<{ color: GemColor; tier: GemTier }> = [];
  for (const c of state.candidates) {
    if (c.locked) {
      poolSoFar.push({ color: c.color, tier: c.tier });
    }
  }
  for (let i = 0; i < 5; i++) {
    const c = state.candidates[i]!;
    if (c.locked) continue;
    const rolled = rollSingleGem(state, false, poolSoFar);
    let tier = rolled.tier;
    if (state.relics.includes('S2R-R05') && tier < 5 && withRng(state, (r) => r.next() < 0.2)) {
      tier = (tier + 1) as GemTier;
    }
    poolSoFar.push({ color: rolled.color, tier });
    c.color = rolled.color;
    c.tier = tier;
  }
  if (cost > 0 && state.relics.includes('S2R-R03')) {
    const hasMerge = state.candidates.some((cand) => getMergeOutcome(state, cand.index).mergedTier > cand.tier);
    if (!hasMerge) {
      state.gold += Math.floor(cost * 0.5);
    }
  }
  pushSound(state, 'reroll');
  return true;
}

export function getTransmuteCost(state: GameState): number {
  return state.freeTransmutesLeftThisMap > 0 ? 0 : ECONOMY.transmuteCost;
}

export function transmuteCandidate(state: GameState, candidateIndex: number): boolean {
  if (!hasFeature(state, 'alchemy_workshop')) return false;
  if (state.phase !== 'PLACE_5' || state.candidates.length !== 5) return false;
  if (!Number.isInteger(candidateIndex)) return false;
  const c = state.candidates[candidateIndex];
  const cost = getTransmuteCost(state);
  if (!c || state.gold < cost) return false;
  const others = getAvailablePoolColors(state).filter((col) => col !== c.color);
  c.color = withRng(state, (rng) => others[rng.int(others.length)]!);
  if (state.freeTransmutesLeftThisMap > 0) {
    state.freeTransmutesLeftThisMap--;
  } else {
    state.gold -= cost;
  }
  pushSound(state, 'reroll');
  return true;
}

export function getMaxPoolLevel(state: GameState): number {
  const poolTable = getPoolTableForState(state);
  if (isSpire2Mode(state)) return poolTable.length;
  return hasFeature(state, 'prism_guild') ? poolTable.length : Math.min(5, poolTable.length);
}

export function getNextPoolUpgradeCost(state: GameState): number | null {
  if (isSculptorMode(state)) return null;
  if (state.poolLevel >= getMaxPoolLevel(state)) return null;
  const poolTable = getPoolTableForState(state);
  const base = poolTable[state.poolLevel]!.upgradeCost;
  const lord = LORDS_BY_ID[state.runConfig.lordId];
  let mult = lord ? lord.poolUpgradeCostMult : 1;
  if (state.runConfig.ascension >= 4) mult *= 1.15;
  return Math.round(base * mult);
}

export function upgradePool(state: GameState): boolean {
  if (isTerminalPhase(state) || isSculptorMode(state)) return false;
  const cost = getNextPoolUpgradeCost(state);
  if (cost === null || state.gold < cost) return false;
  state.gold -= cost;
  state.poolLevel++;
  pushSound(state, 'merge');
  return true;
}

export function isRuleCoreEquippedElsewhere(state: GameState, coreId: string): Tower | null {
  return state.towers.find((t) => t.ruleCoreIds.includes(coreId)) ?? null;
}

export function getRuleCoreSwapCost(state: GameState): number {
  return state.freeRuleCoreSwapsLeft > 0 ? 0 : ECONOMY.ruleCoreSwapCost;
}

export function designateOverloadTower(state: GameState, towerId: number): boolean {
  if (isTerminalPhase(state)) return false;
  if (!hasRelic(state, 'RL-16')) return false;
  if (!Number.isInteger(towerId)) return false;
  const tower = state.towers.find((t) => t.id === towerId);
  if (!tower || tower.tier < 3) return false;
  if (state.overloadTowerId === tower.id) return true;

  if (state.overloadTowerId !== null) {
    const prev = state.towers.find((t) => t.id === state.overloadTowerId);
    if (prev && prev.overcharge < 1 && prev.ruleCoreIds.length > 1) {
      return false;
    }
  }
  state.overloadTowerId = tower.id;
  pushSound(state, 'socket');
  return true;
}

export function equipRuleCore(state: GameState, towerId: number, coreId: string): boolean {
  if (isTerminalPhase(state)) return false;
  const tower = state.towers.find((t) => t.id === towerId);
  const def = RULE_CORES[coreId];
  if (!tower || !def || !state.ruleCoreBag.includes(coreId)) return false;
  if (def.compatibleColors !== 'any' && !def.compatibleColors.includes(tower.color)) {
    return false;
  }
  if (tower.ruleCoreIds.includes(coreId)) return true;

  const maxCores = getMaxRuleCoreSockets(tower, state);
  const prevHolder = isRuleCoreEquippedElsewhere(state, coreId);
  const willReplaceExisting = tower.ruleCoreIds.length >= maxCores;
  const needsSwapCharge = prevHolder !== null || willReplaceExisting;
  const cost = needsSwapCharge ? getRuleCoreSwapCost(state) : 0;
  if (state.gold < cost) return false;

  if (needsSwapCharge) {
    if (state.freeRuleCoreSwapsLeft > 0) state.freeRuleCoreSwapsLeft--;
    else state.gold -= cost;
  }
  if (prevHolder) {
    prevHolder.ruleCoreIds = prevHolder.ruleCoreIds.filter((id) => id !== coreId);
    pruneOutOfRangePinnedHex(prevHolder, state);
  }
  if (willReplaceExisting) {
    tower.ruleCoreIds[0] = coreId;
  } else {
    tower.ruleCoreIds.push(coreId);
  }
  pruneOutOfRangePinnedHex(tower, state);
  pushSound(state, 'socket');
  return true;
}

function pruneOutOfRangePinnedHex(tower: Tower, state: GameState): void {
  if (
    tower.color === 'green' &&
    tower.pinnedHex &&
    hexDistance(tower.coord, tower.pinnedHex) > getTowerEffectiveRange(tower, state)
  ) {
    tower.pinnedHex = null;
  }
}

export function unequipRuleCore(state: GameState, towerId: number, coreId?: string): boolean {
  if (isTerminalPhase(state)) return false;
  const tower = state.towers.find((t) => t.id === towerId);
  if (!tower || tower.ruleCoreIds.length === 0) return false;
  if (coreId) {
    const idx = tower.ruleCoreIds.indexOf(coreId);
    if (idx === -1) return false;
    tower.ruleCoreIds.splice(idx, 1);
  } else {
    tower.ruleCoreIds.pop();
  }
  pruneOutOfRangePinnedHex(tower, state);
  pushSound(state, 'click');
  return true;
}

export function setTowerTargeting(state: GameState, towerId: number, mode: TargetingMode): boolean {
  if (isTerminalPhase(state)) return false;
  const t = state.towers.find((x) => x.id === towerId);
  if (!t) return false;
  t.targeting = mode;
  return true;
}

export function setTowerPinnedDir(state: GameState, towerId: number, dir: number | null): boolean {
  if (isTerminalPhase(state)) return false;
  const t = state.towers.find((x) => x.id === towerId);
  if (!t || t.color !== 'blue') return false;
  if (dir !== null && (!Number.isInteger(dir) || dir < 0 || dir > 5)) return false;
  t.pinnedDir = dir;
  return true;
}

export function setTowerPinnedHex(state: GameState, towerId: number, coord: HexCoord | null): boolean {
  if (isTerminalPhase(state)) return false;
  const t = state.towers.find((x) => x.id === towerId);
  if (!t || t.color !== 'green') return false;
  if (coord !== null) {
    if (!Number.isInteger(coord.q) || !Number.isInteger(coord.r)) return false;
    if (!isInBounds(coord, state.map.cols, state.map.rows)) return false;
    if (state.tiles[hexKey(coord)] === 'void') return false;
    if (hexDistance(t.coord, coord) > getTowerEffectiveRange(t, state)) return false;
  }
  t.pinnedHex = coord;
  return true;
}

export function expandTowerElementSlot(state: GameState, towerId: number): boolean {
  if (!hasFeature(state, 'prism_awakening')) return false;
  if (isTerminalPhase(state) || state.phase === 'REWARD') return false;
  if (!Number.isInteger(towerId)) return false;
  const tower = state.towers.find((t) => t.id === towerId);
  if (!tower || !canExpandTowerSlot(tower, state)) return false;
  if (state.gold < ECONOMY.slotExpandCost) return false;

  state.gold -= ECONOMY.slotExpandCost;
  tower.slotLimitBroken = true;
  const p = axialToUnitPixel(tower.coord);
  pushVisual(state, {
    kind: 'burst',
    color: '#fde047',
    x1: p.x,
    y1: p.y,
    duration: 0.7,
  });
  pushVisual(state, {
    kind: 'float_text',
    color: '#fde047',
    x1: p.x,
    y1: p.y - 0.5,
    text: '🔓 破限！解鎖 4 元素槽',
    duration: 1.35,
  });
  pushSound(state, 'merge');
  return true;
}

export function awakenTower(state: GameState, towerId: number, awakeningId: string): boolean {
  if (!hasFeature(state, 'prism_awakening')) return false;
  if (isTerminalPhase(state) || state.phase === 'REWARD') return false;
  if (!Number.isInteger(towerId)) return false;
  const tower = state.towers.find((t) => t.id === towerId);
  const def = getAwakeningDef(awakeningId);
  if (!tower || !def) return false;

  const cost = getAwakeningUpgradeCost(tower, awakeningId, state);
  if (cost === null || state.gold < cost) return false;

  state.gold -= cost;
  tower.awakeningId = def.id;
  tower.awakeningAttackCounter = 0;
  pruneOutOfRangePinnedHex(tower, state);
  const p = axialToUnitPixel(tower.coord);
  pushVisual(state, {
    kind: 'burst',
    color: def.primaryColor,
    x1: p.x,
    y1: p.y,
    duration: 0.9,
  });
  pushVisual(state, {
    kind: 'float_text',
    color: def.secondaryColor,
    x1: p.x,
    y1: p.y - 0.55,
    text: `${def.badge} 覺醒：${def.name}！`,
    duration: 1.65,
  });
  pushSound(state, 'awakening');
  return true;
}

export function masterAwakeningTower(state: GameState, towerId: number): boolean {
  if (!hasFeature(state, 'prism_awakening')) return false;
  if (isTerminalPhase(state) || state.phase === 'REWARD') return false;
  if (!Number.isInteger(towerId)) return false;
  const tower = state.towers.find((t) => t.id === towerId);
  if (!tower || !tower.awakeningId) return false;
  const def = getAwakeningDef(tower.awakeningId);
  if (!def) return false;

  const cost = getAwakeningMasteryCost(tower, state);
  if (cost === null || state.gold < cost) return false;

  state.gold -= cost;
  const nextLvl = (tower.masteryLevel ?? 0) + 1;
  tower.masteryLevel = nextLvl;
  const p = axialToUnitPixel(tower.coord);
  pushVisual(state, {
    kind: 'burst',
    color: def.primaryColor,
    x1: p.x,
    y1: p.y,
    duration: 0.85,
  });
  pushVisual(state, {
    kind: 'float_text',
    color: '#fde047',
    x1: p.x,
    y1: p.y - 0.55,
    text: `🔥 專精深化 Lv.${nextLvl}！`,
    duration: 1.5,
  });
  pushSound(state, 'awakening');
  return true;
}
