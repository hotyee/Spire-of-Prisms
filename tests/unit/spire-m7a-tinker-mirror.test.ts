import { describe, expect, it } from 'vitest';
import { hexDistance, hexKey } from '../../src/core/hex';
import {
  MIRROR_ECHO_DAMAGE_MULT,
  MIRROR_OWNER_DAMAGE_MULT,
  SCHOOL_DEFS,
  SCHOOL_IDS,
  applyTinkerActBonus,
  assertInvariants,
  checkInvariants,
  createSpireRunState,
  deserializeState,
  getActiveSchoolId,
  getSchoolTowerDamageMult,
  getSpireCenter,
  getValidMirrorTarget,
  hashState,
  mirrorSpireCoord,
  normalizeSchoolId,
  removeMirrorTowerForOwner,
  removeMirrorWallForDemolish,
  serializeState,
  syncMirrorTowerForOwner,
  syncMirrorWallForPlacement,
} from '../../src/core/simulation';
import type { Tower } from '../../src/core/types';

function makeOwnerTower(state: ReturnType<typeof createSpireRunState>, q: number, r: number): Tower {
  const id = state.nextEntityId++;
  const tower: Tower = {
    id,
    coord: { q, r },
    color: 'blue',
    tier: 2,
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
  state.tiles[hexKey(tower.coord)] = 'tower';
  return tower;
}

describe('Spire M7-A: School identity & legacy Lord ID mapping', () => {
  it('defines all 4 redesigned schools with distinct metadata', () => {
    expect(SCHOOL_IDS).toEqual(['tinker', 'mirror', 'resonance', 'sculptor']);
    const names = new Set(SCHOOL_IDS.map((id) => SCHOOL_DEFS[id].name));
    expect(names.size).toBe(4);
  });

  it('maps legacy Lord IDs safely to new SchoolIds', () => {
    expect(normalizeSchoolId('architect')).toBe('tinker');
    expect(normalizeSchoolId('geometer')).toBe('mirror');
    expect(normalizeSchoolId('gambler')).toBe('resonance');
    expect(normalizeSchoolId('alchemist')).toBe('sculptor');
    expect(normalizeSchoolId('mirror')).toBe('mirror');
    expect(normalizeSchoolId('unknown')).toBe('tinker');
    expect(normalizeSchoolId(null)).toBe('tinker');
  });
});

describe('Spire M7-A: Tinker baseline bonus', () => {
  it('grants +1 free reroll per Act and +1 starting checkpoint card on run start', () => {
    const s = createSpireRunState(42);
    s.schoolId = 'tinker';
    const prevRerolls = s.freeRerollsLeftThisMap;
    const prevHand = s.spire!.terraformHand.length;
    applyTinkerActBonus(s, true);
    expect(s.freeRerollsLeftThisMap).toBe(prevRerolls + 1);
    expect(s.spire!.terraformHand.length).toBe(prevHand + 1);
    expect(s.spire!.terraformHand[s.spire!.terraformHand.length - 1]!.kind).toBe('checkpoint');
    // Act expansion bonus grants only the free reroll (not another card)
    applyTinkerActBonus(s, false);
    expect(s.freeRerollsLeftThisMap).toBe(prevRerolls + 2);
    expect(s.spire!.terraformHand.length).toBe(prevHand + 1);
  });
});

describe('Spire M7-A: Mirror Architect geometry & echo sync', () => {
  it('reflection is an exact involution, fixes the NW-SE axis & gates, and preserves hex distance', () => {
    const s = createSpireRunState(42);
    const c = getSpireCenter();
    expect(mirrorSpireCoord(s.map.start, c)).toEqual(s.map.start);
    expect(mirrorSpireCoord(s.map.goal, c)).toEqual(s.map.goal);
    for (let dq = -5; dq <= 5; dq++) {
      for (let dr = -5; dr <= 5; dr++) {
        const p = { q: c.q + dq, r: c.r + dr };
        const m = mirrorSpireCoord(p, c);
        expect(mirrorSpireCoord(m, c)).toEqual(p);
        expect(hexDistance(p, c)).toBe(hexDistance(m, c));
      }
    }
  });

  it('projects a free mirror echo wall and removes it when the owner wall is demolished', () => {
    const s = createSpireRunState(42);
    s.schoolId = 'mirror';
    const c = getSpireCenter();
    const owner = { q: c.q + 1, r: c.r };
    s.tiles[hexKey(owner)] = 'wall';
    const echo = syncMirrorWallForPlacement(s, owner);
    expect(echo).not.toBeNull();
    expect(echo).toEqual(mirrorSpireCoord(owner, c));
    expect(s.tiles[hexKey(echo!)]).toBe('wall');
    assertInvariants(s);

    // Axis cell never projects an echo wall
    expect(getValidMirrorTarget(s, { q: c.q, r: c.r })).toBeNull();

    // Demolishing owner wall removes the linked echo wall too
    s.tiles[hexKey(owner)] = 'empty';
    const removed = removeMirrorWallForDemolish(s, owner);
    expect(removed).toEqual(echo);
    expect(s.tiles[hexKey(echo!)]).toBe('empty');
    assertInvariants(s);
  });

  it('projects an echo tower (45% dmg vs 75% owner = 120%), syncs upgrades, and cleans up on removal', () => {
    const s = createSpireRunState(42);
    s.schoolId = 'mirror';
    expect(getActiveSchoolId(s)).toBe('mirror');
    const c = getSpireCenter();
    const owner = makeOwnerTower(s, c.q + 2, c.r - 1);
    const echo = syncMirrorTowerForOwner(s, owner);
    expect(echo).not.toBeNull();
    expect(echo!.isMirrorEcho).toBe(true);
    expect(echo!.mirrorOwnerId).toBe(owner.id);
    expect(getSchoolTowerDamageMult(s, owner)).toBe(MIRROR_OWNER_DAMAGE_MULT);
    expect(getSchoolTowerDamageMult(s, echo!)).toBe(MIRROR_ECHO_DAMAGE_MULT);
    expect(MIRROR_OWNER_DAMAGE_MULT + MIRROR_ECHO_DAMAGE_MULT).toBeCloseTo(1.2, 6);
    assertInvariants(s);

    // Upgrade owner -> echo updates in sync
    owner.tier = 4;
    owner.color = 'purple';
    syncMirrorTowerForOwner(s, owner);
    expect(echo!.tier).toBe(4);
    expect(echo!.color).toBe('purple');

    // Serialize/deserialize round trip bit-exact
    const restored = deserializeState(serializeState(s));
    expect(hashState(restored)).toBe(hashState(s));

    // Removing owner clears the echo tower and frees its tile
    expect(removeMirrorTowerForOwner(s, owner.id)).toBe(true);
    expect(s.towers.some((t) => t.id === echo!.id)).toBe(false);
    expect(s.tiles[hexKey(echo!.coord)]).toBe('empty');
    assertInvariants(s);
  });

  it('invariants catch orphan mirror echo towers and orphan mirror echo walls (red team)', () => {
    const s = createSpireRunState(42);
    s.schoolId = 'mirror';
    const c = getSpireCenter();
    const owner = makeOwnerTower(s, c.q + 1, c.r);
    const echo = syncMirrorTowerForOwner(s, owner)!;

    const orphanTowerState = structuredClone(s);
    orphanTowerState.towers = orphanTowerState.towers.filter((t) => t.id !== owner.id);
    expect(checkInvariants(orphanTowerState).some((e) => e.includes('missing owner'))).toBe(true);

    const badWallState = createSpireRunState(42);
    badWallState.schoolId = 'mirror';
    const wOwner = { q: c.q + 1, r: c.r };
    const wEcho = mirrorSpireCoord(wOwner, c);
    badWallState.tiles[hexKey(wEcho)] = 'wall';
    badWallState.mirrorWalls = { [hexKey(wEcho)]: hexKey(wOwner) };
    expect(checkInvariants(badWallState).some((e) => e.includes('non-wall owner'))).toBe(true);
    expect(echo.isMirrorEcho).toBe(true);
  });
});
