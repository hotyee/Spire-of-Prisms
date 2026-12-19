import { describe, expect, it } from 'vitest';
import { hexDistance, hexKey } from '../../src/core/hex';
import {
  checkInvariants,
  computeSpireGates,
  computeSpireViewBounds,
  createSpireMapForAct,
  createSpireRunState,
  deserializeState,
  expandSpireBoardToAct,
  getSpireActiveCells,
  getSpireCenter,
  SPIRE_BASE_RADIUS,
  SPIRE_COLS,
  SPIRE_ROWS,
  serializeState,
  spireRadiusForAct,
} from '../../src/core/simulation';
import { spireHex } from '../helpers/spire-coords';

describe('Spire M5-E1: hexagonal board geometry & enemy gates', () => {
  it('builds an r=5 hexagon (91 cells) centered in the 21x21 grid', () => {
    expect(SPIRE_BASE_RADIUS).toBe(5);
    const cells = getSpireActiveCells(1);
    expect(cells).toHaveLength(91);
    const center = getSpireCenter();
    expect(cells.every((h) => hexDistance(h, center) <= 5)).toBe(true);
    expect(getSpireActiveCells(2)).toHaveLength(127);
    expect(getSpireActiveCells(3)).toHaveLength(169);
    expect(spireRadiusForAct(3)).toBe(7);
    const map = createSpireMapForAct(1);
    expect(map.cols).toBe(SPIRE_COLS);
    expect(map.rows).toBe(SPIRE_ROWS);
    expect((map.voidHexes ?? []).length).toBe(SPIRE_COLS * SPIRE_ROWS - 91);
  });

  it('places entry at the top-left corner and exit at the bottom-right corner', () => {
    const center = getSpireCenter();
    for (const act of [1, 2, 3] as const) {
      const map = createSpireMapForAct(act);
      const r = spireRadiusForAct(act);
      expect(map.start).toEqual({ q: center.q, r: center.r - r }); // NW vertex
      expect(map.goal).toEqual({ q: center.q, r: center.r + r }); // SE vertex
      expect(hexDistance(map.start, map.goal)).toBe(2 * r);
      // Entry is strictly above-left of exit on screen (smaller x and smaller y)
      expect(map.start.r).toBeLessThan(map.goal.r);
    }
  });

  it('computeSpireGates is deterministic for irregular shapes (ties break by r then q)', () => {
    const base = getSpireActiveCells(1);
    const wing = [...base, { q: base[0]!.q - 3, r: base[0]!.r - 3 }];
    const a = computeSpireGates(wing);
    const b = computeSpireGates([...wing].reverse());
    expect(a).toEqual(b);
    expect(() => computeSpireGates([])).toThrow();
  });

  it('exposes a view bounding box that covers every active cell', () => {
    const cells = getSpireActiveCells(2);
    const view = computeSpireViewBounds(cells);
    expect(view.maxCol - view.minCol + 1).toBeLessThanOrEqual(SPIRE_COLS);
    expect(createSpireMapForAct(2).view).toEqual(view);
  });

  it('moves gates outward on expansion, keeps builds in place, and round-trips saves', () => {
    const s = createSpireRunState(20261219);
    const oldStart = hexKey(s.map.start);
    const wall = spireHex(6, 5);
    s.tiles[hexKey(wall)] = 'wall';
    expect(expandSpireBoardToAct(s, 2)).toBe(true);
    expect(s.tiles[oldStart]).toBe('empty');
    expect(s.tiles[hexKey(wall)]).toBe('wall');
    expect(s.path.length).toBeGreaterThanOrEqual(2 * 6 + 1);
    expect(checkInvariants(s)).toEqual([]);
    const restored = deserializeState(serializeState(s));
    expect(serializeState(restored)).toBe(serializeState(s));
    expect(restored.map.view).toEqual(s.map.view);
  });

  it('invariants flag a displaced gate', () => {
    const s = createSpireRunState(20261220);
    s.tiles[hexKey(s.map.start)] = 'empty';
    expect(checkInvariants(s).some((m) => m.includes('entry gate mismatch'))).toBe(true);
  });
});
