import { GEM_COLORS, RULE_CORES } from '../../src/core/data';
import { castHexRay, hexDistance, hexKey } from '../../src/core/hex';
import { SeededRNG } from '../../src/core/rng';
import {
  assertInvariants,
  canExpandTowerSlot,
  canPlaceTerraformCard,
  createRunState,
  computeSpireGates,
  createSpireRunState,
  previewSpireShape,
  dispatchCommand,
  FIXED_DT,
  getActiveSchoolId,
  getAwakeningMasteryCost,
  getEligibleAwakenings,
  getMaxRuleCoreSockets,
  getMergeOutcome,
  getRerollCost,
  getSelectableSpireNodeIds,
  getTowerCoveragePreview,
  getTowerEffectiveRange,
  isRuleCoreEquippedElsewhere,
  isShopHealBlocked,
  listAllMapHexes,
  previewCandidatePlacement,
  resolveRefractionForm,
  SPIRE_EVENTS_BY_ID,
  SPIRE2_RELICS_BY_ID,
  stepSimulation,
} from '../../src/core/simulation';
import type { GameState, GemColor, HexCoord, RunConfigInput, SpireCampfireChoice, TerraformCard } from '../../src/core/types';
import { getBotStrategyForSchool, type SchoolBotStrategy } from './strategies';
import {
  chooseBestCheckpointCoord,
  chooseBestCheckpointPair,
  chooseBestSocketTarget,
  chooseBestTerraformCoord,
} from './strategies/base';

export type BotGameMode = 'spire' | 'legacy';

export interface RunSummary {
  mode: BotGameMode;
  seed: number;
  victory: boolean;
  finalPhase: GameState['phase'];
  mapReached: number;
  waveReached: number;
  hpRemaining: number;
  totalKills: number;
  totalLeaks: number;
  totalMerges: number;
  totalSockets: number;
  ticksSimulated: number;
  primaryColor: GemColor;
  map2Id: string | null;
  map3Id: string | null;
  ownedRuleCores: string[];
  ownedRelics: string[];
  // Pro-bot telemetry
  awakeningsDone?: number;
  masteriesDone?: number;
  slotsExpanded?: number;
  locksUsed?: number;
  // Spire-specific telemetry (populated when mode === 'spire')
  spireActReached?: number;
  spireFloorReached?: number; // 0..8 within spireActReached
  spireFloorsCleared?: number; // 0..27
  terraformCardsApplied?: number;
  slatesPlaced?: number;
  checkpointsPlaced?: number;
  eventsResolved?: number;
  campfiresVisited?: number;
  shopsVisited?: number;
  shrinesVisited?: number;
  // School-specific mechanism engagement telemetry
  echoTowers?: number;
  mixedColorTowers?: number;
  refractionTowers?: number;
  fusedTerrainCount?: number;
  finalPathLength?: number;
}

function getProtectedBlueCorridors(state: GameState, pathSet: Set<string>): Set<string> {
  const protectedHexes = new Set<string>();
  const blueSources: Array<{ coord: HexCoord; range: number }> = [];
  for (const t of state.towers) {
    if (t.color === 'blue') {
      blueSources.push({ coord: t.coord, range: getTowerEffectiveRange(t, state) });
    }
  }
  for (const c of state.candidates) {
    if (c.color === 'blue') {
      blueSources.push({ coord: c.coord, range: 5 });
    }
  }
  for (const src of blueSources) {
    for (let dir = 0; dir < 6; dir++) {
      const ray = castHexRay(src.coord, dir, src.range, state.tiles, state.map.cols, state.map.rows);
      if (ray.hexes.length === 0) continue;
      let pathHits = 0;
      for (const h of ray.hexes) {
        if (pathSet.has(hexKey(h))) pathHits++;
      }
      if (pathHits >= 1) {
        const keepLen = Math.min(ray.hexes.length, src.range);
        for (let i = 0; i < keepLen; i++) {
          protectedHexes.add(hexKey(ray.hexes[i]!));
        }
      }
    }
  }
  return protectedHexes;
}

function countNearbyPathHexes(path: readonly HexCoord[], coord: HexCoord, radius = 3): number {
  let count = 0;
  for (const p of path) {
    if (hexDistance(coord, p) <= radius) count++;
  }
  return count;
}

function chooseNextCandidateHex(state: GameState, strategy?: SchoolBotStrategy): HexCoord | null {
  const candSet = new Set(state.candidates.map((c) => hexKey(c.coord)));
  const pathSet = new Set(state.path.map(hexKey));
  const blueCorridors = getProtectedBlueCorridors(state, pathSet);

  // 0. Once the initial maze bends are established (>= 2 towers), if an unoccupied plateau overlooks
  // the path (dist <= 2), grab 1 high-ground perch on candidate #1 to weigh maze extension vs. firepower.
  if (
    state.candidates.length === 0 &&
    state.towers.length >= 2 &&
    state.map.plateaus &&
    state.map.plateaus.length > 0
  ) {
    let bestPlateau: HexCoord | null = null;
    let bestHits = 0;
    for (const pl of state.map.plateaus) {
      const k = hexKey(pl);
      if (state.tiles[k] !== 'plateau' || candSet.has(k)) continue;
      let hits = 0;
      for (const p of state.path) {
        if (hexDistance(pl, p) <= 2) hits++;
      }
      if (hits > bestHits) {
        bestHits = hits;
        bestPlateau = pl;
      }
    }
    if (bestPlateau) return bestPlateau;
  }

  // 1. Evaluate up to 10 evenly spaced empty hexes directly ON the current path (lengths maze fast),
  // weighting tie-breaks toward central multi-pass kill zones and avoiding Blue sightlines.
  let bestPathHex: HexCoord | null = null;
  let bestDelta = -1e9;
  let fallbackPathHex: HexCoord | null = null;
  let fallbackDelta = -1e9;
  const stride = Math.max(1, Math.floor(state.path.length / 10));
  for (let i = 1; i < state.path.length - 1; i += stride) {
    const h = state.path[i]!;
    const k = hexKey(h);
    if (state.tiles[k] !== 'empty' || candSet.has(k)) continue;
    const preview = previewCandidatePlacement(state, h);
    if (preview.valid && preview.deltaSteps > 0) {
      const killZone = Math.min(18, countNearbyPathHexes(state.path, h, 3)) * 0.45;
      const baseScore = preview.deltaSteps * 3 + killZone;
      const score = strategy ? strategy.scoreCandidateHex(state, h, baseScore) : baseScore;
      if (!blueCorridors.has(k) && score > bestDelta) {
        bestDelta = score;
        bestPathHex = h;
      } else if (score > fallbackDelta) {
        fallbackDelta = score;
        fallbackPathHex = h;
      }
    }
  }
  if (bestPathHex) return bestPathHex;

  // 2. Otherwise pick the empty/plateau hex adjacent to the path with strongest multi-pass kill-zone coverage,
  // preferring hexes outside active Blue sightline corridors.
  const all = listAllMapHexes(state);
  const allowWallTransmute = state.runConfig.unlockedFeatures.includes('alchemy_workshop');
  let bestAdjEmpty: HexCoord | null = null;
  let bestAdjScore = -1;
  let fallbackAdjEmpty: HexCoord | null = null;
  let fallbackAdjScore = -1;
  let fallbackWall: HexCoord | null = null;
  for (const h of all) {
    const k = hexKey(h);
    if (candSet.has(k) || pathSet.has(k)) continue;
    const kind = state.tiles[k];
    if (kind !== 'empty' && kind !== 'plateau' && (!allowWallTransmute || kind !== 'wall')) continue;
    if (kind === 'empty') {
      const tk = state.terrain[k];
      if (tk && tk !== 'vein') continue;
    }

    let adj = false;
    for (const p of state.path) {
      if (hexDistance(h, p) === 1) {
        adj = true;
        break;
      }
    }
    if (!adj) continue;
    if (kind === 'empty' || kind === 'plateau') {
      const kz = countNearbyPathHexes(state.path, h, 3);
      if (!blueCorridors.has(k)) {
        if (kz > bestAdjScore) {
          bestAdjScore = kz;
          bestAdjEmpty = h;
        }
      } else if (kz > fallbackAdjScore) {
        fallbackAdjScore = kz;
        fallbackAdjEmpty = h;
      }
    } else if (!fallbackWall) {
      fallbackWall = h;
    }
  }
  if (bestAdjEmpty) return bestAdjEmpty;
  if (fallbackPathHex) return fallbackPathHex;
  if (fallbackAdjEmpty) return fallbackAdjEmpty;
  if (fallbackWall) return fallbackWall;

  // 3. Final fallback scan across entire board
  for (const h of all) {
    if (previewCandidatePlacement(state, h).valid) {
      return h;
    }
  }
  return null;
}

function accumulateMapTowerStats(
  state: GameState,
  dmgByColor: Record<GemColor, number>,
  tierWeightByColor: Record<GemColor, number>,
): void {
  for (const t of state.towers) {
    dmgByColor[t.color] += t.totalDamage;
    tierWeightByColor[t.color] += (t.tier + t.overcharge) * (t.tier + t.overcharge);
  }
}

function resolvePrimaryColor(
  dmgByColor: Record<GemColor, number>,
  tierWeightByColor: Record<GemColor, number>,
): GemColor {
  let best: GemColor = 'red';
  let bestWeight = -1;
  let bestDmg = -1;
  for (const c of GEM_COLORS) {
    const w = tierWeightByColor[c];
    const d = dmgByColor[c];
    if (w > bestWeight || (w === bestWeight && d > bestDmg)) {
      bestWeight = w;
      bestDmg = d;
      best = c;
    }
  }
  return best;
}

interface SpireTelemetryCounters {
  terraformCardsApplied: number;
  slatesPlaced: number;
  checkpointsPlaced: number;
  eventsResolved: number;
  campfiresVisited: number;
  shopsVisited: number;
  shrinesVisited: number;
}

interface SpireBoardSnapshot {
  act: number;
  towers: Map<number, string>;
  slates: Map<string, string>;
  checkpoints: Set<string>;
}

function takeSpireBoardSnapshot(state: GameState): SpireBoardSnapshot {
  return {
    act: state.spire?.act ?? 1,
    towers: new Map(state.towers.map((t) => [t.id, hexKey(t.coord)])),
    slates: new Map(Object.entries(state.slates ?? {})),
    checkpoints: new Set(state.map.checkpoints.map((c) => hexKey(c))),
  };
}

function assertSpireExpansionPreserved(prev: SpireBoardSnapshot, state: GameState, seed: number): void {
  const curTowers = new Map(state.towers.map((t) => [t.id, hexKey(t.coord)]));
  for (const [id, coordKey] of prev.towers) {
    if (curTowers.get(id) !== coordKey) {
      throw new Error(
        `Spire expansion lost/moved tower id=${id} (was ${coordKey}, now ${String(curTowers.get(id))}, seed=${seed}, act=${state.spire?.act})`,
      );
    }
  }
  const curSlates = state.slates ?? {};
  for (const [k, slateId] of prev.slates) {
    if (curSlates[k] !== slateId) {
      throw new Error(
        `Spire expansion lost slate ${slateId} at ${k} (seed=${seed}, act=${state.spire?.act})`,
      );
    }
  }
  const curCps = new Set(state.map.checkpoints.map((c) => hexKey(c)));
  for (const cpKey of prev.checkpoints) {
    if (!curCps.has(cpKey)) {
      throw new Error(`Spire expansion lost checkpoint at ${cpKey} (seed=${seed}, act=${state.spire?.act})`);
    }
  }
}

function chooseTerraformCoord(state: GameState, card: TerraformCard): HexCoord | null {
  const pathSet = new Set(state.path.map((h) => hexKey(h)));

  // Slates: delegate strictly to shared spatial placement scorer (do not waste on empty hexes before towers exist)
  if (card.kind === 'slate') {
    return chooseBestTerraformCoord(state, card);
  }

  // Checkpoint: pick the legal hex that maximizes path length and axis reversals
  const allHexes = listAllMapHexes(state);
  if (card.kind === 'checkpoint') {
    return chooseBestCheckpointCoord(state, card.uid)?.coord ?? null;
  }

  // General fixture/card fallback: prefer legal hex near current path
  let bestHex: HexCoord | null = null;
  let bestScore = -1e9;
  for (const h of allHexes) {
    const check = canPlaceTerraformCard(state, card.uid, h);
    if (!check.valid) continue;
    let score = (check.newPathLength ?? state.path.length) - state.path.length;
    if (!pathSet.has(hexKey(h))) {
      let minDist = 99;
      for (const p of state.path) {
        const d = hexDistance(h, p);
        if (d < minDist) minDist = d;
      }
      score += Math.max(0, 4 - minDist) * 2;
    }
    if (score > bestScore) {
      bestScore = score;
      bestHex = h;
    }
  }
  return bestHex;
}

function scoreRelicOption(state: GameState, relicId: string): number {
  const def = SPIRE2_RELICS_BY_ID[relicId];
  const school = getActiveSchoolId(state);
  let score = 10;
  if (def?.pool === 'school' && def.schoolId === school) score += 40;
  switch (relicId) {
    case 'S2R-B04':
      score += 45;
      break;
    case 'S2R-C11':
      score += 38;
      break;
    case 'S2R-C03':
      score += 32;
      break;
    case 'S2R-C01':
      score += 28;
      break;
    case 'S2R-C06':
      score += 25;
      break;
    case 'S2R-C09':
      score += 24;
      break;
    case 'S2R-B01':
      score += state.hp >= 10 ? 20 : -15;
      break;
    case 'S2R-B03':
      score += state.maxHp <= 9 ? -25 : 15;
      break;
    default:
      break;
  }
  return score;
}

function scoreSpireNode(state: GameState, kind: string, hpRatio: number): number {
  if (kind === 'boss') return 100;
  if (hpRatio <= 0.45) {
    if (kind === 'shop') return 90;
    if (kind === 'campfire') return 80;
    if (kind === 'shrine') return 60;
    if (kind === 'event') return 45;
    if (kind === 'combat') return 30;
    return 10; // elite
  }
  if (kind === 'shrine') return 75;
  if (kind === 'elite') return state.towers.length >= 3 ? 72 : 35;
  if (kind === 'shop') return state.gold >= 65 ? 68 : 35;
  if (kind === 'event') return 60;
  if (kind === 'combat') return 50;
  if (kind === 'campfire') return state.poolLevel < 8 ? 52 : 30;
  return 20;
}

function stepSpireMapPhase(
  state: GameState,
  seed: number,
  counters: SpireTelemetryCounters,
  triedCardUids: Set<string>,
): void {
  const sp = state.spire!;

  // 0. Choose board expansion (M5-E2): value longer enemy route (path gain) and extra build space
  if (sp.pendingExpansion) {
    const oldGates = computeSpireGates(sp.shapeCells);
    const oldLen = hexDistance(oldGates.start, oldGates.goal);
    let bestId = sp.pendingExpansion.options[0]!;
    let bestScore = -1e9;
    for (const id of sp.pendingExpansion.options) {
      const next = previewSpireShape(sp.shapeCells, id);
      const g = computeSpireGates(next);
      const pathGain = hexDistance(g.start, g.goal) - oldLen;
      const spaceGain = next.length - sp.shapeCells.length;
      const score = pathGain * 3 + spaceGain * 0.2;
      if (score > bestScore) {
        bestScore = score;
        bestId = id;
      }
    }
    if (!dispatchCommand(state, { type: 'CHOOSE_SPIRE_EXPANSION', shapeId: bestId })) {
      throw new Error(`Failed to choose Spire expansion ${bestId} (seed=${seed})`);
    }
    return;
  }

  const strategy = getBotStrategyForSchool(state.schoolId);

  // 1. Resolve pending Campfire
  if (sp.pendingCampfire) {
    counters.campfiresVisited++;
    const choice = strategy.chooseCampfireChoice(state);
    if (!dispatchCommand(state, { type: 'RESOLVE_SPIRE_CAMPFIRE', choice })) {
      throw new Error(`Failed to resolve Spire campfire (seed=${seed}, choice=${choice})`);
    }
    return;
  }

  // 2. Resolve pending Shrine
  if (sp.pendingShrineChoices && sp.pendingShrineChoices.length > 0) {
    counters.shrinesVisited++;
    const choices = sp.pendingShrineChoices;
    let bestIdx = 0;
    let bestScore = -1;
    for (let i = 0; i < choices.length; i++) {
      const s = strategy.scoreShrineCard(state, choices[i]!);
      if (s > bestScore) {
        bestScore = s;
        bestIdx = i;
      }
    }
    if (!dispatchCommand(state, { type: 'PICK_SPIRE_SHRINE_CARD', choiceIndex: bestIdx })) {
      throw new Error(`Failed to pick Spire shrine card (seed=${seed}, idx=${bestIdx})`);
    }
    return;
  }

  // 3. Resolve pending Event (Spire 2.0 or legacy)
  if (sp.pendingSpire2EventId) {
    counters.eventsResolved++;
    if (!dispatchCommand(state, { type: 'RESOLVE_SPIRE_EVENT', choiceIndex: 0 })) {
      if (!dispatchCommand(state, { type: 'RESOLVE_SPIRE_EVENT', choiceIndex: 1 })) {
        throw new Error(`Failed to resolve Spire 2.0 event ${sp.pendingSpire2EventId} (seed=${seed})`);
      }
    }
    return;
  }
  if (sp.pendingEventId) {
    counters.eventsResolved++;
    const ev = SPIRE_EVENTS_BY_ID[sp.pendingEventId];
    const legalIndices: number[] = [];
    for (let i = 0; i < ev.choices.length; i++) {
      const ch = ev.choices[i]!;
      if (!ch.canSelect || ch.canSelect(state)) {
        legalIndices.push(i);
      }
    }
    if (legalIndices.length === 0) {
      throw new Error(`Spire event ${sp.pendingEventId} has 0 legal choices (seed=${seed})`);
    }
    // Prefer safe choice (usually last) when HP is low; otherwise try first exciting choice
    const choiceIndex =
      state.hp <= 8 ? legalIndices[legalIndices.length - 1]! : legalIndices[0]!;
    if (!dispatchCommand(state, { type: 'RESOLVE_SPIRE_EVENT', choiceIndex })) {
      throw new Error(`Failed to resolve Spire event ${sp.pendingEventId} (seed=${seed}, idx=${choiceIndex})`);
    }
    return;
  }

  // 4. Opportunistically apply terraform hand cards (attempt each UID at most once per visit)
  if (sp.terraformHand.length > 0) {
    const pendingCheckpoints = sp.terraformHand.filter(
      (c) => c.kind === 'checkpoint' && !triedCardUids.has(c.uid),
    );
    let cpIdx = 0;
    while (cpIdx + 1 < pendingCheckpoints.length) {
      const first = pendingCheckpoints[cpIdx]!;
      const second = pendingCheckpoints[cpIdx + 1]!;
      const pair = chooseBestCheckpointPair(state, first.uid, second.uid);
      if (!pair) break;
      triedCardUids.add(first.uid);
      triedCardUids.add(second.uid);
      for (const step of pair) {
        if (
          dispatchCommand(state, {
            type: 'APPLY_TERRAFORM_CARD',
            cardUid: step.cardUid,
            coord: step.coord,
            insertIndex: step.insertIndex,
          })
        ) {
          counters.terraformCardsApplied++;
          counters.checkpointsPlaced++;
        }
      }
      cpIdx += 2;
    }
    for (let i = cpIdx; i < pendingCheckpoints.length; i++) {
      const card = pendingCheckpoints[i]!;
      if (triedCardUids.has(card.uid)) continue;
      triedCardUids.add(card.uid);
      const placement = chooseBestCheckpointCoord(state, card.uid);
      if (!placement) continue;
      if (
        dispatchCommand(state, {
          type: 'APPLY_TERRAFORM_CARD',
          cardUid: card.uid,
          coord: placement.coord,
          insertIndex: placement.insertIndex,
        })
      ) {
        counters.terraformCardsApplied++;
        counters.checkpointsPlaced++;
      }
    }
    for (const card of [...sp.terraformHand]) {
      if (card.kind === 'checkpoint' || triedCardUids.has(card.uid)) continue;
      triedCardUids.add(card.uid);
      const coord = chooseTerraformCoord(state, card);
      if (!coord) continue;
      const applied = dispatchCommand(state, {
        type: 'APPLY_TERRAFORM_CARD',
        cardUid: card.uid,
        coord,
      });
      if (applied) {
        counters.terraformCardsApplied++;
        if (card.kind === 'slate') counters.slatesPlaced++;
      }
    }
  }

  // 5. Select next Spire DAG node
  const selectable = getSelectableSpireNodeIds(state);
  if (selectable.length === 0) {
    throw new Error(`Spire DAG softlock: 0 selectable nodes (seed=${seed}, act=${sp.act}, floor=${sp.floor})`);
  }
  const hpRatio = state.hp / Math.max(1, state.maxHp);
  let bestNodeId = selectable[0]!;
  let bestScore = -1e9;
  for (let i = 0; i < selectable.length; i++) {
    const id = selectable[i]!;
    const node = sp.graph.find((n) => n.id === id)!;
    // Slight deterministic tie-break by seed + floor so different seeds explore diverse paths
    const tieBreak = ((seed + sp.act * 31 + sp.floor * 13 + i * 7) % 11) * 0.1;
    const score = scoreSpireNode(state, node.kind, hpRatio) + tieBreak;
    if (score > bestScore) {
      bestScore = score;
      bestNodeId = id;
    }
  }
  const chosenNode = sp.graph.find((n) => n.id === bestNodeId)!;
  if (chosenNode.kind === 'shop') counters.shopsVisited++;
  triedCardUids.clear();
  if (!dispatchCommand(state, { type: 'SELECT_SPIRE_NODE', nodeId: bestNodeId })) {
    throw new Error(`Failed to select Spire node ${bestNodeId} (seed=${seed})`);
  }
}

/**
 * Runs a complete deterministic game using a rule-based Heuristic Playtest Bot
 * exclusively via `dispatchCommand()` and `stepSimulation()`, with strict Softlock
 * detection and invariant verification.
 */
export function runHeuristicGame(
  seed: number,
  options: { checkInvariantsEveryNTicks?: number; runConfig?: RunConfigInput; mode?: BotGameMode } = {},
): RunSummary {
  const mode: BotGameMode = options.mode ?? 'spire';
  const state =
    mode === 'spire'
      ? createSpireRunState(seed, options.runConfig)
      : createRunState(seed, options.runConfig);
  const invStride = options.checkInvariantsEveryNTicks ?? 30;
  let totalTicks = 0;
  let nonCombatActions = 0;
  const maxNonCombatActions = mode === 'spire' ? 4000 : 2400;
  const maxTicksPerWave = 60 * 180; // 180 sim seconds hard softlock ceiling per wave

  const dmgByColor: Record<GemColor, number> = { red: 0, blue: 0, yellow: 0, green: 0, purple: 0 };
  const countByColor: Record<GemColor, number> = { red: 0, blue: 0, yellow: 0, green: 0, purple: 0 };
  let map2Id: string | null = null;
  let map3Id: string | null = null;
  const spireCounters: SpireTelemetryCounters = {
    terraformCardsApplied: 0,
    slatesPlaced: 0,
    checkpointsPlaced: 0,
    eventsResolved: 0,
    campfiresVisited: 0,
    shopsVisited: 0,
    shrinesVisited: 0,
  };
  let awakeningsDone = 0;
  let masteriesDone = 0;
  let slotsExpanded = 0;
  let locksUsed = 0;
  const triedCardUids = new Set<string>();
  const strategy = getBotStrategyForSchool(state.schoolId);
  let lastSpireSnapshot = mode === 'spire' ? takeSpireBoardSnapshot(state) : null;

  assertInvariants(state);

  while (state.phase !== 'VICTORY' && state.phase !== 'DEFEAT') {
    if (mode === 'spire' && state.spire && lastSpireSnapshot) {
      if (state.spire.act > lastSpireSnapshot.act) {
        assertSpireExpansionPreserved(lastSpireSnapshot, state, seed);
      }
      lastSpireSnapshot = takeSpireBoardSnapshot(state);
    }

    if (state.phase === 'SPIRE_MAP') {
      nonCombatActions++;
      if (nonCombatActions > maxNonCombatActions) {
        throw new Error(
          `Softlock detected in SPIRE_MAP (seed=${seed}, act=${state.spire?.act}, floor=${state.spire?.floor})`,
        );
      }
      stepSpireMapPhase(state, seed, spireCounters, triedCardUids);
      if (invStride > 0) assertInvariants(state);
      continue;
    }

    if (state.phase === 'PLACE_5') {
      nonCombatActions++;
      if (nonCombatActions > maxNonCombatActions) {
        throw new Error(`Softlock detected in PLACE_5 (seed=${seed}, map=${state.mapIndex + 1}, wave=${state.wave})`);
      }

      while (state.candidates.length < 5) {
        const spot = chooseNextCandidateHex(state, strategy);
        if (!spot) {
          throw new Error(`No valid candidate hex available (seed=${seed}, map=${state.mapIndex + 1}, wave=${state.wave})`);
        }
        const placed = dispatchCommand(state, { type: 'PLACE_CANDIDATE', coord: spot });
        if (!placed) {
          throw new Error(`Failed placing validated candidate hex (seed=${seed})`);
        }
      }

      // Pro Bot v2: lock best high-tier candidate on free reroll, and spend gold rerolling once when no merge/high-tier appears
      const hasAnyMerge = state.candidates.some((_, i) => getMergeOutcome(state, i).didUpgrade);
      const targetTier = Math.min(4, state.poolLevel + 1);
      const hasHighTier = state.candidates.some((c) => c.tier >= targetTier);
      const rerollCost = getRerollCost(state);
      const shouldFreeReroll = !hasAnyMerge && !hasHighTier && rerollCost === 0;
      const shouldPaidReroll =
        !hasAnyMerge &&
        !hasHighTier &&
        state.rerollsThisWave === 0 &&
        rerollCost > 0 &&
        state.gold >= rerollCost + 45 &&
        state.towers.length >= 2;
      if (shouldFreeReroll || shouldPaidReroll) {
        if (shouldFreeReroll) {
          let bestLockIdx = -1;
          let bestLockTier = Math.max(1, targetTier - 1) - 1;
          for (let i = 0; i < state.candidates.length; i++) {
            const c = state.candidates[i]!;
            if (c.tier > bestLockTier) {
              bestLockTier = c.tier;
              bestLockIdx = i;
            }
          }
          if (bestLockIdx >= 0 && !state.candidates[bestLockIdx]!.locked) {
            if (dispatchCommand(state, { type: 'TOGGLE_CANDIDATE_LOCK', candidateIndex: bestLockIdx })) {
              locksUsed++;
            }
          }
        }
        dispatchCommand(state, { type: 'REROLL_CANDIDATES' });
      }

      // Select highest-value candidate (prioritizing merges, overcharges, path sightline coverage, and color diversity)
      const pathSet = new Set(state.path.map(hexKey));
      let bestIdx = 0;
      let bestScore = -1;
      for (let i = 0; i < 5; i++) {
        const c = state.candidates[i]!;
        const m = getMergeOutcome(state, i);
        const alreadyHasColor = state.towers.some((t) => t.color === c.color);
        const onPlateau = (state.elevation?.[hexKey(c.coord)] ?? 0) >= 1;
        let pathCov = 0;
        if (c.color === 'blue') {
          const otherCandKeys = new Set<string>();
          for (let j = 0; j < 5; j++) {
            if (j !== i) otherCandKeys.add(hexKey(state.candidates[j]!.coord));
          }
          const tilesAfter = { ...state.tiles };
          for (const ok of otherCandKeys) {
            tilesAfter[ok] = (state.elevation?.[ok] ?? 0) >= 1 ? 'plateau' : 'wall';
          }
          const range = 4 + (m.mergedTier >= 2 ? 1 : 0) + (m.mergedTier >= 4 ? 1 : 0) + (onPlateau ? 1 : 0);
          for (let dir = 0; dir < 6; dir++) {
            const ray = castHexRay(c.coord, dir, range, tilesAfter, state.map.cols, state.map.rows);
            for (const h of ray.hexes) {
              if (pathSet.has(hexKey(h))) pathCov++;
            }
          }
        } else {
          const cov = getTowerCoveragePreview(state, c.coord, c.color, m.mergedTier, null, null, [], 0);
          for (const h of cov.hexes) {
            if (pathSet.has(hexKey(h))) pathCov++;
          }
        }
        const baseScore =
          (m.mergedTier + m.overcharge) * 100 +
          (m.didUpgrade ? 45 : 0) +
          (alreadyHasColor ? 0 : 12) +
          (onPlateau ? 16 : 0) +
          Math.min(12, pathCov) * 4;
        const s = strategy.scoreBuildCandidate(state, i, baseScore);
        if (s > bestScore) {
          bestScore = s;
          bestIdx = i;
        }
      }
      const bestMerge = getMergeOutcome(state, bestIdx);
      const chosenCand = state.candidates[bestIdx]!;
      const preferredChassis: GemColor | undefined =
        state.schoolId === 'ember_mortar'
          ? 'red'
          : state.schoolId === 'volt_conductor'
            ? 'yellow'
            : state.schoolId === 'prism_lens'
              ? 'blue'
              : undefined;

      // Decide Build Tower vs Refraction-Aware Socket
      const socketTarget = chooseBestSocketTarget(
        state,
        chosenCand.color,
        bestMerge.mergedTier,
        preferredChassis,
      );
      let completesMissingRefraction = false;
      if (socketTarget) {
        const curColors = [socketTarget.color, ...socketTarget.elementSockets.map((s) => s.color)];
        const curForm = resolveRefractionForm(curColors, socketTarget.tier);
        const nextForm = resolveRefractionForm([...curColors, chosenCand.color], socketTarget.tier);
        if (nextForm && nextForm.id !== curForm?.id) {
          const alreadyHasForm = state.towers.some(
            (t) =>
              resolveRefractionForm([t.color, ...t.elementSockets.map((s) => s.color)], t.tier)?.id ===
              nextForm.id,
          );
          if (!alreadyHasForm) completesMissingRefraction = true;
        }
      }

      const shouldSocket =
        (completesMissingRefraction && state.towers.length >= 3 && bestMerge.overcharge === 0) ||
        strategy.shouldSocket(
          state,
          bestIdx,
          socketTarget,
          bestMerge.mergedTier,
          bestMerge.overcharge,
        );

      if (shouldSocket && socketTarget) {
        dispatchCommand(state, {
          type: 'CONFIRM_SOCKET_TOWER',
          candidateIndex: bestIdx,
          targetTowerId: socketTarget.id,
        });
      } else {
        const shouldMelt = strategy.shouldMeltUnused(state);
        dispatchCommand(state, {
          type: 'CONFIRM_BUILD_TOWER',
          candidateIndex: bestIdx,
          meltUnused: shouldMelt,
        });
      }
      if (invStride > 0) assertInvariants(state);
      continue;
    }

    if (state.phase === 'PREP') {
      nonCombatActions++;
      if (nonCombatActions > maxNonCombatActions) {
        throw new Error(`Softlock detected in PREP (seed=${seed}, map=${state.mapIndex + 1}, wave=${state.wave})`);
      }

      const prepStats = strategy.runPrepActions({ state, seed, triedCardUids });
      spireCounters.terraformCardsApplied += prepStats.cardsApplied;
      spireCounters.slatesPlaced += prepStats.slatesPlaced;
      spireCounters.checkpointsPlaced += prepStats.checkpointsPlaced;

      // If holding RL-16 and no overload tower is designated yet, designate strongest T3+ tower
      if (state.relics.includes('RL-16') && state.overloadTowerId === null) {
        const bestT3 = state.towers
          .filter((t) => t.tier >= 3 && t.overcharge < 1)
          .sort((a, b) => b.tier - a.tier)[0];
        if (bestT3) {
          dispatchCommand(state, { type: 'DESIGNATE_OVERLOAD_TOWER', towerId: bestT3.id });
        }
      }

      // Equip any unequipped compatible Rule Cores on strongest open tower
      for (const coreId of state.ruleCoreBag) {
        if (isRuleCoreEquippedElsewhere(state, coreId)) continue;
        const def = RULE_CORES[coreId];
        if (!def) continue;
        const target = state.towers
          .filter(
            (t) =>
              t.ruleCoreIds.length < getMaxRuleCoreSockets(t, state) &&
              (def.compatibleColors === 'any' || def.compatibleColors.includes(t.color)),
          )
          .sort((a, b) => b.tier + b.overcharge - (a.tier + a.overcharge))[0];
        if (target) {
          dispatchCommand(state, { type: 'EQUIP_RULE_CORE', towerId: target.id, coreId });
        }
      }

      // Pro Bot: expand 4th socket slot on strongest T4+ tower when gold is healthy
      const towersByPower = [...state.towers].sort(
        (a, b) => b.tier + b.overcharge - (a.tier + a.overcharge) || b.totalDamage - a.totalDamage,
      );
      if (state.gold >= 95) {
        for (const t of towersByPower) {
          if (canExpandTowerSlot(t, state)) {
            if (dispatchCommand(state, { type: 'EXPAND_TOWER_SLOT', towerId: t.id })) {
              slotsExpanded++;
              break;
            }
          }
        }
      }

      // Pro Bot: trigger eligible multi-color Awakenings when affordable
      for (const t of towersByPower) {
        if (t.awakeningId) continue;
        const eligible = getEligibleAwakenings(t, state);
        if (eligible.length === 0) continue;
        for (const aw of eligible) {
          if (state.gold >= aw.cost) {
            if (dispatchCommand(state, { type: 'AWAKEN_TOWER', towerId: t.id, awakeningId: aw.def.id })) {
              awakeningsDone++;
              break;
            }
          }
        }
      }

      // Pro Bot: upgrade awakened towers to Mastery Lv.2 when affordable
      for (const t of towersByPower) {
        if (!t.awakeningId || (t.masteryLevel ?? 0) >= 2) continue;
        const mCost = getAwakeningMasteryCost(t, state);
        if (mCost !== null && state.gold >= mCost) {
          if (dispatchCommand(state, { type: 'MASTER_AWAKENING', towerId: t.id })) {
            masteriesDone++;
          }
        }
      }

      // Pro Bot: assign smart targeting (purple/awakened snipers focus elites)
      for (const t of towersByPower) {
        if (t.color === 'purple' && t.tier >= 2 && t.targeting !== 'elite') {
          dispatchCommand(state, { type: 'SET_TOWER_TARGETING', towerId: t.id, mode: 'elite' });
        } else if (t.awakeningId && t.color !== 'green' && t.targeting === 'first') {
          dispatchCommand(state, { type: 'SET_TOWER_TARGETING', towerId: t.id, mode: 'strongest' });
        }
      }

      const started = dispatchCommand(state, { type: 'START_WAVE' });
      if (!started) {
        throw new Error(`Failed to start wave in PREP (seed=${seed}, wave=${state.wave})`);
      }
      if (invStride > 0) assertInvariants(state);
      continue;
    }

    if (state.phase === 'COMBAT') {
      let waveTicks = 0;
      const dynamicMaxTicks = Math.max(maxTicksPerWave, Math.ceil((state.path.length / 0.25 + 60) * 60));
      while (state.phase === 'COMBAT') {
        stepSimulation(state, FIXED_DT);
        totalTicks++;
        waveTicks++;
        if (invStride > 0 && waveTicks % invStride === 0) {
          assertInvariants(state, { verifyPath: false });
        }
        if (waveTicks > dynamicMaxTicks) {
          const e0 = state.enemies[0];
          const eInfo = e0
            ? `${e0.archetype}(hp=${Math.round(e0.hp)}/${Math.round(e0.maxHp)},idx=${e0.pathIndex}/${state.path.length},spd=${e0.baseSpeed.toFixed(2)})`
            : 'none';
          throw new Error(
            `Combat softlock detected (> ${dynamicMaxTicks} ticks) on seed=${seed}, map=${state.mapIndex + 1}, wave=${state.wave}, remaining=${state.enemies.length}, queue=${state.spawnQueue.length}, pathLen=${state.path.length}, cps=${state.map.checkpoints.length}, e0=${eInfo}`,
          );
        }
      }
      if (invStride > 0) assertInvariants(state);
      continue;
    }

    if (state.phase === 'REWARD') {
      nonCombatActions++;
      const draft = state.rewardDraft;
      if (!draft) {
        throw new Error(`REWARD phase with null rewardDraft (seed=${seed})`);
      }
      if (draft.source === 'map_clear') {
        accumulateMapTowerStats(state, dmgByColor, countByColor);
      }
      if (!draft.pickedRuleCore && draft.ruleCoreOptions.length > 0) {
        const idx = Math.abs(seed + state.mapIndex * 7 + state.wave) % draft.ruleCoreOptions.length;
        dispatchCommand(state, { type: 'PICK_REWARD_RULE_CORE', coreId: draft.ruleCoreOptions[idx]! });
      }
      if (state.rewardDraft && !state.rewardDraft.pickedRelic && state.rewardDraft.relicOptions.length > 0) {
        let bestRelic = state.rewardDraft.relicOptions[0]!;
        let bestRelicScore = -1e9;
        for (const rId of state.rewardDraft.relicOptions) {
          const sc = scoreRelicOption(state, rId);
          if (sc > bestRelicScore) {
            bestRelicScore = sc;
            bestRelic = rId;
          }
        }
        dispatchCommand(state, { type: 'PICK_REWARD_RELIC', relicId: bestRelic });
      }
      if (state.rewardDraft && state.rewardDraft.needsRestChoice && !state.rewardDraft.pickedRest) {
        dispatchCommand(state, {
          type: 'PICK_BETWEEN_MAP_REST',
          choice: state.hp <= Math.floor(state.maxHp * 0.3) ? 'heal' : 'gold',
        });
      }
      if (state.rewardDraft?.shop && state.spire) {
        // Spire Black Market: buy affordable relics, terraform cards, or heal, then leave
        for (let si = 0; si < state.rewardDraft.shop.items.length; si++) {
          const item = state.rewardDraft.shop.items[si]!;
          if (item.purchased || state.gold < item.price) continue;
          if (item.kind === 'relic' || item.kind === 'terraform') {
            dispatchCommand(state, { type: 'BUY_SHOP_ITEM', slotIndex: si });
          } else if (item.kind === 'heal' && !isShopHealBlocked(state) && state.hp <= Math.floor(state.maxHp * 0.65)) {
            dispatchCommand(state, { type: 'BUY_SHOP_ITEM', slotIndex: si });
          }
        }
        if (state.phase === 'REWARD') {
          if (!dispatchCommand(state, { type: 'LEAVE_SPIRE_SHOP' })) {
            throw new Error(`Failed to leave Spire shop (seed=${seed})`);
          }
        }
      }
      if (
        state.rewardDraft &&
        state.rewardDraft.nextMapOptions.length > 0 &&
        state.rewardDraft.pickedNextMapId === null
      ) {
        const opts = state.rewardDraft.nextMapOptions;
        const mix = state.mapIndex === 0 ? seed : Math.floor(seed / 3) + 1;
        const chosenMap = opts[Math.abs(mix) % opts.length]!;
        if (state.mapIndex === 0) map2Id = chosenMap;
        else if (state.mapIndex === 1) map3Id = chosenMap;
        dispatchCommand(state, { type: 'PICK_NEXT_MAP', mapId: chosenMap });
      }
      if (invStride > 0) assertInvariants(state);
      continue;
    }
  }

  accumulateMapTowerStats(state, dmgByColor, countByColor);
  const echoTowers = state.towers.filter((t) => Boolean(t.isMirrorEcho)).length;
  const mixedColorTowers = state.towers.filter((t) =>
    t.elementSockets.some((s) => s.color !== t.color),
  ).length;
  const refractionTowers = state.towers.filter(
    (t) => resolveRefractionForm([t.color, ...t.elementSockets.map((s) => s.color)], t.tier) !== null,
  ).length;
  const fusedTerrainCount = 0;
  assertInvariants(state);
  return {
    mode,
    seed,
    victory: state.phase === 'VICTORY',
    finalPhase: state.phase,
    mapReached: state.spire ? state.spire.act : state.mapIndex + 1,
    waveReached: state.wave,
    hpRemaining: state.hp,
    totalKills: state.totalKills,
    totalLeaks: state.totalLeaks,
    totalMerges: state.totalMerges,
    totalSockets: state.totalSockets,
    ticksSimulated: totalTicks,
    primaryColor: resolvePrimaryColor(dmgByColor, countByColor),
    map2Id,
    map3Id,
    ownedRuleCores: [...state.ruleCoreBag],
    ownedRelics: [...state.relics],
    awakeningsDone,
    masteriesDone,
    slotsExpanded,
    locksUsed,
    echoTowers,
    mixedColorTowers,
    refractionTowers,
    fusedTerrainCount,
    finalPathLength: state.path.length,
    ...(mode === 'spire' && state.spire
      ? {
          spireActReached: state.spire.act,
          spireFloorReached: Math.max(0, state.spire.floor),
          spireFloorsCleared: state.spire.totalFloorsCleared,
          ...spireCounters,
        }
      : {}),
  };
}

/**
 * Runs a completely blind Monkey Bot (random legal candidate placements, random build/socket,
 * no maze planning, no pool upgrade strategy) used as the L3 control group (< 3% win rate).
 */
export function runMonkeyGame(
  seed: number,
  options: { runConfig?: RunConfigInput; mode?: BotGameMode } = {},
): RunSummary {
  const mode: BotGameMode = options.mode ?? 'spire';
  const state =
    mode === 'spire'
      ? createSpireRunState(seed, options.runConfig)
      : createRunState(seed, options.runConfig);
  const rng = new SeededRNG((seed ^ 0x5bd1e995) >>> 0 || 1);
  let totalTicks = 0;
  let nonCombatActions = 0;
  const maxTicksPerWave = 60 * 180;
  const dmgByColor: Record<GemColor, number> = { red: 0, blue: 0, yellow: 0, green: 0, purple: 0 };
  const countByColor: Record<GemColor, number> = { red: 0, blue: 0, yellow: 0, green: 0, purple: 0 };
  let map2Id: string | null = null;
  let map3Id: string | null = null;

  while (state.phase !== 'VICTORY' && state.phase !== 'DEFEAT') {
    if (state.phase === 'SPIRE_MAP') {
      nonCombatActions++;
      if (nonCombatActions > 3000) {
        throw new Error(`Monkey softlock in SPIRE_MAP (seed=${seed})`);
      }
      const sp = state.spire!;
      if (sp.pendingExpansion) {
        dispatchCommand(state, {
          type: 'CHOOSE_SPIRE_EXPANSION',
          shapeId: sp.pendingExpansion.options[rng.int(sp.pendingExpansion.options.length)]!,
        });
      } else if (sp.pendingCampfire) {
        const choices: SpireCampfireChoice[] = ['heal', 'upgrade_pool', 'haste_tower'];
        dispatchCommand(state, { type: 'RESOLVE_SPIRE_CAMPFIRE', choice: choices[rng.int(choices.length)]! });
      } else if (sp.pendingShrineChoices && sp.pendingShrineChoices.length > 0) {
        dispatchCommand(state, {
          type: 'PICK_SPIRE_SHRINE_CARD',
          choiceIndex: rng.int(sp.pendingShrineChoices.length),
        });
      } else if (sp.pendingSpire2EventId) {
        if (!dispatchCommand(state, { type: 'RESOLVE_SPIRE_EVENT', choiceIndex: rng.int(2) })) {
          dispatchCommand(state, { type: 'RESOLVE_SPIRE_EVENT', choiceIndex: 1 });
        }
      } else if (sp.pendingEventId) {
        const ev = SPIRE_EVENTS_BY_ID[sp.pendingEventId];
        const legal = ev.choices
          .map((c, idx) => (!c.canSelect || c.canSelect(state) ? idx : -1))
          .filter((idx) => idx >= 0);
        dispatchCommand(state, {
          type: 'RESOLVE_SPIRE_EVENT',
          choiceIndex: legal[rng.int(legal.length)]!,
        });
      } else {
        const selectable = getSelectableSpireNodeIds(state);
        if (selectable.length === 0) throw new Error(`Monkey Spire DAG softlock (seed=${seed})`);
        dispatchCommand(state, {
          type: 'SELECT_SPIRE_NODE',
          nodeId: selectable[rng.int(selectable.length)]!,
        });
      }
      continue;
    }

    if (state.phase === 'PLACE_5') {
      nonCombatActions++;
      if (nonCombatActions > 3000) {
        throw new Error(`Monkey softlock in PLACE_5 (seed=${seed})`);
      }
      const all = listAllMapHexes(state);
      while (state.candidates.length < 5) {
        // Pick a random legal placement
        let placed = false;
        for (let attempt = 0; attempt < 40; attempt++) {
          const h = all[rng.int(all.length)]!;
          if (dispatchCommand(state, { type: 'PLACE_CANDIDATE', coord: h })) {
            placed = true;
            break;
          }
        }
        if (!placed) {
          for (const h of all) {
            if (dispatchCommand(state, { type: 'PLACE_CANDIDATE', coord: h })) {
              placed = true;
              break;
            }
          }
        }
        if (!placed) throw new Error(`Monkey found no legal hex (seed=${seed})`);
      }

      const idx = rng.int(5);
      if (state.towers.length > 0 && rng.next() < 0.35) {
        const t = state.towers[rng.int(state.towers.length)]!;
        dispatchCommand(state, { type: 'CONFIRM_SOCKET_TOWER', candidateIndex: idx, targetTowerId: t.id });
      } else {
        dispatchCommand(state, { type: 'CONFIRM_BUILD_TOWER', candidateIndex: idx });
      }
      continue;
    }

    if (state.phase === 'PREP') {
      if (state.spire?.pendingSculptorChoices && state.spire.pendingSculptorChoices.length > 0) {
        const choices = state.spire.pendingSculptorChoices;
        dispatchCommand(state, { type: 'PICK_SCULPTOR_CARD', choiceIndex: rng.int(choices.length) });
      }
      dispatchCommand(state, { type: 'START_WAVE' });
      continue;
    }

    if (state.phase === 'COMBAT') {
      let waveTicks = 0;
      while (state.phase === 'COMBAT') {
        stepSimulation(state, FIXED_DT);
        totalTicks++;
        waveTicks++;
        if (waveTicks > maxTicksPerWave) {
          throw new Error(`Monkey combat softlock (seed=${seed}, map=${state.mapIndex + 1}, wave=${state.wave})`);
        }
      }
      continue;
    }

    if (state.phase === 'REWARD') {
      const d = state.rewardDraft!;
      if (d.source === 'map_clear') accumulateMapTowerStats(state, dmgByColor, countByColor);
      if (!d.pickedRuleCore && d.ruleCoreOptions.length > 0) {
        dispatchCommand(state, { type: 'PICK_REWARD_RULE_CORE', coreId: d.ruleCoreOptions[rng.int(d.ruleCoreOptions.length)]! });
      }
      if (state.rewardDraft && !state.rewardDraft.pickedRelic && state.rewardDraft.relicOptions.length > 0) {
        dispatchCommand(state, { type: 'PICK_REWARD_RELIC', relicId: state.rewardDraft.relicOptions[rng.int(state.rewardDraft.relicOptions.length)]! });
      }
      if (state.rewardDraft && state.rewardDraft.needsRestChoice && !state.rewardDraft.pickedRest) {
        dispatchCommand(state, { type: 'PICK_BETWEEN_MAP_REST', choice: rng.next() < 0.5 ? 'heal' : 'gold' });
      }
      if (state.rewardDraft?.shop && state.spire && state.phase === 'REWARD') {
        dispatchCommand(state, { type: 'LEAVE_SPIRE_SHOP' });
      }
      if (state.rewardDraft && state.rewardDraft.nextMapOptions.length > 0 && state.rewardDraft.pickedNextMapId === null) {
        const opts = state.rewardDraft.nextMapOptions;
        const chosenMap = opts[rng.int(opts.length)]!;
        if (state.mapIndex === 0) map2Id = chosenMap;
        else if (state.mapIndex === 1) map3Id = chosenMap;
        dispatchCommand(state, { type: 'PICK_NEXT_MAP', mapId: chosenMap });
      }
    }
  }

  accumulateMapTowerStats(state, dmgByColor, countByColor);
  assertInvariants(state);
  return {
    mode,
    seed,
    victory: state.phase === 'VICTORY',
    finalPhase: state.phase,
    mapReached: state.spire ? state.spire.act : state.mapIndex + 1,
    waveReached: state.wave,
    hpRemaining: state.hp,
    totalKills: state.totalKills,
    totalLeaks: state.totalLeaks,
    totalMerges: state.totalMerges,
    totalSockets: state.totalSockets,
    ticksSimulated: totalTicks,
    primaryColor: resolvePrimaryColor(dmgByColor, countByColor),
    map2Id,
    map3Id,
    ownedRuleCores: [...state.ruleCoreBag],
    ownedRelics: [...state.relics],
    ...(mode === 'spire' && state.spire
      ? {
          spireActReached: state.spire.act,
          spireFloorReached: Math.max(0, state.spire.floor),
          spireFloorsCleared: state.spire.totalFloorsCleared,
        }
      : {}),
  };
}
