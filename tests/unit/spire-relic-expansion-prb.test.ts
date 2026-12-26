import { describe, expect, it } from 'vitest';
import { applySpire2ColorStatus, dealDamageToEnemy, fireTower, spawnEnemy } from '../../src/core/combat';
import { hexKey, hexNeighbors } from '../../src/core/hex';
import { assertInvariants } from '../../src/core/invariants';
import {
  confirmBuildTower,
  countSpire2ActiveStatuses,
  createSpireRunState,
  deserializeState,
  getAvailableSpire2RelicIds,
  getCatalystDotMult,
  getRerollCost,
  getTowerAttackSpeed,
  getTowerEffectiveRange,
  hashState,
  isEnemyFasterThanBaseline,
  serializeState,
  SPIRE2_RELICS,
} from '../../src/core/simulation';
import { stepCombatTick } from '../../src/core/waves';
import type { SchoolId, Tower } from '../../src/core/types';

function makeTower(id: number, color: 'red' | 'yellow' | 'blue', tier: 1 | 2 | 3 | 4 | 5, q: number, r: number): Tower {
  return {
    id,
    coord: { q, r },
    color,
    tier,
    overcharge: 0,
    elementSockets: [],
    ruleCoreIds: [],
    targeting: 'first',
    pinnedDir: null,
    pinnedHex: null,
    cooldown: 0,
    mergeHasteBonus: 0,
    totalDamage: 0,
    kills: 0,
    lastFireAngle: 0,
    lastFireTime: -99,
  };
}

describe('Spire 2.0 PR-B: 12-Relic Pool Expansion (S2R-C13..C20, E04..E05, V04..V05)', () => {
  it('expands total pool to 54 and gives every school 5 school relics and 25 live non-boss relics', () => {
    expect(SPIRE2_RELICS.length).toBe(54);
    expect(SPIRE2_RELICS.filter((r) => r.pool === 'shared').length).toBe(20);
    expect(SPIRE2_RELICS.filter((r) => r.pool === 'boss').length).toBe(4);
    const schools: SchoolId[] = [
      'tinker',
      'ember_mortar',
      'volt_conductor',
      'prism_lens',
      'prism_weaver',
      'sculptor',
    ];
    for (const schoolId of schools) {
      expect(SPIRE2_RELICS.filter((r) => r.pool === 'school' && r.schoolId === schoolId).length).toBe(5);
      const s = createSpireRunState(20261700, { spire2Mode: true, schoolId });
      const live = getAvailableSpire2RelicIds(s, ['shared', 'school']);
      expect(live.length).toBe(25);
    }
  });

  it('applies S2R-C13 (+12% haste with >=1 socket, +1 range with 2 sockets)', () => {
    const s = createSpireRunState(20261701, { spire2Mode: true, schoolId: 'tinker' });
    const t = makeTower(1, 'red', 4, 8, 8);
    s.towers.push(t);
    const baseSpd = getTowerAttackSpeed(t, s);
    const baseRng = getTowerEffectiveRange(t, s);

    s.relics.push('S2R-C13');
    expect(getTowerAttackSpeed(t, s)).toBeCloseTo(baseSpd);
    expect(getTowerEffectiveRange(t, s)).toBe(baseRng);

    t.elementSockets.push({ color: 'blue', tier: 1 });
    expect(getTowerAttackSpeed(t, s)).toBeGreaterThan(baseSpd * 1.1);
    expect(getTowerEffectiveRange(t, s)).toBe(baseRng);

    t.elementSockets.push({ color: 'yellow', tier: 1 });
    expect(getTowerEffectiveRange(t, s)).toBe(baseRng + 1);
  });

  it('applies S2R-C14 (dist >= 4 +16%), S2R-C16 (execute wedge), and S2R-C19 (faster than baseline +18%)', () => {
    const base = createSpireRunState(20261702, { spire2Mode: true, schoolId: 'tinker' });
    const t = makeTower(1, 'blue', 2, 5, 5);
    base.towers.push(t);
    const farHex = { q: 9, r: 5 };
    const eBase = spawnEnemy(base, 'GRUNT', 1000, {
      x: 0,
      y: 0,
      path: [farHex],
      pathIndex: 0,
      progress: 0,
      currentHex: farHex,
    });
    const dmgBase = dealDamageToEnemy(base, eBase, 100, { sourceTower: t, isTrueDamage: true });

    // C14 at distance 4
    const s14 = createSpireRunState(20261702, { spire2Mode: true, schoolId: 'tinker' });
    s14.relics.push('S2R-C14');
    s14.towers.push(t);
    const e14 = spawnEnemy(s14, 'GRUNT', 1000, {
      x: 0,
      y: 0,
      path: [farHex],
      pathIndex: 0,
      progress: 0,
      currentHex: farHex,
    });
    const dmg14 = dealDamageToEnemy(s14, e14, 100, { sourceTower: t, isTrueDamage: true });
    expect(dmg14).toBeCloseTo(dmgBase * 1.16, 1);

    // C16 execute wedge: normal <30% HP -> +20%, Boss <20% HP -> +15%
    const s16 = createSpireRunState(20261702, { spire2Mode: true, schoolId: 'tinker' });
    s16.relics.push('S2R-C16');
    const eLow = spawnEnemy(s16, 'GRUNT', 1000, {
      x: 0,
      y: 0,
      path: [farHex],
      pathIndex: 0,
      progress: 0,
      currentHex: farHex,
    });
    eLow.hp = 250;
    expect(dealDamageToEnemy(s16, eLow, 100, { sourceTower: t, isTrueDamage: true })).toBeCloseTo(dmgBase * 1.2, 1);

    const boss = spawnEnemy(s16, 'BOSS_STONEHIDE', 10000, {
      x: 0,
      y: 0,
      path: [farHex],
      pathIndex: 0,
      progress: 0,
      currentHex: farHex,
    });
    boss.hp = 1500;
    expect(dealDamageToEnemy(s16, boss, 100, { sourceTower: t, isTrueDamage: true })).toBeCloseTo(dmgBase * 1.15, 1);

    // C19 faster than baseline
    const s19 = createSpireRunState(20261702, { spire2Mode: true, schoolId: 'tinker' });
    s19.relics.push('S2R-C19');
    const swarm = spawnEnemy(s19, 'SWARM', 1000, {
      x: 0,
      y: 0,
      path: [farHex],
      pathIndex: 0,
      progress: 0,
      currentHex: farHex,
    });
    expect(isEnemyFasterThanBaseline(eBase)).toBe(false);
    expect(isEnemyFasterThanBaseline(swarm)).toBe(true);
    expect(dealDamageToEnemy(s19, swarm, 100, { sourceTower: t, isTrueDamage: true })).toBeCloseTo(dmgBase * 1.18, 1);
  });

  it('applies S2R-C15 (+25% burn/poison DoT when >= 2 active statuses)', () => {
    const s = createSpireRunState(20261703, { spire2Mode: true, schoolId: 'tinker' });
    s.relics.push('S2R-C15');
    s.phase = 'COMBAT';
    const e = spawnEnemy(s, 'GRUNT', 10000);
    e.burnRemaining = 3.0;
    e.burnDps = 100;
    expect(countSpire2ActiveStatuses(e)).toBe(1);
    expect(getCatalystDotMult(s, e)).toBe(1.0);

    e.chillRemaining = 2.0;
    e.chillRatio = 0.2;
    e.poisonStacks.push({ dps: 100, remaining: 3.0 });
    expect(countSpire2ActiveStatuses(e)).toBe(3);
    expect(getCatalystDotMult(s, e)).toBe(1.25);

    const hpBefore = e.hp;
    stepCombatTick(s, 0.1);
    expect(hpBefore - e.hp).toBeGreaterThan(22); // ~200 * 0.1 * 1.25 (minus minor armor on burn)
  });

  it('applies S2R-C17 (slow target & 1-ring allies on shield break or shatter)', () => {
    const s = createSpireRunState(20261704, { spire2Mode: true, schoolId: 'tinker' });
    s.relics.push('S2R-C17');
    const center = s.path[5]!;
    const adj = hexNeighbors(center)[0]!;
    const e1 = spawnEnemy(s, 'AEGIS', 1000, { x: 0, y: 0, path: [center], pathIndex: 0, progress: 0, currentHex: center });
    const e2 = spawnEnemy(s, 'GRUNT', 1000, { x: 0, y: 0, path: [adj], pathIndex: 0, progress: 0, currentHex: adj });
    e1.shieldHp = 10;
    dealDamageToEnemy(s, e1, 100, { sourceTower: null, isTrueDamage: true });
    expect(e1.chillRatio).toBeGreaterThanOrEqual(0.2);
    expect(e2.chillRatio).toBeGreaterThanOrEqual(0.2);
    expect(e2.chillRemaining).toBeCloseTo(2.0, 1);

    // Also triggers on purple shatter status
    const e3 = spawnEnemy(s, 'GRUNT', 1000, { x: 0, y: 0, path: [center], pathIndex: 0, progress: 0, currentHex: center });
    const purpleTower = makeTower(2, 'red', 3, center.q, center.r);
    purpleTower.elementSockets.push({ color: 'blue', tier: 1 });
    applySpire2ColorStatus(s, purpleTower, e3, 50);
    expect(e3.chillRatio).toBeGreaterThanOrEqual(0.2);
    expect(e3.chillRemaining).toBeCloseTo(2.0, 1);
  });

  it('applies S2R-C18 (waives lock surcharge) and S2R-C20 (+12% merge haste & +1 HP)', () => {
    const s = createSpireRunState(20261705, { spire2Mode: true, schoolId: 'tinker' });
    s.phase = 'PLACE_5';
    s.hp = 10;
    s.maxHp = 15;
    s.candidates = [0, 1, 2, 3, 4].map((i) => ({
      index: i,
      coord: s.path[2 + i]!,
      color: i < 2 ? 'red' : 'blue',
      tier: 1,
      locked: i < 2,
    }));
    const costWithout = getRerollCost(s);
    s.relics.push('S2R-C18', 'S2R-C20');
    expect(getRerollCost(s)).toBe(costWithout - 24);

    expect(confirmBuildTower(s, 0, false)).toBe(true);
    expect(s.towers[0]!.mergeHasteBonus).toBeCloseTo(0.12);
    expect(s.hp).toBe(11);
  });

  it('applies S2R-E04 (fuse burn) and S2R-E05 (ash slow) on ember_crucible blasts', () => {
    const s = createSpireRunState(20261706, { spire2Mode: true, schoolId: 'ember_mortar' });
    s.relics.push('S2R-E04', 'S2R-E05');
    s.phase = 'COMBAT';
    const crucibleHex = s.path[4]!;
    const targetHex = s.path[5]!;
    const towerHex = s.path[3]!;
    s.tiles[hexKey(crucibleHex)] = 'ember_crucible';
    s.tiles[hexKey(towerHex)] = 'tower';
    const rTower = makeTower(1, 'red', 2, towerHex.q, towerHex.r);
    s.towers.push(rTower);
    const grunt = spawnEnemy(s, 'GRUNT', 5000, {
      x: 0,
      y: 0,
      path: [targetHex],
      pathIndex: 0,
      progress: 0,
      currentHex: targetHex,
    });
    expect(fireTower(s, rTower)).toBe(true);
    expect(grunt.burnRemaining).toBeCloseTo(3.0, 1);
    expect(grunt.burnDps).toBeGreaterThan(0);
    expect(grunt.chillRatio).toBeGreaterThanOrEqual(0.2);
    expect(grunt.chillRemaining).toBeCloseTo(1.5, 1);
  });

  it('applies S2R-V04 (ion aftershock stun on relayed hits) and S2R-V05 (+16% yellow haste near arc_pylon)', () => {
    const s = createSpireRunState(20261707, { spire2Mode: true, schoolId: 'volt_conductor' });
    s.phase = 'COMBAT';
    const towerHex = { q: 6, r: 6 };
    const pylonHex = { q: 8, r: 6 }; // distance 2 from tower
    const enemyHex = { q: 11, r: 6 }; // distance 5 from tower (> range 4), distance 3 from pylon
    s.tiles[hexKey(towerHex)] = 'tower';
    const yTower = makeTower(1, 'yellow', 1, towerHex.q, towerHex.r);
    s.towers.push(yTower);
    const baseSpd = getTowerAttackSpeed(yTower, s);

    s.tiles[hexKey(pylonHex)] = 'arc_pylon';
    s.relics.push('S2R-V04', 'S2R-V05');
    expect(getTowerAttackSpeed(yTower, s)).toBeGreaterThan(baseSpd * 1.14);

    const grunt = spawnEnemy(s, 'GRUNT', 5000, {
      x: 0,
      y: 0,
      path: [enemyHex],
      pathIndex: 0,
      progress: 0,
      currentHex: enemyHex,
    });
    expect(fireTower(s, yTower)).toBe(true);
    expect(grunt.stunRemaining ?? 0).toBeGreaterThan(0.12);

    const restored = deserializeState(serializeState(s));
    expect(hashState(restored)).toBe(hashState(s));
    assertInvariants(restored);
  });
});
