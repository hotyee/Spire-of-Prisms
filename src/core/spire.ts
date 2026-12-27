import { ECONOMY, SPIRE_DATA, UNLOCK_NODE_IDS } from './data';
import { axialToOffset, hexDistance, hexKey, hexNeighbors, offsetToAxial } from './hex';
import { SeededRNG } from './rng';
import { createRunState, pushSound, recomputePath, withRng } from './state';
import {
  applyEmberMortarActBonus,
  applyEmberMortarRunStartKit,
  applyPrismLensActBonus,
  applyPrismLensRunStartKit,
  applyPrismWeaverRunStartKit,
  applySculptorRunStartKit,
  applyTinkerActBonus,
  applyVoltConductorActBonus,
  applyVoltConductorRunStartKit,
  drawSculptorCardChoices,
  isSculptorMode,
} from './schools';
import {
  grantFlawlessWaveBonus,
  PRIMARY_GEM_COLORS,
  SPIRE2_FLOORS_PER_ACT,
  SPIRE2_MAX_POOL_LEVEL,
  SPIRE2_STARTING_HP,
} from './spire2';
import {
  applyShattererOathOnWaveClear,
  getCrownFloorStartGold,
  getFlawlessRelicExtraGold,
  getGoldenWeightInterest,
} from './spire2-relics';
import { SPIRE_ENCOUNTERS } from '../data/spire-encounters-schema';
import { createTerraformCard, generateTerraformChoices } from './terraform';
import type {
  EnemyArchetype,
  GameState,
  GemTier,
  HexCoord,
  MapDef,
  RunConfigInput,
  SpireAct,
  SpireAffixId,
  SpireNode,
  SpireNodeKind,
  SpirePacingPattern,
  SpireRewardKind,
  SpireShapeId,
  WaveDef,
} from './types';

/**
 * M5-E1: persistent Spire coordinate grid (odd-r offset). Large enough for the largest expansion
 * shapes introduced in M5-E2; the playable area is a hexagon masked inside it by `void` tiles.
 */
export const SPIRE_COLS = 21;
export const SPIRE_ROWS = 21;
export const SPIRE_FLOORS_PER_ACT = 9; // Floors 0..7 branching + Floor 8 Boss
/** Initial hexagon radius (cells from center to edge): 3r(r+1)+1 = 91 cells. */
export const SPIRE_BASE_RADIUS = 5;
/** Offset coordinates of the hexagon center inside the persistent grid. */
export const SPIRE_CENTER_OFFSET = { col: 10, row: 10 } as const;

export const SPIRE_AFFIX_META: Record<
  SpireAffixId,
  { id: SpireAffixId; label: string; hpMult: number; armorBonus: number; speedMult: number; goldMult: number }
> = SPIRE_ENCOUNTERS.affixes;

const LEGION_TEMPLATES = SPIRE_ENCOUNTERS.legions;

const ACT_BOSS_POOLS: Record<
  SpireAct,
  { archetype: EnemyArchetype; name: string; escort: EnemyArchetype; escorts: EnemyArchetype[]; phaseHint: string }[]
> = {
  1: SPIRE_ENCOUNTERS.bosses['1'],
  2: SPIRE_ENCOUNTERS.bosses['2'],
  3: SPIRE_ENCOUNTERS.bosses['3'],
};

const REWARD_LABELS: Record<SpireRewardKind, string> = {
  gold: '💰 巨額金幣',
  relic: '🎁 遺物三選一',
  gem: '💎 高階輔助寶石',
  checkpoint: '★ 中繼點',
  slate: '🪨 空間石板',
};

/**
 * Hexagon radius of the playable star-disk for a given Act.
 * M5-E1 placeholder rule (full-ring growth: r=5 → 6 → 7); M5-E2 replaces this with player-chosen
 * expansion shapes persisted in `state.spire`.
 */
export function spireRadiusForAct(act: SpireAct): number {
  return SPIRE_BASE_RADIUS + act - 1;
}

/** Axial coordinate of the hexagon center inside the persistent grid. */
export function getSpireCenter(): HexCoord {
  return offsetToAxial(SPIRE_CENTER_OFFSET.col, SPIRE_CENTER_OFFSET.row);
}

export function isOffsetActiveInAct(col: number, row: number, act: SpireAct): boolean {
  return hexDistance(offsetToAxial(col, row), getSpireCenter()) <= spireRadiusForAct(act);
}

/** All in-grid playable hexes for an Act (row-major offset order → deterministic). */
export function getSpireActiveCells(act: SpireAct): HexCoord[] {
  const out: HexCoord[] = [];
  for (let row = 0; row < SPIRE_ROWS; row++) {
    for (let col = 0; col < SPIRE_COLS; col++) {
      if (isOffsetActiveInAct(col, row, act)) out.push(offsetToAxial(col, row));
    }
  }
  return out;
}

/**
 * Enemy gates for any playable shape: the entry is the top-left-most boundary hex and the exit is
 * the bottom-right-most (projection onto the NW→SE axis of a pointy-top hex grid is `q + 2r`).
 * Ties break deterministically by (r, q). Enemies conceptually enter from outside the top-left and
 * leave outside the bottom-right.
 */
export function computeSpireGates(cells: readonly HexCoord[]): { start: HexCoord; goal: HexCoord } {
  if (cells.length === 0) throw new Error('computeSpireGates: empty shape');
  let start = cells[0]!;
  let goal = cells[0]!;
  const score = (h: HexCoord): number => h.q + 2 * h.r;
  for (const h of cells) {
    const s = score(h);
    const ss = score(start);
    if (s < ss || (s === ss && (h.r < start.r || (h.r === start.r && h.q < start.q)))) start = h;
    const gs = score(goal);
    if (s > gs || (s === gs && (h.r > goal.r || (h.r === goal.r && h.q > goal.q)))) goal = h;
  }
  return { start: { q: start.q, r: start.r }, goal: { q: goal.q, r: goal.r } };
}

/** Offset-space bounding box of a shape; renderers use it to fit the camera to the hexagon. */
export function computeSpireViewBounds(cells: readonly HexCoord[]): NonNullable<MapDef['view']> {
  let minCol = Infinity;
  let maxCol = -Infinity;
  let minRow = Infinity;
  let maxRow = -Infinity;
  for (const h of cells) {
    const { col, row } = axialToOffset(h);
    if (col < minCol) minCol = col;
    if (col > maxCol) maxCol = col;
    if (row < minRow) minRow = row;
    if (row > maxRow) maxRow = row;
  }
  return { minCol, maxCol, minRow, maxRow };
}

/** Sorts cells in row-major offset order (deterministic serialization order). */
function sortSpireCells(cells: Iterable<HexCoord>): HexCoord[] {
  return [...cells]
    .map((h) => ({ h, o: axialToOffset(h) }))
    .sort((a, b) => a.o.row - b.o.row || a.o.col - b.o.col)
    .map((x) => ({ q: x.h.q, r: x.h.r }));
}

function isInSpireGrid(h: HexCoord): boolean {
  const { col, row } = axialToOffset(h);
  return col >= 0 && col < SPIRE_COLS && row >= 0 && row < SPIRE_ROWS;
}

const SPIRE_DIRS: Record<'NW' | 'NE' | 'E' | 'SE' | 'SW' | 'W', HexCoord> = {
  NW: { q: 0, r: -1 },
  NE: { q: 1, r: -1 },
  E: { q: 1, r: 0 },
  SE: { q: 0, r: 1 },
  SW: { q: -1, r: 1 },
  W: { q: -1, r: 0 },
};

function spireDisk(center: HexCoord, radius: number): HexCoord[] {
  const out: HexCoord[] = [];
  for (let dq = -radius; dq <= radius; dq++) {
    for (let dr = Math.max(-radius, -dq - radius); dr <= Math.min(radius, -dq + radius); dr++) {
      out.push({ q: center.q + dq, r: center.r + dr });
    }
  }
  return out;
}

/** One-layer dilation of a cell set (in-grid only). */
function dilateSpireCells(keys: Set<string>, cells: readonly HexCoord[]): HexCoord[] {
  const added = new Map<string, HexCoord>();
  for (const c of cells) {
    for (const n of hexNeighbors(c)) {
      const k = hexKey(n);
      if (!keys.has(k) && !added.has(k) && isInSpireGrid(n)) added.set(k, n);
    }
  }
  return [...added.values()];
}

/** Walks from the center along `u` and returns the last step still inside the shape. */
function spireExtentAlong(keys: Set<string>, u: HexCoord): number {
  const c = getSpireCenter();
  let t = 0;
  while (keys.has(hexKey({ q: c.q + u.q * (t + 1), r: c.r + u.r * (t + 1) }))) t++;
  return t;
}

export function getSpireShapeMeta(shapeId: SpireShapeId) {
  const meta = SPIRE_DATA.expansionShapes.find((m) => m.id === shapeId);
  if (!meta) throw new Error(`Unknown Spire expansion shape: ${shapeId}`);
  return meta;
}

/**
 * M5-E2: cells a given expansion shape would ADD to the current shape (new cells only; in-grid,
 * always connected to the existing shape). Pure function of (cells, shapeId).
 */
export function computeSpireShapeAddition(cells: readonly HexCoord[], shapeId: SpireShapeId): HexCoord[] {
  const keys = new Set(cells.map(hexKey));
  const rule = getSpireShapeMeta(shapeId).rule;
  const c = getSpireCenter();
  const out = new Map<string, HexCoord>();
  // Space-type shapes never move the gates: new cells must stay strictly inside the current gate-axis band.
  const gateScore = (h: HexCoord): number => h.q + 2 * h.r;
  let minScore = Infinity;
  let maxScore = -Infinity;
  for (const h of cells) {
    minScore = Math.min(minScore, gateScore(h));
    maxScore = Math.max(maxScore, gateScore(h));
  }
  const keepGates = getSpireShapeMeta(shapeId).tag === 'space';
  const add = (h: HexCoord): void => {
    const k = hexKey(h);
    if (keys.has(k) || !isInSpireGrid(h)) return;
    if (keepGates && (gateScore(h) <= minScore || gateScore(h) >= maxScore)) return;
    out.set(k, h);
  };

  if (rule.kind === 'ring') {
    for (const h of dilateSpireCells(keys, cells)) add(h);
  } else if (rule.kind === 'wing') {
    const u = SPIRE_DIRS[rule.dir!];
    const e = spireExtentAlong(keys, u);
    const p = { q: c.q + u.q * (e + 1), r: c.r + u.r * (e + 1) };
    for (const h of spireDisk(p, 3)) add(h);
  } else if (rule.kind === 'long_axis') {
    for (const u of [SPIRE_DIRS.NW, SPIRE_DIRS.SE]) {
      const e = spireExtentAlong(keys, u);
      for (let t = e + 1; t <= e + 5; t++) {
        for (const h of spireDisk({ q: c.q + u.q * t, r: c.r + u.r * t }, 1)) add(h);
      }
    }
  } else {
    // waist: two dilation layers restricted to the flanks perpendicular to the NW→SE gate axis
    const layer1 = dilateSpireCells(keys, cells);
    const keys1 = new Set([...keys, ...layer1.map(hexKey)]);
    const layer2 = dilateSpireCells(keys1, [...cells, ...layer1]);
    for (const h of [...layer1, ...layer2]) {
      const dq = h.q - c.q;
      const da = h.q + 2 * h.r - (c.q + 2 * c.r);
      if (7 * Math.abs(dq) > 4 * Math.abs(da)) add(h);
    }
  }
  // Keep only cells connected to the existing shape (defensive; all rules are connected by construction)
  const all = new Set([...keys, ...out.keys()]);
  const seen = new Set<string>(keys);
  const queue: HexCoord[] = [...cells];
  while (queue.length > 0) {
    const cur = queue.pop()!;
    for (const n of hexNeighbors(cur)) {
      const k = hexKey(n);
      if (all.has(k) && !seen.has(k)) {
        seen.add(k);
        queue.push(n);
      }
    }
  }
  return sortSpireCells([...out.values()].filter((h) => seen.has(hexKey(h))));
}

/** Resulting full shape after applying an expansion (used for choice previews). */
export function previewSpireShape(cells: readonly HexCoord[], shapeId: SpireShapeId): HexCoord[] {
  return sortSpireCells([...cells, ...computeSpireShapeAddition(cells, shapeId)]);
}

/**
 * Deterministically draws 3 distinct expansion options from `(seed, act, currentShape)`:
 * >= 1 path-type, >= 1 space-type, third any. Does not consume `state.rngState`.
 */
export function drawSpireExpansionOptions(
  seed: number,
  act: SpireAct,
  cells: readonly HexCoord[],
  count = 3,
): SpireShapeId[] {
  const rng = new SeededRNG(((seed ^ Math.imul(act, 0x85ebca6b)) ^ 0x5eed1234) >>> 0 || 1);
  const viable = SPIRE_DATA.expansionShapes.filter((m) => computeSpireShapeAddition(cells, m.id).length >= 12);
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rng.next() * arr.length)]!;
  const paths = viable.filter((m) => m.tag === 'path').map((m) => m.id);
  const spaces = viable.filter((m) => m.tag === 'space').map((m) => m.id);
  const chosen: SpireShapeId[] = [];
  if (paths.length > 0) chosen.push(pick(paths));
  if (spaces.length > 0) chosen.push(pick(spaces));
  const rest = viable.map((m) => m.id).filter((id) => !chosen.includes(id));
  while (chosen.length < count && rest.length > 0) {
    const id = pick(rest);
    rest.splice(rest.indexOf(id), 1);
    chosen.push(id);
  }
  // Fisher-Yates shuffle for presentation order
  for (let i = chosen.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [chosen[i], chosen[j]] = [chosen[j]!, chosen[i]!];
  }
  return chosen;
}

/** Builds the Spire MapDef for an arbitrary playable shape masked inside the unified 21x21 grid. */
export function createSpireMapForShape(cells: readonly HexCoord[], act: SpireAct): MapDef {
  const { start, goal } = computeSpireGates(cells);
  const activeKeys = new Set(cells.map(hexKey));
  const voidHexes: HexCoord[] = [];
  for (let row = 0; row < SPIRE_ROWS; row++) {
    for (let col = 0; col < SPIRE_COLS; col++) {
      const h = offsetToAxial(col, row);
      if (!activeKeys.has(hexKey(h))) voidHexes.push(h);
    }
  }
  const actNames: Record<SpireAct, string> = {
    1: `Act 1 · 初始六邊星盤（${cells.length} 格）`,
    2: `Act 2 · 擴張星盤（${cells.length} 格）`,
    3: `Act 3 · 終焉星盤（${cells.length} 格）`,
  };
  return {
    id: `spire_act_${act}`,
    index: act - 1,
    stageNumber: act,
    name: actNames[act],
    subtitle: '左上入口 → 右下出口 · 自由鋪設空間石板、中繼點與流派建築',
    cols: SPIRE_COLS,
    rows: SPIRE_ROWS,
    view: computeSpireViewBounds(cells),
    start,
    checkpoints: [],
    goal,
    rocks: [],
    voidHexes,
    waves: [],
  };
}

/** Act-baseline map (full-ring hexagon for the Act); used for the opening board and legacy callers. */
export function createSpireMapForAct(act: SpireAct): MapDef {
  return createSpireMapForShape(getSpireActiveCells(act), act);
}

export const SPIRE_PACING_META: Record<SpirePacingPattern, { id: SpirePacingPattern; label: string }> = {
  steady: { id: 'steady', label: '穩定推進' },
  vanguard: { id: 'vanguard', label: '盾陣護衛' },
  surge: { id: 'surge', label: '雙脈衝洪流' },
  flank: { id: 'flank', label: '快慢夾擊' },
  champion: { id: 'champion', label: '領隊突襲' },
};

const BOSS_AFFIX_POOL: readonly SpireAffixId[] = [
  'armored',
  'swift',
  'bulky',
  'haste_turn',
  'cursed_path',
  'hardened_carapace',
  'kinetic_rush',
];

function buildSpireWaveDef(
  act: SpireAct,
  floor: number,
  kind: 'combat' | 'elite' | 'boss',
  archetypes: EnemyArchetype[],
  affixes: SpireAffixId[],
  ascension: number,
  pattern: SpirePacingPattern = 'steady',
  floorsPerAct = SPIRE_FLOORS_PER_ACT,
): WaveDef {
  const globalFloor = (act - 1) * floorsPerAct + floor + 1; // 1..21 in Spire 2.0 (7/act), 1..27 in legacy 9/act
  const affixHpMult = affixes.reduce((acc, a) => acc * SPIRE_AFFIX_META[a].hpMult, 1);
  const affixGoldMult = affixes.reduce((acc, a) => acc * SPIRE_AFFIX_META[a].goldMult, 1);
  const ws = SPIRE_DATA.waveScaling;
  const ec = SPIRE_DATA.spire2Economy;
  const ascGoldMult = ascension >= 9 ? SPIRE_DATA.ascensionTuning.a9ClearGoldMult : 1.0;

  const actHpMult = ws.actHpMult[act - 1]!;
  const baseHp = Math.round(ws.baseHp * Math.pow(ws.hpExp, globalFloor - 1) * actHpMult * affixHpMult);
  const clearGold = Math.max(
    1,
    Math.round(
      (ec.clearGoldBase +
        globalFloor * ec.clearGoldPerFloor +
        (kind === 'elite' ? ec.clearGoldEliteBonus : kind === 'boss' ? ec.clearGoldBossBonus : 0)) *
        affixGoldMult *
        ascGoldMult,
    ),
  );
  const affixSummary = affixes.map((a) => SPIRE_AFFIX_META[a].label).join(' · ');
  const patternLabel = SPIRE_PACING_META[pattern].label;

  if (kind === 'boss') {
    const bossPool = ACT_BOSS_POOLS[act];
    const bossMeta = bossPool.find((b) => b.archetype === archetypes[0]) ?? bossPool[0]!;
    const escortArch = archetypes[1] ?? bossMeta.escort;
    const bossHp = Math.round(baseHp * ws.bossHpMult);
    return {
      waveNumber: globalFloor,
      title: `Act ${act} Boss · ${bossMeta.name}`,
      summaryTag: affixSummary
        ? `Act ${act} 首領 · ${bossMeta.phaseHint} · ${affixSummary}`
        : `Act ${act} 首領 · ${bossMeta.phaseHint}`,
      isElite: true,
      isBoss: true,
      clearGold,
      groups: [
        {
          archetype: escortArch,
          count: escortArch === 'SWARM' ? 8 + act * 2 : 4 + act * 2,
          interval: escortArch === 'SWARM' ? 0.55 : 1.0,
          delay: 0.4,
          hpPerUnit: Math.round(baseHp * (escortArch === 'SWARM' ? 0.6 : 1.1)),
        },
        { archetype: bossMeta.archetype, count: 1, interval: 1.0, delay: 2.5, hpPerUnit: bossHp },
      ],
    };
  }

  const primary = archetypes[0] ?? 'GRUNT';
  const secondaries = archetypes.slice(1);
  const nonBossActMult = ws.nonBossActHpMult?.[act - 1] ?? 1.0;
  const countBonus = ws.nonBossCountBonus?.[act - 1] ?? 0;
  const intervalMult = ws.nonBossIntervalMult ?? 1.0;
  const scaleInterval = (base: number): number => Math.max(0.22, Math.round(base * intervalMult * 100) / 100);
  const baseCount =
    (kind === 'elite' ? 12 + act * 2 : 12 + Math.floor(floor * 0.8) + (act - 1) * 2) + countBonus;
  const primaryTotal = primary === 'SWARM' ? baseCount + 6 : baseCount;
  const unitHp = Math.round(
    baseHp * nonBossActMult * (kind === 'elite' ? ws.eliteHpMult : (ws.combatHpMult ?? 1.0)),
  );
  const primaryHp = primary === 'SWARM' ? Math.round(unitHp * 0.55) : unitHp;
  const groups: WaveDef['groups'] = [];

  if (pattern === 'surge') {
    const burstA = Math.max(3, Math.ceil(primaryTotal / 2));
    const burstB = Math.max(2, primaryTotal - burstA);
    const interval = scaleInterval(primary === 'SWARM' ? 0.26 : 0.34);
    groups.push(
      { archetype: primary, count: burstA, interval, delay: 0.3, hpPerUnit: Math.round(primaryHp * 0.95) },
      {
        archetype: primary,
        count: burstB,
        interval,
        delay: Math.round((0.3 + burstA * interval + 3.5) * 10) / 10,
        hpPerUnit: Math.round(primaryHp * 1.08),
      },
    );
  } else if (pattern === 'champion') {
    groups.push(
      { archetype: primary, count: 1, interval: scaleInterval(0.6), delay: 0.3, hpPerUnit: Math.round(primaryHp * 2.4) },
      {
        archetype: primary,
        count: Math.max(2, primaryTotal - 1),
        interval: scaleInterval(primary === 'SWARM' ? 0.42 : 0.65),
        delay: 1.1,
        hpPerUnit: Math.round(primaryHp * 0.94),
      },
    );
  } else if (pattern === 'vanguard') {
    groups.push({
      archetype: primary,
      count: primaryTotal,
      interval: scaleInterval(primary === 'SWARM' ? 0.48 : 0.78),
      delay: 0.3,
      hpPerUnit: Math.round(primaryHp * 1.08),
    });
  } else if (pattern === 'flank') {
    groups.push({
      archetype: primary,
      count: primaryTotal,
      interval: scaleInterval(primary === 'SWARM' ? 0.48 : 0.78),
      delay: 0.3,
      hpPerUnit: primaryHp,
    });
  } else {
    groups.push({
      archetype: primary,
      count: primaryTotal,
      interval: scaleInterval(primary === 'SWARM' ? 0.48 : 0.78),
      delay: 0.3,
      hpPerUnit: primaryHp,
    });
  }

  if (secondaries.length > 0) {
    const totalSecondary = kind === 'elite' ? 6 + act * 2 : 5 + Math.floor((act - 1) * 1.5);
    const perGroup = Math.max(2, Math.ceil(totalSecondary / secondaries.length));
    for (let si = 0; si < secondaries.length; si++) {
      const sec = secondaries[si]!;
      const secDelay =
        pattern === 'vanguard'
          ? 0.8 + si * 0.9
          : pattern === 'flank'
            ? 2.0 + si * 1.0
            : pattern === 'surge'
              ? 1.6 + si * 1.2
              : 1.6 + si * 1.1;
      const secInterval = scaleInterval(
        pattern === 'flank'
          ? sec === 'SWARM'
            ? 0.32
            : 0.48
          : pattern === 'vanguard'
            ? sec === 'SWARM'
              ? 0.5
              : 0.78
            : sec === 'SWARM'
              ? 0.6
              : 0.92,
      );
      groups.push({
        archetype: sec,
        count: sec === 'SWARM' ? perGroup + 2 : perGroup,
        interval: secInterval,
        delay: secDelay,
        hpPerUnit: Math.round(unitHp * (sec === 'SWARM' ? 0.75 : 1.15)),
      });
    }
  }
  if (kind === 'elite') {
    groups.push({
      archetype: 'HERALD',
      count: 1,
      interval: scaleInterval(1.0),
      delay: 0.9,
      hpPerUnit: Math.round(baseHp * nonBossActMult * (act === 1 ? 2.1 : 2.15)),
    });
    if (act >= 2) {
      const rearArch: EnemyArchetype = act === 2 ? 'CHANTER' : 'HERALD';
      const rearDelay = Math.round((2.4 + primaryTotal * 0.35) * 10) / 10;
      groups.push({
        archetype: rearArch,
        count: 1,
        interval: scaleInterval(1.0),
        delay: rearDelay,
        hpPerUnit: Math.round(baseHp * nonBossActMult * (act === 2 ? 2.0 : 2.3)),
      });
    }
  }
  if (affixes.includes('fortified_boss')) {
    groups.push({
      archetype: 'HERALD',
      count: 1,
      interval: 1.0,
      delay: 1.2,
      hpPerUnit: Math.round(baseHp * 1.45),
    });
  }
  return {
    waveNumber: globalFloor,
    title: `Act ${act} F${floor + 1} · ${kind === 'elite' ? '菁英戰' : '普通戰'}`,
    summaryTag: affixSummary ? `${patternLabel} · ${affixSummary}` : `${patternLabel} · ${kind === 'elite' ? '菁英軍團' : '尖塔遭遇戰'}`,
    isElite: kind === 'elite',
    isBoss: false,
    clearGold,
    groups,
  };
}

/**
 * Deterministically generates a 9-floor Spire DAG for the given Act (Floors 0..7 branching + Floor 8 Boss).
 * Guarantees every node on floor f has >= 1 outgoing edge to floor f+1, and every node on floor f+1
 * has >= 1 incoming edge from floor f.
 */
export function generateSpireActGraph(
  seed: number,
  act: SpireAct,
  ascension = 0,
  floorsPerAct = SPIRE_FLOORS_PER_ACT,
): SpireNode[] {
  const rng = new SeededRNG((seed ^ (act * 0x9e3779b1)) >>> 0);
  const floors: SpireNode[][] = [];
  const availableLegions = LEGION_TEMPLATES.filter((l) => l.minAct <= act);
  const baseAffixPool: SpireAffixId[] = ['armored', 'swift', 'bulky', 'rich'];
  const behaviorAffixPool: SpireAffixId[] = [
    'shielded',
    'haste_turn',
    'toxic_wake',
    'rally',
    'fortified_boss',
    'cursed_path',
    'hardened_carapace',
    'kinetic_rush',
    'synchronized',
    'heavy_leak',
  ];

  const pickNodeKind = (floor: number, col: number): SpireNodeKind => {
    if (floor === 0) return 'combat';
    if (floor === floorsPerAct - 1) return 'boss';
    if (floorsPerAct <= 7) {
      if (floor === 1) return col === 1 ? 'elite' : 'combat';
      if (floor === 2) return col === 2 ? 'elite' : 'combat';
      if (floor === 3) return col === 1 ? 'shop' : 'combat';
      if (floor === 4) return col === 0 ? 'elite' : 'combat';
      if (floor === 5) return col === 0 ? 'elite' : col === 2 ? 'shop' : 'combat';
    }
    if (floor === floorsPerAct - 2) return 'shop';
    if (floor === 3) return rng.next() < 0.6 ? 'shop' : 'elite';
    const roll = rng.next();
    if (roll < 0.55) return 'combat';
    if (roll < 0.8) return 'elite';
    return 'shop';
  };

  let prevFloorLegionNames = new Set<string>();
  for (let f = 0; f < floorsPerAct; f++) {
    const curFloorLegionNames = new Set<string>();
    const floorLegions = availableLegions.filter((l) => l.minAct < act || l.minFloor <= f);
    const floorEliteLegions = floorLegions.filter((l) => l.isElitePool);
    const colCount = f === floorsPerAct - 1 ? 1 : 3;
    const rowNodes: SpireNode[] = [];
    for (let c = 0; c < colCount; c++) {
      const kind = pickNodeKind(f, c);
      const id = `a${act}_f${f}_c${c}`;
      const node: SpireNode = {
        id,
        act,
        floor: f,
        col: c,
        kind,
        nextIds: [],
      };

      if (kind === 'combat' || kind === 'elite' || kind === 'boss') {
        if (kind === 'boss') {
          const bossPool = ACT_BOSS_POOLS[act];
          const bMeta = bossPool[Math.floor(rng.next() * bossPool.length)] ?? bossPool[0]!;
          const chosenEscort = bMeta.escorts[Math.floor(rng.next() * bMeta.escorts.length)] ?? bMeta.escort;
          const bossAffixes: SpireAffixId[] =
            ascension >= 10 ? [BOSS_AFFIX_POOL[Math.floor(rng.next() * BOSS_AFFIX_POOL.length)]!] : [];
          node.legionName = bMeta.name;
          node.enemyArchetypes = [bMeta.archetype, chosenEscort];
          node.affixes = bossAffixes;
          node.rewardKind = 'relic';
          node.rewardLabel = act < 3 ? '🌌 外環擴張＋Boss遺物' : '🏆 登頂勝利';
          node.waveDef = buildSpireWaveDef(
            act,
            f,
            'boss',
            node.enemyArchetypes,
            bossAffixes,
            ascension,
            'steady',
            floorsPerAct,
          );
        } else {
          const rawPool = kind === 'elite' && floorEliteLegions.length > 0 ? floorEliteLegions : floorLegions;
          const freshPool = rawPool.filter((l) => !prevFloorLegionNames.has(l.name) && !curFloorLegionNames.has(l.name));
          const noPrevPool = rawPool.filter((l) => !prevFloorLegionNames.has(l.name));
          const pool = freshPool.length > 0 ? freshPool : noPrevPool.length > 0 ? noPrevPool : rawPool;
          const legion = pool[Math.floor(rng.next() * pool.length)]!;
          curFloorLegionNames.add(legion.name);
          const affixPool =
            act === 1 && f < 3 && ascension < 5 ? baseAffixPool : [...baseAffixPool, ...behaviorAffixPool];
          const normalAffixChance = Math.min(
            1,
            (act >= 2 ? 0.9 : f >= 2 ? 0.75 : 0.45) + (ascension >= 5 ? 0.2 : 0),
          );
          const affixCount =
            kind === 'elite'
              ? act >= 2 || ascension >= 5
                ? 2
                : 1
              : rng.next() < normalAffixChance
                ? 1
                : 0;
          const affixes: SpireAffixId[] = [];
          const behaviorUnlocked = affixPool.length > baseAffixPool.length;
          if (kind === 'elite' && affixCount >= 2 && behaviorUnlocked) {
            affixes.push(behaviorAffixPool[Math.floor(rng.next() * behaviorAffixPool.length)]!);
          }
          for (let attempts = 0; affixes.length < affixCount && attempts < 16; attempts++) {
            const candidate = affixPool[Math.floor(rng.next() * affixPool.length)]!;
            if (!affixes.includes(candidate)) affixes.push(candidate);
          }
          const rewardPool: SpireRewardKind[] =
            kind === 'elite'
              ? ['relic', 'slate']
              : ['gold', 'gold', 'gold', 'gem', 'gem', 'gem', 'slate', 'slate'];
          const rewardKind = rewardPool[Math.floor(rng.next() * rewardPool.length)]!;
          const patternPool: SpirePacingPattern[] =
            kind === 'elite'
              ? ['vanguard', 'champion', 'flank', 'surge']
              : f === 0 && act === 1
                ? ['steady', 'surge']
                : ['steady', 'vanguard', 'surge', 'flank', 'champion'];
          const pacingPattern = patternPool[Math.floor(rng.next() * patternPool.length)]!;
          node.legionName = legion.name;
          node.enemyArchetypes = [...legion.archetypes];
          node.affixes = affixes;
          node.pacingPattern = pacingPattern;
          node.rewardKind = rewardKind;
          node.rewardLabel = REWARD_LABELS[rewardKind];
          node.waveDef = buildSpireWaveDef(
            act,
            f,
            kind,
            legion.archetypes,
            affixes,
            ascension,
            pacingPattern,
            floorsPerAct,
          );
        }
      } else if (kind === 'shrine') {
        node.rewardLabel = '🪨 免費空間石板雕塑';
      } else if (kind === 'shop') {
        node.rewardLabel = '🛒 遺物・石板・修復黑市';
      } else if (kind === 'event') {
        node.rewardLabel = '❓ 未知星界奇遇';
      } else if (kind === 'campfire') {
        node.rewardLabel = '🔥 回血／升池／強化塔';
      }
      rowNodes.push(node);
    }

    // Attach decoupled (risk, seeded-random reward) contracts on F2..F6 (keep F1 clean and F7 Boss untouched)
    if (f > 0 && f < floorsPerAct - 1) {
      const hasShop = rowNodes.some((n) => n.kind === 'shop');
      const eligibleNodes = rowNodes.filter((n) => n.kind === 'combat' || n.kind === 'elite');
      // On shop floors attach at most 1 contract; otherwise attach up to 2 (preferring elite first, leaving 1 calm combat)
      const contractSlots = hasShop ? 1 : Math.min(2, Math.max(0, eligibleNodes.length - 1));
      const prioritized = [...eligibleNodes].sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === 'elite' ? -1 : 1;
        return 0;
      });
      // Shuffle ties deterministically for combat slots
      const targetNodes = hasShop
        ? [eligibleNodes[Math.floor(rng.next() * eligibleNodes.length)]!].filter(Boolean)
        : (() => {
            const eliteNodes = prioritized.filter((n) => n.kind === 'elite');
            const combatNodes = prioritized.filter((n) => n.kind === 'combat');
            const picked: SpireNode[] = [];
            for (const en of eliteNodes) {
              if (picked.length < contractSlots) picked.push(en);
            }
            if (picked.length < contractSlots && combatNodes.length > 0) {
              const startIdx = Math.floor(rng.next() * combatNodes.length);
              for (let k = 0; k < combatNodes.length && picked.length < contractSlots; k++) {
                picked.push(combatNodes[(startIdx + k) % combatNodes.length]!);
              }
            }
            return picked;
          })();

      const usedRiskIds = new Set<string>();
      const usedRewardIds = new Set<string>();
      const fullAffixPool: SpireAffixId[] = [...baseAffixPool, ...behaviorAffixPool];
      for (const target of targetNodes) {
        const riskPool = SPIRE_DATA.contractRisks.filter(
          (r) =>
            r.eligibleKinds.includes(target.kind as 'combat' | 'elite') &&
            !usedRiskIds.has(r.id),
        );
        const rewardPool = SPIRE_DATA.contractRewards.filter((rw) => !usedRewardIds.has(rw.id));
        if (riskPool.length === 0 || rewardPool.length === 0) break;
        const risk = riskPool[Math.floor(rng.next() * riskPool.length)]!;
        const reward = rewardPool[Math.floor(rng.next() * rewardPool.length)]!;
        usedRiskIds.add(risk.id);
        usedRewardIds.add(reward.id);

        if (risk.extraAffix) {
          const curAffixes = target.affixes ? [...target.affixes] : [];
          if (curAffixes.length < 3) {
            const affixCandidates = (act === 1 && f < 3 && ascension < 5 ? baseAffixPool : fullAffixPool).filter(
              (a) => !curAffixes.includes(a),
            );
            if (affixCandidates.length > 0) {
              curAffixes.push(affixCandidates[Math.floor(rng.next() * affixCandidates.length)]!);
              target.affixes = curAffixes;
              target.waveDef = buildSpireWaveDef(
                act,
                f,
                target.kind as 'combat' | 'elite',
                target.enemyArchetypes ?? [],
                curAffixes,
                ascension,
                target.pacingPattern ?? 'steady',
                floorsPerAct,
              );
            }
          }
        }

        if (target.waveDef && risk.hpMult !== 1) {
          target.waveDef = {
            ...target.waveDef,
            groups: target.waveDef.groups.map((g) => ({
              ...g,
              hpPerUnit: Math.max(1, Math.round(g.hpPerUnit * risk.hpMult)),
            })),
          };
        }

        target.contract = {
          riskId: risk.id,
          riskName: risk.name,
          riskLabel: risk.label,
          speedMult: risk.speedMult,
          hpMult: risk.hpMult,
          armorBonus: risk.armorBonus,
          extraAffix: risk.extraAffix,
          rewardId: reward.id,
          rewardLabel: reward.label,
          bonusGold: reward.bonusGold,
          bonusRerolls: reward.bonusRerolls,
          bonusSlate: reward.bonusSlate,
          upgradeLowestTower: reward.upgradeLowestTower,
          healHp: reward.healHp,
          fallbackGold: reward.fallbackGold,
        };
      }
    }

    floors.push(rowNodes);
    if (curFloorLegionNames.size > 0) prevFloorLegionNames = curFloorLegionNames;
  }

  // Full floor connectivity so players always choose freely among all Rift Contract Cards on the next floor
  for (let f = 0; f < floorsPerAct - 1; f++) {
    const cur = floors[f]!;
    const nxtIds = floors[f + 1]!.map((n) => n.id);
    for (const node of cur) {
      node.nextIds = [...nxtIds];
    }
  }

  return floors.flat();
}

/**
 * Starts a brand-new Spire of Prisms run:
 * - Act 1 blank r=5 hexagonal star-disk (91 cells, inside persistent 21x21 grid) with only Start & Goal
 * - All gameplay features unlocked (zero meta grind)
 * - Phase starts in 'SPIRE_MAP' so player selects their Floor 1 route immediately
 */
export function createSpireRunState(seed = 20260101, configInput?: RunConfigInput): GameState {
  const base = createRunState(seed, {
    ...configInput,
    unlockedFeatures: UNLOCK_NODE_IDS,
  });
  const act1Map = createSpireMapForAct(1);
  base.mapIndex = 0;
  base.mapId = act1Map.id;
  base.map = act1Map;
  base.wave = 1;
  base.gold = Math.max(base.gold, 35);
  base.tiles = {};
  base.terrain = {};
  base.elevation = {};
  base.slates = {};
  base.restoredPrisms = [];
  for (let row = 0; row < SPIRE_ROWS; row++) {
    for (let col = 0; col < SPIRE_COLS; col++) {
      const h = offsetToAxial(col, row);
      base.tiles[hexKey(h)] = isOffsetActiveInAct(col, row, 1) ? 'empty' : 'void';
    }
  }
  base.tiles[hexKey(act1Map.start)] = 'start';
  base.tiles[hexKey(act1Map.goal)] = 'goal';
  recomputePath(base);

  if (configInput?.schoolId) {
    base.schoolId = configInput.schoolId;
  }
  const graph = generateSpireActGraph(seed, 1, base.runConfig.ascension);
  const starterHand = [
    createTerraformCard(base, 'checkpoint'),
    createTerraformCard(base, 'checkpoint'),
    createTerraformCard(base, 'slate'),
  ];
  base.spire = {
    act: 1,
    floor: -1,
    totalFloorsCleared: 0,
    graph,
    currentNodeId: null,
    visitedNodeIds: [],
    activeNodeId: null,
    activeAffixes: [],
    terraformHand: starterHand,
    shapeCells: getSpireActiveCells(1),
    expansionHistory: [],
    bonusDraws: 0,
  };
  base.phase = 'SPIRE_MAP';
  base.poolLevel = 1;
  const startHp = Math.max(1, SPIRE2_STARTING_HP - (base.runConfig.ascension >= 7 ? 3 : 0));
  base.maxHp = startHp;
  base.hp = startHp;
  base.spire.graph = generateSpireActGraph(seed, 1, base.runConfig.ascension, SPIRE2_FLOORS_PER_ACT);
  if (configInput?.schoolId) {
    base.schoolId = configInput.schoolId;
    if (configInput.schoolId === 'tinker') {
      applyTinkerActBonus(base, true);
    } else if (configInput.schoolId === 'ember_mortar') {
      applyEmberMortarRunStartKit(base);
    } else if (configInput.schoolId === 'volt_conductor') {
      applyVoltConductorRunStartKit(base);
    } else if (configInput.schoolId === 'prism_lens') {
      applyPrismLensRunStartKit(base);
    } else if (configInput.schoolId === 'prism_weaver') {
      applyPrismWeaverRunStartKit(base);
    } else if (configInput.schoolId === 'sculptor') {
      applySculptorRunStartKit(base);
    }
  }
  return base;
}

export function getSelectableSpireNodeIds(state: GameState): string[] {
  const sp = state.spire;
  if (!sp || state.phase !== 'SPIRE_MAP' || sp.pendingExpansion) return [];
  if (sp.currentNodeId === null) {
    return sp.graph.filter((n) => n.floor === 0).map((n) => n.id);
  }
  const cur = sp.graph.find((n) => n.id === sp.currentNodeId);
  return cur ? [...cur.nextIds] : [];
}

/**
 * Applies an expansion shape (default: full ring) and advances to `nextAct`: new cells turn
 * 'void' -> 'empty' while 100% of existing towers, walls, checkpoints, slates and elevation stay
 * in place; gates follow the new top-left / bottom-right boundary.
 */
export function expandSpireBoardToAct(state: GameState, nextAct: SpireAct, shapeId: SpireShapeId = 'ring'): boolean {
  if (!state.spire || nextAct <= state.spire.act) return false;
  const added = computeSpireShapeAddition(state.spire.shapeCells, shapeId);
  if (added.length === 0) return false;
  const shapeCells = sortSpireCells([...state.spire.shapeCells, ...added]);
  const nextMap = createSpireMapForShape(shapeCells, nextAct);
  // Preserve player-placed checkpoints & landmarks on the map object
  nextMap.checkpoints = [...state.map.checkpoints];
  nextMap.warpPair = state.map.warpPair;
  nextMap.ancientPrisms = state.map.ancientPrisms ? [...state.map.ancientPrisms] : undefined;

  for (const h of added) {
    const k = hexKey(h);
    if (state.tiles[k] === 'void') state.tiles[k] = 'empty';
  }
  // Gates follow the new boundary; former gates become plain path hexes
  const oldStartKey = hexKey(state.map.start);
  const oldGoalKey = hexKey(state.map.goal);
  if (state.tiles[oldStartKey] === 'start') state.tiles[oldStartKey] = 'empty';
  if (state.tiles[oldGoalKey] === 'goal') state.tiles[oldGoalKey] = 'empty';
  state.tiles[hexKey(nextMap.start)] = 'start';
  state.tiles[hexKey(nextMap.goal)] = 'goal';
  state.map = nextMap;
  state.mapId = nextMap.id;
  state.mapIndex = nextAct - 1;
  state.spire.act = nextAct;
  state.poolLevel = Math.min(SPIRE2_MAX_POOL_LEVEL, nextAct);
  state.spire.shapeCells = shapeCells;
  state.spire.expansionHistory.push(shapeId);
  state.spire.floor = -1;
  state.spire.currentNodeId = null;
  state.spire.activeNodeId = null;
  state.spire.graph = generateSpireActGraph(
    state.seed,
    nextAct,
    state.runConfig.ascension,
    SPIRE2_FLOORS_PER_ACT,
  );
  applyTinkerActBonus(state, false);
  applyEmberMortarActBonus(state);
  applyVoltConductorActBonus(state);
  applyPrismLensActBonus(state);
  state.spire.terraformHand.push(createTerraformCard(state, 'checkpoint'));
  if (state.relics.includes('S2R-T05')) {
    const eligible = state.towers
      .filter((t) => t.tier < 5)
      .sort((a, b) => a.tier - b.tier || a.id - b.id);
    for (const target of eligible.slice(0, 2)) {
      target.tier = (target.tier + 1) as GemTier;
    }
  }
  const bonusCards = generateTerraformChoices(state, 2);
  state.spire.terraformHand.push(...bonusCards);
  recomputePath(state);
  pushSound(state, 'awakening');
  return true;
}

/** Player picks one of the drawn options after an Act boss: expands the board and grants +1 PLACE_5 round. */
export function chooseSpireExpansion(state: GameState, shapeId: SpireShapeId): boolean {
  const sp = state.spire;
  if (!sp || !sp.pendingExpansion || state.phase !== 'SPIRE_MAP' || sp.act >= 3) return false;
  if (!sp.pendingExpansion.options.includes(shapeId)) return false;
  const nextAct = (sp.act + 1) as SpireAct;
  if (!expandSpireBoardToAct(state, nextAct, shapeId)) return false;
  sp.pendingExpansion = undefined;
  sp.bonusDraws += 1;
  return true;
}

export function selectSpireNode(
  state: GameState,
  nodeId: string,
  onOpenReward?: (state: GameState, source: 'elite' | 'shop') => void,
): boolean {
  const sp = state.spire;
  if (!sp || state.phase !== 'SPIRE_MAP') return false;
  const selectable = getSelectableSpireNodeIds(state);
  if (!selectable.includes(nodeId)) return false;

  const node = sp.graph.find((n) => n.id === nodeId);
  if (!node) return false;

  sp.currentNodeId = node.id;
  sp.activeNodeId = node.id;
  sp.floor = node.floor;
  if (!sp.visitedNodeIds.includes(node.id)) {
    sp.visitedNodeIds.push(node.id);
  }
  sp.activeAffixes = node.affixes ? [...node.affixes] : [];

  if (node.kind === 'combat' || node.kind === 'elite' || node.kind === 'boss') {
    const waveDef = node.waveDef!;
    state.wave = waveDef.waveNumber;
    // Inject this node's WaveDef into state.map.waves so existing combat & wave preview systems work seamlessly
    state.map = {
      ...state.map,
      waves: Array.from({ length: Math.max(state.map.waves.length, waveDef.waveNumber) }, (_, idx) =>
        idx === waveDef.waveNumber - 1 ? waveDef : state.map.waves[idx] ?? waveDef,
      ),
    };
    state.rerollsThisWave = 0;
    state.candidates = [];
    state.selectedCandidateIndex = null;
    const crownGold = getCrownFloorStartGold(state);
    if (crownGold > 0) state.gold += crownGold;
    state.prismWeaverShiftsThisWave = 0;
    state.prismWeaverShiftTowerIdsThisWave = [];
    state.demolishesThisFloor = 0;
    state.meltsThisFloor = 0;
    state.extractsThisFloor = 0;
    state.nearGateRefundsThisFloor = 0;
    const baseDraws = sp.totalFloorsCleared === 0 ? 2 : 1;
    state.drawsRemainingThisWave = baseDraws + sp.bonusDraws;
    sp.bonusDraws = 0;
    if (isSculptorMode(state) && sp.totalFloorsCleared > 0 && sp.totalFloorsCleared % 2 === 0) {
      drawSculptorCardChoices(state, 3);
    }
    state.phase = 'PLACE_5';
    pushSound(state, 'click');
    return true;
  }

  if (node.kind === 'shop') {
    sp.totalFloorsCleared++;
    if (state.relics.includes('S2R-C06')) {
      const bonus = generateTerraformChoices(state, 1)[0];
      if (bonus) sp.terraformHand.push(bonus);
    }
    if (onOpenReward) {
      onOpenReward(state, 'shop');
    } else {
      state.gold += 30;
    }
    return true;
  }

  return false;
}

export function leaveSpireShop(state: GameState): boolean {
  if (!state.spire || state.phase !== 'REWARD' || !state.rewardDraft?.shop) return false;
  if (!state.rewardDraft.pickedRelic) return false;
  state.rewardDraft = null;
  state.phase = 'SPIRE_MAP';
  pushSound(state, 'click');
  return true;
}

/**
 * Deterministic Spire 2.0 Endless Mode wave generator (waveNumber > SPIRE_DATA.endless.baseFloor).
 * Anchors HP directly to Act 3 Boss baseline (`waveScaling`) so Endless F1 (W22) is strictly tougher
 * than Act 3 tail floors, rotating across all 9 Spire Bosses every `bossInterval` (3) floors.
 */
export function buildSpireEndlessWaveDef(waveNumber: number, _seed: number, ascension: number): WaveDef {
  const ws = SPIRE_DATA.waveScaling;
  const ec = SPIRE_DATA.endless;
  const ascGoldMult = ascension >= 9 ? SPIRE_DATA.ascensionTuning.a9ClearGoldMult : 1.0;
  const endlessFloor = Math.max(1, waveNumber - ec.baseFloor);
  const act3BaseHp = Math.round(ws.baseHp * Math.pow(ws.hpExp, ec.baseFloor - 1) * ws.actHpMult[2]);
  const scale = Math.pow(ec.hpGrowthPerFloor, endlessFloor);
  const scaledBaseHp = Math.round(act3BaseHp * scale);
  const isBoss = endlessFloor % ec.bossInterval === 0;
  const isElite = !isBoss && endlessFloor % 2 === 0;
  const clearGold = Math.max(
    1,
    Math.round(
      (ec.clearGoldBase + endlessFloor * ec.clearGoldPerFloor + (isBoss ? ec.clearGoldBossBonus : 0)) *
        ascGoldMult,
    ),
  );

  if (isBoss) {
    const allBosses = [...ACT_BOSS_POOLS[3], ...ACT_BOSS_POOLS[2], ...ACT_BOSS_POOLS[1]];
    const bossCycle = Math.floor(endlessFloor / ec.bossInterval - 1) % allBosses.length;
    const bossMeta = allBosses[bossCycle]!;
    const bossHp = Math.round(scaledBaseHp * ws.bossHpMult);
    const escortCount = bossMeta.escort === 'SWARM' ? 14 : 8;
    const escortHp = Math.round(scaledBaseHp * (bossMeta.escort === 'SWARM' ? 0.65 : 1.15));
    return {
      waveNumber,
      title: `無盡 #${endlessFloor} · ${bossMeta.name}`,
      summaryTag: `♾ 無盡首領 · ${bossMeta.phaseHint}`,
      isElite: true,
      isBoss: true,
      clearGold,
      groups: [
        { archetype: 'HERALD', count: 2, interval: 0.9, delay: 0.3, hpPerUnit: Math.round(scaledBaseHp * 1.9) },
        {
          archetype: bossMeta.escort,
          count: escortCount,
          interval: bossMeta.escort === 'SWARM' ? 0.38 : 0.72,
          delay: 0.8,
          hpPerUnit: escortHp,
        },
        { archetype: bossMeta.archetype, count: 1, interval: 1.0, delay: 2.2, hpPerUnit: bossHp },
      ],
    };
  }

  const unitHp = Math.round(scaledBaseHp * ws.eliteHpMult * 0.9);
  const pattern = (endlessFloor - 1) % 4;
  if (pattern === 0) {
    const count = 18 + Math.min(14, Math.floor(endlessFloor * 1.2));
    return {
      waveNumber,
      title: `無盡 #${endlessFloor} · 無相詠殼陣`,
      summaryTag: `♾ 無盡第 ${endlessFloor} 層 · 霸體＋詠唱＋突擊`,
      isElite,
      isBoss: false,
      clearGold,
      groups: [
        { archetype: 'UNSTOPPABLE', count: Math.ceil(count * 0.5), interval: 0.58, delay: 0.3, hpPerUnit: unitHp },
        { archetype: 'CHARGER', count: Math.ceil(count * 0.5), interval: 0.42, delay: 1.2, hpPerUnit: Math.round(unitHp * 0.85) },
        { archetype: 'CHANTER', count: 2, interval: 1.2, delay: 1.0, hpPerUnit: Math.round(unitHp * 1.1) },
      ],
    };
  }
  if (pattern === 1) {
    const count = 18 + Math.min(14, Math.floor(endlessFloor * 1.2));
    return {
      waveNumber,
      title: `無盡 #${endlessFloor} · 稜殼干擾潮`,
      summaryTag: `♾ 無盡第 ${endlessFloor} 層 · 稜殼＋干擾＋分裂`,
      isElite,
      isBoss: false,
      clearGold,
      groups: [
        { archetype: 'PRISM_SHELL', count: Math.ceil(count * 0.45), interval: 0.58, delay: 0.3, hpPerUnit: Math.round(unitHp * 1.05) },
        { archetype: 'SPLITTER', count: Math.ceil(count * 0.55), interval: 0.48, delay: 1.0, hpPerUnit: Math.round(unitHp * 0.9) },
        { archetype: 'JAMMER', count: 2, interval: 1.1, delay: 1.4, hpPerUnit: Math.round(unitHp * 1.05) },
      ],
    };
  }
  if (pattern === 2) {
    const count = 20 + Math.min(16, Math.floor(endlessFloor * 1.4));
    return {
      waveNumber,
      title: `無盡 #${endlessFloor} · 狂戰相位團`,
      summaryTag: `♾ 無盡第 ${endlessFloor} 層 · 狂戰＋相位＋護盾`,
      isElite,
      isBoss: false,
      clearGold,
      groups: [
        { archetype: 'BERSERKER', count: Math.ceil(count * 0.4), interval: 0.5, delay: 0.3, hpPerUnit: unitHp },
        { archetype: 'PHASER', count: Math.ceil(count * 0.35), interval: 0.45, delay: 1.1, hpPerUnit: Math.round(unitHp * 0.85) },
        { archetype: 'AEGIS', count: Math.ceil(count * 0.25), interval: 0.62, delay: 1.6, hpPerUnit: Math.round(unitHp * 1.1) },
      ],
    };
  }
  const swarmCount = 26 + Math.min(20, endlessFloor * 2);
  return {
    waveNumber,
    title: `無盡 #${endlessFloor} · 萬象洪流`,
    summaryTag: `♾ 無盡第 ${endlessFloor} 層 · 蟲海＋重裝＋織補＋領主`,
    isElite,
    isBoss: false,
    clearGold,
    groups: [
      { archetype: 'SWARM', count: swarmCount, interval: 0.24, delay: 0.3, hpPerUnit: Math.round(unitHp * 0.55) },
      { archetype: 'JUGGER', count: 8, interval: 0.72, delay: 1.2, hpPerUnit: Math.round(unitHp * 1.25) },
      { archetype: 'HEALER', count: 3, interval: 1.1, delay: 1.6, hpPerUnit: Math.round(unitHp * 0.95) },
      { archetype: 'HERALD', count: 2, interval: 1.0, delay: 2.0, hpPerUnit: Math.round(scaledBaseHp * 1.95) },
    ],
  };
}

/** Resets per-floor counters and enters PLACE_5 for the current Spire 2.0 Endless floor (`state.wave`). */
export function prepareSpireEndlessFloor(state: GameState): void {
  const sp = state.spire;
  if (!sp) return;
  sp.activeAffixes = [];
  state.rerollsThisWave = 0;
  state.candidates = [];
  state.selectedCandidateIndex = null;
  const crownGold = getCrownFloorStartGold(state);
  if (crownGold > 0) state.gold += crownGold;
  state.prismWeaverShiftsThisWave = 0;
  state.prismWeaverShiftTowerIdsThisWave = [];
  state.demolishesThisFloor = 0;
  state.meltsThisFloor = 0;
  state.extractsThisFloor = 0;
  state.nearGateRefundsThisFloor = 0;
  state.drawsRemainingThisWave = 1 + sp.bonusDraws;
  sp.bonusDraws = 0;
  if (isSculptorMode(state) && (sp.endlessFloorsCleared ?? 0) > 0 && (sp.endlessFloorsCleared ?? 0) % 2 === 0) {
    drawSculptorCardChoices(state, 3);
  }
  state.phase = 'PLACE_5';
}

/**
 * Called by waves.ts when a combat wave finishes in Spire mode:
 * - Endless Mode -> advances to next endless floor (or opens Boss relic+shop reward every bossInterval floors)
 * - Boss of Act 1/2 -> draws 3 expansion options (player chooses after the Boss relic draft)
 * - Boss of Act 3 -> VICTORY
 * - Normal / Elite -> grants node bonus reward or opens Elite relic draft, then returns to SPIRE_MAP
 */
export function handleSpireWaveClear(
  state: GameState,
  onOpenReward?: (state: GameState, source: 'elite' | 'shop') => void,
): void {
  const sp = state.spire;
  if (!sp) return;
  const activeNode = sp.graph.find((n) => n.id === sp.activeNodeId);
  sp.totalFloorsCleared++;
  const gotFlawless = grantFlawlessWaveBonus(state);
  if (gotFlawless && state.relics.includes('S2R-C09')) {
    state.gold += getFlawlessRelicExtraGold(state);
    state.freeRerollsLeftThisMap += 1;
  }
  if (gotFlawless && state.relics.includes('S2R-T03')) {
    state.freeRerollsLeftThisMap += 1;
    sp.terraformHand.push(createTerraformCard(state, 'slate'));
  }
  const interest = getGoldenWeightInterest(state);
  if (interest > 0) state.gold += interest;
  applyShattererOathOnWaveClear(state);

  if (state.endlessMode) {
    sp.endlessFloorsCleared = (sp.endlessFloorsCleared ?? 0) + 1;
    const clearedDef = buildSpireEndlessWaveDef(state.wave, state.seed, state.runConfig.ascension);
    if (clearedDef.isBoss && onOpenReward) {
      onOpenReward(state, 'elite');
      return;
    }
    state.wave++;
    prepareSpireEndlessFloor(state);
    pushSound(state, clearedDef.isBoss ? 'victory' : 'wave_clear');
    return;
  }

  if (activeNode?.kind === 'boss') {
    if (sp.act < 3) {
      const optCount = state.relics.includes('S2R-C03') ? 4 : 3;
      sp.pendingExpansion = {
        options: drawSpireExpansionOptions(state.seed, sp.act, sp.shapeCells, optCount),
      };
      if (onOpenReward) {
        onOpenReward(state, 'elite');
        return;
      }
      state.phase = 'SPIRE_MAP';
      return;
    }
    state.phase = 'VICTORY';
    pushSound(state, 'victory');
    return;
  }

  // Grant Rift Contract bonus reward (once per cleared non-boss floor) before relic draft/map return
  if (activeNode?.contract) {
    const c = activeNode.contract;
    if (c.bonusGold > 0) state.gold += c.bonusGold;
    if (c.bonusRerolls > 0) state.freeRerollsLeftThisMap += c.bonusRerolls;
    for (let i = 0; i < c.bonusSlate; i++) {
      sp.terraformHand.push(createTerraformCard(state, 'slate'));
    }
    if (c.upgradeLowestTower) {
      const eligible = state.towers.filter((t) => t.tier < 7);
      if (eligible.length > 0) {
        const minTier = Math.min(...eligible.map((t) => t.tier));
        const lowest = eligible.filter((t) => t.tier === minTier);
        const chosen = withRng(state, (r) => lowest[Math.floor(r.next() * lowest.length)]!);
        chosen.tier = (chosen.tier + 1) as GemTier;
      } else if (c.fallbackGold > 0) {
        state.gold += c.fallbackGold;
      }
    }
    if (c.healHp > 0) {
      const missing = Math.max(0, state.maxHp - state.hp);
      const healed = Math.min(c.healHp, missing);
      if (healed > 0) {
        state.hp += healed;
      } else if (c.fallbackGold > 0) {
        state.gold += c.fallbackGold;
      }
    }
  }

  // Grant node-specific spatial slate cards before any relic draft
  if (activeNode?.rewardKind === 'slate' || activeNode?.rewardKind === 'checkpoint') {
    sp.terraformHand.push(createTerraformCard(state, 'slate'));
  }

  if (activeNode?.rewardKind === 'relic' || activeNode?.kind === 'elite') {
    if (onOpenReward) {
      onOpenReward(state, 'elite');
      return;
    }
    state.phase = 'SPIRE_MAP';
    return;
  }

  if (activeNode?.rewardKind === 'gold') {
    state.gold += SPIRE_DATA.spire2Economy.goldRewardBase + sp.act * SPIRE_DATA.spire2Economy.goldRewardPerAct;
  } else if (activeNode?.rewardKind === 'gem') {
    const color = withRng(state, (r) => PRIMARY_GEM_COLORS[Math.floor(r.next() * PRIMARY_GEM_COLORS.length)]!);
    const tier: GemTier = sp.act === 1 ? 2 : sp.act === 2 ? 3 : 4;
    state.gemBag.push({ color, tier });
  }

  state.phase = 'SPIRE_MAP';
  pushSound(state, 'wave_clear');
}

export function getSpireActiveAffixBonuses(state: GameState): {
  armorBonus: number;
  speedMult: number;
} {
  let armorBonus = 0;
  let speedMult = 1;
  const affixes = state.spire?.activeAffixes;
  if (affixes && affixes.length > 0) {
    for (const a of affixes) {
      armorBonus += SPIRE_AFFIX_META[a].armorBonus;
      speedMult *= SPIRE_AFFIX_META[a].speedMult;
    }
  }
  if (!state.endlessMode && state.spire?.activeNodeId) {
    const activeNode = state.spire.graph.find((n) => n.id === state.spire!.activeNodeId);
    const c = activeNode?.contract;
    if (c) {
      armorBonus += c.armorBonus;
      speedMult *= c.speedMult;
    }
  }
  return { armorBonus, speedMult };
}

export const SPIRE_ECONOMY_HINTS = {
  demolishCost: ECONOMY.wallDemolishCost,
};
