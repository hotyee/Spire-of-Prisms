import { describe, expect, it } from 'vitest';
import { fireTower, getTowerCoveragePreview, spawnEnemy } from '../../src/core/combat';
import { axialToUnitPixel, hexDistance, hexKey, hexNeighbors } from '../../src/core/hex';
import {
  EMBER_MORTAR_CRUCIBLE_BONUS,
  EMBER_MORTAR_MAX_CHAINS,
  EMBER_MORTAR_MAX_HITS_PER_ENEMY,
  EMBER_MORTAR_NON_RED_MULT,
  EMBER_MORTAR_RED_WEIGHT_MULT,
  applyEmberMortarActBonus,
  applyTerraformCard,
  assertInvariants,
  canPlaceTerraformCard,
  createSpireRunState,
  createTerraformCard,
  deserializeState,
  dispatchCommand,
  getSchoolTowerDamageMult,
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

describe('Spire School: ember_mortar (熔核砲匠)', () => {
  it('grants 2 ember_crucible cards at run start and boosts red candidate weight (x2)', () => {
    const ember = createSpireRunState(42, { spire2Mode: true, schoolId: 'ember_mortar' });
    const tinker = createSpireRunState(42, { spire2Mode: true, schoolId: 'tinker' });
    expect(EMBER_MORTAR_RED_WEIGHT_MULT).toBe(2.0);
    expect(ember.gemBag).toHaveLength(0);
    expect(ember.spire!.terraformHand.filter((c) => c.kind === 'ember_crucible')).toHaveLength(2);

    const sampleRed = (s: GameState) => {
      s.phase = 'PLACE_5';
      s.gold = 99999;
      s.candidates = Array.from({ length: 5 }, (_, idx) => ({
        index: idx,
        coord: { q: 3 + idx, r: 4 },
        color: 'blue' as const,
        tier: 1 as const,
      }));
      let red = 0;
      let total = 0;
      for (let i = 0; i < 60; i++) {
        expect(rerollCandidates(s)).toBe(true);
        for (const c of s.candidates) {
          total++;
          if (c.color === 'red') red++;
        }
      }
      return { red, total };
    };

    const e = sampleRed(ember);
    const t = sampleRed(tinker);
    expect(e.red / e.total).toBeGreaterThan(0.42);
    expect(e.red).toBeGreaterThan(t.red + 20);
  });

  it('grants +1 ember_crucible on Act expansion (+2 with S2R-E03)', () => {
    const s = createSpireRunState(7, { spire2Mode: true, schoolId: 'ember_mortar' });
    const before = s.spire!.terraformHand.filter((c) => c.kind === 'ember_crucible').length;
    applyEmberMortarActBonus(s);
    expect(s.spire!.terraformHand.filter((c) => c.kind === 'ember_crucible')).toHaveLength(before + 1);

    s.relics.push('S2R-E03');
    applyEmberMortarActBonus(s);
    expect(s.spire!.terraformHand.filter((c) => c.kind === 'ember_crucible')).toHaveLength(before + 3);
  });

  it('places and freely moves ember_crucible during PREP with bit-exact save/load', () => {
    const s = createSpireRunState(11, { spire2Mode: true, schoolId: 'ember_mortar' });
    s.phase = 'PREP';
    const card = s.spire!.terraformHand.find((c) => c.kind === 'ember_crucible')!;
    const [a, b] = findAdjacentEmptyPair(s);

    expect(canPlaceTerraformCard(s, card.uid, a).valid).toBe(true);
    expect(applyTerraformCard(s, card.uid, a)).toBe(true);
    expect(s.tiles[hexKey(a)]).toBe('ember_crucible');

    expect(dispatchCommand(s, { type: 'MOVE_SCHOOL_FIXTURE', from: a, to: b })).toBe(true);
    expect(s.tiles[hexKey(a)]).toBe('empty');
    expect(s.tiles[hexKey(b)]).toBe('ember_crucible');

    expect(dispatchCommand(s, { type: 'MOVE_SCHOOL_FIXTURE', from: a, to: b })).toBe(false);
    s.phase = 'COMBAT';
    expect(dispatchCommand(s, { type: 'MOVE_SCHOOL_FIXTURE', from: b, to: a })).toBe(false);

    s.phase = 'PREP';
    assertInvariants(s);
    const restored = deserializeState(serializeState(s));
    expect(hashState(restored)).toBe(hashState(s));
  });

  it('applies 0.75x damage penalty to non-red main towers only', () => {
    const s = createSpireRunState(19, { spire2Mode: true, schoolId: 'ember_mortar' });
    const [a] = findAdjacentEmptyPair(s);
    expect(getSchoolTowerDamageMult(s, makeTower(s, a, 'red'))).toBe(1);
    const [b, c] = findAdjacentEmptyPair(s);
    expect(getSchoolTowerDamageMult(s, makeTower(s, b, 'blue'))).toBe(EMBER_MORTAR_NON_RED_MULT);
    expect(getSchoolTowerDamageMult(s, makeTower(s, c, 'yellow'))).toBe(EMBER_MORTAR_NON_RED_MULT);
  });

  it('chains ember_crucible radius-2 resonance blasts, scales with S2R-E01, and stays school-isolated', () => {
    expect(EMBER_MORTAR_CRUCIBLE_BONUS).toBe(0.3);
    expect(EMBER_MORTAR_MAX_CHAINS).toBe(3);
    expect(EMBER_MORTAR_MAX_HITS_PER_ENEMY).toBe(2);

    const runBlast = (schoolId: 'ember_mortar' | 'tinker', relics: string[] = []) => {
      const s = createSpireRunState(23, { spire2Mode: true, schoolId });
      s.phase = 'COMBAT';
      s.relics = [...relics];
      // Clear a central open area so tower, crucibles, and enemies have deterministic layout
      for (let q = 3; q <= 9; q++) {
        for (let r = 3; r <= 7; r++) {
          s.tiles[hexKey({ q, r })] = 'empty';
        }
      }
      const towerCoord: HexCoord = { q: 4, r: 5 };
      const primaryCoord: HexCoord = { q: 5, r: 5 };
      const c1: HexCoord = { q: 6, r: 5 };
      const c2: HexCoord = { q: 7, r: 5 };
      const farCoord: HexCoord = { q: 8, r: 5 }; // dist 3 from primaryCoord, dist 1 from c2

      s.tiles[hexKey(c1)] = 'ember_crucible';
      s.tiles[hexKey(c2)] = 'ember_crucible';
      const tower = makeTower(s, towerCoord, 'red', 2);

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

      expect(hexDistance(primaryCoord, c1)).toBe(1);
      expect(hexDistance(farCoord, primaryCoord)).toBe(3);

      fireTower(s, tower);
      return {
        primaryDmg: 10000 - primary.hp,
        farDmg: 10000 - farEnemy.hp,
      };
    };

    const tinkerRes = runBlast('tinker');
    const emberRes = runBlast('ember_mortar');
    const e01Res = runBlast('ember_mortar', ['S2R-E01']);

    expect(tinkerRes.farDmg).toBe(0);
    expect(emberRes.farDmg).toBeGreaterThan(0);
    expect(emberRes.primaryDmg).toBeGreaterThan(tinkerRes.primaryDmg);
    expect(e01Res.primaryDmg).toBeGreaterThan(emberRes.primaryDmg);
  });

  it('handles s2e_ember_mortar_foundry event choices cleanly', () => {
    const s = createSpireRunState(31, { spire2Mode: true, schoolId: 'ember_mortar' });
    const maxHpBefore = s.maxHp;
    expect(resolveSpire2EventChoice(s, 's2e_ember_mortar_foundry', 0)).toBe(true);
    expect(s.maxHp).toBe(maxHpBefore - 2);
    expect(s.relics).toContain('S2R-E01');

    const goldBefore = s.gold;
    expect(resolveSpire2EventChoice(s, 's2e_ember_mortar_foundry', 0)).toBe(true);
    expect(s.gold).toBe(goldBefore + 65);

    const cardsBefore = s.spire!.terraformHand.filter((c) => c.kind === 'ember_crucible').length;
    expect(resolveSpire2EventChoice(s, 's2e_ember_mortar_foundry', 1)).toBe(true);
    expect(s.spire!.terraformHand.filter((c) => c.kind === 'ember_crucible')).toHaveLength(cardsBefore + 2);
    expect(createTerraformCard(s, 'ember_crucible').kind).toBe('ember_crucible');
  });

  it('proactively fires into an in-range ember_crucible to detonate enemies outside direct range', () => {
    const s = createSpireRunState(51, { spire2Mode: true, schoolId: 'ember_mortar' });
    s.phase = 'COMBAT';
    for (let q = 2; q <= 14; q++) {
      for (let r = 3; r <= 7; r++) s.tiles[hexKey({ q, r })] = 'empty';
    }
    const towerCoord: HexCoord = { q: 3, r: 5 };
    const tower = makeTower(s, towerCoord, 'red', 2);
    const range = getTowerEffectiveRange(tower, s);
    const crucibleCoord: HexCoord = { q: towerCoord.q + range, r: 5 };
    const enemyCoord: HexCoord = { q: crucibleCoord.q + 2, r: 5 };
    s.tiles[hexKey(crucibleCoord)] = 'ember_crucible';

    expect(hexDistance(towerCoord, crucibleCoord)).toBeLessThanOrEqual(range);
    expect(hexDistance(towerCoord, enemyCoord)).toBeGreaterThan(range);
    expect(hexDistance(crucibleCoord, enemyCoord)).toBeLessThanOrEqual(2);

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

    const tPx = axialToUnitPixel(towerCoord);
    const cPx = axialToUnitPixel(crucibleCoord);
    const beam = s.visualEvents.find((v) => v.kind === 'sniper');
    expect(beam).toBeDefined();
    expect(beam!.x1).toBeCloseTo(tPx.x, 3);
    expect(beam!.y1).toBeCloseTo(tPx.y, 3);
    expect(beam!.x2).toBeCloseTo(cPx.x, 3);
    expect(beam!.y2).toBeCloseTo(cPx.y, 3);
  });

  it('chains through multiple ember_crucibles, skips dead-end crucibles, and refuses to fire when no enemy is reachable', () => {
    const s = createSpireRunState(53, { spire2Mode: true, schoolId: 'ember_mortar' });
    s.phase = 'COMBAT';
    for (let q = 0; q <= 16; q++) {
      for (let r = 2; r <= 8; r++) s.tiles[hexKey({ q, r })] = 'empty';
    }
    const towerCoord: HexCoord = { q: 4, r: 5 };
    const tower = makeTower(s, towerCoord, 'red', 2);
    const range = getTowerEffectiveRange(tower, s);

    // Dead-end crucible closer to tower (west)
    const deadCrucible: HexCoord = { q: towerCoord.q - 1, r: 5 };
    s.tiles[hexKey(deadCrucible)] = 'ember_crucible';

    // Live 2-hop crucible chain (east)
    const c1: HexCoord = { q: towerCoord.q + range, r: 5 };
    const c2: HexCoord = { q: c1.q + 2, r: 5 };
    const farEnemyCoord: HexCoord = { q: c2.q + 2, r: 5 };
    s.tiles[hexKey(c1)] = 'ember_crucible';
    s.tiles[hexKey(c2)] = 'ember_crucible';

    // No enemy -> must not fire into empty crucibles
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
    const beam = s.visualEvents.find((v) => v.kind === 'sniper');
    const c1Px = axialToUnitPixel(c1);
    expect(beam).toBeDefined();
    expect(beam!.x2).toBeCloseTo(c1Px.x, 3);
    expect(beam!.y2).toBeCloseTo(c1Px.y, 3);
  });

  it('does not proactively detonate ember_crucibles outside ember_mortar', () => {
    const s = createSpireRunState(59, { spire2Mode: true, schoolId: 'tinker' });
    s.phase = 'COMBAT';
    for (let q = 2; q <= 14; q++) {
      for (let r = 3; r <= 7; r++) s.tiles[hexKey({ q, r })] = 'empty';
    }
    const towerCoord: HexCoord = { q: 3, r: 5 };
    const tower = makeTower(s, towerCoord, 'red', 2);
    const range = getTowerEffectiveRange(tower, s);
    const crucibleCoord: HexCoord = { q: towerCoord.q + range, r: 5 };
    const enemyCoord: HexCoord = { q: crucibleCoord.q + 2, r: 5 };
    s.tiles[hexKey(crucibleCoord)] = 'ember_crucible';

    const enemy = spawnEnemy(s, 'GRUNT', 100);
    enemy.hp = 10000;
    enemy.maxHp = 10000;
    enemy.currentHex = enemyCoord;

    expect(fireTower(s, tower)).toBe(false);
    expect(enemy.hp).toBe(10000);
  });

  it('highlights reachable ember_crucible blast zones in getTowerCoveragePreview accentHexes for ember_mortar', () => {
    const s = createSpireRunState(61, { spire2Mode: true, schoolId: 'ember_mortar' });
    for (let q = 2; q <= 14; q++) {
      for (let r = 3; r <= 7; r++) s.tiles[hexKey({ q, r })] = 'empty';
    }
    const towerCoord: HexCoord = { q: 3, r: 5 };
    const c1: HexCoord = { q: 5, r: 5 };
    const farHex: HexCoord = { q: 7, r: 5 };
    s.tiles[hexKey(c1)] = 'ember_crucible';

    const preview = getTowerCoveragePreview(s, towerCoord, 'red', 2, 0, null, [], 0);
    expect(preview.accentHexes?.some((h) => h.q === farHex.q && h.r === farHex.r)).toBe(true);
    expect(preview.hexes.some((h) => h.q === farHex.q && h.r === farHex.r)).toBe(true);

    s.schoolId = 'tinker';
    const tinkerPreview = getTowerCoveragePreview(s, towerCoord, 'red', 2, 0, null, [], 0);
    expect(tinkerPreview.accentHexes).toBeUndefined();
  });

  it('prunes orphan fusedTerrain when moving a fixture onto a fused terrain tile', () => {
    const s = createSpireRunState(67, { spire2Mode: true, schoolId: 'ember_mortar' });
    s.phase = 'PREP';
    const [to, adj] = findAdjacentEmptyPair(s);
    const toKey = hexKey(to);
    const adjKey = hexKey(adj);
    const fromKey = Object.keys(s.tiles).find(
      (k) => s.tiles[k] === 'empty' && k !== toKey && k !== adjKey,
    )!;
    const [fq, fr] = fromKey.split(',').map(Number);
    const from: HexCoord = { q: fq!, r: fr! };

    s.tiles[fromKey] = 'ember_crucible';
    s.terrain = {
      ...(s.terrain ?? {}),
      [toKey]: 'lava',
      [adjKey]: 'mire',
    };
    s.fusedTerrain = {
      ...(s.fusedTerrain ?? {}),
      [toKey]: 'magma_core',
      [adjKey]: 'magma_core',
    };

    expect(dispatchCommand(s, { type: 'MOVE_SCHOOL_FIXTURE', from, to })).toBe(true);
    expect(s.tiles[toKey]).toBe('ember_crucible');
    expect(s.terrain?.[toKey]).toBeUndefined();
    expect(s.fusedTerrain?.[toKey]).toBeUndefined();
    // Neighbor `adj` lost its only adjacent lava/mire partner -> pruned as orphan
    expect(s.fusedTerrain?.[adjKey]).toBeUndefined();
    assertInvariants(s);
  });
});
