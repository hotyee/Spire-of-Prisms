import { describe, expect, it } from 'vitest';
import {
  SCHOOL_IDS,
  createSpireRunState,
  getSchoolTowerDamageMult,
  getTowerAttackSpeed,
  getTowerEffectiveRange,
  normalizeSchoolId,
  SPIRE2_RELICS,
} from '../../src/core/simulation';
import {
  getPrismWeaverNeighborRefractCount,
  getPrismWeaverRefractionProcMult,
  isTowerCrossColorRefracted,
} from '../../src/core/schools';
import { equipElementSocketFromBag } from '../../src/core/build';
import type { Tower } from '../../src/core/types';

function makeTower(
  id: number,
  q: number,
  r: number,
  color: Tower['color'],
  tier: Tower['tier'],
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
    lastFireTime: -10,
    cooldown: 0,
    mergeHasteBonus: 0,
    lastFireAngle: 0,
    totalDamage: 0,
    kills: 0,
    slotLimitBroken: false,
    masteryLevel: 0,
    awakeningId: null,
    awakeningAttackCounter: 0,
  };
}

describe('School: prism_weaver (折光調色師)', () => {
  it('registers prism_weaver in active SCHOOL_IDS with 5 relics', () => {
    expect(SCHOOL_IDS).toContain('prism_weaver');
    expect(normalizeSchoolId('gambler')).toBe('prism_weaver');
    expect(normalizeSchoolId('prism_weaver')).toBe('prism_weaver');
    expect(SPIRE2_RELICS.filter((r) => r.schoolId === 'prism_weaver')).toHaveLength(5);
  });

  it('grants 2 distinct T1 primary support gems on run start', () => {
    const s = createSpireRunState(20262001, { schoolId: 'prism_weaver' });
    expect(s.schoolId).toBe('prism_weaver');
    expect(s.gemBag.map((g) => `${g.color}:${g.tier}`)).toEqual(['yellow:1', 'blue:1']);
  });

  it('penalizes mono-color towers (-20%) and buffs neighbors of cross-color refracted towers', () => {
    const s = createSpireRunState(20262002, { schoolId: 'prism_weaver' });
    const c = s.map.start;
    const mono = makeTower(1, c.q, c.r, 'red', 3, []);
    const refracted = makeTower(2, c.q + 1, c.r, 'yellow', 3, [{ color: 'blue', tier: 1 }]);
    s.towers.push(mono, refracted);

    expect(isTowerCrossColorRefracted(mono)).toBe(false);
    expect(isTowerCrossColorRefracted(refracted)).toBe(true);
    expect(getPrismWeaverNeighborRefractCount(s, mono)).toBe(1);
    expect(getSchoolTowerDamageMult(s, mono)).toBeCloseTo(0.8 * 1.12, 4);
    expect(getSchoolTowerDamageMult(s, refracted)).toBeCloseTo(1, 4);

    // S2R-P01 boosts aura to +18% dmg / +10% haste
    const baseSpd = getTowerAttackSpeed(mono, s);
    s.relics.push('S2R-P01');
    expect(getSchoolTowerDamageMult(s, mono)).toBeCloseTo(0.8 * 1.18, 4);
    expect(getTowerAttackSpeed(mono, s)).toBeGreaterThan(baseSpd);
  });

  it('wires S2R-P02, S2R-P03, S2R-P04, and S2R-P05 cleanly', () => {
    const s = createSpireRunState(20262003, { schoolId: 'prism_weaver' });
    const c = s.map.start;
    const t1 = makeTower(1, c.q, c.r, 'red', 3, [{ color: 'yellow', tier: 2 }]);
    const white = makeTower(2, c.q + 1, c.r, 'blue', 4, [
      { color: 'red', tier: 2 },
      { color: 'yellow', tier: 2 },
    ]);
    s.towers.push(t1, white);

    // S2R-P02: white prism neighbor gains +1 range
    const r0 = getTowerEffectiveRange(t1, s);
    s.relics.push('S2R-P02');
    expect(getTowerEffectiveRange(t1, s)).toBe(r0 + 1);

    // S2R-P03: >=2 distinct refraction forms -> additive +22% dmg (1.12 + 0.22 = 1.34)
    const d0 = getSchoolTowerDamageMult(s, t1);
    expect(d0).toBeCloseTo(1.12, 4);
    s.relics.push('S2R-P03');
    expect(getSchoolTowerDamageMult(s, t1)).toBeCloseTo(1.34, 4);

    // S2R-P04: refraction proc mult 1.25 -> 1.50
    expect(getPrismWeaverRefractionProcMult(s)).toBeCloseTo(1.25, 4);
    s.relics.push('S2R-P04');
    expect(getPrismWeaverRefractionProcMult(s)).toBeCloseTo(1.5, 4);

    // S2R-P05: real cross-color shift grants +10G, max once per tower per floor, no payout on redundant color, max 3/floor
    s.relics.push('S2R-P05');
    s.gemBag = [{ color: 'blue', tier: 1 }];
    const gold0 = s.gold;
    expect(equipElementSocketFromBag(s, t1.id, 0)).toBe(true);
    expect(s.gold).toBe(gold0 + 10);

    // Repeating on the same tower (even shifting form/colors) must NOT pay out again this floor
    s.gemBag = [{ color: 'yellow', tier: 1 }];
    expect(equipElementSocketFromBag(s, t1.id, 0, 1)).toBe(true);
    expect(s.gold).toBe(gold0 + 10);

    // Redundant off-color socket into an already white_prism tower must NOT pay out
    s.gemBag = [{ color: 'red', tier: 1 }];
    expect(equipElementSocketFromBag(s, white.id, 0, 0)).toBe(true);
    expect(s.gold).toBe(gold0 + 10);

    // Distinct towers introducing a new color pay out up to the global 3/floor cap (+30G total)
    const t3 = makeTower(3, c.q - 1, c.r, 'red', 3, []);
    const t4 = makeTower(4, c.q, c.r + 1, 'yellow', 3, []);
    const t5 = makeTower(5, c.q, c.r - 1, 'blue', 3, []);
    s.towers.push(t3, t4, t5);
    s.gemBag = [{ color: 'yellow', tier: 1 }];
    expect(equipElementSocketFromBag(s, t3.id, 0)).toBe(true);
    expect(s.gold).toBe(gold0 + 20);
    s.gemBag = [{ color: 'blue', tier: 1 }];
    expect(equipElementSocketFromBag(s, t4.id, 0)).toBe(true);
    expect(s.gold).toBe(gold0 + 30);
    s.gemBag = [{ color: 'red', tier: 1 }];
    expect(equipElementSocketFromBag(s, t5.id, 0)).toBe(true);
    expect(s.gold).toBe(gold0 + 30); // capped at 3 triggers/floor
  });
});
