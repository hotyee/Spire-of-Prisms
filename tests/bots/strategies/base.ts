import { castHexRay, hexDirectionIndex, hexDistance, hexKey, hexNeighbors } from '../../../src/core/hex';
import {
  canMoveSchoolFixture,
  canPlaceTerraformCard,
  dispatchCommand,
  getTowerEffectiveRange,
  getTowerMaxElementSockets,
  isAltarSlate,
  isPathSlate,
  listAllMapHexes,
  resolveRefractionForm,
} from '../../../src/core/simulation';
import { getTowerDistinctColorCount, isPureMonoColorTower } from '../../../src/core/state';
import type {
  GameState,
  GemColor,
  HexCoord,
  RunicSlateId,
  SchoolId,
  SpireCampfireChoice,
  TerraformCard,
  Tower,
} from '../../../src/core/types';

export interface BotDecisionContext {
  state: GameState;
  seed: number;
  triedCardUids: Set<string>;
}

export interface SchoolBotStrategy {
  readonly schoolId: SchoolId;
  /** Optional bonus/penalty for placing a candidate gem on `coord`. */
  scoreCandidateHex(state: GameState, coord: HexCoord, baseScore: number): number;
  /** Optional bonus/penalty for selecting candidate index `i` to build or socket. */
  scoreBuildCandidate(state: GameState, candidateIndex: number, baseScore: number): number;
  /** Whether the bot should socket the chosen candidate instead of building a new tower. */
  shouldSocket(
    state: GameState,
    candidateIndex: number,
    socketTarget: Tower | undefined,
    mergedTier: number,
    overcharge: number,
  ): boolean;
  /** Whether the bot should melt the 4 unused candidates for gold instead of placing walls. */
  shouldMeltUnused(state: GameState): boolean;
  /** Campfire 4-pick-1 decision tailored to the school. */
  chooseCampfireChoice(state: GameState): SpireCampfireChoice;
  /** Shrine 3-pick-1 card scoring tailored to the school. */
  scoreShrineCard(state: GameState, card: TerraformCard): number;
  /** School-specific actions executed during `PREP` (e.g., bag equipping, sculptor drafts, terrain core). */
  runPrepActions(ctx: BotDecisionContext): { cardsApplied: number; slatesPlaced: number; checkpointsPlaced: number };
}

/** Shared helper: count existing towers within 1 hex ring of `coord`. */
export function countAdjacentTowers(state: GameState, coord: HexCoord): number {
  let count = 0;
  for (const t of state.towers) {
    if (hexDistance(t.coord, coord) === 1) count++;
  }
  return count;
}

/** Shared helper: retired terrain fusion always returns false. */
export function hasAdjacentFusionPartner(_state: GameState, _coord: HexCoord, _kind: TerraformCard['kind']): boolean {
  return false;
}

/** Count sign flips along the start→goal axis across consecutive non-trivial legs (4 reversals = 5-pass zigzag). */
export function countAxisReversals(
  start: HexCoord,
  checkpoints: HexCoord[],
  goal: HexCoord,
): number {
  const axQ = goal.q - start.q;
  const axR = goal.r - start.r;
  const pts = [start, ...checkpoints, goal];
  let reversals = 0;
  let lastSign = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const delta = (b.q - a.q) * axQ + (b.r - a.r) * axR;
    // Scale threshold with axis length so noise along perpendicular edges is ignored
    if (Math.abs(delta) < Math.max(2, Math.abs(axQ) + Math.abs(axR))) continue;
    const sign = delta > 0 ? 1 : -1;
    if (lastSign !== 0 && sign !== lastSign) reversals++;
    lastSign = sign;
  }
  return reversals;
}

export interface CheckpointPlacement {
  coord: HexCoord;
  insertIndex?: number;
  newPathLength: number;
}

/** Pick the highest-value valid hex for a single checkpoint card, maximizing path length and axis reversals. */
export function chooseBestCheckpointCoord(
  state: GameState,
  cardUid: string,
): CheckpointPlacement | null {
  const allHexes = listAllMapHexes(state);
  const midR = (state.map.start.r + state.map.goal.r) * 0.5;
  const evaluate = (allowWall: boolean): CheckpointPlacement | null => {
    let best: CheckpointPlacement | null = null;
    let bestScore = -1e9;
    for (const h of allHexes) {
      const tile = state.tiles[hexKey(h)];
      if (allowWall ? tile !== 'wall' : tile !== 'empty') continue;
      const check = canPlaceTerraformCard(state, cardUid, h);
      if (!check.valid) continue;
      const insertIdx = check.resolvedInsertIndex ?? state.map.checkpoints.length;
      const nextCps = [
        ...state.map.checkpoints.slice(0, insertIdx),
        h,
        ...state.map.checkpoints.slice(insertIdx),
      ];
      const reversals = countAxisReversals(state.map.start, nextCps, state.map.goal);
      const poleExtremity = Math.abs(h.r - midR);
      const pathLen = check.newPathLength ?? 0;
      const score = pathLen * 100 + reversals * 40 + poleExtremity * 2;
      if (score > bestScore) {
        bestScore = score;
        best = { coord: h, insertIndex: check.resolvedInsertIndex, newPathLength: pathLen };
      }
    }
    return best;
  };
  return evaluate(false) ?? evaluate(true);
}

/**
 * 2-step lookahead for placing two checkpoint cards simultaneously (Act 3 double grant).
 * Shortlists top single-card extensions plus start/goal-pole anchors and chooses the pair
 * that maximizes total path length and opposing axis reversals ("三進三出").
 */
export function chooseBestCheckpointPair(
  state: GameState,
  firstCardUid: string,
  secondCardUid: string,
): Array<{ cardUid: string; coord: HexCoord; insertIndex?: number }> | null {
  const allHexes = listAllMapHexes(state);
  const scored: Array<{ coord: HexCoord; insertIndex: number; newPathLength: number }> = [];
  for (const h of allHexes) {
    if (state.tiles[hexKey(h)] !== 'empty') continue;
    const check = canPlaceTerraformCard(state, firstCardUid, h);
    if (!check.valid) continue;
    scored.push({
      coord: h,
      insertIndex: check.resolvedInsertIndex ?? state.map.checkpoints.length,
      newPathLength: check.newPathLength ?? 0,
    });
  }
  if (scored.length < 2) return null;

  const shortlistMap = new Map<string, { coord: HexCoord; insertIndex: number; newPathLength: number }>();
  const add = (item: { coord: HexCoord; insertIndex: number; newPathLength: number }) => {
    const k = hexKey(item.coord);
    if (!shortlistMap.has(k)) shortlistMap.set(k, item);
  };

  const byLen = [...scored].sort((a, b) => b.newPathLength - a.newPathLength);
  for (const item of byLen.slice(0, 8)) add(item);
  const byTop = [...scored].sort((a, b) => Math.abs(a.coord.r - state.map.start.r) - Math.abs(b.coord.r - state.map.start.r));
  for (const item of byTop.slice(0, 3)) add(item);
  const byBottom = [...scored].sort((a, b) => Math.abs(a.coord.r - state.map.goal.r) - Math.abs(b.coord.r - state.map.goal.r));
  for (const item of byBottom.slice(0, 3)) add(item);

  const shortlist = [...shortlistMap.values()];
  let bestScore = -1e9;
  let bestPair: Array<{ cardUid: string; coord: HexCoord; insertIndex?: number }> | null = null;

  for (const candA of shortlist) {
    const a = candA.coord;
    const insertA = candA.insertIndex;
    const nextCpsA = [
      ...state.map.checkpoints.slice(0, insertA),
      a,
      ...state.map.checkpoints.slice(insertA),
    ];
    const simStateA: GameState = {
      ...state,
      tiles: { ...state.tiles, [hexKey(a)]: 'checkpoint' },
      map: { ...state.map, checkpoints: nextCpsA },
    };
    for (const candB of shortlist) {
      const b = candB.coord;
      if (hexDistance(a, b) < 2) continue;
      const bCheck = canPlaceTerraformCard(simStateA, secondCardUid, b);
      if (!bCheck.valid) continue;
      const insertB = bCheck.resolvedInsertIndex ?? nextCpsA.length;
      const nextCpsB = [
        ...nextCpsA.slice(0, insertB),
        b,
        ...nextCpsA.slice(insertB),
      ];
      const reversals = countAxisReversals(state.map.start, nextCpsB, state.map.goal);
      const score = (bCheck.newPathLength ?? 0) * 100 + reversals * 120;
      if (score > bestScore) {
        bestScore = score;
        bestPair = [
          { cardUid: firstCardUid, coord: a, insertIndex: insertA },
          { cardUid: secondCardUid, coord: b, insertIndex: insertB },
        ];
      }
    }
  }
  return bestPair;
}

/** Score an interior path hex for a path spatial slate. */
export function scorePathSlateHex(
  state: GameState,
  slateId: RunicSlateId,
  pathIndex: number,
): number {
  const path = state.path;
  if (pathIndex <= 0 || pathIndex >= path.length - 1) return -Infinity;
  const h = path[pathIndex]!;
  let coverage = 0;
  for (const t of state.towers) {
    if (hexDistance(t.coord, h) <= getTowerEffectiveRange(t, state)) {
      coverage += t.tier;
    }
  }
  const progress = pathIndex / Math.max(1, path.length - 1);
  const prev = path[pathIndex - 1]!;
  const next = path[pathIndex + 1]!;
  const isTurn = hexDirectionIndex(prev, h) !== hexDirectionIndex(h, next);

  switch (slateId) {
    case 'slate_bend':
      if (!isTurn) return -Infinity;
      return 100 + coverage * 10 + progress * 5;
    case 'slate_repulse': {
      if (pathIndex < 2) return -Infinity;
      let backCoverage = 0;
      const b1 = path[pathIndex - 1]!;
      const b2 = path[pathIndex - 2]!;
      for (const t of state.towers) {
        const range = getTowerEffectiveRange(t, state);
        if (hexDistance(t.coord, b1) <= range) backCoverage += t.tier;
        if (hexDistance(t.coord, b2) <= range) backCoverage += t.tier;
      }
      return coverage * 10 + backCoverage * 6 + progress * 4;
    }
    case 'slate_vortex': {
      let nearbyPath = 0;
      for (let pi = 0; pi < path.length; pi++) {
        if (pi !== pathIndex && hexDistance(h, path[pi]!) <= 2) nearbyPath++;
      }
      return coverage * 10 + nearbyPath * 4;
    }
    case 'slate_stasis':
      return coverage * 10 + (progress >= 0.25 ? 20 : 0) + progress * 8;
    case 'slate_alchemy':
      return coverage * 8 + (progress >= 0.35 ? 25 : 0) + progress * 12;
    default:
      return coverage * 5;
  }
}

/** Pick the highest-scoring legal interior path hex for a path spatial slate. */
export function chooseBestPathSlateCoord(
  state: GameState,
  slateId: RunicSlateId,
  isLegal: (h: HexCoord) => boolean,
): HexCoord | null {
  if (state.towers.length === 0) return null;
  let bestHex: HexCoord | null = null;
  let bestScore = 0;
  for (let i = 1; i < state.path.length - 1; i++) {
    const h = state.path[i]!;
    if (state.slates?.[hexKey(h)] || !isLegal(h)) continue;
    const score = scorePathSlateHex(state, slateId, i);
    if (score > bestScore) {
      bestScore = score;
      bestHex = h;
    }
  }
  return bestHex;
}

/** Score a tower for an altar spatial slate. */
export function scoreAltarSlateTower(
  state: GameState,
  slateId: RunicSlateId,
  t: Tower,
  pathSet: Set<string>,
): number {
  const ns = hexNeighbors(t.coord);
  switch (slateId) {
    case 'slate_path_haste': {
      const adjPath = ns.filter((n) => pathSet.has(hexKey(n))).length;
      if (adjPath < 1) return -Infinity;
      return adjPath * 25 + t.tier * 8;
    }
    case 'slate_sniper': {
      let minPathDist = 99;
      for (const p of state.path) {
        const d = hexDistance(t.coord, p);
        if (d < minPathDist) minPathDist = d;
      }
      return (minPathDist >= 2 ? 30 : 0) + Math.min(5, minPathDist) * 10 + t.tier * 10;
    }
    case 'slate_solo': {
      const hasAdjTower = ns.some((n) => state.tiles[hexKey(n)] === 'tower');
      if (hasAdjTower) return -Infinity;
      return 60 + t.tier * 12;
    }
    case 'slate_axis': {
      let adj = 0;
      for (const n of ns) {
        const nt = state.tiles[hexKey(n)];
        if (nt === 'tower' || nt === 'ancient_prism' || nt === 'ember_crucible' || nt === 'arc_pylon') {
          adj++;
        }
      }
      if (adj < 1 && state.towers.length < 4) return -Infinity;
      return Math.min(3, adj) * 30 + (adj >= 3 ? 25 : 0) + t.tier * 8;
    }
    case 'slate_purity':
      if (!isPureMonoColorTower(t)) return -Infinity;
      return 60 + t.tier * 15;
    case 'slate_prism_amp': {
      const colors = Math.min(3, getTowerDistinctColorCount(t));
      if (colors < 2 && state.towers.length < 4) return -Infinity;
      return colors * 30 + t.tier * 8;
    }
    default:
      return t.tier * 5;
  }
}

/** Pick the highest-scoring legal tower hex for an altar spatial slate. */
export function chooseBestAltarSlateCoord(
  state: GameState,
  slateId: RunicSlateId,
  isLegal: (h: HexCoord) => boolean,
): HexCoord | null {
  if (state.towers.length === 0) return null;
  const pathSet = new Set(state.path.map(hexKey));
  let bestCoord: HexCoord | null = null;
  let bestScore = 0;
  for (const t of state.towers) {
    if (state.slates?.[hexKey(t.coord)] || !isLegal(t.coord)) continue;
    const score = scoreAltarSlateTower(state, slateId, t, pathSet);
    if (score > bestScore) {
      bestScore = score;
      bestCoord = t.coord;
    }
  }
  return bestCoord;
}

/** Score a candidate hex for placing or relocating a school fixture (ember_crucible / arc_pylon / ancient_prism). */
export function scoreSchoolFixtureHex(
  state: GameState,
  kind: 'ember_crucible' | 'arc_pylon' | 'ancient_prism',
  coord: HexCoord,
  pathSet: Set<string>,
): number {
  const ck = hexKey(coord);
  if (kind === 'ember_crucible') {
    let pathHits = 0;
    for (const p of state.path) {
      if (hexDistance(coord, p) <= 2) pathHits++;
    }
    const redTowers = state.towers.filter((t) => t.color === 'red');
    let nearRed = 0;
    let closeRed = 0;
    for (const t of redTowers) {
      const d = hexDistance(coord, t.coord);
      if (d <= 3) nearRed++;
      if (d <= 4) closeRed++;
    }
    let otherCrucibles = 0;
    for (const [k, tile] of Object.entries(state.tiles)) {
      if (tile !== 'ember_crucible' || k === ck) continue;
      const [qStr, rStr] = k.split(',');
      if (hexDistance(coord, { q: Number(qStr), r: Number(rStr) }) <= 2) otherCrucibles++;
    }
    const penalty = redTowers.length > 0 && closeRed === 0 ? -40 : 0;
    return pathHits * 12 + nearRed * 24 + otherCrucibles * 18 + penalty;
  }

  if (kind === 'arc_pylon') {
    let pathHits = 0;
    for (const p of state.path) {
      if (hexDistance(coord, p) <= 3) pathHits++;
    }
    const yellowTowers = state.towers.filter((t) => t.color === 'yellow');
    let nearYellow = 0;
    let closeYellow = 0;
    for (const t of yellowTowers) {
      const d = hexDistance(coord, t.coord);
      if (d <= 3) nearYellow++;
      if (d <= 4) closeYellow++;
    }
    let otherPylons = 0;
    for (const [k, tile] of Object.entries(state.tiles)) {
      if (tile !== 'arc_pylon' || k === ck) continue;
      const [qStr, rStr] = k.split(',');
      if (hexDistance(coord, { q: Number(qStr), r: Number(rStr) }) <= 3) otherPylons++;
    }
    const penalty = yellowTowers.length > 0 && closeYellow === 0 ? -40 : 0;
    return pathHits * 10 + nearYellow * 24 + otherPylons * 16 + penalty;
  }

  // ancient_prism: best 60° ray path coverage + axial alignment with blue towers + adjacent path bonus
  let bestRayHits = 0;
  for (let dir = 0; dir < 6; dir++) {
    const ray = castHexRay(coord, dir, 6, state.tiles, state.map.cols, state.map.rows, true);
    let hits = 0;
    for (const h of ray.hexes) {
      if (pathSet.has(hexKey(h))) hits++;
    }
    if (hits > bestRayHits) bestRayHits = hits;
  }
  const alignedBlue = state.towers.some(
    (t) =>
      t.color === 'blue' &&
      (coord.q === t.coord.q || coord.r === t.coord.r || coord.q + coord.r === t.coord.q + t.coord.r),
  );
  const adjPath = hexNeighbors(coord).some((n) => pathSet.has(hexKey(n)));
  return bestRayHits * 10 + (alignedBlue ? 28 : 0) + (adjPath ? 8 : 0);
}

/**
 * Pick the highest-value open tower socket for a gem of `(gemColor, gemTier)`.
 * Prioritizes completing missing Refraction Forms (white_prism > orange_flare > purple_shatter > green_blight),
 * building toward refraction on T3+ towers, preserving purity on `slate_purity`, and favoring preferred school chassis.
 */
export function chooseBestSocketTarget(
  state: GameState,
  gemColor: GemColor,
  _gemTier: number,
  preferredChassisColor?: GemColor,
): Tower | undefined {
  const existingForms = new Set<string>();
  for (const t of state.towers) {
    const f = resolveRefractionForm([t.color, ...t.elementSockets.map((s) => s.color)], t.tier);
    if (f) existingForms.add(f.id);
  }

  let bestTower: Tower | undefined;
  let bestScore = -1e9;
  for (const t of state.towers) {
    if (t.elementSockets.length >= getTowerMaxElementSockets(t, state)) continue;
    const curColors = [t.color, ...t.elementSockets.map((s) => s.color)];
    const curForm = resolveRefractionForm(curColors, t.tier);
    const nextColors = [...curColors, gemColor];
    const nextForm = resolveRefractionForm(nextColors, t.tier);
    const alreadyHasColor = curColors.includes(gemColor);

    let score = (t.tier + t.overcharge) * 14;
    if (nextForm && nextForm.id !== curForm?.id) {
      if (nextForm.id === 'white_prism') score += 130;
      else if (nextForm.id === 'orange_flare') score += existingForms.has('orange_flare') ? 40 : 100;
      else if (nextForm.id === 'purple_shatter') score += existingForms.has('purple_shatter') ? 35 : 95;
      else if (nextForm.id === 'green_blight') score += existingForms.has('green_blight') ? 30 : 80;
    } else if (t.tier >= 3 && !alreadyHasColor) {
      score += 45;
    }

    if (gemColor === t.color && isPureMonoColorTower(t)) {
      const onPurity = state.slates?.[hexKey(t.coord)] === 'slate_purity';
      score += onPurity ? 38 : 18;
    }
    if (preferredChassisColor && t.color === preferredChassisColor) {
      score += 30;
    }

    const range = getTowerEffectiveRange(t, state);
    let pathCov = 0;
    for (const p of state.path) {
      if (hexDistance(t.coord, p) <= range) pathCov++;
    }
    score += Math.min(10, pathCov) * 2;

    if (score > bestScore || (score === bestScore && (!bestTower || t.id < bestTower.id))) {
      bestScore = score;
      bestTower = t;
    }
  }
  return bestTower;
}

/** Equips spare gems from `state.gemBag` onto the highest-value open sockets using `chooseBestSocketTarget`. */
export function equipGemBagSmart(state: GameState, preferredChassisColor?: GemColor): void {
  for (let bagIdx = state.gemBag.length - 1; bagIdx >= 0; bagIdx--) {
    const gem = state.gemBag[bagIdx];
    if (!gem) continue;
    const target = chooseBestSocketTarget(state, gem.color, gem.tier, preferredChassisColor);
    if (target) {
      dispatchCommand(state, {
        type: 'EQUIP_ELEMENT_SOCKET',
        towerId: target.id,
        bagIndex: bagIdx,
      });
    }
  }
}

/** Relocates placed school fixtures freely during PREP when a substantially stronger hex (+14 score) exists. */
export function relocateSchoolFixtures(
  state: GameState,
  kind: 'ember_crucible' | 'arc_pylon' | 'ancient_prism',
  maxMoves = 2,
): void {
  if (state.phase !== 'PREP' && state.phase !== 'PLACE_5') return;
  const fixtureKeys = Object.entries(state.tiles)
    .filter(([, tile]) => tile === kind)
    .map(([k]) => k)
    .sort((a, b) => a.localeCompare(b));
  if (fixtureKeys.length === 0) return;

  const pathSet = new Set(state.path.map(hexKey));
  let moves = 0;
  for (const fk of fixtureKeys) {
    if (moves >= maxMoves) break;
    const [qStr, rStr] = fk.split(',');
    const from: HexCoord = { q: Number(qStr), r: Number(rStr) };
    const curScore = scoreSchoolFixtureHex(state, kind, from, pathSet);

    // Pre-score cheaply before calling A* path validation (identical winner, orders of magnitude faster)
    const candidates: Array<{ tk: string; to: HexCoord; score: number }> = [];
    for (const [tk, tile] of Object.entries(state.tiles)) {
      if (tile !== 'empty' || tk === fk) continue;
      const [tqStr, trStr] = tk.split(',');
      const to: HexCoord = { q: Number(tqStr), r: Number(trStr) };
      const score = scoreSchoolFixtureHex(state, kind, to, pathSet);
      if (score >= curScore + 14) {
        candidates.push({ tk, to, score });
      }
    }
    candidates.sort((a, b) => b.score - a.score || a.tk.localeCompare(b.tk));

    for (const cand of candidates) {
      const check = canMoveSchoolFixture(state, from, cand.to);
      if (!check.valid || (check.newPathLength ?? state.path.length) < state.path.length) continue;
      if (dispatchCommand(state, { type: 'MOVE_SCHOOL_FIXTURE', from, to: cand.to })) {
        moves++;
        break;
      }
    }
  }
}

/** Shared helper: pick the highest-value valid hex for a terraform card. */
export function chooseBestTerraformCoord(
  state: GameState,
  card: TerraformCard,
  _preferFusion = false,
): HexCoord | null {
  const path = state.path;
  if (card.kind === 'checkpoint') {
    return chooseBestCheckpointCoord(state, card.uid)?.coord ?? null;
  }

  if (card.kind === 'slate' && card.slateId && isPathSlate(card.slateId)) {
    return chooseBestPathSlateCoord(
      state,
      card.slateId,
      (h) => canPlaceTerraformCard(state, card.uid, h).valid,
    );
  }

  if (card.kind === 'slate' && card.slateId && isAltarSlate(card.slateId)) {
    return chooseBestAltarSlateCoord(
      state,
      card.slateId,
      (h) => canPlaceTerraformCard(state, card.uid, h).valid,
    );
  }

  if (card.kind === 'ember_crucible' || card.kind === 'arc_pylon' || card.kind === 'ancient_prism') {
    const pathSet = new Set(path.map(hexKey));
    const emptyKeys = Object.entries(state.tiles)
      .filter(([, tile]) => tile === 'empty')
      .map(([k]) => k)
      .sort((a, b) => a.localeCompare(b));
    let bestHex: HexCoord | null = null;
    let bestScore = -1e9;
    for (const k of emptyKeys) {
      const [qStr, rStr] = k.split(',');
      const h = { q: Number(qStr), r: Number(rStr) };
      if (!canPlaceTerraformCard(state, card.uid, h).valid) continue;
      const score = scoreSchoolFixtureHex(state, card.kind, h, pathSet);
      if (score > bestScore) {
        bestScore = score;
        bestHex = h;
      }
    }
    return bestHex;
  }

  return null;
}

/** Shared helper: apply all unattempted terraform hand cards immediately. */
export function applyTerraformCardsFromHand(
  ctx: BotDecisionContext,
  preferFusion = false,
): { cardsApplied: number; slatesPlaced: number; checkpointsPlaced: number } {
  let cardsApplied = 0;
  let slatesPlaced = 0;
  let checkpointsPlaced = 0;
  const sp = ctx.state.spire;
  if (!sp || sp.terraformHand.length === 0) {
    return { cardsApplied, slatesPlaced, checkpointsPlaced };
  }

  // 1. Pair-plan unattempted checkpoint cards (e.g., Act 3 double grant -> 5-pass zigzag)
  const pendingCheckpoints = sp.terraformHand.filter(
    (c) => c.kind === 'checkpoint' && !ctx.triedCardUids.has(c.uid),
  );
  let cpIdx = 0;
  while (cpIdx + 1 < pendingCheckpoints.length) {
    const first = pendingCheckpoints[cpIdx]!;
    const second = pendingCheckpoints[cpIdx + 1]!;
    const pair = chooseBestCheckpointPair(ctx.state, first.uid, second.uid);
    if (!pair) break;
    ctx.triedCardUids.add(first.uid);
    ctx.triedCardUids.add(second.uid);
    for (const step of pair) {
      if (
        dispatchCommand(ctx.state, {
          type: 'APPLY_TERRAFORM_CARD',
          cardUid: step.cardUid,
          coord: step.coord,
          insertIndex: step.insertIndex,
        })
      ) {
        cardsApplied++;
        checkpointsPlaced++;
      }
    }
    cpIdx += 2;
  }

  // 2. Apply any remaining single unattempted checkpoint cards
  for (let i = cpIdx; i < pendingCheckpoints.length; i++) {
    const card = pendingCheckpoints[i]!;
    if (ctx.triedCardUids.has(card.uid)) continue;
    ctx.triedCardUids.add(card.uid);
    const placement = chooseBestCheckpointCoord(ctx.state, card.uid);
    if (!placement) continue;
    if (
      dispatchCommand(ctx.state, {
        type: 'APPLY_TERRAFORM_CARD',
        cardUid: card.uid,
        coord: placement.coord,
        insertIndex: placement.insertIndex,
      })
    ) {
      cardsApplied++;
      checkpointsPlaced++;
    }
  }

  // 3. Apply all other unattempted terraform hand cards
  for (const card of [...sp.terraformHand]) {
    if (card.kind === 'checkpoint' || ctx.triedCardUids.has(card.uid)) continue;
    ctx.triedCardUids.add(card.uid);
    const coord = chooseBestTerraformCoord(ctx.state, card, preferFusion);
    if (!coord) continue;
    if (dispatchCommand(ctx.state, { type: 'APPLY_TERRAFORM_CARD', cardUid: card.uid, coord })) {
      cardsApplied++;
      if (card.kind === 'slate') slatesPlaced++;
    }
  }
  return { cardsApplied, slatesPlaced, checkpointsPlaced };
}
