import { describe, expect, it } from 'vitest';
import { applySpire2ColorStatus, dealDamageToEnemy, getTowerColorStatusValues, spawnEnemy } from '../../src/core/combat';
import { GEM_SPECS } from '../../src/core/data';
import { hexKey, hexNeighbors } from '../../src/core/hex';
import { assertInvariants } from '../../src/core/invariants';
import {
  createSpireRunState,
  deserializeState,
  getSchoolChassisDamageMult,
  getSchoolRelicDamageBonus,
  getTowerAdditiveDamageBonus,
  getTowerAttackSpeed,
  getTowerUnifiedBaseDamage,
  hashState,
  serializeState,
} from '../../src/core/simulation';
import type { Tower } from '../../src/core/types';

function makeTower(
  id: number,
  color: 'red' | 'yellow' | 'blue',
  tier: 1 | 2 | 3 | 4 | 5,
  q: number,
  r: number,
  sockets: Tower['elementSockets'] = [],
): Tower {
  return {
    id,
    coord: { q, r },
    color,
    tier,
    overcharge: 0,
    elementSockets: sockets,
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

describe('Spire 2.0 M1 + M3: Unified Additive Damage Bucket & White Prism / Aura Convergence', () => {
  it('M1: unifies B2 panel bonuses and B3 relic/aura bonuses into a single additive bucket (zero compounding)', () => {
    const s = createSpireRunState(20261801, { spire2Mode: true, schoolId: 'prism_weaver' });
    s.relics.push('S2R-C03', 'S2R-C05', 'S2R-C12', 'S2R-P01', 'S2R-P03');
    s.gold = 200; // C05: +16%
    s.path = Array.from({ length: 60 }, (_, i) => ({ q: 10, r: i })); // C03: +24%

    // Pick an outer-ring hex for S2R-C12 (+25%)
    const outer = s.map.goal;
    const adj = hexNeighbors(outer).filter((h) => s.tiles[hexKey(h)] !== undefined && s.tiles[hexKey(h)] !== 'void');
    expect(adj.length).toBeGreaterThanOrEqual(2);

    const t = makeTower(1, 'red', 4, outer.q, outer.r, [{ color: 'yellow', tier: 2 }]);
    const n1 = makeTower(2, 'blue', 4, adj[0]!.q, adj[0]!.r, [{ color: 'red', tier: 2 }]);
    const n2 = makeTower(3, 'yellow', 4, adj[1]!.q, adj[1]!.r, [{ color: 'blue', tier: 2 }]);
    s.tiles[hexKey(outer)] = 'tower';
    s.tiles[hexKey(adj[0]!)] = 'tower';
    s.tiles[hexKey(adj[1]!)] = 'tower';
    s.slates = { [hexKey(outer)]: 'slate_axis' }; // 2 adj towers -> +30%
    s.towers.push(t, n1, n2);

    const panelBonus = getTowerAdditiveDamageBonus(t, s);
    const schoolBonus = getSchoolRelicDamageBonus(s, t);
    expect(panelBonus).toBeCloseTo(0.3 + 0.25, 4); // slate_axis (2*15%) + C12 (25%)
    expect(schoolBonus).toBeCloseTo(0.24 + 0.16 + 0.36 + 0.22, 4); // C03 + C05 + P01(2*18%) + P03(22%)

    const raw = GEM_SPECS.red.baseDamage[3]!;
    const expectedUnified = raw * (1 + panelBonus + schoolBonus);
    expect(getSchoolChassisDamageMult(s, t)).toBe(1);
    expect(getTowerUnifiedBaseDamage(s, t)).toBeCloseTo(expectedUnified, 4);

    // Strictly lower than old multiplicative B2 * B3 compounding
    const oldCompounded = raw * (1 + 0.3) * (1 + 0.25) * 1.24 * 1.16 * 1.36 * 1.22;
    expect(getTowerUnifiedBaseDamage(s, t)).toBeLessThan(oldCompounded * 0.8);
  });

  it('M1: applies S2R-C11 (+18% vs Elite/Boss) additively inside dealDamageToEnemy relicBonus', () => {
    const s = createSpireRunState(20261802, { spire2Mode: true, schoolId: 'tinker' });
    s.relics.push('S2R-C11', 'S2R-C14'); // +18% elite/boss + +16% dist>=4
    const t = makeTower(1, 'blue', 2, 5, 5);
    const farHex = { q: 9, r: 5 };
    const elite = spawnEnemy(s, 'HERALD', 10000, {
      x: 0,
      y: 0,
      path: [farHex],
      pathIndex: 0,
      progress: 0,
      currentHex: farHex,
    });
    const dealt = dealDamageToEnemy(s, elite, 100, { sourceTower: t, isTrueDamage: true, critChance: 0 });
    // Additive: 100 * (1 + 0.18 + 0.16) = 134 (not 100 * 1.18 * 1.16 = 136.88)
    expect(dealt).toBeCloseTo(134, 4);
  });

  it('M3: scales all 6 white_prism status strengths to 70% of equal-totalTier pure/secondary towers', () => {
    const s = createSpireRunState(20261803, { spire2Mode: true, schoolId: 'tinker' });
    const white = makeTower(1, 'red', 4, 6, 6, [
      { color: 'yellow', tier: 2 },
      { color: 'blue', tier: 2 },
    ]); // totalTier = 8
    const orange = makeTower(2, 'red', 4, 7, 6, [
      { color: 'yellow', tier: 4 },
    ]); // totalTier = 8
    const red = makeTower(3, 'red', 4, 8, 6, [{ color: 'red', tier: 4 }]); // totalTier = 8

    const vw = getTowerColorStatusValues(white, s);
    const vo = getTowerColorStatusValues(orange, s);
    const vr = getTowerColorStatusValues(red, s);

    expect(vw.activeKey).toBe('white_prism');
    expect(vw.burnTotalRatio).toBeCloseTo(vr.burnTotalRatio * 0.7, 4);
    expect(vw.stunDurationSec).toBeCloseTo(vo.stunDurationSec * 0.7, 4);
    expect(vw.chillRatio).toBeCloseTo(vo.chillRatio * 0.7, 4);
    expect(vw.vulnBonus).toBeCloseTo(vo.vulnBonus * 0.7, 4);
    expect(vw.shatterAmount).toBeCloseTo(vo.shatterAmount * 0.7, 4);
    expect(vw.poisonDpsRatio).toBeCloseTo(vo.poisonDpsRatio * 0.7, 4);
  });

  it('M3: converges prism_weaver neighbor aura to +12%/+6% (S2R-P01: +18%/+10%) and preserves shared timers', () => {
    const s = createSpireRunState(20261804, { spire2Mode: true, schoolId: 'prism_weaver' });
    const c = { q: 7, r: 7 };
    const mono = makeTower(1, 'red', 3, c.q, c.r, []);
    const adj1 = makeTower(2, 'yellow', 3, c.q + 1, c.r, [{ color: 'blue', tier: 1 }]);
    const adj2 = makeTower(3, 'blue', 3, c.q - 1, c.r, [{ color: 'red', tier: 1 }]);
    const adj3 = makeTower(4, 'red', 3, c.q, c.r + 1, [{ color: 'yellow', tier: 1 }]);
    const adj4 = makeTower(5, 'yellow', 3, c.q, c.r - 1, [{ color: 'red', tier: 1 }]);
    const testTowers = [mono, adj1, adj2, adj3, adj4];
    for (const tw of testTowers) {
      s.tiles[hexKey(tw.coord)] = 'tower';
    }
    s.towers.push(...testTowers);

    // Base cap 3 neighbors: +36% dmg, +18% haste
    expect(getSchoolRelicDamageBonus(s, mono)).toBeCloseTo(0.36, 4);
    expect(getTowerAttackSpeed(mono, s)).toBeCloseTo(GEM_SPECS.red.attackSpeed * (1 + 0.18), 4);

    // S2R-P01 cap 3 neighbors: +54% dmg, +30% haste
    s.relics.push('S2R-P01');
    expect(getSchoolRelicDamageBonus(s, mono)).toBeCloseTo(0.54, 4);
    expect(getTowerAttackSpeed(mono, s)).toBeCloseTo(GEM_SPECS.red.attackSpeed * (1 + 0.3), 4);

    // Shared status timer preserved: weak orange refreshes strong orange vuln timer without overwriting magnitude
    const e = spawnEnemy(s, 'GRUNT', 5000);
    e.vulnBonus = 0.5;
    e.vulnRemaining = 1.0;
    const weakOrange = makeTower(6, 'red', 3, 6, 6, [{ color: 'yellow', tier: 1 }]);
    applySpire2ColorStatus(s, weakOrange, e, 50);
    expect(e.vulnBonus).toBeCloseTo(0.5, 4);
    expect(e.vulnRemaining).toBeCloseTo(3.5, 4);

    const restored = deserializeState(serializeState(s));
    expect(hashState(restored)).toBe(hashState(s));
    assertInvariants(restored);
  });
});
