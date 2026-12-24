import { findFullPath, hexKey } from './hex';
import { pruneOrphanFusions } from './spire2-world';
import { createTerraformCard, generateTerraformChoices } from './terraform';
import { getActiveWarpPair, pushSound, recomputePath, withRng } from './state';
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

export const SCHOOL_IDS: readonly SchoolId[] = [
  'tinker',
  'ember_mortar',
  'volt_conductor',
  'prism_lens',
  'prism_weaver',
  'sculptor',
];

export const LORD_TO_SCHOOL: Record<string, SchoolId> = {
  architect: 'tinker',
  geometer: 'prism_lens',
  gambler: 'prism_weaver',
  alchemist: 'sculptor',
  tinker: 'tinker',
  ember_mortar: 'ember_mortar',
  volt_conductor: 'volt_conductor',
  mirror: 'prism_lens',
  prism_lens: 'prism_lens',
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
  ember_mortar: {
    id: 'ember_mortar',
    name: '熔核砲匠',
    icon: '🔥',
    accent: '#f43f5e',
    shortRule: '紅寶石環爆波及炎心爐時引發半徑 2 格熔核共振（+30% 傷，可連鎖；紅珠權重 ×2）',
    tradeoff: '非紅主體塔（藍／黃）傷害降為 75%（紅塔輔助插槽無懲罰）',
    description: '專精連環轟炸的鍛造師：在星盤佈置與免費搬移炎心爐，將紅寶石環爆串成橫掃迷宮的熔核爆網。',
  },
  volt_conductor: {
    id: 'volt_conductor',
    name: '雷脈導師',
    icon: '⚡',
    accent: '#facc15',
    shortRule: '黃玉電弧跳經導雷樁延距至 3 格、重置衰減並每樁 +20% 增傷（黃珠權重 ×2）',
    tradeoff: '非黃主體塔（紅／藍）傷害降為 75%（黃塔輔助插槽無懲罰）',
    description: '操縱高壓雷網的導師：在星盤佈置與免費搬移導雷樁，將黃玉電弧拉過整條迷宮並層層增壓。',
  },
  prism_lens: {
    id: 'prism_lens',
    name: '折光稜鏡師',
    icon: '🔷',
    accent: '#38bdf8',
    shortRule: '藍光束撞上稜鏡折轉 60° 軸、重置射程並逐段 +25% 增傷（可穿友塔；藍珠權重 ×2）',
    tradeoff: '非藍主體塔（紅／黃）傷害降為 75%（藍塔輔助插槽無懲罰）',
    description: '專精光路折返的幾何學者：在星盤佈置與免費旋轉古代稜鏡，將單發藍光編織成貫穿迷宮的多段雷射迴路。',
  },
  prism_weaver: {
    id: 'prism_weaver',
    name: '折光調色師',
    icon: '🎨',
    accent: '#f472b6',
    shortRule: '跨色混色塔向周圍 1 環釋放折射光環（+18% 傷／+10% 速）＋折光狀態 +25%',
    tradeoff: '純單色塔（無跨色鑲嵌）傷害降為 80%',
    description: '精研三原色折射的調色師：開局自帶 2 顆異色原晶，透過自由調色與混色變身，讓相鄰塔彼此增幅成萬華光陣。',
  },
  sculptor: {
    id: 'sculptor',
    name: '萬象刻紋師',
    icon: '🪨',
    accent: '#5ec98f',
    shortRule: '空間石板專家：開局送 2 石板、每 2 層再抽、備戰期免費搬移石板；觸發空間失衡 +35% 傷且祭壇強化 +30%',
    tradeoff: '寶石塔基礎傷害 -12%',
    description: '精通空間法則的機關建築師：以寶石塔搭配回推、聚怪、凝時、急彎失衡等純空間石板改寫戰場幾何。',
  },
};

export const EMBER_MORTAR_NON_RED_MULT = 0.75;
export const EMBER_MORTAR_RED_WEIGHT_MULT = 2.0;
export const EMBER_MORTAR_CRUCIBLE_BONUS = 0.3;
export const EMBER_MORTAR_MAX_CHAINS = 3;
export const EMBER_MORTAR_MAX_HITS_PER_ENEMY = 2;

export const VOLT_CONDUCTOR_NON_YELLOW_MULT = 0.75;
export const VOLT_CONDUCTOR_YELLOW_WEIGHT_MULT = 2.0;
export const VOLT_CONDUCTOR_PYLON_BONUS = 0.2;
export const VOLT_CONDUCTOR_PYLON_RANGE = 3;
export const VOLT_CONDUCTOR_MAX_PYLON_HOPS = 3;

export const PRISM_LENS_NON_BLUE_MULT = 0.75;
export const PRISM_LENS_BLUE_WEIGHT_MULT = 2.0;
export const PRISM_LENS_BOUNCE_BONUS = 0.25;
export const PRISM_LENS_MAX_BOUNCES = 4;
export const PRISM_LENS_MAX_HITS_PER_ENEMY = 3;

export const SCULPTOR_TOWER_DAMAGE_MULT = 0.88;
export const SCULPTOR_ALTAR_SLATE_MULT = 1.3;
export const SCULPTOR_SPATIAL_IMBALANCE_BONUS = 0.35;

/** Altar slate bonus amplifier (`1.3` for Plan B Sculptor, `1.0` for all other schools). */
export function getAltarSlatePowerMult(state?: GameState): number {
  return state?.schoolId === 'sculptor' ? SCULPTOR_ALTAR_SLATE_MULT : 1.0;
}

/** Applies Sculptor's 4.0s Spatial Imbalance mark (+35% gem tower dmg, plus 3.0s anti-heal with S2R-S04). */
export function markSpatialImbalance(state: GameState, enemy: Enemy): void {
  if (state.schoolId !== 'sculptor') return;
  enemy.spatialImbalanceRemaining = Math.max(enemy.spatialImbalanceRemaining ?? 0, 4.0);
  if (state.relics.includes('S2R-S04') && (enemy.isBoss || enemy.isElite)) {
    enemy.antiHealRemaining = Math.max(enemy.antiHealRemaining ?? 0, 3.0);
  }
}

/** Returns the active SchoolId for a run state (falls back to legacy runConfig.lordId mapping). */
export function getActiveSchoolId(state: GameState): SchoolId {
  return state.schoolId ? normalizeSchoolId(state.schoolId) : normalizeSchoolId(state.runConfig.lordId);
}

/** Damage multiplier for a tower based on active SchoolId and Spire 2.0 relics. */
export function getSchoolTowerDamageMult(state: GameState, tower: Tower): number {
  let mult = 1;
  if (state.schoolId === 'ember_mortar' && tower.color !== 'red') {
    mult = EMBER_MORTAR_NON_RED_MULT;
  } else if (state.schoolId === 'volt_conductor' && tower.color !== 'yellow') {
    mult = VOLT_CONDUCTOR_NON_YELLOW_MULT;
  } else if (state.schoolId === 'prism_lens' && tower.color !== 'blue') {
    mult = PRISM_LENS_NON_BLUE_MULT;
  } else if (state.schoolId === 'sculptor') {
    mult = SCULPTOR_TOWER_DAMAGE_MULT;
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
 * M7-A Tinker ('原典修補匠') Act bonus: +1 free reroll per Act.
 */
export function applyTinkerActBonus(state: GameState, _isRunStart = false): void {
  if (state.schoolId !== 'tinker') return;
  state.freeRerollsLeftThisMap += 1;
}

/** Grants 2 ancient_prism cards at run start for prism_lens (blue spawn rate is boosted in candidate draws). */
export function applyPrismLensRunStartKit(state: GameState): void {
  if (state.schoolId !== 'prism_lens') return;
  if (state.spire) {
    state.spire.terraformHand.push(
      createTerraformCard(state, 'ancient_prism'),
      createTerraformCard(state, 'ancient_prism'),
    );
  }
}

/** Grants +1 ancient_prism card on Act expansion for prism_lens (plus +1 if holding S2R-L05). */
export function applyPrismLensActBonus(state: GameState): void {
  if (!state.spire) return;
  if (state.schoolId === 'prism_lens') {
    state.spire.terraformHand.push(createTerraformCard(state, 'ancient_prism'));
  }
  if (state.relics.includes('S2R-L05')) {
    state.spire.terraformHand.push(createTerraformCard(state, 'ancient_prism'));
  }
}

/** Returns the configured outgoing dirIdx (0..5) for a restored ancient prism, or null if auto. */
export function getPrismDir(state: GameState, coord: HexCoord): number | null {
  const d = state.prismDirs?.[hexKey(coord)];
  return d !== undefined && Number.isInteger(d) && d >= 0 && d <= 5 ? d : null;
}

/** Rotates a restored ancient_prism during PREP (free, unlimited). Defaults to stepping +1 clockwise. */
export function rotatePrism(state: GameState, coord: HexCoord, dir?: number): boolean {
  if (state.phase !== 'PREP' && state.phase !== 'PLACE_5') return false;
  const k = hexKey(coord);
  if (state.tiles[k] !== 'ancient_prism' || !state.restoredPrisms.includes(k)) return false;
  if (!state.prismDirs) state.prismDirs = {};
  const nextDir =
    dir !== undefined && Number.isInteger(dir)
      ? ((dir % 6) + 6) % 6
      : (((state.prismDirs[k] ?? 0) + 1) % 6);
  state.prismDirs[k] = nextDir;
  pushSound(state, 'place');
  return true;
}

/** Grants 2 ember_crucible cards at run start for ember_mortar (red spawn rate is boosted in candidate draws). */
export function applyEmberMortarRunStartKit(state: GameState): void {
  if (state.schoolId !== 'ember_mortar') return;
  if (state.spire) {
    state.spire.terraformHand.push(
      createTerraformCard(state, 'ember_crucible'),
      createTerraformCard(state, 'ember_crucible'),
    );
  }
}

/** Grants +1 ember_crucible card on Act expansion for ember_mortar (plus +1 if holding S2R-E03). */
export function applyEmberMortarActBonus(state: GameState): void {
  if (!state.spire) return;
  if (state.schoolId === 'ember_mortar') {
    state.spire.terraformHand.push(createTerraformCard(state, 'ember_crucible'));
  }
  if (state.relics.includes('S2R-E03')) {
    state.spire.terraformHand.push(createTerraformCard(state, 'ember_crucible'));
  }
}

/** Grants 2 arc_pylon cards at run start for volt_conductor (yellow spawn rate is boosted in candidate draws). */
export function applyVoltConductorRunStartKit(state: GameState): void {
  if (state.schoolId !== 'volt_conductor') return;
  if (state.spire) {
    state.spire.terraformHand.push(
      createTerraformCard(state, 'arc_pylon'),
      createTerraformCard(state, 'arc_pylon'),
    );
  }
}

/** Grants +1 arc_pylon card on Act expansion for volt_conductor (plus +1 if holding S2R-V03). */
export function applyVoltConductorActBonus(state: GameState): void {
  if (!state.spire) return;
  if (state.schoolId === 'volt_conductor') {
    state.spire.terraformHand.push(createTerraformCard(state, 'arc_pylon'));
  }
  if (state.relics.includes('S2R-V03')) {
    state.spire.terraformHand.push(createTerraformCard(state, 'arc_pylon'));
  }
}

/** True if `coord` holds a school fixture eligible for free moving during PREP/PLACE_5. */
export function isMovableSchoolFixture(state: GameState, coord: HexCoord): boolean {
  const k = hexKey(coord);
  const kind = state.tiles[k];
  if (kind === 'ember_crucible' || kind === 'arc_pylon') return true;
  if (kind === 'ancient_prism' && Boolean(state.spire) && state.restoredPrisms.includes(k)) {
    return true;
  }
  return false;
}

/** Validates moving a school fixture freely during PREP/PLACE_5 without sealing the path. */
export function canMoveSchoolFixture(
  state: GameState,
  from: HexCoord,
  to: HexCoord,
): { valid: boolean; reason?: string; newPathLength?: number } {
  if (state.phase !== 'PREP' && state.phase !== 'PLACE_5') {
    return { valid: false, reason: '僅限備戰期搬移' };
  }
  const fromKey = hexKey(from);
  const toKey = hexKey(to);
  if (fromKey === toKey) return { valid: false, reason: '目標格相同' };
  if (!isMovableSchoolFixture(state, from)) return { valid: false, reason: '此建築不可搬移' };
  if (state.tiles[toKey] !== 'empty') return { valid: false, reason: '只能搬移至空地' };
  if (state.candidates.some((c) => hexKey(c.coord) === toKey)) {
    return { valid: false, reason: '此格有候選寶石' };
  }

  const fixtureKind = state.tiles[fromKey]!;
  const simTiles = { ...state.tiles, [fromKey]: 'empty' as const, [toKey]: fixtureKind };
  const testPath = findFullPath(
    state.map.start,
    state.map.checkpoints,
    state.map.goal,
    simTiles,
    state.map.cols,
    state.map.rows,
    undefined,
    getActiveWarpPair(state),
  );
  if (!testPath) return { valid: false, reason: '不可封死怪物路徑' };
  return { valid: true, newPathLength: testPath.length };
}

/** Moves an ember_crucible, arc_pylon, or restored Spire ancient_prism freely during PREP/PLACE_5 without sealing the path. */
export function moveSchoolFixture(state: GameState, from: HexCoord, to: HexCoord): boolean {
  if (!canMoveSchoolFixture(state, from, to).valid) return false;
  const fromKey = hexKey(from);
  const toKey = hexKey(to);
  const fixtureKind = state.tiles[fromKey]!;

  state.tiles[fromKey] = 'empty';
  state.tiles[toKey] = fixtureKind;
  if (state.terrain?.[toKey]) delete state.terrain[toKey];
  if (state.fusedTerrain?.[toKey]) delete state.fusedTerrain[toKey];
  pruneOrphanFusions(state);
  if (state.slates?.[toKey]) delete state.slates[toKey];

  if (fixtureKind === 'ancient_prism') {
    state.restoredPrisms = state.restoredPrisms.filter((pk) => pk !== fromKey && pk !== toKey);
    state.restoredPrisms.push(toKey);
    if (state.map.ancientPrisms) {
      state.map = {
        ...state.map,
        ancientPrisms: state.map.ancientPrisms.map((p) => (hexKey(p) === fromKey ? { ...to } : p)),
      };
    }
    if (state.prismDirs && state.prismDirs[fromKey] !== undefined) {
      state.prismDirs[toKey] = state.prismDirs[fromKey]!;
      delete state.prismDirs[fromKey];
    }
  }

  recomputePath(state);
  pushSound(state, 'place');
  return true;
}

export const SCULPTOR_RESONANCE_PER_STACK = 0.25;
export const SCULPTOR_RESONANCE_MAX_STACKS = 20;
export const SCULPTOR_BASE_TRAP_DAMAGE = 28;
export const SCULPTOR_BOSS_BURN_PCT = 0.115;

/**
 * M7-C: true when the active run is playing the zero-gem Sculptor ('萬象刻紋師') school.
 * Scoped to explicit `state.schoolId === 'sculptor'` until M7-D switches legacy defaults.
 */
export function isSculptorMode(state: GameState): boolean {
  return state.schoolId === 'sculptor';
}

/** Grants Plan B Sculptor starting toolkit: 1 random path spatial slate + 1 random altar spatial slate. */
export function applySculptorRunStartKit(state: GameState): void {
  if (!isSculptorMode(state) || !state.spire) return;
  const pathSlate = withRng(state, (r) => {
    const ids: Array<'slate_repulse' | 'slate_vortex' | 'slate_stasis' | 'slate_bend' | 'slate_alchemy'> = [
      'slate_repulse',
      'slate_vortex',
      'slate_stasis',
      'slate_bend',
      'slate_alchemy',
    ];
    return ids[Math.floor(r.next() * ids.length)]!;
  });
  const altarSlate = withRng(state, (r) => {
    const ids: Array<'slate_path_haste' | 'slate_sniper' | 'slate_solo' | 'slate_axis' | 'slate_purity' | 'slate_prism_amp'> = [
      'slate_path_haste',
      'slate_sniper',
      'slate_solo',
      'slate_axis',
      'slate_purity',
      'slate_prism_amp',
    ];
    return ids[Math.floor(r.next() * ids.length)]!;
  });
  state.spire.terraformHand = state.spire.terraformHand.filter((c) => c.kind !== 'slate');
  state.spire.terraformHand.push(
    createTerraformCard(state, 'slate', { slateId: pathSlate }),
    createTerraformCard(state, 'slate', { slateId: altarSlate }),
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

/** Deterministic damage multiplier from an enemy's accumulated terrain resonance stacks (legacy helper). */
export function computeSculptorResonanceMult(stacks: number): number {
  const clamped = Math.max(0, Math.min(SCULPTOR_RESONANCE_MAX_STACKS, Math.floor(stacks)));
  return 1 + clamped * SCULPTOR_RESONANCE_PER_STACK;
}

export const SCULPTOR_FREE_WALLS_PER_FLOOR = 0;

/** Draws 3 (4 with S2R-S05) bonus spatial slate choices for Plan B Sculptor (does not interrupt PLACE_5). */
export function drawSculptorCardChoices(state: GameState, count = 3): boolean {
  const sp = state.spire;
  if (!isSculptorMode(state) || !sp) return false;
  const effectiveCount = state.relics.includes('S2R-S05') ? Math.max(count, 4) : count;
  sp.pendingSculptorChoices = generateTerraformChoices(state, effectiveCount);
  sp.sculptorWallsRemaining = 0;
  return true;
}

/** Legacy stub: Plan B Sculptor builds normal gem towers instead of free maze walls. */
export function previewSculptorWall(
  _state: GameState,
  _coord: HexCoord,
): { valid: boolean; reason?: string; deltaSteps: number; newPathLength?: number } {
  return { valid: false, reason: '刻紋師已改為空間石板流派，不再提供免費石牆', deltaSteps: 0 };
}

/** Legacy stub: Plan B Sculptor builds normal gem towers instead of free maze walls. */
export function placeSculptorWall(_state: GameState, _coord: HexCoord): boolean {
  return false;
}

/** Picks one of Sculptor's pending bonus spatial slate cards and adds it to terraformHand. */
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

/** Zero-damage overhaul: slates and terrain no longer deal direct step damage. */
export function applySculptorHexStepDamage(
  _state: GameState,
  _enemy: Enemy,
  _coord: HexCoord,
  _dealDmgFn?: (target: Enemy, amount: number) => void,
): number {
  return 0;
}
