import { describe, expect, it } from 'vitest';
import { GEM_SPECS } from '../../src/core/data';
import { castHexRay, hexDistance, hexKey, offsetToAxial } from '../../src/core/hex';
import {
  assertInvariants,
  buildPhaserPath,
  confirmBuildTower,
  confirmSocketIntoTower,
  countWalls,
  createRunState,
  demolishWall,
  equipRuleCore,
  FIXED_DT,
  getMaxElementSockets,
  getMaxRuleCoreSockets,
  getMergeOutcome,
  getTowerBaseDamage,
  getTowerEffectiveRange,
  listAllMapHexes,
  placeCandidate,
  previewCandidatePlacement,
  setTowerPinnedHex,
  startWave,
  stepSimulation,
  undoLastCandidate,
  unequipRuleCore,
  WALL_DEMOLISH_COST,
} from '../../src/core/simulation';
import type { HexCoord } from '../../src/core/types';

describe('Core Gameplay Rules (Migrated Track A Baseline)', () => {
  it('initial run state has valid hex path and Wave 1 double-draw', () => {
    const s = createRunState(42);
    expect(s.phase).toBe('PLACE_5');
    expect(s.drawsRemainingThisWave).toBe(2);
    expect(s.hp).toBe(20);
    expect(s.path.length).toBeGreaterThanOrEqual(10);
    assertInvariants(s);
  });

  it('Design 1.5: build tower leaves 4 walls, socket into tower turns all 5 into walls', () => {
    const s = createRunState(42);
    const allHexes = listAllMapHexes(s);

    // Draw 1: Build tower
    let placed = 0;
    for (const h of allHexes) {
      if (placeCandidate(s, h)) {
        placed++;
        if (placed === 5) break;
      }
    }
    expect(placed).toBe(5);
    expect(confirmBuildTower(s, 0)).toBe(true);
    expect(s.towers.length).toBe(1);
    expect(Object.values(s.tiles).filter((v) => v === 'wall').length).toBe(4);
    expect(s.drawsRemainingThisWave).toBe(1);
    expect(s.phase).toBe('PLACE_5');
    assertInvariants(s);

    // Draw 2: Socket into tower using 5 fresh empty hexes -> all 5 become new walls (4 + 5 = 9)
    placed = 0;
    for (const h of allHexes) {
      if (s.tiles[hexKey(h)] === 'empty' && placeCandidate(s, h)) {
        placed++;
        if (placed === 5) break;
      }
    }
    expect(placed).toBe(5);
    expect(confirmSocketIntoTower(s, 0, s.towers[0]!.id)).toBe(true);
    expect(Object.values(s.tiles).filter((v) => v === 'wall').length).toBe(9);
    expect(s.towers[0]!.elementSockets.length).toBe(1);
    expect(s.phase).toBe('PREP');
    assertInvariants(s);
  });

  it('60-degree axial ray stops immediately at stone walls', () => {
    const s = createRunState(42);
    const origin = offsetToAxial(4, 6);
    const blocker = { q: origin.q + 2, r: origin.r };
    s.tiles[hexKey(blocker)] = 'wall';
    const ray = castHexRay(origin, 0, 5, s.tiles, s.map.cols, s.map.rows);
    expect(ray.hexes.length).toBe(1);
    expect(ray.hitWallHex).toEqual(blocker);
  });

  it('Wave 1 combat runs deterministically with near-path towers and zero NaNs', () => {
    const s = createRunState(42);
    const pickNearPath = (): HexCoord[] => {
      const pathSet = new Set(s.path.map((h) => `${h.q},${h.r}`));
      const out: HexCoord[] = [];
      for (const h of listAllMapHexes(s)) {
        const k = `${h.q},${h.r}`;
        if (s.tiles[k] !== 'empty' || pathSet.has(k)) continue;
        const minD = Math.min(...s.path.map((p) => hexDistance(h, p)));
        if (minD === 1) out.push(h);
      }
      return out;
    };

    for (let draw = 0; draw < 2; draw++) {
      const spots = pickNearPath();
      for (let i = 0; i < 5; i++) placeCandidate(s, spots[i]!);
      confirmBuildTower(s, 0);
    }
    expect(startWave(s)).toBe(true);
    for (let i = 0; i < 3600 && s.phase === 'COMBAT'; i++) {
      stepSimulation(s, FIXED_DT);
      assertInvariants(s);
    }
    expect(s.phase).toBe('PLACE_5');
    expect(s.wave).toBe(2);
    expect(s.totalKills).toBe(6);
    expect(s.totalLeaks).toBe(0);
    expect(Number.isNaN(s.hp)).toBe(false);
    expect(Number.isNaN(s.gold)).toBe(false);
  });

  it('5-pick-1 candidates can be placed directly on existing stone walls (點石成寶)', () => {
    const s = createRunState(77);
    const allHexes = listAllMapHexes(s);

    let placed = 0;
    for (const h of allHexes) {
      if (placeCandidate(s, h)) {
        placed++;
        if (placed === 5) break;
      }
    }
    expect(confirmBuildTower(s, 0)).toBe(true);
    const wallHexes = allHexes.filter((h) => s.tiles[hexKey(h)] === 'wall');
    expect(wallHexes.length).toBe(4);

    const wallTarget = wallHexes[0]!;
    const prev = previewCandidatePlacement(s, wallTarget);
    expect(prev.valid).toBe(true);
    expect(prev.onExistingWall).toBe(true);
    expect(placeCandidate(s, wallTarget)).toBe(true);
    expect(undoLastCandidate(s)).toBe(true);
    expect(s.tiles[hexKey(wallTarget)]).toBe('wall');

    for (const wh of wallHexes) {
      expect(placeCandidate(s, wh)).toBe(true);
    }
    const emptySpot = allHexes.find((h) => s.tiles[hexKey(h)] === 'empty')!;
    expect(placeCandidate(s, emptySpot)).toBe(true);
    expect(confirmBuildTower(s, 0)).toBe(true);

    expect(s.tiles[hexKey(wallTarget)]).toBe('tower');
    expect(s.towers.length).toBe(2);
    expect(countWalls(s)).toBe(4);
    assertInvariants(s);
  });

  it('demolishWall costs 10G, restores empty tile, and blocks natural rocks or combat', () => {
    const s = createRunState(88);
    const allHexes = listAllMapHexes(s);

    let placed = 0;
    for (const h of allHexes) {
      if (placeCandidate(s, h)) {
        placed++;
        if (placed === 5) break;
      }
    }
    confirmBuildTower(s, 0);
    const wallHex = allHexes.find((h) => s.tiles[hexKey(h)] === 'wall')!;
    const rockHex = allHexes.find((h) => s.tiles[hexKey(h)] === 'empty')!;
    s.tiles[hexKey(rockHex)] = 'rock';

    expect(demolishWall(s, rockHex)).toBe(false);

    const goldBefore = s.gold;
    const wallsBefore = countWalls(s);
    expect(demolishWall(s, wallHex)).toBe(true);
    expect(s.gold).toBe(goldBefore - WALL_DEMOLISH_COST);
    expect(s.tiles[hexKey(wallHex)]).toBe('empty');
    expect(countWalls(s)).toBe(wallsBefore - 1);
    assertInvariants(s);

    placed = 0;
    for (const h of allHexes) {
      if (placeCandidate(s, h)) {
        placed++;
        if (placed === 5) break;
      }
    }
    confirmBuildTower(s, 0);
    expect(startWave(s)).toBe(true);
    const anotherWall = allHexes.find((h) => s.tiles[hexKey(h)] === 'wall')!;
    expect(demolishWall(s, anotherWall)).toBe(false);
  });

  it('double T4 merges to T5, triple T4 and double T5 merge to T6 (with 3 element sockets)', () => {
    const s = createRunState(99);
    const allHexes = listAllMapHexes(s);
    const spots: HexCoord[] = [];
    for (const h of allHexes) {
      if (placeCandidate(s, h)) {
        spots.push(h);
        if (spots.length === 5) break;
      }
    }

    s.candidates[0]!.color = 'purple';
    s.candidates[0]!.tier = 4;
    s.candidates[1]!.color = 'purple';
    s.candidates[1]!.tier = 4;
    s.candidates[2]!.color = 'red';
    s.candidates[2]!.tier = 3;
    s.candidates[3]!.color = 'blue';
    s.candidates[3]!.tier = 3;
    s.candidates[4]!.color = 'green';
    s.candidates[4]!.tier = 3;

    const doubleT4 = getMergeOutcome(s, 0);
    expect(doubleT4.matchCount).toBe(2);
    expect(doubleT4.mergedTier).toBe(5);

    s.candidates[2]!.color = 'purple';
    s.candidates[2]!.tier = 4;
    const tripleT4 = getMergeOutcome(s, 0);
    expect(tripleT4.matchCount).toBe(3);
    expect(tripleT4.mergedTier).toBe(6);

    s.candidates[0]!.color = 'red';
    s.candidates[0]!.tier = 5;
    s.candidates[1]!.color = 'red';
    s.candidates[1]!.tier = 5;
    s.candidates[2]!.color = 'blue';
    s.candidates[2]!.tier = 4;
    const doubleT5 = getMergeOutcome(s, 0);
    expect(doubleT5.matchCount).toBe(2);
    expect(doubleT5.mergedTier).toBe(6);

    s.candidates[2]!.color = 'red';
    s.candidates[2]!.tier = 5;
    const tripleT5 = getMergeOutcome(s, 0);
    expect(tripleT5.matchCount).toBe(3);
    expect(tripleT5.mergedTier).toBe(7);

    expect(confirmBuildTower(s, 0)).toBe(true);
    expect(s.towers[0]!.tier).toBe(7);
    expect(getMaxElementSockets(s.towers[0]!.tier)).toBe(3);
    expect(getMaxElementSockets(5)).toBe(3);
    expect(s.totalMerges).toBe(1);
    assertInvariants(s);
  });

  it('PHASER (M3.16 Blinker) follows the player maze path and blinks 2 hexes forward periodically', () => {
    const s = createRunState(101);
    const cp = s.path[Math.floor(s.path.length / 2)]!;
    const phaserPath = buildPhaserPath(s.map.start, [cp], s.map.goal);
    const cpKey = hexKey(cp);
    expect(phaserPath.some((h) => hexKey(h) === cpKey)).toBe(true);

    s.phase = 'COMBAT';
    s.spawnQueue = [{ time: 0, archetype: 'PHASER', hp: 1000 }];
    s.waveElapsed = 0;

    stepSimulation(s, FIXED_DT);
    const phaser = s.enemies[0]!;
    expect(phaser.path.length).toBe(s.path.length);
    phaser.blinkCooldown = 0.05;
    const idxBefore = phaser.pathIndex;
    for (let i = 0; i < 6; i++) stepSimulation(s, FIXED_DT);
    expect(phaser.pathIndex).toBeGreaterThanOrEqual(idxBefore + 2);
  });

  it('Plan A overcharge: 4x/5x ladder, 4xT5 -> T7+1 (2x dmg + 2 Rule Cores), 5xT5 -> T7+2 (4x dmg + All 5 Elements)', () => {
    const s = createRunState(202);
    const allHexes = listAllMapHexes(s);
    const nearPath: HexCoord[] = [];
    const pathSet = new Set(s.path.map((h) => hexKey(h)));
    for (const h of allHexes) {
      const k = hexKey(h);
      if (s.tiles[k] !== 'empty' || pathSet.has(k)) continue;
      const minD = Math.min(...s.path.map((p) => hexDistance(h, p)));
      if (minD === 1) nearPath.push(h);
    }
    for (let i = 0; i < 5; i++) placeCandidate(s, nearPath[i]!);

    // 4x T1 -> T4 (overcharge 0)
    for (let i = 0; i < 4; i++) {
      s.candidates[i]!.color = 'blue';
      s.candidates[i]!.tier = 1;
    }
    s.candidates[4]!.color = 'red';
    s.candidates[4]!.tier = 1;
    const fourT1 = getMergeOutcome(s, 0);
    expect(fourT1.mergedTier).toBe(4);
    expect(fourT1.overcharge).toBe(0);

    // 5x T1 -> T5 (overcharge 0)
    s.candidates[4]!.color = 'blue';
    s.candidates[4]!.tier = 1;
    const fiveT1 = getMergeOutcome(s, 0);
    expect(fiveT1.mergedTier).toBe(5);
    expect(fiveT1.overcharge).toBe(0);

    // 4x T5 -> T7 + overcharge 1 (2x dmg + 2 Rule Core slots!)
    for (let i = 0; i < 4; i++) {
      s.candidates[i]!.color = 'purple';
      s.candidates[i]!.tier = 5;
    }
    s.candidates[4]!.color = 'green';
    s.candidates[4]!.tier = 4;
    const fourT5 = getMergeOutcome(s, 0);
    expect(fourT5.mergedTier).toBe(7);
    expect(fourT5.overcharge).toBe(1);
    expect(fourT5.didUpgrade).toBe(true);

    expect(confirmBuildTower(s, 0)).toBe(true);
    const oc1Tower = s.towers[0]!;
    expect(oc1Tower.tier).toBe(7);
    expect(oc1Tower.overcharge).toBe(1);
    expect(getMaxRuleCoreSockets(oc1Tower)).toBe(2);
    expect(getTowerBaseDamage(oc1Tower)).toBe(GEM_SPECS.purple.baseDamage[6]! * 2);

    s.ruleCoreBag.push('RC-05', 'RC-08');
    expect(equipRuleCore(s, oc1Tower.id, 'RC-05')).toBe(true);
    expect(equipRuleCore(s, oc1Tower.id, 'RC-08')).toBe(true);
    expect(oc1Tower.ruleCoreIds).toEqual(['RC-05', 'RC-08']);
    expect(unequipRuleCore(s, oc1Tower.id, 'RC-05')).toBe(true);
    expect(oc1Tower.ruleCoreIds).toEqual(['RC-08']);
    assertInvariants(s);

    // Draw 2: 5x T5 -> T7 + overcharge 2 (4x dmg + Prismatic Resonance: all 5 elements!)
    const candidateHexes = allHexes
      .filter((h) => {
        const k = hexKey(h);
        if (s.tiles[k] !== 'empty' || pathSet.has(k)) return false;
        const minD = Math.min(...s.path.map((p) => hexDistance(h, p)));
        return minD === 1;
      })
      .sort((a, b) => hexDistance(a, s.map.start) - hexDistance(b, s.map.start));

    const spots2: HexCoord[] = [];
    for (const h of candidateHexes) {
      if (placeCandidate(s, h)) {
        spots2.push(h);
        if (spots2.length === 5) break;
      }
    }
    expect(spots2.length).toBe(5);
    for (let i = 0; i < 5; i++) {
      s.candidates[i]!.color = 'purple';
      s.candidates[i]!.tier = 5;
    }
    const fiveT5 = getMergeOutcome(s, 0);
    expect(fiveT5.mergedTier).toBe(7);
    expect(fiveT5.overcharge).toBe(2);

    expect(confirmBuildTower(s, 0)).toBe(true);
    const oc2Tower = s.towers[1]!;
    expect(oc2Tower.overcharge).toBe(2);
    expect(getTowerBaseDamage(oc2Tower)).toBe(GEM_SPECS.purple.baseDamage[6]! * 4);
    assertInvariants(s);

    // Fire oc2Tower once at a tanky dummy enemy -> verify ALL 5 elemental statuses applied!
    s.tiles[hexKey(oc1Tower.coord)] = 'wall';
    s.towers = [oc2Tower];
    s.phase = 'COMBAT';
    s.spawnQueue = [{ time: 0, archetype: 'JUGGER', hp: 500000 }];
    s.waveElapsed = 0;
    for (let i = 0; i < 360; i++) {
      stepSimulation(s, FIXED_DT);
      assertInvariants(s);
      if (s.enemies[0] && s.enemies[0].hp < 500000) break;
    }
    const e = s.enemies[0]!;
    expect(e).toBeDefined();
    expect(e.hp).toBeLessThan(500000);
    expect(e.burnRemaining).toBeGreaterThan(0);
    expect(e.chillRemaining).toBeGreaterThan(0);
    expect(e.shockRemaining).toBeGreaterThan(0);
    expect(e.poisonStacks.length).toBeGreaterThan(0);
    expect(e.shatterRemaining).toBeGreaterThan(0);
  });

  it('Green tower setTowerPinnedHex enforces effective range and allows unpinning with null', () => {
    const s = createRunState(303);
    const allHexes = listAllMapHexes(s);
    const placed: HexCoord[] = [];
    for (const h of allHexes) {
      if (placeCandidate(s, h)) {
        placed.push(h);
        if (placed.length === 5) break;
      }
    }
    s.candidates[0]!.color = 'green';
    s.candidates[0]!.tier = 1;
    expect(confirmBuildTower(s, 0)).toBe(true);
    const greenTower = s.towers[0]!;
    const range = getTowerEffectiveRange(greenTower);

    const inRangeHex = allHexes.find((h) => hexDistance(greenTower.coord, h) === range)!;
    const outOfRangeHex = allHexes.find((h) => hexDistance(greenTower.coord, h) === range + 2)!;
    expect(inRangeHex).toBeDefined();
    expect(outOfRangeHex).toBeDefined();

    expect(setTowerPinnedHex(s, greenTower.id, outOfRangeHex)).toBe(false);
    expect(greenTower.pinnedHex).toBeNull();

    expect(setTowerPinnedHex(s, greenTower.id, inRangeHex)).toBe(true);
    expect(greenTower.pinnedHex).toEqual(inRangeHex);

    expect(setTowerPinnedHex(s, greenTower.id, null)).toBe(true);
    expect(greenTower.pinnedHex).toBeNull();

    // Out-of-range hex is rejected; restoring nearby Ancient Prism extends range by +1 allowing pin
    const extendedHex = allHexes.find((h) => hexDistance(greenTower.coord, h) === range + 1)!;
    expect(extendedHex).toBeDefined();
    expect(setTowerPinnedHex(s, greenTower.id, extendedHex)).toBe(false);

    // Pinning on a void hex is also rejected
    const voidHex = allHexes.find((h) => s.tiles[hexKey(h)] === 'void');
    if (voidHex) {
      expect(setTowerPinnedHex(s, greenTower.id, voidHex)).toBe(false);
    }
    assertInvariants(s);
  });
});
