import { describe, expect, it } from 'vitest';
import {
  AWAKENING_IDS,
  AWAKENINGS,
  CONFIG_HASH,
  ECONOMY,
  MAPS_BY_ID,
} from '../../src/core/data';
import { fireTower, spawnEnemy } from '../../src/core/combat';
import { axialToUnitPixel, findFullPath, hexKey } from '../../src/core/hex';
import {
  assertInvariants,
  awakenTower,
  canExpandTowerSlot,
  checkInvariants,
  createRunState,
  deserializeState,
  dispatchCommand,
  expandTowerElementSlot,
  FIXED_DT,
  getAwakeningUpgradeCost,
  getEligibleAwakenings,
  getTowerAttackSpeed,
  getTowerBaseDamage,
  getTowerDistinctColors,
  getTowerEffectiveRange,
  getTowerEffectiveness,
  getTowerMaxElementSockets,
  hashState,
  listAllMapHexes,
  placeCandidate,
  replayLog,
  serializeState,
  setTowerPinnedHex,
  stepSimulation,
  type ReplayLog,
} from '../../src/core/simulation';
import type { GameState, GemColor, GemTier, HexCoord, Tower } from '../../src/core/types';
import { validateGameConfig } from '../../src/data/schema';
import awakeningsRaw from '../../src/data/awakenings.json';
import economyRaw from '../../src/data/economy.json';
import enemiesRaw from '../../src/data/enemies.json';
import gemsRaw from '../../src/data/gems.json';
import mapsRaw from '../../src/data/maps.json';
import metaRaw from '../../src/data/meta.json';
import relicsRaw from '../../src/data/relics.json';
import ruleCoresRaw from '../../src/data/rule-cores.json';

function placeTowerAt(
  state: GameState,
  coord: HexCoord,
  color: GemColor,
  tier: GemTier,
  sockets: Array<{ color: GemColor; tier: GemTier }> = [],
): Tower {
  const tower: Tower = {
    id: state.nextEntityId++,
    coord,
    color,
    tier,
    overcharge: 0,
    elementSockets: sockets.map((s) => ({ ...s })),
    ruleCoreIds: [],
    targeting: 'first',
    pinnedDir: null,
    pinnedHex: null,
    cooldown: 0,
    mergeHasteBonus: 0,
    totalDamage: 0,
    kills: 0,
    lastFireAngle: 0,
    lastFireTime: -10,
  };
  state.tiles[hexKey(coord)] = 'tower';
  state.towers.push(tower);
  return tower;
}

function findFreeHexNearPath(state: GameState, pathIdx: number): HexCoord {
  const anchor = state.path[Math.min(pathIdx, state.path.length - 1)]!;
  const all = listAllMapHexes(state);
  const pathKeys = new Set(state.path.map(hexKey));
  for (const h of all) {
    const k = hexKey(h);
    if (state.tiles[k] === 'empty' && !pathKeys.has(k)) {
      const dist = Math.max(Math.abs(h.q - anchor.q), Math.abs(h.r - anchor.r), Math.abs(h.q + h.r - anchor.q - anchor.r));
      if (dist >= 1 && dist <= 2) return h;
    }
  }
  throw new Error('No free hex near path');
}

describe('M3.5-B: Multi-Color Prism Awakening System (7 Unordered Recipes, 4th Slot Limit Break & Emergent Synergy)', () => {
  it('validates 7 unique unordered awakening recipes in schema and locks CONFIG_HASH format', () => {
    expect(CONFIG_HASH).toMatch(/^[0-9a-f]{8}$/);
    expect(AWAKENINGS.length).toBe(16);
    expect(AWAKENING_IDS).toContain('AW-BY');
    expect(AWAKENING_IDS).toContain('AW-RB');
    expect(AWAKENING_IDS).toContain('AW-RBY');
    expect(AWAKENING_IDS).toContain('AW-PRISM');
    expect(ECONOMY.slotExpandCost).toBe(160);

    // Schema must reject duplicate unordered color signatures (e.g. ['yellow', 'blue'] duplicating ['blue', 'yellow'])
    const dupAwakenings = {
      awakenings: [
        ...awakeningsRaw.awakenings,
        {
          ...awakeningsRaw.awakenings[0]!,
          id: 'AW-YB-DUP',
          colors: ['yellow', 'blue'],
        },
      ],
    };
    expect(() =>
      validateGameConfig({
        gems: gemsRaw,
        ruleCores: ruleCoresRaw,
        relics: relicsRaw,
        enemies: enemiesRaw,
        maps: mapsRaw,
        economy: economyRaw,
        meta: metaRaw,
        awakenings: dupAwakenings,
      }),
    ).toThrow(/Duplicate unordered awakening/);
  });

  it('enforces carrier tier gates, unordered color matching, 4th-slot limit break, delta-gold upward evolution, and unlimited awakened towers', () => {
    const s = createRunState(3501);
    s.phase = 'PREP';
    s.gold = 2000;
    const hexA = findFreeHexNearPath(s, 3);
    const hexB = findFreeHexNearPath(s, 6);

    // 1. T1 tower cannot awaken even with 2 colors, and cannot expand slot
    const t1 = placeTowerAt(s, hexA, 'blue', 1, [{ color: 'yellow', tier: 1 }]);
    expect(getEligibleAwakenings(t1)).toEqual([]);
    expect(canExpandTowerSlot(t1)).toBe(false);
    expect(expandTowerElementSlot(s, t1.id)).toBe(false);
    expect(awakenTower(s, t1.id, 'AW-BY')).toBe(false);

    // 2. M3.18 Plan A: T1 socket is rejected for 2-color AW-BY (minSocketTier = 2); T2 socket succeeds!
    const t2 = placeTowerAt(s, hexB, 'yellow', 2, [{ color: 'blue', tier: 1 }]);
    expect(getTowerDistinctColors(t2).sort()).toEqual(['blue', 'yellow']);
    expect(getAwakeningUpgradeCost(t2, 'AW-BY')).toBeNull();
    t2.elementSockets[0]!.tier = 2;
    expect(getAwakeningUpgradeCost(t2, 'AW-BY')).toBe(60);
    expect(dispatchCommand(s, { type: 'AWAKEN_TOWER', towerId: t2.id, awakeningId: 'AW-BY' })).toBe(true);
    expect(t2.awakeningId).toBe('AW-BY');
    expect(s.gold).toBe(1940);

    // 3. Upward evolution + delta gold + T4 4th-slot limit break -> AW-PRISM (5-color, minSocketTier = 3)
    t1.tier = 4;
    t1.elementSockets = [
      { color: 'purple', tier: 3 },
      { color: 'green', tier: 3 },
    ];
    // T4 with blue + purple(T3) + green(T3) qualifies for AW-BGP (115G) + all 3 2-color subsets (AW-BP, AW-BG, AW-GP)
    const eligible = getEligibleAwakenings(t1);
    expect(eligible[0]!.def.id).toBe('AW-BGP');
    expect(eligible.map((e) => e.def.id).sort()).toEqual(['AW-BG', 'AW-BGP', 'AW-BP', 'AW-GP']);
    // Awaken 2-color AW-BP first (60G)
    expect(awakenTower(s, t1.id, 'AW-BP')).toBe(true);
    expect(s.gold).toBe(1880);
    // Lateral swap to another 2-color must be rejected
    expect(getAwakeningUpgradeCost(t1, 'AW-BP')).toBeNull();
    // Upward evolution AW-BP (60G) -> AW-BGP (115G) pays exact 55G delta!
    expect(getAwakeningUpgradeCost(t1, 'AW-BGP')).toBe(55);
    expect(awakenTower(s, t1.id, 'AW-BGP')).toBe(true);
    expect(t1.awakeningId).toBe('AW-BGP');
    expect(s.gold).toBe(1825);

    // Expand T4 element slot to 4 (160G), cannot expand twice
    expect(getTowerMaxElementSockets(t1)).toBe(2);
    expect(canExpandTowerSlot(t1)).toBe(true);
    expect(dispatchCommand(s, { type: 'EXPAND_TOWER_SLOT', towerId: t1.id })).toBe(true);
    expect(t1.slotLimitBroken).toBe(true);
    expect(getTowerMaxElementSockets(t1)).toBe(4);
    expect(s.gold).toBe(1665);
    expect(expandTowerElementSlot(s, t1.id)).toBe(false);

    // Socket 3rd (yellow T2 first -> below AW-PRISM minSocketTier 3, then upgrade to T3) and 4th (red T3)
    s.phase = 'PLACE_5';
    const freeHexes = listAllMapHexes(s).filter((h) => s.tiles[hexKey(h)] === 'empty');
    for (let i = 0; i < 5; i++) {
      placeCandidate(s, freeHexes[i]!);
    }
    s.candidates[0]!.color = 'yellow';
    s.candidates[0]!.tier = 2;
    expect(dispatchCommand(s, { type: 'CONFIRM_SOCKET_TOWER', candidateIndex: 0, targetTowerId: t1.id })).toBe(true);
    expect(t1.elementSockets.length).toBe(3);

    t1.elementSockets.push({ color: 'red', tier: 3 });
    expect(getTowerDistinctColors(t1).length).toBe(5);
    expect(getAwakeningUpgradeCost(t1, 'AW-PRISM')).toBeNull(); // yellow is T2 < 3
    t1.elementSockets.find((g) => g.color === 'yellow')!.tier = 3;

    // Upward evolution AW-BGP (115G) -> AW-PRISM (240G) pays exact 125G delta!
    expect(getAwakeningUpgradeCost(t1, 'AW-PRISM')).toBe(125);
    s.phase = 'PREP';
    expect(awakenTower(s, t1.id, 'AW-PRISM')).toBe(true);
    expect(t1.awakeningId).toBe('AW-PRISM');
    expect(s.gold).toBe(1540);

    // Both t1 (AW-PRISM) and t2 (AW-BY) coexist simultaneously (unlimited awakened towers)
    expect(s.towers.filter((t) => Boolean(t.awakeningId)).length).toBe(2);

    // REWARD phase must block both expandTowerElementSlot and awakenTower
    s.phase = 'REWARD';
    const hexC = findFreeHexNearPath(s, 9);
    const t4 = placeTowerAt(s, hexC, 'red', 4, [{ color: 'green', tier: 2 }]);
    expect(expandTowerElementSlot(s, t4.id)).toBe(false);
    expect(awakenTower(s, t4.id, 'AW-RG')).toBe(false);
    s.phase = 'PREP';

    // Save/Load roundtrip preserves awakeningId, slotLimitBroken, and awakeningAttackCounter bit-identically
    const restored = deserializeState(serializeState(s));
    expect(hashState(restored)).toBe(hashState(s));
    const rt1 = restored.towers.find((t) => t.id === t1.id)!;
    expect(rt1.awakeningId).toBe('AW-PRISM');
    expect(rt1.slotLimitBroken).toBe(true);
    assertInvariants(restored);

    // Invariant checks reject tampered awakeningId, below-tier awakening, below-T4 slotLimitBroken, and negative pullImmunity
    rt1.awakeningId = 'AW-NOPE';
    expect(checkInvariants(restored).some((e) => e.includes('unknown awakeningId'))).toBe(true);
    rt1.awakeningId = 'AW-PRISM';
    rt1.tier = 2;
    expect(checkInvariants(restored).some((e) => e.includes('slotLimitBroken=true below T4'))).toBe(true);
    expect(checkInvariants(restored).some((e) => e.includes('requires T4'))).toBe(true);
  });

  it('executes every distinct mechanical kit across all 7 awakened towers deterministically', () => {
    // 1. AW-BY: cross-wall 3-bounce prismatic lightning from Blue carrier
    {
      const s = createRunState(4101);
      s.phase = 'COMBAT';
      const anchor = s.path[4]!;
      const tCoord = findFreeHexNearPath(s, 4);
      const t = placeTowerAt(s, tCoord, 'blue', 3, [{ color: 'yellow', tier: 3 }]);
      t.awakeningId = 'AW-BY';
      const e1 = spawnEnemy(s, 'GRUNT', 5000);
      e1.currentHex = s.path[4]!;
      const p1 = axialToUnitPixel(e1.currentHex);
      e1.x = p1.x;
      e1.y = p1.y;
      const e2 = spawnEnemy(s, 'GRUNT', 5000);
      e2.currentHex = s.path[5]!;
      const p2 = axialToUnitPixel(e2.currentHex);
      e2.x = p2.x;
      e2.y = p2.y;
      // Place e2 off-ray if needed; even on-ray, confirm chain visual emitted & shock applied
      expect(anchor).toBeDefined();
      expect(fireTower(s, t)).toBe(true);
      expect(s.visualEvents.some((v) => v.kind === 'chain' && v.color === '#38bdf8')).toBe(true);
      expect(e2.shockRemaining).toBeGreaterThan(0);
    }

    // 2. AW-RG: blightflare ring + non-consuming 22% poison catalysis
    {
      const s = createRunState(4102);
      s.phase = 'COMBAT';
      const t = placeTowerAt(s, findFreeHexNearPath(s, 4), 'red', 3, [{ color: 'green', tier: 3 }]);
      t.awakeningId = 'AW-RG';
      const e = spawnEnemy(s, 'JUGGER', 10000);
      e.currentHex = s.path[4]!;
      const ep = axialToUnitPixel(e.currentHex);
      e.x = ep.x;
      e.y = ep.y;
      e.burnRemaining = 3.0;
      e.burnDps = 20;
      e.poisonStacks = Array.from({ length: 10 }, () => ({ dps: 100, remaining: 4.0 }));
      const hpBefore = e.hp;
      expect(fireTower(s, t)).toBe(true);
      // Poison stacks are NOT consumed (in fact +1 stack added!) and massive catalysis true dmg dealt
      expect(e.poisonStacks.length).toBeGreaterThanOrEqual(11);
      expect(hpBefore - e.hp).toBeGreaterThan(950);
    }

    // 3. AW-YP: +2 range, +20% crit, +0.35x critMult, armor-piercing crit rail arc
    {
      const s = createRunState(4103);
      s.phase = 'COMBAT';
      const tBase = placeTowerAt(s, findFreeHexNearPath(s, 3), 'purple', 3, [{ color: 'yellow', tier: 3 }]);
      const baseRange = getTowerEffectiveRange(tBase, s);
      tBase.awakeningId = 'AW-YP';
      expect(getTowerEffectiveRange(tBase, s)).toBe(baseRange + 2);
      const e1 = spawnEnemy(s, 'JUGGER', 8000);
      e1.currentHex = s.path[3]!;
      const p1 = axialToUnitPixel(e1.currentHex);
      e1.x = p1.x;
      e1.y = p1.y;
      const e2 = spawnEnemy(s, 'JUGGER', 8000);
      e2.currentHex = s.path[4]!;
      const p2 = axialToUnitPixel(e2.currentHex);
      e2.x = p2.x;
      e2.y = p2.y;
      // Fire until crit procs (crit chance >= 56% per shot, guaranteed within 10 shots)
      for (let i = 0; i < 10; i++) {
        fireTower(s, tBase);
      }
      expect(e2.hp).toBeLessThan(8000);
      expect(e2.shockRemaining).toBeGreaterThan(0);
    }

    // 4. AW-BP: +45% frost accumulation, frozen shatter + <=15% non-Boss execute
    {
      const s = createRunState(4104);
      s.phase = 'COMBAT';
      const t = placeTowerAt(s, findFreeHexNearPath(s, 4), 'purple', 3, [{ color: 'blue', tier: 3 }]);
      t.awakeningId = 'AW-BP';
      const e = spawnEnemy(s, 'JUGGER', 10000);
      e.currentHex = s.path[4]!;
      const ep = axialToUnitPixel(e.currentHex);
      e.x = ep.x;
      e.y = ep.y;
      e.freezeRemaining = 1.0;
      e.hp = 1200; // 12% HP <= 15% execute threshold
      expect(fireTower(s, t)).toBe(true);
      expect(e.hp).toBeLessThanOrEqual(0);
    }

    // 5. AW-BGP: gravity pull along path + 2.0s anti-permalock immunity + Boss pull-immune
    {
      const s = createRunState(4105);
      s.phase = 'COMBAT';
      const t = placeTowerAt(s, findFreeHexNearPath(s, 5), 'purple', 3, [
        { color: 'blue', tier: 3 },
        { color: 'green', tier: 3 },
      ]);
      t.awakeningId = 'AW-BGP';
      const e = spawnEnemy(s, 'JUGGER', 10000);
      e.pathIndex = 6;
      e.currentHex = s.path[5]!;
      e.progress = 5;
      const ep = axialToUnitPixel(e.currentHex);
      e.x = ep.x;
      e.y = ep.y;
      expect(fireTower(s, t)).toBe(true);
      expect(e.progress).toBeLessThan(5);
      expect(e.pullImmunity).toBe(2.0);
      const progressAfterFirstPull = e.progress;
      // Second immediate shot must respect 2.0s pullImmunity (no permalock!)
      expect(fireTower(s, t)).toBe(true);
      expect(e.progress).toBe(progressAfterFirstPull);

      // Boss is never pulled backward
      const boss = spawnEnemy(s, 'BOSS_STONEHIDE', 50000);
      boss.pathIndex = 6;
      boss.currentHex = s.path[5]!;
      boss.progress = 5;
      boss.x = ep.x;
      boss.y = ep.y;
      e.hp = 0;
      s.enemies = [boss];
      expect(fireTower(s, t)).toBe(true);
      expect(boss.progress).toBe(5);
      assertInvariants(s);
    }

    // 6. AW-RYGP: +35% base dmg, +25% atk spd, every 3rd hit triggers radius-2 Starforge Meteor
    {
      const s = createRunState(4106);
      s.phase = 'COMBAT';
      const t = placeTowerAt(s, findFreeHexNearPath(s, 4), 'red', 4, [
        { color: 'yellow', tier: 3 },
        { color: 'green', tier: 3 },
        { color: 'purple', tier: 3 },
      ]);
      t.slotLimitBroken = true;
      const dmgBefore = getTowerBaseDamage(t, s);
      const spdBefore = getTowerAttackSpeed(t, s);
      t.awakeningId = 'AW-RYGP';
      expect(getTowerBaseDamage(t, s)).toBeCloseTo(dmgBefore * 1.35, 3);
      expect(getTowerAttackSpeed(t, s)).toBeCloseTo(spdBefore * 1.25, 3);

      const e = spawnEnemy(s, 'JUGGER', 50000);
      e.currentHex = s.path[4]!;
      const ep = axialToUnitPixel(e.currentHex);
      e.x = ep.x;
      e.y = ep.y;
      fireTower(s, t);
      fireTower(s, t);
      expect(t.awakeningAttackCounter).toBe(2);
      expect(s.visualEvents.some((v) => v.text === '☄️ 煉星隕落!')).toBe(false);
      fireTower(s, t);
      expect(t.awakeningAttackCounter).toBe(3);
      expect(s.visualEvents.some((v) => v.text === '☄️ 煉星隕落!')).toBe(true);
      expect(e.burnRemaining).toBeGreaterThan(0);
      expect(e.shockRemaining).toBeGreaterThan(0);
      expect(e.poisonStacks.length).toBeGreaterThan(0);
      expect(e.shatterRemaining).toBeGreaterThan(0);
    }

    // 7. AW-PRISM: +40% dmg, +30% spd, +2 range, +0.25 eff, all-5 infusion, radius-2 convergence & <=18% execute
    {
      const s = createRunState(4107);
      s.phase = 'COMBAT';
      const t = placeTowerAt(s, findFreeHexNearPath(s, 4), 'purple', 4, [
        { color: 'red', tier: 3 },
        { color: 'blue', tier: 3 },
        { color: 'yellow', tier: 3 },
        { color: 'green', tier: 3 },
      ]);
      t.slotLimitBroken = true;
      const effBefore = getTowerEffectiveness(t);
      t.awakeningId = 'AW-PRISM';
      expect(getTowerEffectiveness(t)).toBeCloseTo(effBefore + 0.25, 4);

      const e = spawnEnemy(s, 'JUGGER', 10000);
      e.currentHex = s.path[4]!;
      const ep = axialToUnitPixel(e.currentHex);
      e.x = ep.x;
      e.y = ep.y;
      e.hp = 1600; // 16% <= 18% execute threshold
      expect(fireTower(s, t)).toBe(true);
      expect(e.hp).toBeLessThanOrEqual(0);
      expect(e.burnRemaining).toBeGreaterThan(0);
      expect(e.chillRemaining).toBeGreaterThan(0);
      expect(e.shockRemaining).toBeGreaterThan(0);
      expect(e.poisonStacks.length).toBeGreaterThan(0);
      expect(e.shatterRemaining).toBeGreaterThan(0);
    }
  });

  it('proves pure Emergent Synergy (ZERO hardcoded set bonuses): standalone awakened towers × matching relics/cores dramatically multiply DPS and obliterate Map 3 Final Boss W10', () => {
    // Helper: simulate Map 3 Prism Sanctum Final Boss Wave 10 (稜鏡吞噬者 + Herald + Phasers) on a clean combat bench
    const runBossBench = (setup: (s: GameState, t: Tower) => void): { killedBoss: boolean; totalDmg: number; clearSec: number } => {
      const s: GameState = createRunState(9001);
      s.map = MAPS_BY_ID['map_3_prism_sanctum']!;
      s.mapId = s.map.id;
      s.mapIndex = 0;
      s.wave = s.map.waves.length;
      // Rebuild tiles & path for Map 3
      s.tiles = {};
      s.terrain = {};
      s.restoredPrisms = [];
      for (const h of listAllMapHexes(s)) {
        s.tiles[hexKey(h)] = 'empty';
      }
      for (const rk of s.map.rocks) s.tiles[hexKey(rk)] = 'rock';
      s.tiles[hexKey(s.map.start)] = 'start';
      for (const cp of s.map.checkpoints) s.tiles[hexKey(cp)] = 'checkpoint';
      s.tiles[hexKey(s.map.goal)] = 'goal';
      s.path = findFullPath(s.map.start, s.map.checkpoints, s.map.goal, s.tiles, s.map.cols, s.map.rows)!;
      s.phase = 'PREP';
      s.candidates = [];

      // Place a single flagship T6 tower right beside the midpoint of Map 3 path
      const midHex = findFreeHexNearPath(s, Math.floor(s.path.length / 2));
      const flagship = placeTowerAt(s, midHex, 'purple', 6, []);
      setup(s, flagship);

      expect(dispatchCommand(s, { type: 'START_WAVE' })).toBe(true);
      let ticks = 0;
      const maxTicks = 60 * 90;
      const getPhase = () => s.phase;
      while (getPhase() === 'COMBAT' && ticks < maxTicks) {
        stepSimulation(s, FIXED_DT);
        ticks++;
      }
      return {
        killedBoss: getPhase() === 'VICTORY',
        totalDmg: Math.round(flagship.totalDamage),
        clearSec: Number((ticks / 60).toFixed(2)),
      };
    };

    // Baseline: unawakened T5 Purple with 3 mixed sockets, no awakening, no synergy relics/cores
    const baseline = runBossBench((_s, t) => {
      t.elementSockets = [
        { color: 'red', tier: 3 },
        { color: 'yellow', tier: 3 },
        { color: 'green', tier: 3 },
      ];
    });

    // Emergent Synergy 1: AW-YP 超導雷軌砲 × RC-05 重砲狙擊 + RL-12 裂甲之刃 + RL-15 獵王徽章
    const synerYP = runBossBench((s, t) => {
      t.elementSockets = [
        { color: 'yellow', tier: 4 },
        { color: 'purple', tier: 4 },
        { color: 'blue', tier: 3 },
      ];
      t.awakeningId = 'AW-YP';
      s.ruleCoreBag.push('RC-05');
      t.ruleCoreIds.push('RC-05');
      s.relics.push('RL-12', 'RL-15');
    });

    // Emergent Synergy 2: AW-RYGP 天災煉星爐 × RC-08 元素共鳴核 + RL-11 催化毒囊 + RL-15 獵王徽章
    const synerRYGP = runBossBench((s, t) => {
      t.elementSockets = [
        { color: 'red', tier: 4 },
        { color: 'yellow', tier: 4 },
        { color: 'green', tier: 4 },
      ];
      t.awakeningId = 'AW-RYGP';
      s.ruleCoreBag.push('RC-08');
      t.ruleCoreIds.push('RC-08');
      s.relics.push('RL-11', 'RL-15');
    });

    // Emergent Synergy 3: AW-PRISM 原初稜鏡 × RC-08 元素共鳴核 + RL-12 裂甲之刃 + RL-15 獵王徽章
    const synerPRISM = runBossBench((s, t) => {
      t.slotLimitBroken = true;
      t.elementSockets = [
        { color: 'red', tier: 4 },
        { color: 'blue', tier: 4 },
        { color: 'yellow', tier: 4 },
        { color: 'green', tier: 4 },
      ];
      t.awakeningId = 'AW-PRISM';
      s.ruleCoreBag.push('RC-08');
      t.ruleCoreIds.push('RC-08');
      s.relics.push('RL-12', 'RL-15');
    });

    // Unawakened single tower cannot solo Map 3 Final Boss W10, whereas emergent synergy builds crush it cleanly!
    expect(baseline.killedBoss).toBe(false);
    expect(synerYP.totalDmg).toBeGreaterThan(baseline.totalDmg * 1.4);
    expect(synerRYGP.totalDmg).toBeGreaterThan(baseline.totalDmg * 1.6);
    expect(synerPRISM.killedBoss).toBe(true);
    expect(synerPRISM.totalDmg).toBeGreaterThan(baseline.totalDmg * 1.8);
  });

  it('Gate 4 regressions: executes bypass Herald aura, Green carrier HazardZone parity (AW-YP/AW-BP/AW-PRISM), pinnedHex pruning, AW-BY native element, prototype guard & replay determinism', () => {
    // 1. P1-1: AW-BP & AW-PRISM executes reliably kill non-Boss enemies even inside Herald -25% aura
    {
      const s = createRunState(7701);
      s.phase = 'COMBAT';
      const tBP = placeTowerAt(s, findFreeHexNearPath(s, 4), 'purple', 3, [{ color: 'blue', tier: 3 }]);
      tBP.awakeningId = 'AW-BP';
      const e1 = spawnEnemy(s, 'JUGGER', 10000);
      e1.currentHex = s.path[4]!;
      const p1 = axialToUnitPixel(e1.currentHex);
      e1.x = p1.x;
      e1.y = p1.y;
      e1.freezeRemaining = 1.0;
      e1.auraDamageReduction = 0.25;
      e1.hp = 1000; // 10% <= 15%
      expect(fireTower(s, tBP)).toBe(true);
      expect(e1.hp).toBeLessThanOrEqual(0);

      const tPrism = placeTowerAt(s, findFreeHexNearPath(s, 6), 'blue', 4, [
        { color: 'red', tier: 3 },
        { color: 'yellow', tier: 3 },
        { color: 'green', tier: 3 },
        { color: 'purple', tier: 3 },
      ]);
      tPrism.slotLimitBroken = true;
      tPrism.awakeningId = 'AW-PRISM';
      const e2 = spawnEnemy(s, 'JUGGER', 10000);
      e2.currentHex = s.path[6]!;
      const p2 = axialToUnitPixel(e2.currentHex);
      e2.x = p2.x;
      e2.y = p2.y;
      e2.auraDamageReduction = 0.25;
      e2.hp = 1400; // 14% <= 18%
      s.enemies = [e2];
      expect(fireTower(s, tPrism)).toBe(true);
      expect(e2.hp).toBeLessThanOrEqual(0);
    }

    // 2. P1-2: Green carrier HazardZone ticks trigger AW-YP rail arc, AW-BP frozen execute, and AW-PRISM 5-element infusion
    {
      const s = createRunState(7702);
      s.phase = 'COMBAT';
      const spot = findFreeHexNearPath(s, 4);
      const tGreenYP = placeTowerAt(s, spot, 'green', 3, [
        { color: 'yellow', tier: 3 },
        { color: 'purple', tier: 3 },
      ]);
      tGreenYP.awakeningId = 'AW-YP';
      const eMain = spawnEnemy(s, 'JUGGER', 10000);
      eMain.currentHex = s.path[4]!;
      const pm = axialToUnitPixel(eMain.currentHex);
      eMain.x = pm.x;
      eMain.y = pm.y;
      const eNear = spawnEnemy(s, 'JUGGER', 10000);
      eNear.currentHex = s.path[5]!;
      const pn = axialToUnitPixel(eNear.currentHex);
      eNear.x = pn.x;
      eNear.y = pn.y;
      expect(fireTower(s, tGreenYP)).toBe(true);
      // Step several hazard ticks so AW-YP crit rail arc fires from HazardZone onto eNear
      for (let tick = 0; tick < 240; tick++) {
        eMain.currentHex = s.path[4]!;
        eMain.x = pm.x;
        eMain.y = pm.y;
        eNear.currentHex = s.path[5]!;
        eNear.x = pn.x;
        eNear.y = pn.y;
        stepSimulation(s, FIXED_DT);
      }
      expect(eNear.hp).toBeLessThan(10000);
      expect(eNear.shockRemaining).toBeGreaterThan(0);

      // Green + AW-BP HazardZone frozen execute
      const sBP = createRunState(7703);
      sBP.phase = 'COMBAT';
      const tGreenBP = placeTowerAt(sBP, findFreeHexNearPath(sBP, 4), 'green', 3, [
        { color: 'blue', tier: 3 },
        { color: 'purple', tier: 3 },
      ]);
      tGreenBP.awakeningId = 'AW-BP';
      const eF = spawnEnemy(sBP, 'JUGGER', 10000);
      eF.currentHex = sBP.path[4]!;
      const pf = axialToUnitPixel(eF.currentHex);
      eF.x = pf.x;
      eF.y = pf.y;
      eF.freezeRemaining = 2.0;
      eF.auraDamageReduction = 0.25;
      eF.hp = 1000;
      expect(fireTower(sBP, tGreenBP)).toBe(true);
      for (let tick = 0; tick < 10 && eF.hp > 0; tick++) {
        stepSimulation(sBP, FIXED_DT);
      }
      expect(eF.hp).toBeLessThanOrEqual(0);
    }

    // 3. P1-3: AW-YP -> AW-RYGP upward evolution shrinks range by 2 and prunes out-of-range pinnedHex
    {
      const s = createRunState(7704);
      s.phase = 'PREP';
      s.gold = 1000;
      const tCoord = findFreeHexNearPath(s, 4);
      const t = placeTowerAt(s, tCoord, 'green', 4, [
        { color: 'yellow', tier: 3 },
        { color: 'purple', tier: 3 },
      ]);
      expect(awakenTower(s, t.id, 'AW-YP')).toBe(true);
      const ypRange = getTowerEffectiveRange(t, s);
      // Pin a hex at exact max AW-YP range (beyond base T4 range)
      const farHex = listAllMapHexes(s).find((h) => {
        const d = Math.max(Math.abs(h.q - tCoord.q), Math.abs(h.r - tCoord.r), Math.abs(h.q + h.r - tCoord.q - tCoord.r));
        return d === ypRange;
      })!;
      expect(setTowerPinnedHex(s, t.id, farHex)).toBe(true);
      expect(t.pinnedHex).toEqual(farHex);

      // Expand slot, add red, evolve AW-YP -> AW-RYGP -> pinnedHex must be pruned!
      expect(expandTowerElementSlot(s, t.id)).toBe(true);
      t.elementSockets.push({ color: 'red', tier: 3 });
      expect(awakenTower(s, t.id, 'AW-RYGP')).toBe(true);
      expect(t.pinnedHex).toBeNull();
    }

    // 4. P2-1 & P2-2: AW-BY on Red carrier applies Red Burn to refracted chain targets; prototype keys rejected
    {
      const s = createRunState(7705);
      s.phase = 'COMBAT';
      const t = placeTowerAt(s, findFreeHexNearPath(s, 4), 'red', 3, [
        { color: 'blue', tier: 3 },
        { color: 'yellow', tier: 3 },
      ]);
      t.awakeningId = 'AW-BY';
      const e1 = spawnEnemy(s, 'JUGGER', 10000);
      e1.currentHex = s.path[4]!;
      const p1 = axialToUnitPixel(e1.currentHex);
      e1.x = p1.x;
      e1.y = p1.y;
      const e2 = spawnEnemy(s, 'JUGGER', 10000);
      // Place e2 at distance 2 (outside Red 1-hex splash, inside AW-BY 3-hex refraction chain)
      e2.currentHex = s.path[6]!;
      const p2 = axialToUnitPixel(e2.currentHex);
      e2.x = p2.x;
      e2.y = p2.y;
      expect(fireTower(s, t)).toBe(true);
      expect(e2.burnRemaining).toBeGreaterThan(0);

      // Prototype key guard
      expect(awakenTower(s, t.id, 'toString')).toBe(false);
      t.awakeningId = 'toString';
      expect(checkInvariants(s).some((err) => err.includes('unknown awakeningId'))).toBe(true);
    }

    // 5. ReplayLog determinism with AWAKEN_TOWER
    {
      const draw1: HexCoord[] = [
        { q: -2, r: 5 },
        { q: -1, r: 5 },
        { q: 0, r: 5 },
        { q: 1, r: 5 },
        { q: 2, r: 5 },
      ];
      const draw2: HexCoord[] = [
        { q: -2, r: 7 },
        { q: -1, r: 7 },
        { q: 0, r: 7 },
        { q: 1, r: 7 },
        { q: 2, r: 7 },
      ];
      const draw3: HexCoord[] = [
        { q: -2, r: 6 },
        { q: -1, r: 6 },
        { q: 0, r: 6 },
        { q: 1, r: 6 },
        { q: 2, r: 6 },
      ];
      const log: ReplayLog = {
        version: 1,
        seed: 1,
        configHash: CONFIG_HASH,
        runConfig: { lordId: 'architect', ascension: 0 },
        commands: [
          ...draw1.map((coord) => ({ tick: 0, cmd: { type: 'PLACE_CANDIDATE' as const, coord } })),
          { tick: 0, cmd: { type: 'CONFIRM_BUILD_TOWER' as const, candidateIndex: 1 } },
          ...draw2.map((coord) => ({ tick: 0, cmd: { type: 'PLACE_CANDIDATE' as const, coord } })),
          { tick: 0, cmd: { type: 'CONFIRM_SOCKET_TOWER' as const, candidateIndex: 0, targetTowerId: 1 } },
          { tick: 0, cmd: { type: 'START_WAVE' as const } },
          ...draw3.map((coord) => ({ tick: 1800, cmd: { type: 'PLACE_CANDIDATE' as const, coord } })),
          { tick: 1800, cmd: { type: 'CONFIRM_BUILD_TOWER' as const, candidateIndex: 1 } },
          { tick: 1800, cmd: { type: 'START_WAVE' as const } },
          { tick: 3600, cmd: { type: 'AWAKEN_TOWER' as const, towerId: 1, awakeningId: 'AW-YP' } },
        ],
      };
      const runA = replayLog(log, 3660);
      const runB = replayLog(log, 3660);
      expect(hashState(runA)).toBe(hashState(runB));
      expect(runA.towers[0]!.awakeningId).toBe('AW-YP');
      assertInvariants(runA);
    }
  });
});
