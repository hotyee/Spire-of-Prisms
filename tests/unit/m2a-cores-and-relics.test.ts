import { describe, expect, it } from 'vitest';
import { dealDamageToEnemy, fireTower, spawnEnemy } from '../../src/core/combat';
import { hexDistance, hexKey, hexNeighbors } from '../../src/core/hex';
import {
  assertInvariants,
  checkInvariants,
  confirmBuildTower,
  createRunState,
  deserializeState,
  designateOverloadTower,
  dispatchCommand,
  equipRuleCore,
  FIXED_DT,
  getMaxPoisonStacks,
  getMaxRuleCoreSockets,
  getPoisonDuration,
  getTowerAttackSpeed,
  hashState,
  listAllMapHexes,
  pickRewardRelic,
  placeCandidate,
  rerollRewardDraft,
  serializeState,
  stepSimulation,
  unequipRuleCore,
} from '../../src/core/simulation';
import type { GameState, GemColor, GemTier, HexCoord, Tower } from '../../src/core/types';

function buildTowerOnMap(
  state: GameState,
  color: GemColor,
  tier: GemTier,
  opts: { matchSecond?: boolean; nearPath?: boolean } = {},
): Tower {
  const pathSet = new Set(state.path.map(hexKey));
  const all = listAllMapHexes(state);
  const ordered = opts.nearPath
    ? [...all].sort((a, b) => {
        const aAdj = hexNeighbors(a).filter((n) => pathSet.has(hexKey(n))).length;
        const bAdj = hexNeighbors(b).filter((n) => pathSet.has(hexKey(n))).length;
        return bAdj - aAdj;
      })
    : all;

  const placed: HexCoord[] = [];
  for (const h of ordered) {
    if (placeCandidate(state, h)) {
      placed.push(h);
      if (placed.length === 5) break;
    }
  }
  expect(placed).toHaveLength(5);

  state.candidates[0]!.color = color;
  state.candidates[0]!.tier = tier;
  for (let i = 1; i < 5; i++) {
    if (opts.matchSecond && i === 1) {
      state.candidates[i]!.color = color;
      state.candidates[i]!.tier = tier;
    } else {
      state.candidates[i]!.color = color === 'red' ? 'blue' : 'red';
      state.candidates[i]!.tier = 1;
    }
  }
  expect(confirmBuildTower(state, 0)).toBe(true);
  return state.towers[state.towers.length - 1]!;
}

describe('Track B M2-A: Retained Rule Cores (RC-11, RC-16)', () => {
  it('RC-11 高壓導電核 arcs 35% damage cross-wall to up to 2 nearby enemies when hitting a shocked target', () => {
    const s = createRunState(201);
    const tower = buildTowerOnMap(s, 'purple', 2, { nearPath: true });
    s.ruleCoreBag.push('RC-11');
    expect(equipRuleCore(s, tower.id, 'RC-11')).toBe(true);

    // Spawn 4 enemies near tower: primary (shocked) + 3 neighbors within 2 hexes
    const targetHex = s.path.find((h) => hexDistance(tower.coord, h) <= 3)!;
    const eMain = spawnEnemy(s, 'GRUNT', 10000);
    eMain.currentHex = targetHex;
    eMain.progress = 10;
    eMain.shockRemaining = 3.0;
    eMain.shockBonus = 0.2;

    const neighbors: Array<ReturnType<typeof spawnEnemy>> = [];
    for (let i = 0; i < 3; i++) {
      const n = spawnEnemy(s, 'GRUNT', 10000);
      n.currentHex = targetHex;
      n.progress = 5 + i; // highest progress should be picked first (i=2, i=1)
      neighbors.push(n);
    }

    s.phase = 'COMBAT';
    expect(fireTower(s, tower)).toBe(true);

    // Primary damaged + top 2 by progress damaged by arc; lowest progress (neighbors[0]) untouched
    expect(eMain.hp).toBeLessThan(10000);
    expect(neighbors[2]!.hp).toBeLessThan(10000);
    expect(neighbors[1]!.hp).toBeLessThan(10000);
    expect(neighbors[0]!.hp).toBe(10000);
    assertInvariants(s);
  });

  it('RC-16 死角孤島核 boosts attack speed by +14% per adjacent path hex (capped at 5)', () => {
    const s = createRunState(205);
    const tower = buildTowerOnMap(s, 'yellow', 1, { nearPath: true });
    const baseSpd = getTowerAttackSpeed(tower, s);

    const pathSet = new Set(s.path.map(hexKey));
    const adjCount = hexNeighbors(tower.coord).filter((n) => pathSet.has(hexKey(n))).length;
    expect(adjCount).toBeGreaterThan(0);

    s.ruleCoreBag.push('RC-16');
    expect(equipRuleCore(s, tower.id, 'RC-16')).toBe(true);
    const boostedSpd = getTowerAttackSpeed(tower, s);
    expect(boostedSpd).toBeCloseTo(baseSpd * (1 + Math.min(5, adjCount) * 0.14), 5);
    assertInvariants(s);
  });
});

describe('Track B M2-A: Retained Relics (RL-08, RL-10..12, RL-15..16) & New Commands', () => {
  it('RL-12 破甲刻刀 extends negative armor floor from -15 to -30', () => {
    const s = createRunState(202);
    const eBase = spawnEnemy(s, 'GRUNT', 10000);
    eBase.baseArmor = 0;
    eBase.shatterAmount = 35;
    eBase.shatterRemaining = 4.0;
    const dmgDefault = dealDamageToEnemy(s, eBase, 100, { sourceTower: null });
    // Clamped at -15 -> 1.15x
    expect(dmgDefault).toBeCloseTo(115, 2);

    // Add RL-12: floor becomes -30 -> 1.30x
    s.relics.push('RL-12');
    const dmgWithRL12 = dealDamageToEnemy(s, eBase, 100, { sourceTower: null });
    expect(dmgWithRL12).toBeCloseTo(130, 2);
    assertInvariants(s);
  });

  it('RL-08 雙生礦脈 grants permanent +15% attack speed to jump-merged towers', () => {
    const s = createRunState(208);
    s.relics.push('RL-08');
    const mergedTower = buildTowerOnMap(s, 'red', 1, { matchSecond: true });
    expect(mergedTower.tier).toBe(2);
    expect(mergedTower.mergeHasteBonus).toBe(0.15);
    expect(getTowerAttackSpeed(mergedTower, s)).toBeCloseTo(0.65 * 1.15, 5);

    const normalTower = buildTowerOnMap(s, 'red', 1, { matchSecond: false });
    expect(normalTower.mergeHasteBonus).toBe(0);
    expect(getTowerAttackSpeed(normalTower, s)).toBeCloseTo(0.65, 5);
    assertInvariants(s);
  });

  it('RL-10 連鎖反應器 triggers iterative shock death explosion across nearby enemies without stack overflow', () => {
    const s = createRunState(210);
    s.relics.push('RL-10');
    const center = s.path[2]!;

    const e1 = spawnEnemy(s, 'GRUNT', 1000);
    e1.currentHex = center;
    e1.shockRemaining = 3.0;
    e1.shockBonus = 0.2;

    const e2 = spawnEnemy(s, 'SWARM', 50); // dies from 10% of 1000 (100 dmg) -> chains to e3!
    e2.currentHex = center;
    e2.baseArmor = 0;

    const e3 = spawnEnemy(s, 'JUGGER', 5000);
    e3.currentHex = center;
    e3.baseArmor = 0;

    dealDamageToEnemy(s, e1, 9999, { sourceTower: null });
    expect(e1.hp).toBeLessThanOrEqual(0);
    expect(e2.hp).toBeLessThanOrEqual(0);
    // e3 took blast from e1 (100) + chain blast from e2 (5) and got Shocked for 2s
    expect(e3.hp).toBeLessThan(4900);
    expect(e3.shockRemaining).toBeGreaterThanOrEqual(2.0);
    expect(e3.shockBonus).toBeGreaterThanOrEqual(0.16);
  });

  it('RL-11 劇毒濃縮瓶 raises poison stack cap from 12 to 20 and shortens duration to 4.0s', () => {
    const s = createRunState(211);
    expect(getMaxPoisonStacks(s)).toBe(12);
    expect(getPoisonDuration(s)).toBe(5.0);

    s.relics.push('RL-11');
    expect(getMaxPoisonStacks(s)).toBe(20);
    expect(getPoisonDuration(s)).toBe(4.0);

    const tower = buildTowerOnMap(s, 'purple', 2, { nearPath: true });
    tower.elementSockets.push({ color: 'green', tier: 1 });
    const targetHex = s.path.find((h) => hexDistance(tower.coord, h) <= 3)!;
    const e = spawnEnemy(s, 'JUGGER', 500000);
    e.currentHex = targetHex;

    for (let i = 0; i < 25; i++) {
      expect(fireTower(s, tower)).toBe(true);
    }
    expect(e.poisonStacks.length).toBe(20);
    expect(e.poisonStacks[0]!.remaining).toBeLessThanOrEqual(4.0);
    assertInvariants(s);
  });

  it('RL-15 菁英獵人 deals +22% damage to elites/bosses and grants 1 reward reroll via REROLL_REWARD', () => {
    const s = createRunState(215);
    const elite = spawnEnemy(s, 'HERALD', 10000);
    elite.baseArmor = 0;
    const baseDmg = dealDamageToEnemy(s, elite, 100, { sourceTower: null });
    expect(baseDmg).toBeCloseTo(100, 2);

    s.relics.push('RL-15');
    const boostedDmg = dealDamageToEnemy(s, elite, 100, { sourceTower: null });
    expect(boostedDmg).toBeCloseTo(122, 2);

    // Reward draft with rerollsLeft = 1 -> REROLL_REWARD replaces unpicked options and decrements rerollsLeft
    s.enemies = [];
    s.phase = 'REWARD';
    s.rewardDraft = {
      source: 'elite',
      ruleCoreOptions: ['RC-01', 'RC-02', 'RC-03'],
      pickedRuleCore: false,
      relicOptions: [],
      pickedRelic: true,
      needsRestChoice: false,
      pickedRest: true,
      nextMapOptions: [],
      pickedNextMapId: null,
      rerollsLeft: 1,
    };
    expect(rerollRewardDraft(s)).toBe(true);
    expect(s.rewardDraft.rerollsLeft).toBe(0);
    expect(s.rewardDraft.ruleCoreOptions).toHaveLength(3);
    expect(s.rewardDraft.ruleCoreOptions.some((id) => !['RC-01', 'RC-02', 'RC-03'].includes(id))).toBe(true);
    expect(dispatchCommand(s, { type: 'REROLL_REWARD' })).toBe(false);
    assertInvariants(s);
  });

  it('RL-16 雙核超載 reduces maxHp by 4, unlocks 2nd core slot on a designated T3+ tower, blocks unsafe re-designation, and survives save/load', () => {
    const s = createRunState(216);
    s.drawsRemainingThisWave = 3;
    const t1 = buildTowerOnMap(s, 'red', 1);
    const t3a = buildTowerOnMap(s, 'purple', 3);
    const t3b = buildTowerOnMap(s, 'blue', 3);

    // Cannot designate without RL-16
    expect(designateOverloadTower(s, t3a.id)).toBe(false);

    // Acquire RL-16 via reward pickup -> maxHp 20 -> 16, hp clamped to 16
    s.phase = 'REWARD';
    s.rewardDraft = {
      source: 'map_clear',
      ruleCoreOptions: ['RC-15'],
      pickedRuleCore: true,
      relicOptions: ['RL-16'],
      pickedRelic: false,
      needsRestChoice: true,
      pickedRest: false,
      nextMapOptions: [],
      pickedNextMapId: null,
      rerollsLeft: 0,
    };
    expect(pickRewardRelic(s, 'RL-16')).toBe(true);
    expect(s.maxHp).toBe(16);
    expect(s.hp).toBe(16);

    s.phase = 'PREP';
    s.rewardDraft = null;
    // Cannot designate T1 tower
    expect(designateOverloadTower(s, t1.id)).toBe(false);
    // Can designate T3 tower
    expect(dispatchCommand(s, { type: 'DESIGNATE_OVERLOAD_TOWER', towerId: t3a.id })).toBe(true);
    expect(s.overloadTowerId).toBe(t3a.id);
    expect(getMaxRuleCoreSockets(t3a, s)).toBe(2);

    // Equip 2 rule cores onto t3a
    s.ruleCoreBag.push('RC-15', 'RC-08');
    expect(equipRuleCore(s, t3a.id, 'RC-15')).toBe(true);
    expect(equipRuleCore(s, t3a.id, 'RC-08')).toBe(true);
    expect(t3a.ruleCoreIds).toEqual(['RC-15', 'RC-08']);
    assertInvariants(s);

    // Cannot re-designate to t3b while t3a still has 2 cores equipped
    expect(designateOverloadTower(s, t3b.id)).toBe(false);
    assertInvariants(s);

    // Save/Load round-trip preserves overloadTowerId & 2-core tower bit-for-bit
    const restored = deserializeState(serializeState(s));
    expect(hashState(restored)).toBe(hashState(s));
    expect(restored.overloadTowerId).toBe(t3a.id);
    expect(checkInvariants(restored)).toEqual([]);

    // Unequip 1 core from t3a -> now re-designating to t3b succeeds cleanly
    expect(unequipRuleCore(s, t3a.id, 'RC-08')).toBe(true);
    expect(designateOverloadTower(s, t3b.id)).toBe(true);
    expect(s.overloadTowerId).toBe(t3b.id);
    expect(getMaxRuleCoreSockets(t3a, s)).toBe(1);
    expect(getMaxRuleCoreSockets(t3b, s)).toBe(2);
    assertInvariants(s);
  });
});

describe('Track B M2-A Gate 4 QA Regressions (P1-1, P1-3, P2-1)', () => {
  it('P1-1a: RL-10 enforces Boss damage cap min(src.maxHp * 0.05, 2000)', () => {
    const s = createRunState(301);
    s.relics.push('RL-10');
    const center = s.path[2]!;

    // Case 1: src.maxHp = 10000 -> 5% = 500 (< 2000). With 0 armor and 1.16x shock -> 580 dmg.
    const src1 = spawnEnemy(s, 'JUGGER', 10000);
    src1.currentHex = center;
    src1.shockRemaining = 3.0;
    src1.shockBonus = 0.2;

    const boss1 = spawnEnemy(s, 'BOSS_STONEHIDE', 50000);
    boss1.currentHex = center;
    boss1.baseArmor = 0;

    dealDamageToEnemy(s, src1, 99999, { sourceTower: null });
    expect(50000 - boss1.hp).toBeCloseTo(500 * 1.16, 2);

    // Case 2: src.maxHp = 100000 -> 5% = 5000, clamped to 2000. With 0 armor & 1.16x shock -> 2320 dmg.
    s.enemies = [];
    const src2 = spawnEnemy(s, 'JUGGER', 100000);
    src2.currentHex = center;
    src2.shockRemaining = 3.0;
    src2.shockBonus = 0.2;

    const boss2 = spawnEnemy(s, 'BOSS_STONEHIDE', 100000);
    boss2.currentHex = center;
    boss2.baseArmor = 0;

    dealDamageToEnemy(s, src2, 999999, { sourceTower: null });
    expect(100000 - boss2.hp).toBeCloseTo(2000 * 1.16, 2);
  });

  it('P1-1b: RL-10 + RC-05 on 1,500 stacked enemies never overflows call stack', () => {
    const s = createRunState(302);
    s.relics.push('RL-10');
    const sniper = buildTowerOnMap(s, 'purple', 3, { nearPath: true });
    s.ruleCoreBag.push('RC-05');
    expect(equipRuleCore(s, sniper.id, 'RC-05')).toBe(true);

    const center = s.path[2]!;
    const lead = spawnEnemy(s, 'JUGGER', 10000);
    lead.hp = 10;
    lead.baseArmor = 0;
    lead.currentHex = center;
    lead.shockRemaining = 3.0;
    lead.shockBonus = 0.2;

    for (let i = 0; i < 1500; i++) {
      const m = spawnEnemy(s, 'SWARM', 20);
      m.baseArmor = 0;
      m.currentHex = center;
    }

    expect(() => dealDamageToEnemy(s, lead, 12, { sourceTower: sniper })).not.toThrow();
    s.enemies = s.enemies.filter((e) => e.hp > 0);
    expect(s.totalKills).toBeGreaterThan(100);
    assertInvariants(s);
  });

  it('P1-3 & P2-1: RC-11 arcs from Green hazard zones and scales arc damage by shapeFalloff on Red outer ring', () => {
    // P1-3: Green tower with RC-11 arcs to neighbor within 2 hexes when hazard hits a shocked enemy
    const sg = createRunState(305);
    const green = buildTowerOnMap(sg, 'green', 2, { nearPath: true });
    sg.ruleCoreBag.push('RC-11');
    expect(equipRuleCore(sg, green.id, 'RC-11')).toBe(true);
    const targetHex = sg.path.find((h) => hexDistance(green.coord, h) <= 3)!;
    const neighborHex = hexNeighbors(targetHex)[0]!;

    sg.phase = 'COMBAT';
    const e1 = spawnEnemy(sg, 'JUGGER', 50000);
    e1.currentHex = targetHex;
    e1.freezeRemaining = 5;
    e1.shockRemaining = 5;
    e1.shockBonus = 0.2;
    e1.progress = 20;

    const e2 = spawnEnemy(sg, 'JUGGER', 50000);
    e2.currentHex = neighborHex;
    e2.freezeRemaining = 5;
    e2.progress = 5;

    for (let i = 0; i < 6; i++) stepSimulation(sg, FIXED_DT);
    expect(e1.hp).toBeLessThan(50000);
    expect(e2.hp).toBeLessThan(50000);
    assertInvariants(sg);

    // P2-1: Red outer ring (0.6x falloff) with RC-11 arcs 35% of outer-ring hit (0.6 * 0.35), not full 1.0 * 0.35
    const sr = createRunState(306);
    const red = buildTowerOnMap(sr, 'red', 1, { nearPath: true });
    sr.ruleCoreBag.push('RC-11');
    expect(equipRuleCore(sr, red.id, 'RC-11')).toBe(true);
    const centerHex = sr.path.find((h) => hexDistance(red.coord, h) <= 3)!;
    const outerHex = hexNeighbors(centerHex)[0]!;
    const farNeighborHex = hexNeighbors(outerHex).find((h) => hexDistance(h, centerHex) === 2)!;

    const cEnemy = spawnEnemy(sr, 'GRUNT', 50000);
    cEnemy.currentHex = centerHex;
    cEnemy.progress = 30;
    cEnemy.baseArmor = 0;
    // Center enemy is NOT shocked -> only outer enemy triggers RC-11 arc!
    const oEnemy = spawnEnemy(sr, 'GRUNT', 50000);
    oEnemy.currentHex = outerHex;
    oEnemy.progress = 10;
    oEnemy.baseArmor = 0;
    oEnemy.shockRemaining = 3.0;
    oEnemy.shockBonus = 0.2;

    const farEnemy = spawnEnemy(sr, 'GRUNT', 50000);
    farEnemy.currentHex = farNeighborHex;
    farEnemy.progress = 25;
    farEnemy.baseArmor = 0;

    expect(fireTower(sr, red)).toBe(true);
    // Red T1 baseDmg = 26, outer falloff = 0.6 -> outer base = 15.6; arc = 15.6 * 0.35 = 5.46 * (1 + red directDmgBonus)
    const farLost = 50000 - farEnemy.hp;
    expect(farLost).toBeGreaterThan(4);
    expect(farLost).toBeLessThan(8); // Without shapeFalloff it would be ~9.6+
    assertInvariants(sr);
  });
});
