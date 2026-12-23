import { describe, expect, it } from 'vitest';
import {
  SPIRE2_FLAWLESS_GOLD,
  SPIRE2_MELT_GOLD_PER_GEM,
  assertInvariants,
  createSpireRunState,
  dispatchCommand,
  getSelectableSpireNodeIds,
  grantFlawlessWaveBonus,
  placeCandidate,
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

describe('Spire 2.0 M8-B: flawless bonus & elastic Melt', () => {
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
