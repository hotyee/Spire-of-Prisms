import { describe, expect, it } from 'vitest';
import { GEM_SPECS } from '../../src/core/data';
import { axialToUnitPixel, hexKey } from '../../src/core/hex';
import {
  assertInvariants,
  awakenTower,
  confirmBuildTower,
  confirmSocketIntoTower,
  createRunState,
  deserializeState,
  dispatchCommand,
  equipElementSocketFromBag,
  FIXED_DT,
  getTowerEffectiveRange,
  getTowerEffectiveness,
  hashState,
  isSocketColorLockedByAwakening,
  listAllMapHexes,
  placeCandidate,
  serializeState,
  stepSimulation,
  unequipElementSocket,
} from '../../src/core/simulation';
import { fireTower, spawnEnemy } from '../../src/core/combat';
import type { EnemyArchetype, GameState, GemColor, GemTier, Tower } from '../../src/core/types';

function spawnAtPathIdx(state: GameState, archetype: EnemyArchetype, hp: number, pathIndex: number) {
  const hex = state.path[pathIndex]!;
  const p = axialToUnitPixel(hex);
  return spawnEnemy(state, archetype, hp, {
    x: p.x,
    y: p.y,
    path: state.path,
    pathIndex,
    progress: pathIndex,
    currentHex: hex,
  });
}

function buildTowerAt(
  state: GameState,
  color: GemColor,
  tier: GemTier,
  coordIndex = 0,
): Tower {
  const hexes = listAllMapHexes(state).filter((h) => state.tiles[hexKey(h)] === 'empty');
  const coord = hexes[coordIndex]!;
  state.tiles[hexKey(coord)] = 'tower';
  const tower: Tower = {
    id: state.nextEntityId++,
    coord,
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
  state.towers.push(tower);
  return tower;
}

describe('M3.15: Support Gem 2.0 (PoE Visual Procs, Free Unequip/gemBag, Awakening Lock) & Purple Chassis Rework', () => {
  it('unifies effectiveness to 1.0 across all 5 colors and extends Purple sniper range to 5..8', () => {
    const s = createRunState(1001);
    for (const color of ['red', 'blue', 'yellow', 'green', 'purple'] as const) {
      expect(GEM_SPECS[color].effectiveness).toBe(1);
    }
    expect(GEM_SPECS.purple.range).toEqual([5, 5, 6, 6, 7, 7, 8]);

    const t1Purple = buildTowerAt(s, 'purple', 1, 0);
    expect(getTowerEffectiveRange(t1Purple, s)).toBe(5);
    expect(getTowerEffectiveness(t1Purple, s)).toBe(1);
  });

  it('supports free 0G unequip/equip via gemBag, enforces max 1 per color, and returns displaced gems to gemBag', () => {
    const s = createRunState(1002);
    const hexes = listAllMapHexes(s);
    for (let i = 0; i < 5; i++) {
      expect(placeCandidate(s, hexes[i]!)).toBe(true);
    }
    expect(confirmBuildTower(s, 0)).toBe(true);
    const towerA = s.towers[0]!;
    towerA.tier = 3; // 2 element sockets

    // Place 5 candidates and force candidate 0 to be red T2, socket into towerA
    for (let i = 5; i < 10; i++) {
      expect(placeCandidate(s, hexes[i]!)).toBe(true);
    }
    s.candidates[0]!.color = 'red';
    s.candidates[0]!.tier = 2;
    for (let i = 1; i < 5; i++) {
      s.candidates[i]!.color = 'blue';
      s.candidates[i]!.tier = 1;
    }
    expect(confirmSocketIntoTower(s, 0, towerA.id)).toBe(true);
    expect(towerA.elementSockets).toHaveLength(1);
    expect(towerA.elementSockets[0]!.color).toBe('red');
    expect(s.gemBag).toHaveLength(0);

    // Free 0G unequip moves red T2 to gemBag
    const goldBefore = s.gold;
    expect(dispatchCommand(s, { type: 'UNEQUIP_ELEMENT_SOCKET', towerId: towerA.id, slotIndex: 0 })).toBe(true);
    expect(s.gold).toBe(goldBefore);
    expect(towerA.elementSockets).toHaveLength(0);
    expect(s.gemBag).toHaveLength(1);
    expect(s.gemBag[0]!.color).toBe('red');

    // Equip onto a second tower for 0G
    const towerB = buildTowerAt(s, 'blue', 3, 20);
    expect(dispatchCommand(s, { type: 'EQUIP_ELEMENT_SOCKET', towerId: towerB.id, bagIndex: 0 })).toBe(true);
    expect(s.gemBag).toHaveLength(0);
    expect(towerB.elementSockets).toEqual([{ color: 'red', tier: 2, overcharge: undefined }]);

    // Same-color replacement returns old gem to gemBag (no duplicate color!)
    s.gemBag.push({ color: 'red', tier: 4 });
    expect(equipElementSocketFromBag(s, towerB.id, 0)).toBe(true);
    expect(towerB.elementSockets).toHaveLength(1);
    expect(towerB.elementSockets[0]!.tier).toBe(4);
    expect(s.gemBag).toHaveLength(1);
    expect(s.gemBag[0]!.tier).toBe(2);
    assertInvariants(s);
  });

  it('locks Awakening recipe support gems against unequip and cross-color displacement, while allowing non-recipe unequip & same-color upgrade', () => {
    const s = createRunState(1003);
    s.gold = 999;
    const blueTower = buildTowerAt(s, 'blue', 3, 2);
    blueTower.elementSockets.push({ color: 'yellow', tier: 2 }, { color: 'red', tier: 2 });

    // Awaken AW-BY (blue + yellow)
    expect(awakenTower(s, blueTower.id, 'AW-BY')).toBe(true);
    expect(isSocketColorLockedByAwakening(blueTower, 'yellow')).toBe(true);
    expect(isSocketColorLockedByAwakening(blueTower, 'red')).toBe(false);

    // Cannot unequip locked yellow support gem
    expect(unequipElementSocket(s, blueTower.id, 0)).toBe(false);
    expect(blueTower.elementSockets[0]!.color).toBe('yellow');

    // Can still unequip non-recipe red support gem freely
    expect(unequipElementSocket(s, blueTower.id, 1)).toBe(true);
    expect(blueTower.elementSockets).toHaveLength(1);
    expect(s.gemBag).toHaveLength(1);
    expect(s.gemBag[0]!.color).toBe('red');

    // Can upgrade locked yellow slot with a higher-tier yellow gem (old yellow returns to gemBag)
    s.gemBag.push({ color: 'yellow', tier: 5 });
    expect(equipElementSocketFromBag(s, blueTower.id, 1)).toBe(true);
    expect(blueTower.elementSockets[0]!.color).toBe('yellow');
    expect(blueTower.elementSockets[0]!.tier).toBe(5);
    expect(s.gemBag.some((g) => g.color === 'yellow' && g.tier === 2)).toBe(true);

    // On a T3 tower, test 2 locked colors on AW-BGP (M3.18 Plan A: 3-color requires >= T3 sockets)
    const greenTower = buildTowerAt(s, 'green', 3, 6);
    greenTower.elementSockets.push({ color: 'blue', tier: 2 }, { color: 'purple', tier: 3 });
    expect(awakenTower(s, greenTower.id, 'AW-BGP')).toBe(false); // blue T2 < minSocketTier 3
    greenTower.elementSockets[0]!.tier = 3;
    expect(awakenTower(s, greenTower.id, 'AW-BGP')).toBe(true);
    // Cannot downgrade a locked awakening gem below minSocketTier (3)
    s.gemBag.push({ color: 'blue', tier: 2 });
    expect(equipElementSocketFromBag(s, greenTower.id, s.gemBag.length - 1)).toBe(false);
    s.gemBag.push({ color: 'red', tier: 3 });
    // Both slots are locked by AW-BGP (blue & purple) -> cross-color equip rejected cleanly!
    expect(equipElementSocketFromBag(s, greenTower.id, s.gemBag.length - 1)).toBe(false);
    assertInvariants(s);
  });

  it('triggers PoE-style visual support procs (Blue+Green poison trail, Purple+Yellow chain, Purple+Red splash, Purple+Blue frost nova)', () => {
    const s = createRunState(1004);
    s.phase = 'COMBAT';

    // 1. Blue beam + Green support spawns real ground poison pool at struck enemy hex
    const blueTower = buildTowerAt(s, 'blue', 3, 2);
    blueTower.elementSockets.push({ color: 'green', tier: 3 });
    blueTower.coord = s.path[0]!;
    s.tiles[hexKey(s.path[0]!)] = 'tower';
    const e1 = spawnAtPathIdx(s, 'JUGGER', 5000, 1);
    const e2 = spawnAtPathIdx(s, 'JUGGER', 5000, 2);
    expect(fireTower(s, blueTower)).toBe(true);
    expect(s.hazards.length).toBeGreaterThanOrEqual(1);
    expect(e1.hp).toBeLessThan(5000);

    // 2. Purple sniper + Red + Yellow + Blue supports trigger ring splash, chain arc, and frost nova on neighbors
    const nearHex = listAllMapHexes(s).find(
      (h) => s.tiles[hexKey(h)] === 'empty' && !s.path.some((p) => hexKey(p) === hexKey(h)),
    )!;
    const purpleTower = buildTowerAt(s, 'purple', 4, 10);
    s.tiles[hexKey(purpleTower.coord)] = 'empty';
    purpleTower.coord = s.path[1]!;
    s.tiles[hexKey(purpleTower.coord)] = 'tower';
    purpleTower.targeting = 'first';
    e1.progress = 5;
    e2.progress = 1;
    purpleTower.elementSockets.push(
      { color: 'red', tier: 3 },
      { color: 'yellow', tier: 3 },
      { color: 'blue', tier: 3 },
    );
    s.visualEvents = [];
    const e2HpBefore = e2.hp;
    expect(nearHex).toBeDefined();
    expect(fireTower(s, purpleTower)).toBe(true);
    expect(e2.hp).toBeLessThan(e2HpBefore);
    expect(e2.shockRemaining).toBeGreaterThan(0);
    expect(e2.chillRemaining).toBeGreaterThan(0);
    expect(s.visualEvents.some((v) => v.kind === 'ring' && v.color === '#fb7185')).toBe(true);
    expect(s.visualEvents.some((v) => v.kind === 'chain' && v.color === '#fde047')).toBe(true);
    expect(s.visualEvents.some((v) => v.kind === 'ring' && v.color === '#7dd3fc')).toBe(true);
  });

  it('triggers Purple innate Overkill void shockwave (75% base / 100% same-color) and preserves gemBag across Save/Load', () => {
    const s = createRunState(1005);
    s.phase = 'COMBAT';
    const pathKeys = new Set(s.path.map(hexKey));
    const emptyNearPath = listAllMapHexes(s).find(
      (h) => s.tiles[hexKey(h)] === 'empty' && !pathKeys.has(hexKey(h)),
    )!;
    s.tiles[hexKey(emptyNearPath)] = 'tower';
    const purpleTower: Tower = {
      id: s.nextEntityId++,
      coord: emptyNearPath,
      color: 'purple',
      tier: 5,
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
    s.towers.push(purpleTower);

    // Find a path index within Purple's 7-hex range
    const targetIdx = s.path.findIndex((p) => Math.abs(p.q - emptyNearPath.q) + Math.abs(p.r - emptyNearPath.r) <= 5);
    const useIdx = targetIdx >= 0 ? targetIdx : 1;
    // Low-HP fodder + high-HP neighbor within 1 hex
    const fodder = spawnAtPathIdx(s, 'GRUNT', 20, useIdx);
    const neighbor = spawnAtPathIdx(s, 'JUGGER', 2000, useIdx);
    fodder.progress = 5;
    neighbor.progress = 1;

    s.visualEvents = [];
    expect(fireTower(s, purpleTower)).toBe(true);
    expect(fodder.hp).toBeLessThanOrEqual(0);
    expect(neighbor.hp).toBeLessThan(2000);
    expect(s.visualEvents.some((v) => v.kind === 'ring' && v.color === '#c084fc')).toBe(true);

    // Save/Load round-trip with gemBag + legacy backfill
    s.phase = 'PREP';
    s.enemies = [];
    s.gemBag.push({ color: 'red', tier: 3 }, { color: 'purple', tier: 4 });
    const saved = serializeState(s);
    const loaded = deserializeState(saved);
    expect(loaded.gemBag).toEqual(s.gemBag);
    expect(hashState(loaded)).toBe(hashState(s));

    // Legacy save without gemBag field backfills [] cleanly
    const legacy = JSON.parse(saved) as { state: Record<string, unknown> };
    delete legacy.state.gemBag;
    const legacyLoaded = deserializeState(JSON.stringify(legacy));
    expect(legacyLoaded.gemBag).toEqual([]);
    stepSimulation(legacyLoaded, FIXED_DT);

    // Legacy v1 save with duplicate support gem colors on a tower migrates cleanly (keeps higher tier, moves duplicate to gemBag)
    const dupSave = JSON.parse(saved) as { state: GameState };
    dupSave.state.gemBag = [];
    dupSave.state.towers[0]!.elementSockets = [
      { color: 'red', tier: 2 },
      { color: 'red', tier: 4 },
    ];
    const migratedDup = deserializeState(JSON.stringify(dupSave));
    expect(migratedDup.towers[0]!.elementSockets).toEqual([{ color: 'red', tier: 4 }]);
    expect(migratedDup.gemBag).toEqual([{ color: 'red', tier: 2 }]);
    assertInvariants(migratedDup);

    // Corrupt gemBag and corrupt elementSockets payloads are rejected cleanly
    const corruptBagNull = JSON.parse(saved) as { state: Record<string, unknown> };
    corruptBagNull.state.gemBag = [null];
    expect(() => deserializeState(JSON.stringify(corruptBagNull))).toThrow();

    const corruptBagTier = JSON.parse(saved) as { state: Record<string, unknown> };
    corruptBagTier.state.gemBag = [{ color: 'bogus', tier: 99 }];
    expect(() => deserializeState(JSON.stringify(corruptBagTier))).toThrow();

    const corruptSocketNull = JSON.parse(saved) as { state: GameState };
    (corruptSocketNull.state.towers[0]!.elementSockets as unknown[]) = [null];
    expect(() => deserializeState(JSON.stringify(corruptSocketNull))).toThrow();
  });
});
