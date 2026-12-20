import { describe, expect, it } from 'vitest';
import {
  SPIRE2_FLAWLESS_GOLD,
  SPIRE2_FLOORS_PER_ACT,
  SPIRE2_MELT_GOLD_PER_GEM,
  assertInvariants,
  createSpireRunState,
  dispatchCommand,
  generateOrbitalChoices,
  getSelectableSpireNodeIds,
  grantFlawlessWaveBonus,
  hashState,
  placeCandidate,
  rerollOrbitalChoices,
  selectSpireNode,
} from '../../src/core/simulation';
import { getSpireCenter } from '../../src/core/spire';
import { hexKey } from '../../src/core/hex';

function pickOpenCoords(state: ReturnType<typeof createSpireRunState>, count: number) {
  const c = getSpireCenter();
  const out = [];
  for (let dq = -2; dq <= 2 && out.length < count; dq++) {
    for (let dr = -2; dr <= 2 && out.length < count; dr++) {
      const h = { q: c.q + dq, r: c.r + dr };
      if (state.tiles[hexKey(h)] === 'empty') out.push(h);
    }
  }
  return out;
}

describe('Spire 2.0 M8-B: 15-floor orbital destiny gates, flawless bonus & elastic Melt', () => {
  it('generates deterministic 3 orbital gates on floors 0..3 and single Boss gate on floor 4', () => {
    const s1 = createSpireRunState(505, { spire2Mode: true, schoolId: 'tinker' });
    const s2 = createSpireRunState(505, { spire2Mode: true, schoolId: 'tinker' });

    expect(s1.spire!.orbitalChoices?.length).toBe(3);
    expect(s1.spire!.orbitalChoices).toEqual(s2.spire!.orbitalChoices);
    // Always includes at least 1 combat/elite gate
    expect(s1.spire!.orbitalChoices!.some((g) => g.kind === 'combat' || g.kind === 'elite')).toBe(true);

    // Reroll is deterministic and replaces gates
    const rerolled = rerollOrbitalChoices(s1);
    expect(rerolled.length).toBe(3);
    expect(s1.spire!.orbitalChoices).toEqual(rerolled);

    // Floor 3 (nextFloor = 4 === SPIRE2_FLOORS_PER_ACT - 1) yields Boss gate
    s1.spire!.floor = SPIRE2_FLOORS_PER_ACT - 2;
    const bossGate = generateOrbitalChoices(s1);
    expect(bossGate.length).toBe(1);
    expect(bossGate[0]!.kind).toBe('boss');

    assertInvariants(s1);
    const rt = JSON.parse(JSON.stringify(s1));
    expect(hashState(rt)).toBe(hashState(s1));
  });

  it('grants +15G flawless bonus only when no HP was lost during the wave', () => {
    const s = createSpireRunState(606, { spire2Mode: true, schoolId: 'tinker' });
    s.waveStartHp = 15;
    s.hp = 15;
    const goldBefore = s.gold;
    expect(grantFlawlessWaveBonus(s)).toBe(true);
    expect(s.gold).toBe(goldBefore + SPIRE2_FLAWLESS_GOLD);

    // Leaked HP -> no bonus
    s.hp = 14;
    expect(grantFlawlessWaveBonus(s)).toBe(false);
    expect(s.gold).toBe(goldBefore + SPIRE2_FLAWLESS_GOLD);
    assertInvariants(s);
  });

  it('melts 4 unused candidates for +16G instead of creating walls when meltUnused is true', () => {
    const s = createSpireRunState(707, { spire2Mode: true, schoolId: 'tinker' });
    const firstNode = getSelectableSpireNodeIds(s)[0]!;
    expect(selectSpireNode(s, firstNode)).toBe(true);

    const coords = pickOpenCoords(s, 5);
    for (const h of coords) {
      expect(placeCandidate(s, h)).toBe(true);
    }
    const goldBefore = s.gold;
    expect(dispatchCommand(s, { type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0, meltUnused: true })).toBe(true);
    expect(s.gold).toBe(goldBefore + 4 * SPIRE2_MELT_GOLD_PER_GEM);
    expect(s.tiles[hexKey(coords[0]!)]).toBe('tower');
    // Melted tiles stay empty instead of becoming walls
    for (let i = 1; i < 5; i++) {
      expect(s.tiles[hexKey(coords[i]!)]).toBe('empty');
    }
    assertInvariants(s);
  });

  it('still builds walls as default when meltUnused is omitted in spire2Mode', () => {
    const s = createSpireRunState(808, { spire2Mode: true, schoolId: 'tinker' });
    const firstNode = getSelectableSpireNodeIds(s)[0]!;
    expect(selectSpireNode(s, firstNode)).toBe(true);

    const coords = pickOpenCoords(s, 5);
    for (const h of coords) {
      expect(placeCandidate(s, h)).toBe(true);
    }
    const goldBefore = s.gold;
    expect(dispatchCommand(s, { type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 })).toBe(true);
    expect(s.gold).toBe(goldBefore);
    expect(s.tiles[hexKey(coords[0]!)]).toBe('tower');
    for (let i = 1; i < 5; i++) {
      expect(s.tiles[hexKey(coords[i]!)]).toBe('wall');
    }
    assertInvariants(s);
  });
});
