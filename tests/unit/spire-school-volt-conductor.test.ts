import { describe, expect, it } from 'vitest';
import { fireTower, spawnEnemy } from '../../src/core/combat';
import { axialToUnitPixel, hexDistance, hexKey, hexNeighbors } from '../../src/core/hex';
import {
  VOLT_CONDUCTOR_MAX_PYLON_HOPS,
  VOLT_CONDUCTOR_NON_YELLOW_MULT,
  VOLT_CONDUCTOR_PYLON_BONUS,
  VOLT_CONDUCTOR_PYLON_RANGE,
  VOLT_CONDUCTOR_YELLOW_WEIGHT_MULT,
  applyTerraformCard,
  applyVoltConductorActBonus,
  assertInvariants,
  canPlaceTerraformCard,
  createSpireRunState,
  createTerraformCard,
  deserializeState,
  dispatchCommand,
  getSchoolTowerDamageMult,
  getTowerCoveragePreview,
  getTowerEffectiveRange,
  hashState,
  rerollCandidates,
  resolveSpire2EventChoice,
  serializeState,
} from '../../src/core/simulation';
import type { GameState, HexCoord, Tower } from '../../src/core/types';

function makeTower(state: GameState, coord: HexCoord, color: Tower['color'], tier: Tower['tier'] = 2): Tower {
  const t: Tower = {
    id: state.nextEntityId++,
    coord: { ...coord },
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
  state.towers.push(t);
  state.tiles[hexKey(coord)] = 'tower';
  return t;
}

function findAdjacentEmptyPair(state: GameState): [HexCoord, HexCoord] {
  for (const [k, v] of Object.entries(state.tiles)) {
    if (v !== 'empty') continue;
    const [q, r] = k.split(',').map(Number);
    const a = { q: q!, r: r! };
    for (const b of hexNeighbors(a)) {
      if (state.tiles[hexKey(b)] === 'empty') return [a, b];
    }
  }
  throw new Error('No adjacent empty pair found');
}

describe('Spire School: volt_conductor (雷脈導師)', () => {
  it('grants 2 arc_pylon cards at run start and boosts yellow candidate weight (x2)', () => {
    const volt = createSpireRunState(42, { spire2Mode: true, schoolId: 'volt_conductor' });
    const tinker = createSpireRunState(42, { spire2Mode: true, schoolId: 'tinker' });
    expect(VOLT_CONDUCTOR_YELLOW_WEIGHT_MULT).toBe(2.0);
    expect(volt.gemBag).toHaveLength(0);
    expect(volt.spire!.terraformHand.filter((c) => c.kind === 'arc_pylon')).toHaveLength(2);

    const sampleYellow = (s: GameState) => {
      s.phase = 'PLACE_5';
      s.gold = 99999;
      s.candidates = Array.from({ length: 5 }, (_, idx) => ({
        index: idx,
        coord: { q: 3 + idx, r: 4 },
        color: 'red' as const,
        tier: 1 as const,
      }));
      let yellow = 0;
      let total = 0;
      for (let i = 0; i < 60; i++) {
        expect(rerollCandidates(s)).toBe(true);
        for (const c of s.candidates) {
          total++;
          if (c.color === 'yellow') yellow++;
        }
      }
      return { yellow, total };
    };

    const v = sampleYellow(volt);
    const t = sampleYellow(tinker);
    expect(v.yellow / v.total).toBeGreaterThan(0.42);
    expect(v.yellow).toBeGreaterThan(t.yellow + 20);
  });

  it('grants +1 arc_pylon on Act expansion (+2 with S2R-V03)', () => {
    const s = createSpireRunState(7, { spire2Mode: true, schoolId: 'volt_conductor' });
    const before = s.spire!.terraformHand.filter((c) => c.kind === 'arc_pylon').length;
    applyVoltConductorActBonus(s);
    expect(s.spire!.terraformHand.filter((c) => c.kind === 'arc_pylon')).toHaveLength(before + 1);

    s.relics.push('S2R-V03');
    applyVoltConductorActBonus(s);
    expect(s.spire!.terraformHand.filter((c) => c.kind === 'arc_pylon')).toHaveLength(before + 3);
  });

  it('places and freely moves arc_pylon during PREP with bit-exact save/load', () => {
    const s = createSpireRunState(11, { spire2Mode: true, schoolId: 'volt_conductor' });
    s.phase = 'PREP';
    const card = s.spire!.terraformHand.find((c) => c.kind === 'arc_pylon')!;
    const [a, b] = findAdjacentEmptyPair(s);

    expect(canPlaceTerraformCard(s, card.uid, a).valid).toBe(true);
    expect(applyTerraformCard(s, card.uid, a)).toBe(true);
    expect(s.tiles[hexKey(a)]).toBe('arc_pylon');

    expect(dispatchCommand(s, { type: 'MOVE_SCHOOL_FIXTURE', from: a, to: b })).toBe(true);
    expect(s.tiles[hexKey(a)]).toBe('empty');
    expect(s.tiles[hexKey(b)]).toBe('arc_pylon');

    s.phase = 'COMBAT';
    expect(dispatchCommand(s, { type: 'MOVE_SCHOOL_FIXTURE', from: b, to: a })).toBe(false);

    s.phase = 'PREP';
    assertInvariants(s);
    const restored = deserializeState(serializeState(s));
    expect(hashState(restored)).toBe(hashState(s));
  });

  it('applies 0.75x damage penalty to non-yellow main towers only', () => {
    const s = createSpireRunState(19, { spire2Mode: true, schoolId: 'volt_conductor' });
    const [a] = findAdjacentEmptyPair(s);
    expect(getSchoolTowerDamageMult(s, makeTower(s, a, 'yellow'))).toBe(1);
    const [b, c] = findAdjacentEmptyPair(s);
    expect(getSchoolTowerDamageMult(s, makeTower(s, b, 'red'))).toBe(VOLT_CONDUCTOR_NON_YELLOW_MULT);
    expect(getSchoolTowerDamageMult(s, makeTower(s, c, 'blue'))).toBe(VOLT_CONDUCTOR_NON_YELLOW_MULT);
  });

  it('relays yellow arcs through arc_pylon, extends range, resets decay, boosts dmg, and stays school-isolated', () => {
    expect(VOLT_CONDUCTOR_PYLON_BONUS).toBe(0.15);
    expect(VOLT_CONDUCTOR_PYLON_RANGE).toBe(3);
    expect(VOLT_CONDUCTOR_MAX_PYLON_HOPS).toBe(3);

    const runArc = (schoolId: 'volt_conductor' | 'tinker', relics: string[] = []) => {
      const s = createSpireRunState(29, { spire2Mode: true, schoolId });
      s.phase = 'COMBAT';
      s.relics = [...relics];
      for (let q = 2; q <= 10; q++) {
        for (let r = 3; r <= 7; r++) {
          s.tiles[hexKey({ q, r })] = 'empty';
        }
      }
      const towerCoord: HexCoord = { q: 3, r: 5 };
      const primaryCoord: HexCoord = { q: 4, r: 5 };
      const pylonCoord: HexCoord = { q: 5, r: 5 }; // dist 1 from primary
      const farCoord: HexCoord = { q: 8, r: 5 }; // dist 4 from primary, dist 3 from pylon

      s.tiles[hexKey(pylonCoord)] = 'arc_pylon';
      const tower = makeTower(s, towerCoord, 'yellow', 2);

      const primary = spawnEnemy(s, 'GRUNT', 100);
      primary.hp = 10000;
      primary.maxHp = 10000;
      primary.currentHex = primaryCoord;
      primary.x = primaryCoord.q;
      primary.y = primaryCoord.r;
      primary.progress = 100;

      const farEnemy = spawnEnemy(s, 'GRUNT', 100);
      farEnemy.hp = 10000;
      farEnemy.maxHp = 10000;
      farEnemy.currentHex = farCoord;
      farEnemy.x = farCoord.q;
      farEnemy.y = farCoord.r;
      farEnemy.progress = 50;

      expect(hexDistance(primaryCoord, pylonCoord)).toBe(1);
      expect(hexDistance(pylonCoord, farCoord)).toBe(3);
      expect(hexDistance(primaryCoord, farCoord)).toBe(4);

      fireTower(s, tower);
      return {
        farDmg: 10000 - farEnemy.hp,
      };
    };

    const tinkerRes = runArc('tinker');
    const voltRes = runArc('volt_conductor');
    const v01Res = runArc('volt_conductor', ['S2R-V01']);

    // Tinker cannot jump across pylon gap (dist 4 > jumpDist 2)
    expect(tinkerRes.farDmg).toBe(0);
    // Volt Conductor relays via pylon (dist 3 <= pylonRange 3) with +20% bonus
    expect(voltRes.farDmg).toBeGreaterThan(0);
    // S2R-V01 boosts bonus +20% -> +35%
    expect(v01Res.farDmg).toBeGreaterThan(voltRes.farDmg);
  });

  it('handles s2e_volt_conductor_spire event choices cleanly', () => {
    const s = createSpireRunState(37, { spire2Mode: true, schoolId: 'volt_conductor' });
    const maxHpBefore = s.maxHp;
    expect(resolveSpire2EventChoice(s, 's2e_volt_conductor_spire', 0)).toBe(true);
    expect(s.maxHp).toBe(maxHpBefore - 2);
    expect(s.relics).toContain('S2R-V01');

    const goldBefore = s.gold;
    expect(resolveSpire2EventChoice(s, 's2e_volt_conductor_spire', 0)).toBe(true);
    expect(s.gold).toBe(goldBefore + 65);

    const cardsBefore = s.spire!.terraformHand.filter((c) => c.kind === 'arc_pylon').length;
    expect(resolveSpire2EventChoice(s, 's2e_volt_conductor_spire', 1)).toBe(true);
    expect(s.spire!.terraformHand.filter((c) => c.kind === 'arc_pylon')).toHaveLength(cardsBefore + 2);
    expect(createTerraformCard(s, 'arc_pylon').kind).toBe('arc_pylon');
  });

  it('proactively fires into an in-range arc_pylon to strike an enemy outside direct range', () => {
    const s = createSpireRunState(51, { spire2Mode: true, schoolId: 'volt_conductor' });
    s.phase = 'COMBAT';
    for (let q = 2; q <= 14; q++) {
      for (let r = 3; r <= 7; r++) s.tiles[hexKey({ q, r })] = 'empty';
    }
    const towerCoord: HexCoord = { q: 3, r: 5 };
    const tower = makeTower(s, towerCoord, 'yellow', 2);
    const range = getTowerEffectiveRange(tower, s);
    const pylonCoord: HexCoord = { q: towerCoord.q + range, r: 5 };
    const enemyCoord: HexCoord = { q: pylonCoord.q + 2, r: 5 };
    s.tiles[hexKey(pylonCoord)] = 'arc_pylon';

    expect(hexDistance(towerCoord, pylonCoord)).toBeLessThanOrEqual(range);
    expect(hexDistance(towerCoord, enemyCoord)).toBeGreaterThan(range);
    expect(hexDistance(pylonCoord, enemyCoord)).toBeLessThanOrEqual(VOLT_CONDUCTOR_PYLON_RANGE);

    const enemy = spawnEnemy(s, 'GRUNT', 100);
    enemy.hp = 10000;
    enemy.maxHp = 10000;
    enemy.currentHex = enemyCoord;
    const ePx = axialToUnitPixel(enemyCoord);
    enemy.x = ePx.x;
    enemy.y = ePx.y;

    s.visualEvents = [];
    expect(fireTower(s, tower)).toBe(true);
    expect(enemy.hp).toBeLessThan(10000);

    const chainVfx = s.visualEvents.find((v) => v.kind === 'chain');
    expect(chainVfx?.points).toHaveLength(3); // tower -> pylon -> enemy
    const pylonPx = axialToUnitPixel(pylonCoord);
    expect(chainVfx!.points![1]!.x).toBeCloseTo(pylonPx.x, 3);
    expect(chainVfx!.points![1]!.y).toBeCloseTo(pylonPx.y, 3);
  });

  it('chains through multiple arc_pylons, skips dead-end pylons, and refuses to fire when no enemy is reachable', () => {
    const s = createSpireRunState(53, { spire2Mode: true, schoolId: 'volt_conductor' });
    s.phase = 'COMBAT';
    for (let q = 0; q <= 16; q++) {
      for (let r = 2; r <= 8; r++) s.tiles[hexKey({ q, r })] = 'empty';
    }
    const towerCoord: HexCoord = { q: 4, r: 5 };
    const tower = makeTower(s, towerCoord, 'yellow', 2);
    const range = getTowerEffectiveRange(tower, s);

    // Dead-end pylon closer to tower (west)
    const deadPylon: HexCoord = { q: towerCoord.q - 1, r: 5 };
    s.tiles[hexKey(deadPylon)] = 'arc_pylon';

    // Live 2-hop relay chain (east)
    const pylon1: HexCoord = { q: towerCoord.q + range, r: 5 };
    const pylon2: HexCoord = { q: pylon1.q + 3, r: 5 };
    const farEnemyCoord: HexCoord = { q: pylon2.q + 2, r: 5 };
    s.tiles[hexKey(pylon1)] = 'arc_pylon';
    s.tiles[hexKey(pylon2)] = 'arc_pylon';

    // No enemy -> must not fire into empty pylons
    expect(fireTower(s, tower)).toBe(false);

    const farEnemy = spawnEnemy(s, 'GRUNT', 100);
    farEnemy.hp = 10000;
    farEnemy.maxHp = 10000;
    farEnemy.currentHex = farEnemyCoord;
    const fPx = axialToUnitPixel(farEnemyCoord);
    farEnemy.x = fPx.x;
    farEnemy.y = fPx.y;

    s.visualEvents = [];
    expect(fireTower(s, tower)).toBe(true);
    expect(farEnemy.hp).toBeLessThan(10000);
    const chainVfx = s.visualEvents.find((v) => v.kind === 'chain');
    // tower -> pylon1 -> pylon2 -> farEnemy (deadPylon skipped)
    expect(chainVfx?.points).toHaveLength(4);
    const p1Px = axialToUnitPixel(pylon1);
    expect(chainVfx!.points![1]!.x).toBeCloseTo(p1Px.x, 3);
  });

  it('does not proactively relay through arc_pylons outside volt_conductor', () => {
    const s = createSpireRunState(59, { spire2Mode: true, schoolId: 'tinker' });
    s.phase = 'COMBAT';
    for (let q = 2; q <= 14; q++) {
      for (let r = 3; r <= 7; r++) s.tiles[hexKey({ q, r })] = 'empty';
    }
    const towerCoord: HexCoord = { q: 3, r: 5 };
    const tower = makeTower(s, towerCoord, 'yellow', 2);
    const range = getTowerEffectiveRange(tower, s);
    const pylonCoord: HexCoord = { q: towerCoord.q + range, r: 5 };
    const enemyCoord: HexCoord = { q: pylonCoord.q + 2, r: 5 };
    s.tiles[hexKey(pylonCoord)] = 'arc_pylon';

    const enemy = spawnEnemy(s, 'GRUNT', 100);
    enemy.hp = 10000;
    enemy.maxHp = 10000;
    enemy.currentHex = enemyCoord;

    expect(fireTower(s, tower)).toBe(false);
    expect(enemy.hp).toBe(10000);
  });

  it('highlights relayed arc_pylon range in getTowerCoveragePreview accentHexes for volt_conductor', () => {
    const s = createSpireRunState(61, { spire2Mode: true, schoolId: 'volt_conductor' });
    for (let q = 2; q <= 14; q++) {
      for (let r = 3; r <= 7; r++) s.tiles[hexKey({ q, r })] = 'empty';
    }
    const towerCoord: HexCoord = { q: 3, r: 5 };
    const tower = makeTower(s, towerCoord, 'yellow', 2);
    const range = getTowerEffectiveRange(tower, s);
    const pylonCoord: HexCoord = { q: towerCoord.q + range, r: 5 };
    const farHex: HexCoord = { q: pylonCoord.q + 2, r: 5 };
    s.tiles[hexKey(pylonCoord)] = 'arc_pylon';

    const cov = getTowerCoveragePreview(s, towerCoord, 'yellow', 2, null, null, [], 0);
    expect(cov.accentHexes?.some((h) => h.q === farHex.q && h.r === farHex.r)).toBe(true);
    expect(cov.hexes.some((h) => h.q === farHex.q && h.r === farHex.r)).toBe(true);
  });
});
