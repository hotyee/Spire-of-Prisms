import { describe, expect, it } from 'vitest';
import {
  SCHOOL_IDS,
  createSpireRunState,
  getSchoolTowerDamageMult,
  getTowerAttackSpeed,
  getTowerEffectiveRange,
  normalizeSchoolId,
  resolveSpire2EventChoice,
  SPIRE2_RELICS,
  SPIRE2_EVENTS_BY_ID,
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
  it('registers prism_weaver in active SCHOOL_IDS and maps legacy resonance safely', () => {
    expect(SCHOOL_IDS).toContain('prism_weaver');
    expect(normalizeSchoolId('resonance')).toBe('prism_weaver');
    expect(normalizeSchoolId('gambler')).toBe('prism_weaver');
    expect(normalizeSchoolId('prism_weaver')).toBe('prism_weaver');
    expect(SPIRE2_RELICS.filter((r) => r.schoolId === 'prism_weaver')).toHaveLength(5);
    expect(SPIRE2_EVENTS_BY_ID.s2e_prism_atelier).toBeDefined();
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
    expect(getSchoolTowerDamageMult(s, mono)).toBeCloseTo(0.8 * 1.18, 4);
    expect(getSchoolTowerDamageMult(s, refracted)).toBeCloseTo(1, 4);

    // S2R-P01 boosts aura to +28% dmg / +16% haste
    const baseSpd = getTowerAttackSpeed(mono, s);
    s.relics.push('S2R-P01');
    expect(getSchoolTowerDamageMult(s, mono)).toBeCloseTo(0.8 * 1.28, 4);
    expect(getTowerAttackSpeed(mono, s)).toBeGreaterThan(baseSpd);
  });

  it('wires S2R-P02, S2R-P03, S2R-P04, S2R-P05, and s2e_prism_atelier event cleanly', () => {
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

    // S2R-P03: >=2 distinct refraction forms -> +22% dmg
    const d0 = getSchoolTowerDamageMult(s, t1);
    s.relics.push('S2R-P03');
    expect(getSchoolTowerDamageMult(s, t1)).toBeCloseTo(d0 * 1.22, 4);

    // S2R-P04: refraction proc mult 1.25 -> 1.50
    expect(getPrismWeaverRefractionProcMult(s)).toBeCloseTo(1.25, 4);
    s.relics.push('S2R-P04');
    expect(getPrismWeaverRefractionProcMult(s)).toBeCloseTo(1.5, 4);

    // S2R-P05: cross-color socket from bag grants +10G (max 3/wave)
    s.relics.push('S2R-P05');
    s.gemBag = [{ color: 'blue', tier: 1 }];
    const gold0 = s.gold;
    expect(equipElementSocketFromBag(s, t1.id, 0)).toBe(true);
    expect(s.gold).toBe(gold0 + 10);

    // s2e_prism_atelier option 0: +2 T2 primaries
    const bag0 = s.gemBag.length;
    s.spire!.pendingSpire2EventId = 's2e_prism_atelier';
    expect(resolveSpire2EventChoice(s, 's2e_prism_atelier', 0)).toBe(true);
    expect(s.gemBag.length).toBe(bag0 + 2);

    // s2e_prism_atelier option 1: upgrade lowest-tier tower
    s.spire!.pendingSpire2EventId = 's2e_prism_atelier';
    expect(resolveSpire2EventChoice(s, 's2e_prism_atelier', 1)).toBe(true);
    expect(t1.tier).toBe(4);
  });
});
