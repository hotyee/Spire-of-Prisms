import { GEM_COLORS, RULE_CORES } from '../../src/core/data';
import { castHexRay, hexDistance, hexKey } from '../../src/core/hex';
import { SeededRNG } from '../../src/core/rng';
import {
  assertInvariants,
  createRunState,
  dispatchCommand,
  FIXED_DT,
  getMaxElementSockets,
  getMaxRuleCoreSockets,
  getMergeOutcome,
  getNextPoolUpgradeCost,
  getRerollCost,
  getTowerCoveragePreview,
  getTowerEffectiveRange,
  isRuleCoreEquippedElsewhere,
  listAllMapHexes,
  previewCandidatePlacement,
  stepSimulation,
} from '../../src/core/simulation';
import type { GameState, GemColor, HexCoord, RunConfigInput } from '../../src/core/types';

export interface RunSummary {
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

function chooseNextCandidateHex(state: GameState): HexCoord | null {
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
  // preferring hexes that do not brick up an existing Blue tower's 60° laser sightline.
  let bestPathHex: HexCoord | null = null;
  let bestDelta = 0;
  let fallbackPathHex: HexCoord | null = null;
  let fallbackDelta = 0;
  const stride = Math.max(1, Math.floor(state.path.length / 10));
  for (let i = 1; i < state.path.length - 1; i += stride) {
    const h = state.path[i]!;
    const k = hexKey(h);
    if (state.tiles[k] !== 'empty' || candSet.has(k)) continue;
    const preview = previewCandidatePlacement(state, h);
    if (preview.valid && preview.deltaSteps > 0) {
      if (!blueCorridors.has(k) && preview.deltaSteps > bestDelta) {
        bestDelta = preview.deltaSteps;
        bestPathHex = h;
      } else if (preview.deltaSteps > fallbackDelta) {
        fallbackDelta = preview.deltaSteps;
        fallbackPathHex = h;
      }
    }
  }
  if (bestPathHex) return bestPathHex;

  // 2. Otherwise pick an empty/plateau hex adjacent to the path (off-path hexes cannot block state.path!)
  // preferring hexes outside active Blue sightline corridors.
  const all = listAllMapHexes(state);
  const allowWallTransmute = state.runConfig.unlockedFeatures.includes('alchemy_workshop');
  let fallbackAdjEmpty: HexCoord | null = null;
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
      if (!blueCorridors.has(k)) return h;
      if (!fallbackAdjEmpty) fallbackAdjEmpty = h;
    } else if (!fallbackWall) {
      fallbackWall = h;
    }
  }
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

/**
 * Runs a complete deterministic game using a rule-based Heuristic Playtest Bot
 * exclusively via `dispatchCommand()` and `stepSimulation()`, with strict Softlock
 * detection and invariant verification.
 */
export function runHeuristicGame(
  seed: number,
  options: { checkInvariantsEveryNTicks?: number; runConfig?: RunConfigInput } = {},
): RunSummary {
  const state = createRunState(seed, options.runConfig);
  const invStride = options.checkInvariantsEveryNTicks ?? 30;
  let totalTicks = 0;
  let nonCombatActions = 0;
  const maxNonCombatActions = 2400;
  const maxTicksPerWave = 60 * 180; // 180 sim seconds hard softlock ceiling per wave

  const dmgByColor: Record<GemColor, number> = { red: 0, blue: 0, yellow: 0, green: 0, purple: 0 };
  const countByColor: Record<GemColor, number> = { red: 0, blue: 0, yellow: 0, green: 0, purple: 0 };
  let map2Id: string | null = null;
  let map3Id: string | null = null;

  assertInvariants(state);

  while (state.phase !== 'VICTORY' && state.phase !== 'DEFEAT') {
    if (state.phase === 'PLACE_5') {
      nonCombatActions++;
      if (nonCombatActions > maxNonCombatActions) {
        throw new Error(`Softlock detected in PLACE_5 (seed=${seed}, map=${state.mapIndex + 1}, wave=${state.wave})`);
      }

      // Opportunistic pool upgrade (up to Lv.8 on Map 3)
      const targetPool = state.mapIndex === 0 ? 4 : state.mapIndex === 1 ? 5 : 8;
      const nextCost = getNextPoolUpgradeCost(state);
      if (nextCost !== null && state.poolLevel < targetPool && state.gold >= nextCost) {
        dispatchCommand(state, { type: 'UPGRADE_POOL' });
      }

      while (state.candidates.length < 5) {
        const spot = chooseNextCandidateHex(state);
        if (!spot) {
          throw new Error(`No valid candidate hex available (seed=${seed}, map=${state.mapIndex + 1}, wave=${state.wave})`);
        }
        const placed = dispatchCommand(state, { type: 'PLACE_CANDIDATE', coord: spot });
        if (!placed) {
          throw new Error(`Failed placing validated candidate hex (seed=${seed})`);
        }
      }

      // Use free reroll when no candidate upgrades via jump-merge
      const hasAnyMerge = state.candidates.some((_, i) => getMergeOutcome(state, i).didUpgrade);
      if (!hasAnyMerge && getRerollCost(state) === 0) {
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
        const s =
          (m.mergedTier + m.overcharge) * 100 +
          (m.didUpgrade ? 45 : 0) +
          (alreadyHasColor ? 0 : 12) +
          (onPlateau ? 16 : 0) +
          Math.min(12, pathCov) * 4;
        if (s > bestScore) {
          bestScore = s;
          bestIdx = i;
        }
      }
      const bestMerge = getMergeOutcome(state, bestIdx);

      // Decide Build Tower vs Socket into highest-tier tower with open slot
      const socketTarget = state.towers
        .filter((t) => t.elementSockets.length < getMaxElementSockets(t.tier))
        .sort((a, b) => b.tier + b.overcharge - (a.tier + a.overcharge))[0];

      const shouldSocket =
        socketTarget !== undefined &&
        state.towers.length >= 3 &&
        bestMerge.overcharge === 0 &&
        (state.towers.length >= 6 || bestMerge.mergedTier <= socketTarget.tier);

      if (shouldSocket) {
        dispatchCommand(state, {
          type: 'CONFIRM_SOCKET_TOWER',
          candidateIndex: bestIdx,
          targetTowerId: socketTarget.id,
        });
      } else {
        dispatchCommand(state, {
          type: 'CONFIRM_BUILD_TOWER',
          candidateIndex: bestIdx,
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

      const started = dispatchCommand(state, { type: 'START_WAVE' });
      if (!started) {
        throw new Error(`Failed to start wave in PREP (seed=${seed}, wave=${state.wave})`);
      }
      if (invStride > 0) assertInvariants(state);
      continue;
    }

    if (state.phase === 'COMBAT') {
      let waveTicks = 0;
      while (state.phase === 'COMBAT') {
        stepSimulation(state, FIXED_DT);
        totalTicks++;
        waveTicks++;
        if (invStride > 0 && waveTicks % invStride === 0) {
          assertInvariants(state, { verifyPath: false });
        }
        if (waveTicks > maxTicksPerWave) {
          throw new Error(
            `Combat softlock detected (> ${maxTicksPerWave} ticks) on seed=${seed}, map=${state.mapIndex + 1}, wave=${state.wave}, remaining=${state.enemies.length}`,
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
        const idx = Math.abs(seed + state.mapIndex * 11) % state.rewardDraft.relicOptions.length;
        dispatchCommand(state, { type: 'PICK_REWARD_RELIC', relicId: state.rewardDraft.relicOptions[idx]! });
      }
      if (state.rewardDraft && state.rewardDraft.needsRestChoice && !state.rewardDraft.pickedRest) {
        dispatchCommand(state, {
          type: 'PICK_BETWEEN_MAP_REST',
          choice: state.hp <= Math.floor(state.maxHp * 0.3) ? 'heal' : 'gold',
        });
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
  assertInvariants(state);
  return {
    seed,
    victory: state.phase === 'VICTORY',
    finalPhase: state.phase,
    mapReached: state.mapIndex + 1,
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
  };
}

/**
 * Runs a completely blind Monkey Bot (random legal candidate placements, random build/socket,
 * no maze planning, no pool upgrade strategy) used as the L3 control group (< 3% win rate).
 */
export function runMonkeyGame(
  seed: number,
  options: { runConfig?: RunConfigInput } = {},
): RunSummary {
  const state = createRunState(seed, options.runConfig);
  const rng = new SeededRNG((seed ^ 0x5bd1e995) >>> 0 || 1);
  let totalTicks = 0;
  let nonCombatActions = 0;
  const maxTicksPerWave = 60 * 180;
  const dmgByColor: Record<GemColor, number> = { red: 0, blue: 0, yellow: 0, green: 0, purple: 0 };
  const countByColor: Record<GemColor, number> = { red: 0, blue: 0, yellow: 0, green: 0, purple: 0 };
  let map2Id: string | null = null;
  let map3Id: string | null = null;

  while (state.phase !== 'VICTORY' && state.phase !== 'DEFEAT') {
    if (state.phase === 'PLACE_5') {
      nonCombatActions++;
      if (nonCombatActions > 2000) {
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
    seed,
    victory: state.phase === 'VICTORY',
    finalPhase: state.phase,
    mapReached: state.mapIndex + 1,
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
  };
}
