import { ECONOMY, UNLOCK_NODE_IDS } from './data';
import { hexKey, offsetToAxial } from './hex';
import { SeededRNG } from './rng';
import { createRunState, pushSound, pushVisual, recomputePath, withRng } from './state';
import { pickSpireEventForNode } from './spire-events';
import { createTerraformCard, generateTerraformChoices, grantCheckpointOrOverflow } from './terraform';
import type {
  EnemyArchetype,
  GameState,
  GemColor,
  GemTier,
  HexCoord,
  MapDef,
  RunConfigInput,
  SpireAct,
  SpireAffixId,
  SpireCampfireChoice,
  SpireNode,
  SpireNodeKind,
  SpireRewardKind,
  WaveDef,
} from './types';

export const SPIRE_COLS = 15;
export const SPIRE_ROWS = 13;
export const SPIRE_FLOORS_PER_ACT = 9; // Floors 0..7 branching + Floor 8 Boss

export const SPIRE_AFFIX_META: Record<
  SpireAffixId,
  { id: SpireAffixId; label: string; hpMult: number; armorBonus: number; speedMult: number; goldMult: number }
> = {
  armored: { id: 'armored', label: '堅甲 +18', hpMult: 1.0, armorBonus: 18, speedMult: 1.0, goldMult: 1.15 },
  swift: { id: 'swift', label: '疾行 +15%', hpMult: 1.0, armorBonus: 0, speedMult: 1.15, goldMult: 1.15 },
  bulky: { id: 'bulky', label: '巨化 +25%血', hpMult: 1.25, armorBonus: 0, speedMult: 1.0, goldMult: 1.2 },
  rich: { id: 'rich', label: '金脈 +40%金', hpMult: 1.1, armorBonus: 0, speedMult: 1.0, goldMult: 1.4 },
};

interface LegionTemplate {
  id: string;
  name: string;
  minAct: SpireAct;
  archetypes: EnemyArchetype[];
  isElitePool?: boolean;
}

const LEGION_TEMPLATES: readonly LegionTemplate[] = [
  { id: 'swarm_pack', name: '🐜 蟲群突襲', minAct: 1, archetypes: ['SWARM', 'GRUNT'] },
  { id: 'charger_rush', name: '⚡ 衝鋒先遣', minAct: 1, archetypes: ['CHARGER', 'GRUNT'] },
  { id: 'iron_guard', name: '🛡 重裝鐵衛', minAct: 1, archetypes: ['JUGGER', 'GRUNT'] },
  { id: 'splitter_hive', name: '🧬 分裂母巢', minAct: 1, archetypes: ['SPLITTER', 'SWARM'] },
  { id: 'aegis_phalanx', name: '🔰 聖盾方陣', minAct: 1, archetypes: ['AEGIS', 'JUGGER'], isElitePool: true },
  { id: 'regen_brood', name: '💚 再生醫者陣', minAct: 1, archetypes: ['REGEN', 'HEALER'], isElitePool: true },
  { id: 'berserk_blink', name: '🔥 狂戰瞬移團', minAct: 2, archetypes: ['BERSERKER', 'PHASER'], isElitePool: true },
  { id: 'jammer_conclave', name: '🔮 干擾護法團', minAct: 2, archetypes: ['JAMMER', 'HERALD', 'AEGIS'], isElitePool: true },
  { id: 'unstoppable_vanguard', name: '⚔️ 霸體先鋒隊', minAct: 2, archetypes: ['UNSTOPPABLE', 'HEALER'], isElitePool: true },
];

const ACT_BOSS_META: Record<SpireAct, { archetype: EnemyArchetype; name: string; escort: EnemyArchetype }> = {
  1: { archetype: 'BOSS_STONEHIDE', name: '👑 石膚泰坦', escort: 'JUGGER' },
  2: { archetype: 'BOSS_PHASEWEAVER', name: '👑 相位織者', escort: 'PHASER' },
  3: { archetype: 'BOSS_PRISMDEVOURER', name: '👑 稜鏡吞噬者', escort: 'HERALD' },
};

const REWARD_LABELS: Record<SpireRewardKind, string> = {
  gold: '💰 巨額金幣',
  relic: '🎁 遺物三選一',
  gem: '💎 高階輔助寶石',
  checkpoint: '★ 詞綴中繼點',
  terrain: '⛰ 稀有地貌',
  slate: '🪨 法則石板',
};

/**
 * Returns the active rectangular offset bounds for a given Spire Act inside the unified 15x13 grid:
 * - Act 1: 11x9 inner arena (cols 2..12, rows 2..10)
 * - Act 2: 13x11 expanded arena (cols 1..13, rows 1..11)
 * - Act 3: 15x13 full astral arena (cols 0..14, rows 0..12)
 */
export function getSpireActiveBounds(act: SpireAct): {
  minCol: number;
  maxCol: number;
  minRow: number;
  maxRow: number;
} {
  const margin = 3 - act; // Act 1 -> 2, Act 2 -> 1, Act 3 -> 0
  return {
    minCol: margin,
    maxCol: SPIRE_COLS - 1 - margin,
    minRow: margin,
    maxRow: SPIRE_ROWS - 1 - margin,
  };
}

export function isOffsetActiveInAct(col: number, row: number, act: SpireAct): boolean {
  const b = getSpireActiveBounds(act);
  return col >= b.minCol && col <= b.maxCol && row >= b.minRow && row <= b.maxRow;
}

/**
 * Builds the blank persistent Spire MapDef (unified 15x13 coordinate space, outer sealed void rings
 * unlock cleanly in Act 2 and Act 3 without ever shifting existing tower/wall axial coordinates).
 */
export function createSpireMapForAct(act: SpireAct): MapDef {
  const start = offsetToAxial(2, 6);
  const goal = offsetToAxial(12, 6);
  const voidHexes: HexCoord[] = [];
  for (let row = 0; row < SPIRE_ROWS; row++) {
    for (let col = 0; col < SPIRE_COLS; col++) {
      if (!isOffsetActiveInAct(col, row, act)) {
        voidHexes.push(offsetToAxial(col, row));
      }
    }
  }
  const actNames: Record<SpireAct, string> = {
    1: 'Act 1 · 初始星盤（11×9）',
    2: 'Act 2 · 外環解封（13×11）',
    3: 'Act 3 · 終焉星盤（15×13）',
  };
  return {
    id: `spire_act_${act}`,
    index: act - 1,
    stageNumber: act,
    name: actNames[act],
    subtitle: '空白起終點 · 自由雕塑地形、中繼點與地表法則石板',
    cols: SPIRE_COLS,
    rows: SPIRE_ROWS,
    start,
    checkpoints: [],
    goal,
    rocks: [],
    voidHexes,
    waves: [],
  };
}

function buildSpireWaveDef(
  act: SpireAct,
  floor: number,
  kind: 'combat' | 'elite' | 'boss',
  archetypes: EnemyArchetype[],
  affixes: SpireAffixId[],
  ascension: number,
): WaveDef {
  const globalFloor = (act - 1) * SPIRE_FLOORS_PER_ACT + floor + 1; // 1..27
  const ascHpMult = 1 + ascension * 0.08;
  const affixHpMult = affixes.reduce((acc, a) => acc * SPIRE_AFFIX_META[a].hpMult, 1);
  const affixGoldMult = affixes.reduce((acc, a) => acc * SPIRE_AFFIX_META[a].goldMult, 1);

  const baseHp = Math.round(92 * Math.pow(1.235, globalFloor - 1) * ascHpMult * affixHpMult);
  const clearGold = Math.round(
    (18 + globalFloor * 2 + (kind === 'elite' ? 24 : kind === 'boss' ? 45 : 0)) * affixGoldMult,
  );
  const affixSummary = affixes.map((a) => SPIRE_AFFIX_META[a].label).join(' · ');

  if (kind === 'boss') {
    const bossMeta = ACT_BOSS_META[act];
    const bossHp = Math.round(baseHp * (act === 1 ? 15 : act === 2 ? 18 : 22));
    return {
      waveNumber: globalFloor,
      title: `Act ${act} Boss · ${bossMeta.name}`,
      summaryTag: `Act ${act} 守關首領`,
      isElite: true,
      isBoss: true,
      clearGold,
      groups: [
        { archetype: bossMeta.escort, count: 4 + act * 2, interval: 1.0, delay: 0.4, hpPerUnit: Math.round(baseHp * 1.1) },
        { archetype: bossMeta.archetype, count: 1, interval: 1.0, delay: 2.5, hpPerUnit: bossHp },
      ],
    };
  }

  const primary = archetypes[0] ?? 'GRUNT';
  const secondary = archetypes[1];
  const baseCount = kind === 'elite' ? 10 + act * 2 : 12 + Math.floor(floor * 0.7);
  const unitHp = Math.round(baseHp * (kind === 'elite' ? 1.58 : 1.0));
  const groups: WaveDef['groups'] = [
    {
      archetype: primary,
      count: primary === 'SWARM' ? baseCount + 6 : baseCount,
      interval: primary === 'SWARM' ? 0.55 : 0.9,
      delay: 0.3,
      hpPerUnit: primary === 'SWARM' ? Math.round(unitHp * 0.55) : unitHp,
    },
  ];
  if (secondary) {
    groups.push({
      archetype: secondary,
      count: kind === 'elite' ? 5 + act : 4,
      interval: 1.15,
      delay: 2.2,
      hpPerUnit: Math.round(unitHp * 1.15),
    });
  }
  return {
    waveNumber: globalFloor,
    title: `Act ${act} F${floor + 1} · ${kind === 'elite' ? '菁英戰' : '普通戰'}`,
    summaryTag: affixSummary || (kind === 'elite' ? '菁英軍團' : '尖塔遭遇戰'),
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
export function generateSpireActGraph(seed: number, act: SpireAct, ascension = 0): SpireNode[] {
  const rng = new SeededRNG((seed ^ (act * 0x9e3779b1)) >>> 0);
  const floors: SpireNode[][] = [];
  const availableLegions = LEGION_TEMPLATES.filter((l) => l.minAct <= act);
  const eliteLegions = availableLegions.filter((l) => l.isElitePool);
  const affixPool: SpireAffixId[] = ['armored', 'swift', 'bulky', 'rich'];

  const pickNodeKind = (floor: number): SpireNodeKind => {
    if (floor === 0) return 'combat';
    if (floor === SPIRE_FLOORS_PER_ACT - 1) return 'boss';
    if (floor === SPIRE_FLOORS_PER_ACT - 2) return 'campfire'; // Pre-boss rest/prep floor
    if (floor === 3) return rng.next() < 0.6 ? 'shrine' : 'elite';
    const roll = rng.next();
    if (roll < 0.36) return 'combat';
    if (roll < 0.54) return 'elite';
    if (roll < 0.68) return 'shrine';
    if (roll < 0.8) return 'shop';
    if (roll < 0.92) return 'event';
    return 'campfire';
  };

  for (let f = 0; f < SPIRE_FLOORS_PER_ACT; f++) {
    const colCount = f === SPIRE_FLOORS_PER_ACT - 1 ? 1 : f === 0 || f === SPIRE_FLOORS_PER_ACT - 2 ? 3 : 3 + (rng.next() < 0.45 ? 1 : 0);
    const rowNodes: SpireNode[] = [];
    for (let c = 0; c < colCount; c++) {
      const kind = pickNodeKind(f);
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
          const bMeta = ACT_BOSS_META[act];
          node.legionName = bMeta.name;
          node.enemyArchetypes = [bMeta.archetype, bMeta.escort];
          node.affixes = [];
          node.rewardKind = 'relic';
          node.rewardLabel = act < 3 ? '🌌 外環擴張＋Boss遺物' : '🏆 登頂勝利';
          node.waveDef = buildSpireWaveDef(act, f, 'boss', node.enemyArchetypes, [], ascension);
        } else {
          const pool = kind === 'elite' && eliteLegions.length > 0 ? eliteLegions : availableLegions;
          const legion = pool[Math.floor(rng.next() * pool.length)]!;
          const affixCount = kind === 'elite' ? (act >= 2 ? 2 : 1) : rng.next() < 0.45 ? 1 : 0;
          const affixes: SpireAffixId[] = [];
          for (let ai = 0; ai < affixCount; ai++) {
            const candidate = affixPool[Math.floor(rng.next() * affixPool.length)]!;
            if (!affixes.includes(candidate)) affixes.push(candidate);
          }
          const rewardPool: SpireRewardKind[] =
            kind === 'elite'
              ? ['relic', 'checkpoint', 'slate', 'terrain']
              : ['gold', 'gold', 'gold', 'gem', 'gem', 'gem', 'terrain', 'slate'];
          const rewardKind = rewardPool[Math.floor(rng.next() * rewardPool.length)]!;
          node.legionName = legion.name;
          node.enemyArchetypes = [...legion.archetypes];
          node.affixes = affixes;
          node.rewardKind = rewardKind;
          node.rewardLabel = REWARD_LABELS[rewardKind];
          node.waveDef = buildSpireWaveDef(act, f, kind, legion.archetypes, affixes, ascension);
        }
      } else if (kind === 'shrine') {
        node.rewardLabel = '⛰ 免費地貌／石板雕塑';
      } else if (kind === 'shop') {
        node.rewardLabel = '🛒 遺物・寶石・地貌黑市';
      } else if (kind === 'event') {
        node.rewardLabel = '❓ 未知星界奇遇';
      } else if (kind === 'campfire') {
        node.rewardLabel = '🔥 回血／升池／強化塔';
      }
      rowNodes.push(node);
    }
    floors.push(rowNodes);
  }

  // Wire DAG edges cleanly between adjacent floors (no dead ends, no unreachable nodes)
  for (let f = 0; f < SPIRE_FLOORS_PER_ACT - 1; f++) {
    const cur = floors[f]!;
    const nxt = floors[f + 1]!;
    const incoming = new Array<number>(nxt.length).fill(0);

    for (let i = 0; i < cur.length; i++) {
      const mapped = Math.min(nxt.length - 1, Math.round((i / Math.max(1, cur.length - 1)) * (nxt.length - 1)));
      const targets = new Set<number>([mapped]);
      // Add a diagonal branch for routing variety
      if (nxt.length > 1 && rng.next() < 0.65) {
        const alt = mapped + (rng.next() < 0.5 ? -1 : 1);
        if (alt >= 0 && alt < nxt.length) targets.add(alt);
      }
      for (const t of targets) {
        cur[i]!.nextIds.push(nxt[t]!.id);
        incoming[t]!++;
      }
    }
    // Guarantee every next-floor node has at least 1 parent
    for (let j = 0; j < nxt.length; j++) {
      if (incoming[j] === 0) {
        const parentIdx = Math.min(cur.length - 1, Math.round((j / Math.max(1, nxt.length - 1)) * (cur.length - 1)));
        cur[parentIdx]!.nextIds.push(nxt[j]!.id);
      }
    }
  }

  return floors.flat();
}

/**
 * Starts a brand-new Spire of Prisms run:
 * - Act 1 blank 11x9 board (inside unified 15x13 grid) with only Start & Goal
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
  base.checkpointAffixes = {};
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

  const graph = generateSpireActGraph(seed, 1, base.runConfig.ascension);
  const starterHand = [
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
    pendingCampfire: false,
    terraformHand: starterHand,
  };
  base.phase = 'SPIRE_MAP';
  return base;
}

export function getSelectableSpireNodeIds(state: GameState): string[] {
  const sp = state.spire;
  if (!sp || state.phase !== 'SPIRE_MAP') return [];
  if (sp.currentNodeId === null) {
    return sp.graph.filter((n) => n.floor === 0).map((n) => n.id);
  }
  const cur = sp.graph.find((n) => n.id === sp.currentNodeId);
  return cur ? [...cur.nextIds] : [];
}

/**
 * Unseals the next Act's outer ring from 'void' -> 'empty' while preserving 100% of existing
 * towers, walls, checkpoints, terrains, and elevations in place!
 */
export function expandSpireBoardToAct(state: GameState, nextAct: SpireAct): boolean {
  if (!state.spire || nextAct <= state.spire.act) return false;
  const nextMap = createSpireMapForAct(nextAct);
  // Preserve player-placed checkpoints & landmarks on the map object
  nextMap.checkpoints = [...state.map.checkpoints];
  nextMap.warpPair = state.map.warpPair;
  nextMap.ancientPrisms = state.map.ancientPrisms ? [...state.map.ancientPrisms] : undefined;

  for (let row = 0; row < SPIRE_ROWS; row++) {
    for (let col = 0; col < SPIRE_COLS; col++) {
      const h = offsetToAxial(col, row);
      const k = hexKey(h);
      if (isOffsetActiveInAct(col, row, nextAct) && state.tiles[k] === 'void') {
        state.tiles[k] = 'empty';
      }
    }
  }
  state.map = nextMap;
  state.mapId = nextMap.id;
  state.mapIndex = nextAct - 1;
  state.spire.act = nextAct;
  state.spire.floor = -1;
  state.spire.currentNodeId = null;
  state.spire.activeNodeId = null;
  state.spire.graph = generateSpireActGraph(state.seed, nextAct, state.runConfig.ascension);
  recomputePath(state);
  pushSound(state, 'awakening');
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
    state.drawsRemainingThisWave = sp.totalFloorsCleared === 0 ? 2 : 1;
    state.rerollsThisWave = 0;
    state.candidates = [];
    state.selectedCandidateIndex = null;
    state.phase = 'PLACE_5';
    pushSound(state, 'click');
    return true;
  }

  if (node.kind === 'shop') {
    sp.totalFloorsCleared++;
    if (onOpenReward) {
      onOpenReward(state, 'shop');
    } else {
      state.gold += 30;
    }
    return true;
  }

  if (node.kind === 'campfire') {
    sp.pendingCampfire = true;
    pushSound(state, 'click');
    return true;
  }

  if (node.kind === 'shrine') {
    sp.pendingShrineChoices = generateTerraformChoices(state, 3);
    pushSound(state, 'click');
    return true;
  }

  if (node.kind === 'event') {
    sp.pendingEventId = pickSpireEventForNode(state);
    pushSound(state, 'click');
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

export function resolveSpireCampfire(state: GameState, choice: SpireCampfireChoice): boolean {
  const sp = state.spire;
  if (!sp || !sp.pendingCampfire) return false;

  if (choice === 'heal') {
    state.hp = Math.min(state.maxHp, state.hp + 6);
  } else if (choice === 'upgrade_pool') {
    if (state.poolLevel < 8) {
      state.poolLevel += 1;
    } else {
      state.gold += 50;
    }
  } else if (choice === 'haste_tower') {
    // Permanently buff the strongest tower on board (+10% haste), or grant +40G if no towers yet
    if (state.towers.length > 0) {
      const best = [...state.towers].sort((a, b) => b.tier - a.tier || b.totalDamage - a.totalDamage)[0]!;
      best.mergeHasteBonus = (best.mergeHasteBonus ?? 0) + 0.1;
      pushVisual(state, {
        kind: 'float_text',
        color: '#fde047',
        x1: 0,
        y1: 0,
        text: '🔥 營火鍛造 +10% 攻速!',
        duration: 1.2,
      });
    } else {
      state.gold += 40;
    }
  } else {
    return false;
  }

  sp.pendingCampfire = false;
  sp.totalFloorsCleared++;
  state.phase = 'SPIRE_MAP';
  pushSound(state, 'merge');
  return true;
}

/**
 * Called by waves.ts when a combat wave finishes in Spire mode:
 * - Boss of Act 1/2 -> expands board to next Act & opens Boss relic draft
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

  if (activeNode?.kind === 'boss') {
    if (sp.act < 3) {
      const nextAct = (sp.act + 1) as SpireAct;
      expandSpireBoardToAct(state, nextAct);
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

  // Grant node-specific terraform / checkpoint / slate cards before any relic draft
  if (activeNode?.rewardKind === 'checkpoint') {
    grantCheckpointOrOverflow(state);
  } else if (activeNode?.rewardKind === 'slate') {
    sp.terraformHand.push(createTerraformCard(state, 'slate'));
  } else if (activeNode?.rewardKind === 'terrain') {
    const picked = generateTerraformChoices(state, 1, 'terrain')[0];
    if (picked) sp.terraformHand.push(picked);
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
    state.gold += 25 + sp.act * 10;
  } else if (activeNode?.rewardKind === 'gem') {
    const colors: GemColor[] = ['red', 'blue', 'yellow', 'green', 'purple'];
    const color = withRng(state, (r) => colors[Math.floor(r.next() * colors.length)]!);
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
  const affixes = state.spire?.activeAffixes;
  if (!affixes || affixes.length === 0) return { armorBonus: 0, speedMult: 1 };
  let armorBonus = 0;
  let speedMult = 1;
  for (const a of affixes) {
    armorBonus += SPIRE_AFFIX_META[a].armorBonus;
    speedMult *= SPIRE_AFFIX_META[a].speedMult;
  }
  return { armorBonus, speedMult };
}

export const SPIRE_ECONOMY_HINTS = {
  demolishCost: ECONOMY.wallDemolishCost,
};
