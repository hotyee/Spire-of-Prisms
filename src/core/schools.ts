import { axialToOffset, findFullPath, hexDistance, hexKey, hexNeighbors } from './hex';
import { getSpireCenter } from './spire';
import { getTerrainCoreMult } from './spire2';
import { createTerraformCard, generateTerraformChoices } from './terraform';
import { getActiveWarpPair, isHexOnOuterRing, pushSound, recomputePath } from './state';
import type { Enemy, GameState, HexCoord, SchoolId, Tower } from './types';

export interface SchoolDef {
  id: SchoolId;
  name: string;
  icon: string;
  accent: string;
  shortRule: string;
  tradeoff: string;
  description: string;
}

export const SCHOOL_IDS: readonly SchoolId[] = ['tinker', 'mirror', 'prism_weaver', 'sculptor'];

export const LORD_TO_SCHOOL: Record<string, SchoolId> = {
  architect: 'tinker',
  geometer: 'mirror',
  gambler: 'prism_weaver',
  alchemist: 'sculptor',
  tinker: 'tinker',
  mirror: 'mirror',
  prism_weaver: 'prism_weaver',
  sculptor: 'sculptor',
};

/** Maps either a SchoolId or LordId safely to a valid active SchoolId. */
export function normalizeSchoolId(id?: string | null): SchoolId {
  if (!id) return 'tinker';
  return LORD_TO_SCHOOL[id] ?? 'tinker';
}

export const SCHOOL_DEFS: Record<SchoolId, SchoolDef> = {
  tinker: {
    id: 'tinker',
    name: '原典修補匠',
    icon: '🏛️',
    accent: '#e6c87a',
    shortRule: '標準規則 · 每章多 1 次免費重骰',
    tradeoff: '無負面代價（基準教學）',
    description: '依循古塔原典的修補匠，擁有完整標準規則與親切輔助，最適合初入折光塔與種子碼基準挑戰。',
  },
  mirror: {
    id: 'mirror',
    name: '鏡像對稱師',
    icon: '🪞',
    accent: '#6bb8f5',
    shortRule: '沿入口→出口鏡軸，放牆／塔免費投影虛影（62% 傷害）',
    tradeoff: '本體塔傷害降為 88%（對稱成功 = 150%）',
    description: '以對稱美學構築星盤：每次築牆或立塔時，對側可用且不堵路的格位將自動浮現虛影倒影，隨本體同步升級或消散。',
  },
  prism_weaver: {
    id: 'prism_weaver',
    name: '折光調色師',
    icon: '🎨',
    accent: '#f472b6',
    shortRule: '跨色混色塔向周圍 1 環釋放折射光環（+18% 傷／+10% 速）＋折光技 +25%',
    tradeoff: '純單色塔（無跨色鑲嵌）傷害降為 80%',
    description: '精研三原色折射的調色師：開局自帶 2 顆異色原晶，透過自由調色與混色變身，讓相鄰塔彼此增幅成萬華光陣。',
  },
  sculptor: {
    id: 'sculptor',
    name: '萬象刻紋師',
    icon: '🪨',
    accent: '#5ec98f',
    shortRule: '禁用寶石塔 · 每層免費 3 選 1 地貌／石板／牆體卡＋地紋共振',
    tradeoff: '無寶石塔、無合成／覺醒（純機關設計）',
    description: '不立一座寶石塔的異端雕塑家：以熔岩、沼澤、法則石板與純中繼點交織出越走越致命的死亡地毯，含對 Boss 百分比灼燒。',
  },
};

export const MIRROR_OWNER_DAMAGE_MULT = 0.75;
export const MIRROR_ECHO_DAMAGE_MULT = 0.45;

/**
 * Exact integer reflection across the NW->SE entry-to-exit axis (dq = 0 in pointy-top axial coords).
 * Cube coords reflection: (x, y, z) -> (-x, -z, -y), i.e. (dq, dr) -> (-dq, dr + dq).
 * Double application always returns the exact original coord; axis cells (q = center.q) stay fixed.
 */
export function mirrorSpireCoord(coord: HexCoord, center: HexCoord = getSpireCenter()): HexCoord {
  const dq = coord.q - center.q;
  const dr = coord.r - center.r;
  return {
    q: center.q - dq,
    r: center.r + dr + dq,
  };
}

/** Returns the active SchoolId for a run state (falls back to legacy runConfig.lordId mapping). */
export function getActiveSchoolId(state: GameState): SchoolId {
  return state.schoolId ? normalizeSchoolId(state.schoolId) : normalizeSchoolId(state.runConfig.lordId);
}

/** Damage multiplier for a tower based on active SchoolId, Mirror Echo status, and Spire 2.0 relics. */
export function getSchoolTowerDamageMult(state: GameState, tower: Tower): number {
  let mult = 1;
  if (state.schoolId === 'mirror') {
    if (tower.isMirrorEcho) {
      mult = state.relics.includes('S2R-M01') ? 0.8 : 0.62;
    } else {
      const baseOwner = 0.88;
      const axisBonus =
        state.relics.includes('S2R-M02') && tower.coord.q === getSpireCenter().q ? 1.35 : 1;
      mult = baseOwner * axisBonus;
    }
  }
  if (state.relics.includes('S2R-T01') && state.map.checkpoints.length > 0) {
    mult *= 1 + state.map.checkpoints.length * 0.08;
  }
  if (state.relics.includes('S2R-T04')) {
    const colors = new Set(state.towers.map((t) => t.color));
    if (colors.has('red') && colors.has('yellow') && colors.has('blue')) {
      mult *= 1.12;
    }
  }
  if (state.relics.includes('S2R-T05')) {
    let adjHigh = 0;
    for (const other of state.towers) {
      if (other.id === tower.id || other.tier < 3) continue;
      const dq = other.coord.q - tower.coord.q;
      const dr = other.coord.r - tower.coord.r;
      const dist = (Math.abs(dq) + Math.abs(dq + dr) + Math.abs(dr)) / 2;
      if (dist === 1) adjHigh++;
    }
    if (adjHigh > 0) mult *= 1 + adjHigh * 0.1;
  }
  if (state.relics.includes('S2R-C03')) {
    const pathTiers = Math.min(4, Math.floor(state.path.length / 15));
    if (pathTiers > 0) mult *= 1 + pathTiers * 0.06;
  }
  if (state.relics.includes('S2R-C05')) {
    const goldTiers = Math.min(4, Math.floor(state.gold / 50));
    if (goldTiers > 0) mult *= 1 + goldTiers * 0.04;
  }
  if (state.relics.includes('S2R-B04')) {
    mult *= 1.2;
  }
  if (state.schoolId === 'prism_weaver') {
    if (!isTowerCrossColorRefracted(tower)) {
      mult *= 0.8;
    }
    const adjRefracted = getPrismWeaverNeighborRefractCount(state, tower);
    if (adjRefracted > 0) {
      const perStack = state.relics.includes('S2R-P01') ? 0.28 : 0.18;
      mult *= 1 + adjRefracted * perStack;
    }
    if (state.relics.includes('S2R-P03')) {
      const distinctForms = new Set<string>();
      for (const t of state.towers) {
        const distinct = new Set([t.color, ...t.elementSockets.map((s) => s.color)]);
        if (distinct.size >= 2) {
          distinctForms.add(Array.from(distinct).sort().join('+'));
        }
      }
      if (distinctForms.size >= 2) {
        mult *= 1.22;
      }
    }
  }
  return mult;
}

/** True when a tower has at least one socketed primary gem of a color different from its own. */
export function isTowerCrossColorRefracted(tower: Tower): boolean {
  return tower.elementSockets.some((s) => s.color !== tower.color);
}

/** Counts adjacent (distance 1) cross-color refracted towers, capped at 3. */
export function getPrismWeaverNeighborRefractCount(state: GameState, tower: Tower): number {
  let count = 0;
  for (const other of state.towers) {
    if (other.id === tower.id || !isTowerCrossColorRefracted(other)) continue;
    const dq = other.coord.q - tower.coord.q;
    const dr = other.coord.r - tower.coord.r;
    const dist = (Math.abs(dq) + Math.abs(dq + dr) + Math.abs(dr)) / 2;
    if (dist === 1) {
      count++;
      if (count >= 3) break;
    }
  }
  return count;
}

/** Refraction proc damage multiplier for prism_weaver and S2R-P04. */
export function getPrismWeaverRefractionProcMult(state: GameState): number {
  let mult = state.schoolId === 'prism_weaver' ? 1.25 : 1;
  if (state.relics.includes('S2R-P04')) mult += 0.25;
  return mult;
}

/** Grants 2 distinct T1 primary support gems into gemBag at run start for prism_weaver. */
export function applyPrismWeaverRunStartKit(state: GameState): void {
  if (state.schoolId !== 'prism_weaver') return;
  state.gemBag.push({ color: 'yellow', tier: 1 }, { color: 'blue', tier: 1 });
}

/**
 * M7-A Tinker ('原典修補匠') Act bonus: +1 free reroll per Act, plus +1 starting checkpoint card
 * on a fresh Spire run.
 */
export function applyTinkerActBonus(state: GameState, _isRunStart = false): void {
  if (state.schoolId !== 'tinker') return;
  state.freeRerollsLeftThisMap += 1;
}

function isInGrid(state: GameState, h: HexCoord): boolean {
  const { col, row } = axialToOffset(h);
  return col >= 0 && col < state.map.cols && row >= 0 && row < state.map.rows;
}

/**
 * Checks whether placing a mirror echo at the reflected coord of `ownerCoord` is legal
 * (inside grid, currently 'empty', not the owner itself, not start/goal/checkpoint, and does not block path).
 */
export function getValidMirrorTarget(state: GameState, ownerCoord: HexCoord): HexCoord | null {
  if (state.schoolId !== 'mirror') return null;
  const m = mirrorSpireCoord(ownerCoord);
  const ownerKey = hexKey(ownerCoord);
  const mKey = hexKey(m);
  if (mKey === ownerKey) return null; // lies on mirror axis
  if (!isInGrid(state, m)) return null;
  if (state.tiles[mKey] !== 'empty') return null;
  if (state.terrain[mKey] && state.terrain[mKey] !== 'vein') return null;
  if (mKey === hexKey(state.map.start) || mKey === hexKey(state.map.goal)) return null;
  if (state.map.checkpoints.some((c) => hexKey(c) === mKey)) return null;

  // Verify placing an obstacle at `m` does not block the path
  const prev = state.tiles[mKey];
  state.tiles[mKey] = 'wall';
  const path = findFullPath(
    state.map.start,
    state.map.checkpoints,
    state.map.goal,
    state.tiles,
    state.map.cols,
    state.map.rows,
  );
  state.tiles[mKey] = prev!;
  return path && path.length > 0 ? m : null;
}

/** Projects a free Mirror Echo Wall for a newly placed owner wall, if legal. */
export function syncMirrorWallForPlacement(state: GameState, ownerCoord: HexCoord): HexCoord | null {
  const target = getValidMirrorTarget(state, ownerCoord);
  if (!target) return null;
  const mKey = hexKey(target);
  state.tiles[mKey] = 'wall';
  if (!state.mirrorWalls) state.mirrorWalls = {};
  state.mirrorWalls[mKey] = hexKey(ownerCoord);
  recomputePath(state);
  return target;
}

/** Removes any Mirror Echo Wall linked to a demolished owner wall. */
export function removeMirrorWallForDemolish(state: GameState, ownerCoord: HexCoord): HexCoord | null {
  if (!state.mirrorWalls) return null;
  const ownerKey = hexKey(ownerCoord);
  const entry = Object.entries(state.mirrorWalls).find(([, oKey]) => oKey === ownerKey);
  if (!entry) return null;
  const [echoKey] = entry;
  delete state.mirrorWalls[echoKey];
  if (state.tiles[echoKey] === 'wall') {
    state.tiles[echoKey] = 'empty';
    recomputePath(state);
  }
  const [q, r] = echoKey.split(',').map(Number);
  return { q: q!, r: r! };
}

/**
 * Creates or updates the Mirror Echo Tower linked to `ownerTower`.
 * Echo inherits color & tier (45% dmg via `getSchoolTowerDamageMult`), cannot be independently upgraded/socketed.
 */
export function syncMirrorTowerForOwner(state: GameState, ownerTower: Tower): Tower | null {
  if (state.schoolId !== 'mirror' || ownerTower.isMirrorEcho) return null;
  const existing = state.towers.find((t) => t.isMirrorEcho && t.mirrorOwnerId === ownerTower.id);
  if (existing) {
    existing.color = ownerTower.color;
    existing.tier = ownerTower.tier;
    existing.overcharge = ownerTower.overcharge;
    existing.awakeningId = ownerTower.awakeningId;
    existing.masteryLevel = ownerTower.masteryLevel;
    return existing;
  }

  const target = getValidMirrorTarget(state, ownerTower.coord);
  if (!target) return null;

  const echoId = state.nextEntityId++;
  const echo: Tower = {
    id: echoId,
    coord: { q: target.q, r: target.r },
    color: ownerTower.color,
    tier: ownerTower.tier,
    overcharge: ownerTower.overcharge,
    elementSockets: [],
    awakeningId: ownerTower.awakeningId,
    masteryLevel: ownerTower.masteryLevel,
    ruleCoreIds: [],
    targeting: ownerTower.targeting,
    pinnedDir: ownerTower.pinnedDir,
    pinnedHex: ownerTower.pinnedHex,
    cooldown: 0,
    mergeHasteBonus: 0,
    totalDamage: 0,
    kills: 0,
    lastFireAngle: 0,
    lastFireTime: -99,
    isMirrorEcho: true,
    mirrorOwnerId: ownerTower.id,
  };
  state.towers.push(echo);
  state.tiles[hexKey(target)] = 'tower';
  recomputePath(state);
  return echo;
}

/** Removes any Mirror Echo Tower linked to `ownerTowerId` and frees its tile. */
export function removeMirrorTowerForOwner(state: GameState, ownerTowerId: number): boolean {
  const idx = state.towers.findIndex((t) => t.isMirrorEcho && t.mirrorOwnerId === ownerTowerId);
  if (idx < 0) return false;
  const [removed] = state.towers.splice(idx, 1);
  if (removed) {
    const k = hexKey(removed.coord);
    if (state.tiles[k] === 'tower') state.tiles[k] = 'empty';
    recomputePath(state);
  }
  return true;
}

export const SCULPTOR_RESONANCE_PER_STACK = 0.25;
export const SCULPTOR_RESONANCE_MAX_STACKS = 20;
export const SCULPTOR_BASE_TRAP_DAMAGE = 28;
export const SCULPTOR_BOSS_BURN_PCT = 0.03;

/**
 * M7-C: true when the active run is playing the zero-gem Sculptor ('萬象刻紋師') school.
 * Scoped to explicit `state.schoolId === 'sculptor'` until M7-D switches legacy defaults.
 */
export function isSculptorMode(state: GameState): boolean {
  return state.schoolId === 'sculptor';
}

/** Grants the Sculptor starting toolkit (plus fusion-ready mire/lava in Spire 2.0). */
export function applySculptorRunStartKit(state: GameState): void {
  if (!isSculptorMode(state) || !state.spire) return;
  state.spire.terraformHand.push(
    createTerraformCard(state, 'lava'),
    createTerraformCard(state, 'slate'),
    createTerraformCard(state, 'lava'),
    createTerraformCard(state, 'mire'),
  );
}

/** True if a hex carries any player-sculpted terrain, slate, elevation, or checkpoint modifier. */
export function isModifiedTerrainHex(state: GameState, coord: HexCoord): boolean {
  const k = hexKey(coord);
  if (state.terrain[k]) return true;
  if (state.slates?.[k]) return true;
  if ((state.elevation?.[k] ?? 0) >= 1) return true;
  return false;
}

/** Deterministic damage multiplier from an enemy's accumulated terrain resonance stacks. */
export function computeSculptorResonanceMult(stacks: number): number {
  const clamped = Math.max(0, Math.min(SCULPTOR_RESONANCE_MAX_STACKS, Math.floor(stacks)));
  return 1 + clamped * SCULPTOR_RESONANCE_PER_STACK;
}

export const SCULPTOR_FREE_WALLS_PER_FLOOR = 4;

/** Draws 3 (4 with S2R-S05) free terrain/slate/checkpoint card choices and grants free maze walls for Sculptor. */
export function drawSculptorCardChoices(state: GameState, count = 3): boolean {
  const sp = state.spire;
  if (!isSculptorMode(state) || !sp) return false;
  const effectiveCount = state.relics.includes('S2R-S05') ? Math.max(count, 4) : count;
  sp.pendingSculptorChoices = generateTerraformChoices(state, effectiveCount);
  sp.sculptorWallsRemaining = SCULPTOR_FREE_WALLS_PER_FLOOR;
  state.candidates = [];
  state.selectedCandidateIndex = null;
  state.drawsRemainingThisWave = 0;
  state.phase = 'PREP';
  return true;
}

/** Previews placing a free maze wall for Sculptor during PREP (with anti-block check). */
export function previewSculptorWall(
  state: GameState,
  coord: HexCoord,
): { valid: boolean; reason?: string; deltaSteps: number; newPathLength?: number } {
  const sp = state.spire;
  if (!isSculptorMode(state) || !sp) {
    return { valid: false, reason: '僅限萬象刻紋師使用', deltaSteps: 0 };
  }
  if (state.phase !== 'PREP') {
    return { valid: false, reason: '僅限開波前（PREP）建牆造迷宮', deltaSteps: 0 };
  }
  if ((sp.sculptorWallsRemaining ?? 0) <= 0) {
    return { valid: false, reason: '本波免費石牆已用完', deltaSteps: 0 };
  }
  if (!isInGrid(state, coord)) {
    return { valid: false, reason: '超出地圖範圍', deltaSteps: 0 };
  }
  const k = hexKey(coord);
  if (state.tiles[k] !== 'empty') {
    return { valid: false, reason: '只能於空地建立石牆', deltaSteps: 0 };
  }
  if (state.slates?.[k]) {
    return { valid: false, reason: '石板上不可建牆', deltaSteps: 0 };
  }
  if (state.terrain[k] && state.terrain[k] !== 'vein') {
    return { valid: false, reason: '特殊地形上不可建牆', deltaSteps: 0 };
  }
  if (
    k === hexKey(state.map.start) ||
    k === hexKey(state.map.goal) ||
    state.map.checkpoints.some((cp) => hexKey(cp) === k)
  ) {
    return { valid: false, reason: '不可封鎖起點、終點或中繼點', deltaSteps: 0 };
  }
  const prev = state.tiles[k];
  state.tiles[k] = 'wall';
  const path = findFullPath(
    state.map.start,
    state.map.checkpoints,
    state.map.goal,
    state.tiles,
    state.map.cols,
    state.map.rows,
    undefined,
    getActiveWarpPair(state),
  );
  state.tiles[k] = prev!;
  if (!path || path.length === 0) {
    return { valid: false, reason: '不可完全堵死路徑', deltaSteps: 0 };
  }
  return {
    valid: true,
    deltaSteps: path.length - state.path.length,
    newPathLength: path.length,
  };
}

/** Places a free maze wall for Sculptor during PREP and decrements sculptorWallsRemaining. */
export function placeSculptorWall(state: GameState, coord: HexCoord): boolean {
  const check = previewSculptorWall(state, coord);
  if (!check.valid || !state.spire) return false;
  const k = hexKey(coord);
  state.tiles[k] = 'wall';
  state.spire.sculptorWallsRemaining = Math.max(0, (state.spire.sculptorWallsRemaining ?? 0) - 1);
  recomputePath(state);
  pushSound(state, 'click');
  return true;
}

/** Picks one of Sculptor's pending free terrain/slate cards and adds it to terraformHand. */
export function pickSculptorCard(state: GameState, choiceIndex: number): boolean {
  const sp = state.spire;
  if (!isSculptorMode(state) || !sp || !sp.pendingSculptorChoices?.length) return false;
  if (!Number.isInteger(choiceIndex) || choiceIndex < 0 || choiceIndex >= sp.pendingSculptorChoices.length) {
    return false;
  }
  const picked = sp.pendingSculptorChoices[choiceIndex]!;
  sp.terraformHand.push(picked);
  sp.pendingSculptorChoices = undefined;
  pushSound(state, 'click');
  return true;
}

/**
 * Deterministic terrain resonance step trigger for Sculptor:
 * each modified hex stepped on increments `enemy.terrainResonanceStacks` (up to 20, or 35 with S2R-S01)
 * and deals trap true damage scaled by resonance, Act scaling (Spire 2.0), Terrain Core level,
 * pulsed hex bonus (+30%), plus % max-HP true damage against Bosses (3%, or 5% with S2R-S04).
 */
export function applySculptorHexStepDamage(state: GameState, enemy: Enemy, coord: HexCoord): number {
  if (!isSculptorMode(state) || !isModifiedTerrainHex(state, coord)) return 0;
  const hk = hexKey(coord);
  const terr = state.terrain[hk];
  const fused = state.fusedTerrain?.[hk];

  // Vein is a pure amplifier support hex (no direct trap damage)
  if (terr === 'vein' && !fused && !state.slates?.[hk]) {
    return 0;
  }

  const cap = state.relics.includes('S2R-S01') ? 35 : SCULPTOR_RESONANCE_MAX_STACKS;
  const perStack = state.relics.includes('S2R-S01') ? 0.3 : SCULPTOR_RESONANCE_PER_STACK;
  const bossPct = state.relics.includes('S2R-S04') ? 0.05 : SCULPTOR_BOSS_BURN_PCT;
  const nextStacks = Math.min(cap, (enemy.terrainResonanceStacks ?? 0) + 1);
  enemy.terrainResonanceStacks = nextStacks;
  const mult = 1 + nextStacks * perStack;
  const act = state.spire?.act ?? 1;
  const s2BaseMult = 3.6 * (1 + (act - 1) * 0.55);
  const coreMult = getTerrainCoreMult(state);
  const pulseMult = state.pulsedHexes?.includes(hk) ? 1.3 : 1;
  const sundialMult = state.relics.includes('S2R-B02') ? 1.35 : 1;
  const fusedCount = state.fusedTerrain ? Object.keys(state.fusedTerrain).length : 0;
  const notchMult = state.relics.includes('S2R-S03') ? 1 + Math.min(0.8, fusedCount * 0.2) : 1;

  // Adjacent amplifiers: vein (+30%), slate_echo (+35%), slate_path_haste (+25%), slate_axis (+20%)
  const neighbors = hexNeighbors(coord);
  const hasAdjVein = neighbors.some((n) => state.terrain[hexKey(n)] === 'vein');
  const hasAdjEcho = neighbors.some((n) => state.slates?.[hexKey(n)] === 'slate_echo');
  const hasAdjHaste = neighbors.some((n) => state.slates?.[hexKey(n)] === 'slate_path_haste');
  const hasAdjAxis = neighbors.some((n) => state.slates?.[hexKey(n)] === 'slate_axis');
  const outerMult = state.relics.includes('S2R-C12') && isHexOnOuterRing(state, coord) ? 1.25 : 1;

  // Track terrain/fused steps for slate_rift_amp (cap 6)
  if (terr === 'lava' || terr === 'mire' || Boolean(fused)) {
    enemy.riftAmpStacks = Math.min(6, (enemy.riftAmpStacks ?? 0) + 1);
  }
  const hasRiftAmp =
    state.slates?.[hk] === 'slate_rift_amp' ||
    neighbors.some((n) => state.slates?.[hexKey(n)] === 'slate_rift_amp');
  const riftAmpMult = hasRiftAmp ? 1 + (enemy.riftAmpStacks ?? 0) * 0.15 : 1;

  const ampMult =
    (hasAdjVein ? 1.3 : 1) *
    (hasAdjEcho ? 1.35 : 1) *
    (hasAdjHaste ? 1.25 : 1) *
    (hasAdjAxis ? 1.2 : 1) *
    outerMult *
    riftAmpMult;

  // S2R-S04: 2s anti-heal on Boss/Elite stepping onto modified hex
  if (state.relics.includes('S2R-S04') && (enemy.isBoss || enemy.isElite)) {
    enemy.antiHealRemaining = Math.max(enemy.antiHealRemaining ?? 0, 2.0);
  }

  // Differentiate base & fused terrain roles
  let roleMult = 1.0;
  if (fused === 'magma_core') {
    roleMult = 1.5;
    const burnDps = Math.max(10, Math.round(enemy.maxHp * 0.025));
    enemy.burnDps = Math.max(enemy.burnDps, burnDps);
    enemy.burnRemaining = Math.max(enemy.burnRemaining, 4.5);
    enemy.shatterAmount = Math.max(enemy.shatterAmount, 10);
    enemy.shatterRemaining = Math.max(enemy.shatterRemaining, 3.0);
  } else if (fused === 'stasis_bog') {
    roleMult = 0.85;
    const poisonDps = Math.max(6, Math.round(enemy.maxHp * 0.02));
    if (enemy.poisonStacks.length < 12) {
      enemy.poisonStacks.push({ dps: poisonDps, remaining: 5.0 });
    }
    if (enemy.archetype !== 'UNSTOPPABLE' && enemy.freezeImmunity <= 0) {
      enemy.freezeRemaining = Math.max(enemy.freezeRemaining, 0.6);
      enemy.freezeImmunity = 2.5;
    }
  } else if (fused === 'steam_vent') {
    roleMult = 1.15;
  } else if (terr === 'lava') {
    roleMult = 1.25;
    const burnDps = Math.max(6, Math.round(enemy.maxHp * 0.015));
    enemy.burnDps = Math.max(enemy.burnDps, burnDps);
    enemy.burnRemaining = Math.max(enemy.burnRemaining, 3.5);
  } else if (terr === 'mire') {
    roleMult = 0.65;
    const poisonDps = Math.max(4, Math.round(enemy.maxHp * 0.015));
    if (enemy.poisonStacks.length < 12) {
      enemy.poisonStacks.push({ dps: poisonDps, remaining: 4.5 });
    }
  }

  const hpBurnPct = enemy.isBoss ? bossPct : 0.045;
  const bossBonus = enemy.maxHp * hpBurnPct;
  const dmg = Math.max(
    0,
    Math.round(
      (SCULPTOR_BASE_TRAP_DAMAGE * s2BaseMult * mult + bossBonus) *
        coreMult *
        pulseMult *
        sundialMult *
        notchMult *
        ampMult *
        roleMult,
    ),
  );
  enemy.hp = Math.max(0, enemy.hp - dmg);

  // Steam vent splashes adjacent enemies (60% trap dmg)
  if (fused === 'steam_vent' && dmg > 0) {
    const splashDmg = Math.round(dmg * 0.6);
    for (const other of state.enemies) {
      if (other.id !== enemy.id && other.hp > 0 && hexDistance(other.currentHex, coord) <= 1) {
        other.hp = Math.max(0, other.hp - splashDmg);
      }
    }
  }

  // slate_axis refracts 40% of terrain step damage to 1 nearest neighbor enemy within 2 hexes
  if (hasAdjAxis && dmg > 0) {
    let bestTarget: Enemy | null = null;
    let bestDist = Infinity;
    for (const other of state.enemies) {
      if (other.id === enemy.id || other.hp <= 0) continue;
      const d = hexDistance(other.currentHex, coord);
      if (d <= 2 && d < bestDist) {
        bestDist = d;
        bestTarget = other;
      }
    }
    if (bestTarget) {
      bestTarget.hp = Math.max(0, bestTarget.hp - Math.round(dmg * 0.4));
    }
  }

  return dmg;
}
