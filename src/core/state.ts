import { AWAKENINGS, AWAKENINGS_BY_ID, ECONOMY, GEM_SPECS, getMapsForStage, LORDS_BY_ID, MAPS, MAPS_BY_ID } from './data';
import {
  axialToOffset,
  findFullPath,
  hexDistance,
  hexKey,
  hexNeighbors,
  nearestAxialDirIndex,
  offsetToAxial,
} from './hex';
import { normalizeRunConfig } from './meta';
import { SeededRNG } from './rng';
import type {
  AwakeningDef,
  GameState,
  GemColor,
  GemTier,
  HexCoord,
  MapDef,
  RunConfigInput,
  TerrainKind,
  TileKind,
  Tower,
  UnlockNodeId,
  VisualEvent,
} from './types';

/**
 * Runs a callback with a SeededRNG hydrated from `state.rngState` and persists
 * the updated internal state back onto `state.rngState` (zero WeakMap side state).
 */
export function withRng<T>(state: GameState, fn: (rng: SeededRNG) => T): T {
  const rng = SeededRNG.fromState(state.rngState);
  const result = fn(rng);
  state.rngState = rng.getState();
  return result;
}

export function pushSound(state: GameState, cue: string): void {
  if (state.soundQueue.length < 16) {
    state.soundQueue.push(cue);
  }
}

export function pushVisual(state: GameState, ev: Omit<VisualEvent, 'id' | 'age'>): void {
  if (state.visualEvents.length > 90) {
    state.visualEvents.shift();
  }
  state.visualEvents.push({
    ...ev,
    id: state.nextVisualId++,
    age: 0,
  });
}

export function hasRelic(state: GameState, relicId: string): boolean {
  return state.relics.includes(relicId);
}

export function hasFeature(state: GameState, nodeId: UnlockNodeId): boolean {
  return state.runConfig.unlockedFeatures.includes(nodeId);
}

export function getActiveWarpPair(state: GameState): MapDef['warpPair'] {
  return hasFeature(state, 'ancient_leylines') ? state.map.warpPair : undefined;
}

export function getMaxPoisonStacks(state: GameState): number {
  return hasRelic(state, 'RL-11') ? 20 : 12;
}

export function getPoisonDuration(state: GameState): number {
  return hasRelic(state, 'RL-11') ? 4.0 : 5.0;
}

export function getMaxElementSockets(tier: GemTier): number {
  if (tier >= 5) return 3;
  if (tier >= 3) return 2;
  return 1;
}

export function getTowerMaxElementSockets(tower: Tower, state?: GameState): number {
  if (state?.spire2Mode) {
    if (tower.tier >= 4) return 2;
    if (tower.tier >= 3) return 1;
    return 0;
  }
  return tower.slotLimitBroken ? 3 : Math.min(2, getMaxElementSockets(tower.tier));
}

export function canExpandTowerSlot(tower: Tower, state?: GameState): boolean {
  if (state?.spire2Mode) return false;
  if (state && !hasFeature(state, 'prism_awakening')) return false;
  return tower.tier >= 4 && !tower.slotLimitBroken;
}

export function getTowerDistinctColors(tower: Tower): GemColor[] {
  const seen = new Set<GemColor>([tower.color]);
  for (const s of tower.elementSockets) {
    seen.add(s.color);
  }
  return Array.from(seen);
}

/** Total gem tier across the base tower and all socketed support gems. */
export function getTowerTotalGemTier(tower: Tower): number {
  let total = tower.tier;
  for (const s of tower.elementSockets) {
    total += s.tier;
  }
  return total;
}

export function getAwakeningDef(awakeningId: string | null | undefined): AwakeningDef | undefined {
  if (!awakeningId || !Object.prototype.hasOwnProperty.call(AWAKENINGS_BY_ID, awakeningId)) {
    return undefined;
  }
  return AWAKENINGS_BY_ID[awakeningId];
}

export function getExtractTowerCost(state?: GameState): number {
  if (state && hasRelic(state, 'RL-25')) return 0;
  if (state && state.relics.includes('S2R-C07') && (state.extractsThisFloor ?? 0) < 1) return 0;
  return ECONOMY.extractTowerCost;
}

export const FLAGSHIP_AWAKENING_IDS: ReadonlySet<string> = new Set(['AW-PRISM', 'AW-RYGP']);
export const MAX_MASTERY_LEVEL = 2;

export function hasFlagshipAwakeningOnBoard(
  state: GameState,
  awakeningId: string,
  excludeTowerId?: number,
): boolean {
  if (!FLAGSHIP_AWAKENING_IDS.has(awakeningId)) return false;
  return state.towers.some((t) => t.id !== excludeTowerId && t.awakeningId === awakeningId);
}

export function getAwakeningMasteryCost(tower: Tower, state?: GameState): number | null {
  if (state?.spire2Mode) return null;
  if (!tower.awakeningId) return null;
  const def = getAwakeningDef(tower.awakeningId);
  if (!def || def.colors.length > 3) return null;
  const lvl = tower.masteryLevel ?? 0;
  if (lvl >= MAX_MASTERY_LEVEL) return null;
  const requiredTier = lvl === 0 ? 3 : 4;
  if (tower.tier < requiredTier) return null;
  const rawCost = lvl === 0 ? 90 : 150;
  if (state && hasRelic(state, 'RL-24')) {
    return Math.round(rawCost * 0.8);
  }
  return rawCost;
}

export function getTowerMasteryProcMult(tower: Tower): number {
  const lvl = tower.masteryLevel ?? 0;
  return lvl > 0 ? 1 + lvl * 0.35 : 1;
}

export function getTowerSlate(tower: Tower, state?: GameState): import('./types').RunicSlateId | undefined {
  if (!state?.slates) return undefined;
  return state.slates[hexKey(tower.coord)];
}

/** True when every socketed support gem matches the tower's base color (or tower has no sockets). */
export function isPureMonoColorTower(tower: Tower): boolean {
  return tower.elementSockets.every((s) => s.color === tower.color);
}

/** Distinct gem colors present on tower (base color + socketed support colors). */
export function getTowerDistinctColorCount(tower: Tower): number {
  const colors = new Set<GemColor>([tower.color]);
  for (const s of tower.elementSockets) colors.add(s.color);
  return colors.size;
}

function getLocalAltarSlateMult(state?: GameState): number {
  if (!state) return 1.0;
  return (state.schoolId === 'sculptor' ? 1.3 : 1.0) * (state.relics.includes('S2R-B02') ? 1.4 : 1.0);
}

export function getTowerSameColorPurityBonus(
  tower: Tower,
  state?: GameState,
): {
  count: number;
  damageBonus: number;
  hasteBonus: number;
} {
  let count = 0;
  let damageBonus = 0;
  for (const s of tower.elementSockets) {
    if (s.color === tower.color) {
      count++;
      damageBonus += Math.max(0.08, 0.12 * (s.tier / 2));
    }
  }
  const slate = getTowerSlate(tower, state);
  if (slate === 'slate_purity' && isPureMonoColorTower(tower)) {
    const altarMult = getLocalAltarSlateMult(state);
    count++;
    damageBonus += Math.max(0.08, 0.12 * (tower.tier / 2)) * altarMult;
  }
  return { count, damageBonus, hasteBonus: count * 0.06 };
}

export function getAwakeningUpgradeCost(
  tower: Tower,
  awakeningId: string,
  state?: GameState,
): number | null {
  if (state?.spire2Mode) return null;
  const def = getAwakeningDef(awakeningId);
  if (!def) return null;
  if (tower.tier < def.minCarrierTier) return null;
  if (tower.awakeningId === def.id) return null;
  // Once a 2/3-color tower invests in Mastery, it commits to that specialized branch
  if ((tower.masteryLevel ?? 0) > 0) return null;
  // Flagship 4-color / 5-color awakenings are unique (max 1 of each on board)
  if (state && hasFlagshipAwakeningOnBoard(state, awakeningId, tower.id)) return null;

  // M3.18 Plan A: Carrier satisfies its own color (at >= minCarrierTier);
  // every other color in the recipe requires a socketed support gem with tier >= def.minSocketTier
  // (T7+2 overcharge >= 2 natively infuses all 5 colors).
  if (tower.overcharge < 2) {
    for (const c of def.colors) {
      if (c === tower.color) continue;
      const matchingSocket = tower.elementSockets.find((s) => s.color === c);
      if (!matchingSocket || matchingSocket.tier < def.minSocketTier) {
        return null;
      }
    }
  }

  let rawCost = def.cost;
  if (tower.awakeningId) {
    const cur = getAwakeningDef(tower.awakeningId);
    if (!cur || def.colors.length <= cur.colors.length) return null;
    rawCost = Math.max(0, def.cost - cur.cost);
  }
  if (state && hasRelic(state, 'RL-24')) {
    return Math.round(rawCost * 0.8);
  }
  return rawCost;
}

export function getEligibleAwakenings(
  tower: Tower,
  state?: GameState,
): Array<{ def: AwakeningDef; cost: number }> {
  if (state?.spire2Mode) return [];
  if (state && !hasFeature(state, 'prism_awakening')) return [];
  const out: Array<{ def: AwakeningDef; cost: number }> = [];
  for (const def of AWAKENINGS) {
    const cost = getAwakeningUpgradeCost(tower, def.id, state);
    if (cost !== null) {
      out.push({ def, cost });
    }
  }
  // Highest-tier multi-color awakening first
  out.sort((a, b) => b.def.colors.length - a.def.colors.length || a.cost - b.cost);
  return out;
}

export function getMaxRuleCoreSockets(tower: Tower, state?: GameState): number {
  if (tower.overcharge >= 1) return 2;
  if (state && hasRelic(state, 'RL-16') && state.overloadTowerId === tower.id && tower.tier >= 3) {
    return 2;
  }
  return 1;
}

export function towerHasCore(tower: Tower, coreId: string): boolean {
  return tower.ruleCoreIds.includes(coreId);
}

export function isCoordOnVein(coord: HexCoord, state?: GameState): boolean {
  if (!state) return false;
  return state.terrain[hexKey(coord)] === 'vein';
}

export function isTowerOnVein(tower: Tower, state?: GameState): boolean {
  return isCoordOnVein(tower.coord, state);
}

export function isCoordNearRestoredPrism(coord: HexCoord, state?: GameState): boolean {
  if (!state || state.restoredPrisms.length === 0) return false;
  const prisms = state.map.ancientPrisms;
  if (!prisms || prisms.length === 0) return false;
  for (const p of prisms) {
    if (state.restoredPrisms.includes(hexKey(p)) && hexDistance(coord, p) <= 2) {
      return true;
    }
  }
  return false;
}

export function isCoordOnPlateau(coord: HexCoord, state?: GameState): boolean {
  if (!state) return false;
  return (state.elevation?.[hexKey(coord)] ?? 0) >= 1;
}

export function isTowerOnPlateau(tower: Tower, state?: GameState): boolean {
  return isCoordOnPlateau(tower.coord, state);
}

export function isTowerNearRestoredPrism(tower: Tower, state?: GameState): boolean {
  return isCoordNearRestoredPrism(tower.coord, state);
}

export function isHexOnOuterRing(state: GameState, coord: HexCoord): boolean {
  return hexNeighbors(coord).some((n) => {
    const t = state.tiles[hexKey(n)];
    return !t || t === 'void';
  });
}

/** Sums all tower-panel additive damage bonuses (purity, slates, prism, plateau, relics, awakening, mastery). */
export function getTowerAdditiveDamageBonus(tower: Tower, state?: GameState): number {
  let bonus = 0;
  if (tower.awakeningId === 'AW-RYGP') bonus += 0.35;
  else if (tower.awakeningId === 'AW-PRISM') bonus += 0.18;
  else if (tower.awakeningId === 'AW-RGP' && (tower.waveKillStacks ?? 0) > 0) {
    bonus += Math.min(40, tower.waveKillStacks!) * 0.02;
  }
  if ((tower.masteryLevel ?? 0) > 0) {
    bonus += tower.masteryLevel! * 0.22;
  }
  const purity = getTowerSameColorPurityBonus(tower, state);
  if (purity.damageBonus > 0) {
    bonus += purity.damageBonus;
  }
  const slate = getTowerSlate(tower, state);
  const altarMult = getLocalAltarSlateMult(state);
  if (state && slate === 'slate_solo') {
    const hasNeighborTower = hexNeighbors(tower.coord).some((n) => state.tiles[hexKey(n)] === 'tower');
    if (!hasNeighborTower) {
      bonus += 0.45 * altarMult;
    }
  }
  if (state && slate === 'slate_axis') {
    let adjResonance = 0;
    for (const n of hexNeighbors(tower.coord)) {
      const nt = state.tiles[hexKey(n)];
      if (nt === 'tower' || nt === 'ancient_prism' || nt === 'ember_crucible' || nt === 'arc_pylon') {
        adjResonance++;
      }
    }
    if (adjResonance > 0) {
      bonus += Math.min(3, adjResonance) * 0.15 * altarMult;
    }
  }
  if (slate === 'slate_prism_amp') {
    const distinct = Math.min(3, getTowerDistinctColorCount(tower));
    bonus += distinct * 0.18 * altarMult;
  }
  const nearPrism = isTowerNearRestoredPrism(tower, state);
  const onPlateau = isTowerOnPlateau(tower, state);
  if (nearPrism) bonus += 0.15;
  if (onPlateau) bonus += ECONOMY.plateauDamageMult - 1;
  if (state && hasRelic(state, 'S2R-C12') && isHexOnOuterRing(state, tower.coord)) bonus += 0.25;
  if (state && hasRelic(state, 'RL-04')) bonus -= 0.1;
  if (state && hasRelic(state, 'RL-16')) bonus += 0.18;
  if (state && hasRelic(state, 'RL-23') && (onPlateau || nearPrism)) bonus += 0.25;
  if (state && hasRelic(state, 'RL-24') && tower.awakeningId) {
    let awakenedCount = 0;
    for (const t of state.towers) {
      if (t.awakeningId) awakenedCount++;
    }
    bonus += Math.min(6, awakenedCount) * 0.1;
  }
  if (state && hasRelic(state, 'RL-27')) {
    let diffColorNeighbors = 0;
    for (const other of state.towers) {
      if (other.id !== tower.id && hexDistance(tower.coord, other.coord) === 1 && other.color !== tower.color) {
        diffColorNeighbors++;
      }
    }
    if (diffColorNeighbors > 0) {
      bonus += Math.min(4, diffColorNeighbors) * 0.06;
    }
  }
  return bonus;
}

export function getTowerBaseDamage(tower: Tower, state?: GameState): number {
  const raw = GEM_SPECS[tower.color].baseDamage[tower.tier - 1]! * Math.pow(2, tower.overcharge);
  return raw * Math.max(0.1, 1 + getTowerAdditiveDamageBonus(tower, state));
}

export function getTowerSameColorCount(tower: Tower, state?: GameState): number {
  let count = 0;
  for (const s of tower.elementSockets) {
    if (s.color === tower.color) count++;
  }
  if (getTowerSlate(tower, state) === 'slate_purity' && isPureMonoColorTower(tower)) {
    count++;
  }
  return count;
}

export function getTowerSameColorMaxTier(tower: Tower): GemTier | 0 {
  let maxT: GemTier | 0 = 0;
  for (const s of tower.elementSockets) {
    if (s.color === tower.color && s.tier > maxT) maxT = s.tier;
  }
  return maxT;
}

/**
 * M3.15: Support gems whose color is part of the tower's active Awakening recipe
 * (excluding the tower's own chassis color) are permanently bonded and cannot be unequipped
 * or displaced by a different color.
 */
export function isSocketColorLockedByAwakening(
  _tower: Tower,
  _color: GemColor,
  _state?: GameState,
): boolean {
  return false;
}

export function getTowerEffectiveRange(tower: Tower, state?: GameState): number {
  const spec = GEM_SPECS[tower.color];
  let range = spec.range[tower.tier - 1]!;
  if (tower.awakeningId === 'AW-YP' || tower.awakeningId === 'AW-PRISM') range += 2;
  else if (tower.awakeningId === 'AW-RP') range += 1;
  else if (tower.awakeningId === 'AW-RYP') range += 3;
  const nearPrism = isTowerNearRestoredPrism(tower, state);
  const onPlateau = isTowerOnPlateau(tower, state);
  if (nearPrism) range += 1;
  if (onPlateau) range += ECONOMY.plateauRangeBonus;
  if (state && hasRelic(state, 'RL-23') && (onPlateau || nearPrism)) range += 1;
  const slate = getTowerSlate(tower, state);
  if (slate === 'slate_sniper') range += 2;
  if (state && slate === 'slate_axis') {
    let adjResonance = 0;
    for (const n of hexNeighbors(tower.coord)) {
      const nt = state.tiles[hexKey(n)];
      if (nt === 'tower' || nt === 'ancient_prism' || nt === 'ember_crucible' || nt === 'arc_pylon') {
        adjResonance++;
      }
    }
    if (adjResonance >= 3) range += 1;
  }
  const sameCount = getTowerSameColorCount(tower, state);
  if (sameCount > 0 && (tower.color === 'blue' || tower.color === 'purple')) {
    range += 1;
  }
  if (tower.color === 'blue' && state) {
    const lord = LORDS_BY_ID[state.runConfig.lordId];
    if (lord && lord.bluePierceRangeBonus > 0) {
      range += lord.bluePierceRangeBonus;
    }
  }
  if (state?.relics.includes('S2R-P02')) {
    for (const other of state.towers) {
      if (other.id === tower.id || other.tier < 4) continue;
      const dq = other.coord.q - tower.coord.q;
      const dr = other.coord.r - tower.coord.r;
      const dist = (Math.abs(dq) + Math.abs(dq + dr) + Math.abs(dr)) / 2;
      if (dist !== 1) continue;
      const colors = new Set([other.color, ...other.elementSockets.map((s) => s.color)]);
      if (colors.has('red') && colors.has('yellow') && colors.has('blue')) {
        range += 1;
        break;
      }
    }
  }
  if (state?.relics.includes('S2R-B04')) {
    range += 1;
  }
  if (state?.relics.includes('S2R-C13') && tower.elementSockets.length >= 2) {
    range += 1;
  }
  return range;
}

export function getTowerEffectiveness(tower: Tower, state?: GameState): number {
  let eff = GEM_SPECS[tower.color].effectiveness;
  if (tower.awakeningId === 'AW-PRISM') eff += 0.25;
  if (isTowerOnVein(tower, state)) eff += 0.05;
  return eff;
}

export function getTowerAttackSpeed(tower: Tower, state?: GameState): number {
  let spd = GEM_SPECS[tower.color].attackSpeed;
  if (towerHasCore(tower, 'RC-05')) spd *= 0.8;
  const slate = getTowerSlate(tower, state);
  const altarMult = getLocalAltarSlateMult(state);
  if (tower.awakeningId === 'AW-RYGP') spd *= 1.25;
  else if (tower.awakeningId === 'AW-PRISM') spd *= 1.18;
  else if (tower.awakeningId === 'AW-RY') spd *= 1.2;

  let hasteBonus = tower.mergeHasteBonus ?? 0;
  if (state?.schoolId === 'prism_weaver') {
    let adjRefracted = 0;
    for (const other of state.towers) {
      if (other.id === tower.id) continue;
      if (!other.elementSockets.some((s) => s.color !== other.color)) continue;
      const dq = other.coord.q - tower.coord.q;
      const dr = other.coord.r - tower.coord.r;
      const dist = (Math.abs(dq) + Math.abs(dq + dr) + Math.abs(dr)) / 2;
      if (dist === 1) {
        adjRefracted++;
        if (adjRefracted >= 3) break;
      }
    }
    if (adjRefracted > 0) {
      hasteBonus += adjRefracted * (state.relics.includes('S2R-P01') ? 0.1 : 0.06);
    }
  }
  if (state?.relics.includes('S2R-T04')) {
    const colors = new Set(state.towers.map((t) => t.color));
    if (colors.has('red') && colors.has('yellow') && colors.has('blue')) {
      hasteBonus += 0.18;
    }
  }
  if (state?.relics.includes('S2R-C06') && state.slates) {
    const slateCount = Object.keys(state.slates).length;
    if (slateCount > 0) hasteBonus += Math.min(5, slateCount) * 0.04;
  }
  if (state?.relics.includes('S2R-S03') && state.slates) {
    const distinctCount = new Set(Object.values(state.slates)).size;
    if (distinctCount > 0) hasteBonus += Math.min(0.36, distinctCount * 0.06);
  }
  if (state?.relics.includes('S2R-C13') && tower.elementSockets.length >= 1) {
    hasteBonus += 0.12;
  }
  if (tower.color === 'yellow' && state?.relics.includes('S2R-V05')) {
    for (const [k, kind] of Object.entries(state.tiles)) {
      if (kind !== 'arc_pylon') continue;
      const [qStr, rStr] = k.split(',');
      if (hexDistance(tower.coord, { q: Number(qStr), r: Number(rStr) }) <= 2) {
        hasteBonus += 0.16;
        break;
      }
    }
  }
  if ((tower.masteryLevel ?? 0) > 0) {
    hasteBonus += tower.masteryLevel! * 0.14;
  }
  const purity = getTowerSameColorPurityBonus(tower, state);
  if (purity.hasteBonus > 0) {
    hasteBonus += purity.hasteBonus;
  }
  if (state && hasRelic(state, 'RL-16')) {
    hasteBonus += 0.18;
  }
  if (state && hasRelic(state, 'RL-24') && tower.awakeningId) {
    let awakenedCount = 0;
    for (const t of state.towers) {
      if (t.awakeningId) awakenedCount++;
    }
    hasteBonus += Math.min(6, awakenedCount) * 0.06;
  }
  if (state && hasRelic(state, 'RL-27')) {
    let neighborTowers = 0;
    for (const other of state.towers) {
      if (other.id !== tower.id && hexDistance(tower.coord, other.coord) === 1) {
        neighborTowers++;
      }
    }
    hasteBonus += Math.min(4, neighborTowers) * 0.08;
  }
  if (isTowerOnVein(tower, state)) {
    hasteBonus += 0.08;
  }
  if (state && slate === 'slate_solo') {
    const hasNeighborTower = hexNeighbors(tower.coord).some((n) => state.tiles[hexKey(n)] === 'tower');
    if (!hasNeighborTower) {
      hasteBonus += 0.15 * altarMult;
    }
  }
  if (state && (towerHasCore(tower, 'RC-16') || slate === 'slate_path_haste')) {
    const pathSet = new Set(state.path.map(hexKey));
    let adjacentPath = 0;
    for (const n of hexNeighbors(tower.coord)) {
      if (pathSet.has(hexKey(n))) adjacentPath++;
    }
    if (towerHasCore(tower, 'RC-16')) {
      hasteBonus += Math.min(5, adjacentPath) * 0.14;
    }
    if (slate === 'slate_path_haste') {
      hasteBonus += Math.min(6, adjacentPath) * 0.15 * altarMult;
    }
  }
  const immuneToJammer =
    state &&
    hasRelic(state, 'RL-23') &&
    (isTowerOnPlateau(tower, state) || isTowerNearRestoredPrism(tower, state));
  const jammerPenalty =
    !immuneToJammer &&
    state &&
    state.enemies.some(
      (e) =>
        e.hp > 0 &&
        (e.archetype === 'JAMMER' || e.archetype === 'BOSS_OBSERVER') &&
        hexDistance(tower.coord, e.currentHex) <= 2,
    )
      ? 0.7
      : 1.0;

  return spd * (1 + hasteBonus) * jammerPenalty;
}

export function buildTilesForMap(
  mapOrStageIndex: MapDef | number,
  includeLandmarks = true,
): Record<string, TileKind> {
  const map =
    typeof mapOrStageIndex === 'number'
      ? (getMapsForStage(mapOrStageIndex)[0] ?? MAPS[0]!)
      : mapOrStageIndex;
  const tiles: Record<string, TileKind> = {};
  for (let row = 0; row < map.rows; row++) {
    for (let col = 0; col < map.cols; col++) {
      tiles[hexKey(offsetToAxial(col, row))] = 'empty';
    }
  }
  for (const v of map.voidHexes ?? []) {
    tiles[hexKey(v)] = 'void';
  }
  for (const rk of map.rocks) {
    tiles[hexKey(rk)] = 'rock';
  }
  for (const ch of map.chasms ?? []) {
    tiles[hexKey(ch)] = includeLandmarks ? 'chasm' : 'rock';
  }
  for (const mn of map.mines ?? []) {
    tiles[hexKey(mn)] = includeLandmarks ? 'mine' : 'rock';
  }
  for (const pr of map.ancientPrisms ?? []) {
    tiles[hexKey(pr)] = includeLandmarks ? 'ancient_prism' : 'rock';
  }
  for (const pl of map.plateaus ?? []) {
    tiles[hexKey(pl)] = 'plateau';
  }
  tiles[hexKey(map.start)] = 'start';
  for (const cp of map.checkpoints) {
    tiles[hexKey(cp)] = 'checkpoint';
  }
  tiles[hexKey(map.goal)] = 'goal';
  return tiles;
}

export function buildElevationForMap(mapOrStageIndex: MapDef | number): Record<string, number> {
  const map =
    typeof mapOrStageIndex === 'number'
      ? (getMapsForStage(mapOrStageIndex)[0] ?? MAPS[0]!)
      : mapOrStageIndex;
  const elevation: Record<string, number> = {};
  for (const pl of map.plateaus ?? []) {
    elevation[hexKey(pl)] = 1;
  }
  return elevation;
}

export function buildTerrainForMap(
  mapOrStageIndex: MapDef | number,
  includeTerrain = true,
): Record<string, TerrainKind> {
  if (!includeTerrain) return {};
  const map =
    typeof mapOrStageIndex === 'number'
      ? (getMapsForStage(mapOrStageIndex)[0] ?? MAPS[0]!)
      : mapOrStageIndex;
  return { ...(map.terrain ?? {}) };
}

/**
 * Ascension 5+: Deterministically places 1 additional natural rock on a legal empty tile
 * (never overwriting interactive terrain) while verifying full A* path connectivity.
 */
export function applyAscensionExtraRocks(
  tiles: Record<string, TileKind>,
  map: MapDef,
  seed: number,
  ascension: number,
  includeTerrain = true,
): HexCoord | null {
  if (ascension < 5) return null;
  const terrainMap = includeTerrain ? (map.terrain ?? {}) : {};
  const activeWarp = includeTerrain ? map.warpPair : undefined;
  const interior: HexCoord[] = [];
  const outer: HexCoord[] = [];
  for (let row = 0; row < map.rows; row++) {
    for (let col = 0; col < map.cols; col++) {
      const coord = offsetToAxial(col, row);
      const k = hexKey(coord);
      if (tiles[k] !== 'empty' || terrainMap[k]) continue;
      if (col >= 2 && col <= map.cols - 3 && row >= 2 && row <= map.rows - 3) {
        interior.push(coord);
      } else {
        outer.push(coord);
      }
    }
  }
  const derivedSeed = (seed ^ Math.imul(map.index + 1, 0x9e3779b1) ^ (map.id.length * 131)) >>> 0;
  const rng = new SeededRNG(derivedSeed || 1);
  const candidates = [...rng.sample(interior, interior.length), ...rng.sample(outer, outer.length)];
  for (const cand of candidates) {
    const k = hexKey(cand);
    tiles[k] = 'rock';
    const directPath = findFullPath(map.start, map.checkpoints, map.goal, tiles, map.cols, map.rows);
    const portalOk =
      !activeWarp ||
      Boolean(findFullPath(map.start, map.checkpoints, map.goal, tiles, map.cols, map.rows, undefined, activeWarp));
    if (directPath && directPath.length >= 2 && portalOk) {
      return cand;
    }
    tiles[k] = 'empty';
  }
  return null;
}

export function recomputePath(state: GameState): void {
  const extra = new Set<string>();
  for (const c of state.candidates) {
    extra.add(hexKey(c.coord));
  }
  const path = findFullPath(
    state.map.start,
    state.map.checkpoints,
    state.map.goal,
    state.tiles,
    state.map.cols,
    state.map.rows,
    extra,
    getActiveWarpPair(state),
  );
  if (path) {
    state.path = path;
    state.baselinePathSeconds = (path.length - 1) / ECONOMY.baselineGruntSpeed;
  }
}

export function createRunState(seed = 20261208, rawRunConfig?: RunConfigInput): GameState {
  const runConfig = normalizeRunConfig(rawRunConfig);
  const lord = LORDS_BY_ID[runConfig.lordId];
  const map = MAPS_BY_ID[runConfig.mapId] ?? getMapsForStage(0)[0] ?? MAPS[0]!;
  const hasLeylines = runConfig.unlockedFeatures.includes('ancient_leylines');
  const tiles = buildTilesForMap(map, hasLeylines);
  const terrain = buildTerrainForMap(map, hasLeylines);
  const elevation = buildElevationForMap(map);
  if (runConfig.ascension >= 5) {
    applyAscensionExtraRocks(tiles, map, seed, runConfig.ascension, hasLeylines);
  }
  const activeWarp = hasLeylines ? map.warpPair : undefined;
  const path =
    findFullPath(map.start, map.checkpoints, map.goal, tiles, map.cols, map.rows, undefined, activeWarp) ?? [
      map.start,
      map.goal,
    ];
  const initialRng = new SeededRNG(seed);

  const maxHp = Math.max(
    4,
    ECONOMY.startingHp + lord.hpDelta + (runConfig.ascension >= 7 ? -4 : 0),
  );
  const startingGold = Math.max(0, ECONOMY.startingGold + lord.goldDelta + (map.modifier?.bonusEntryGold ?? 0));
  const ruleCoreBag: string[] = [];
  const relics = lord.startingRelicId ? [lord.startingRelicId] : [];
  const startHp = Math.min(maxHp, maxHp + (map.modifier?.bonusEntryHeal ?? 0));

  return {
    seed,
    rngState: initialRng.getState(),
    runConfig,
    tick: 0,
    mapIndex: 0,
    mapId: map.id,
    map,
    wave: 1,
    endlessMode: false,
    phase: 'PLACE_5',
    hp: startHp,
    maxHp,
    tempShield: 0,
    gold: startingGold,
    poolLevel: 1,
    drawsRemainingThisWave: 2 + (map.modifier?.bonusWave1Draws ?? 0), // Wave 1 double draw (+ map bonus)
    rerollsThisWave: 0,
    freeRerollsLeftThisMap: lord.freeRerollsPerMap,
    freeTransmutesLeftThisMap: 0,
    freeRuleCoreSwapsLeft: ECONOMY.freeRuleCoreSwapsPerWave,
    lowTierDryStreak: 0,
    colorDryStreak: { red: 0, blue: 0, yellow: 0, green: 0, purple: 0 },
    tiles,
    terrain,
    elevation,
    restoredPrisms: [],
    towers: [],
    candidates: [],
    selectedCandidateIndex: null,
    selectedTowerId: null,
    overloadTowerId: null,
    path,
    baselinePathSeconds: (path.length - 1) / ECONOMY.baselineGruntSpeed,
    ruleCoreBag,
    gemBag: [],
    relics,
    enemies: [],
    hazards: [],
    spawnQueue: [],
    waveElapsed: 0,
    simTime: 0,
    nextEntityId: 1,
    nextVisualId: 1,
    rewardDraft: null,
    visualEvents: [],
    soundQueue: [],
    totalKills: 0,
    totalLeaks: 0,
    totalMerges: 0,
    totalSockets: 0,
  };
}

export const createInitialState = createRunState;

export function getDirectionIndexFromTowerToPixel(towerCoord: HexCoord, unitX: number, unitY: number): number {
  return nearestAxialDirIndex(towerCoord, unitX, unitY);
}

export function listAllMapHexes(state: GameState): HexCoord[] {
  const out: HexCoord[] = [];
  for (let row = 0; row < state.map.rows; row++) {
    for (let col = 0; col < state.map.cols; col++) {
      const h = offsetToAxial(col, row);
      if (state.tiles[hexKey(h)] === 'void') continue;
      out.push(h);
    }
  }
  return out;
}

export function getOffsetLabel(coord: HexCoord): string {
  const { col, row } = axialToOffset(coord);
  return `(${col},${row})`;
}
