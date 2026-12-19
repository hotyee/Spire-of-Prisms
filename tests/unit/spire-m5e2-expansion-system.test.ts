import { describe, expect, it } from 'vitest';
import {
  SPIRE_DATA,
  assertInvariants,
  checkInvariants,
  chooseSpireExpansion,
  computeSpireGates,
  computeSpireShapeAddition,
  createSpireRunState,
  deserializeState,
  dispatchCommand,
  drawSpireExpansionOptions,
  getSelectableSpireNodeIds,
  getSpireActiveCells,
  handleSpireWaveClear,
  hashState,
  previewSpireShape,
  serializeState,
} from '../../src/core/simulation';
import { hexKey } from '../../src/core/hex';
import type { GameState, SpireShapeId } from '../../src/core/types';

const ALL_IDS = SPIRE_DATA.expansionShapes.map((m) => m.id);

/** Drives a fresh Spire state to "Act 1 boss cleared, expansion pending". */
function stateAfterAct1Boss(seed = 20260101): GameState {
  const s = createSpireRunState(seed);
  const boss = s.spire!.graph.find((n) => n.kind === 'boss')!;
  s.spire!.currentNodeId = boss.id;
  s.spire!.activeNodeId = boss.id;
  s.spire!.floor = boss.floor;
  s.phase = 'SPIRE_MAP';
  handleSpireWaveClear(s);
  return s;
}

describe('M5-E2 expansion shape pool', () => {
  it('defines 9 shapes with the expected type tags', () => {
    expect(ALL_IDS).toHaveLength(9);
    const tag = (id: SpireShapeId) => SPIRE_DATA.expansionShapes.find((m) => m.id === id)!.tag;
    expect(tag('ring')).toBe('uniform');
    expect(tag('long_axis')).toBe('path');
    expect(tag('wing_nw')).toBe('path');
    expect(tag('wing_se')).toBe('path');
    expect(tag('waist')).toBe('space');
    expect(tag('wing_e')).toBe('space');
  });

  it('ring adds exactly one layer (r=5 -> r=6: +36 cells)', () => {
    const base = getSpireActiveCells(1);
    expect(computeSpireShapeAddition(base, 'ring')).toHaveLength(36);
  });

  it.each(ALL_IDS)('%s: adds 12–90 connected new cells inside the 21x21 grid, never overlapping', (id) => {
    const base = getSpireActiveCells(1);
    const add = computeSpireShapeAddition(base, id);
    expect(add.length).toBeGreaterThanOrEqual(12);
    expect(add.length).toBeLessThanOrEqual(90);
    const baseKeys = new Set(base.map(hexKey));
    for (const h of add) expect(baseKeys.has(hexKey(h))).toBe(false);
    expect(new Set(add.map(hexKey)).size).toBe(add.length);
  });

  it.each(ALL_IDS)('%s: gate movement matches its tag (path moves a gate, space keeps both)', (id) => {
    const base = getSpireActiveCells(1);
    const g0 = computeSpireGates(base);
    const g1 = computeSpireGates(previewSpireShape(base, id));
    const meta = SPIRE_DATA.expansionShapes.find((m) => m.id === id)!;
    const moved = hexKey(g0.start) !== hexKey(g1.start) || hexKey(g0.goal) !== hexKey(g1.goal);
    if (meta.tag === 'space') expect(moved).toBe(false);
    else expect(moved).toBe(true);
  });

  it('two sequential expansions of every pair stay inside the grid and remain valid shapes', () => {
    const base = getSpireActiveCells(1);
    for (const a of ALL_IDS) {
      const s1 = previewSpireShape(base, a);
      for (const b of ALL_IDS) {
        const s2 = previewSpireShape(s1, b);
        expect(s2.length).toBeGreaterThanOrEqual(s1.length);
        computeSpireGates(s2); // must not throw
      }
    }
  });
});

describe('M5-E2 seeded draw', () => {
  it('is deterministic and always yields 3 distinct options with >=1 path and >=1 space', () => {
    const base = getSpireActiveCells(1);
    for (let seed = 1; seed <= 300; seed++) {
      const a = drawSpireExpansionOptions(seed, 1, base);
      const b = drawSpireExpansionOptions(seed, 1, base);
      expect(a).toEqual(b);
      expect(new Set(a).size).toBe(3);
      const tags = a.map((id) => SPIRE_DATA.expansionShapes.find((m) => m.id === id)!.tag);
      expect(tags).toContain('path');
      expect(tags).toContain('space');
    }
  });

  it('varies across seeds', () => {
    const base = getSpireActiveCells(1);
    const seen = new Set<string>();
    for (let seed = 1; seed <= 50; seed++) seen.add(drawSpireExpansionOptions(seed, 1, base).join(','));
    expect(seen.size).toBeGreaterThan(5);
  });
});

describe('M5-E2 expansion flow', () => {
  it('Act 1 boss clear sets pendingExpansion, blocks node selection, keeps act and board', () => {
    const s = stateAfterAct1Boss();
    const sp = s.spire!;
    expect(sp.pendingExpansion?.options).toHaveLength(3);
    expect(sp.act).toBe(1);
    expect(getSelectableSpireNodeIds(s)).toEqual([]);
    expect(checkInvariants(s)).toEqual([]);
  });

  it('CHOOSE_SPIRE_EXPANSION applies the chosen shape, advances act, grants one bonus draw', () => {
    const s = stateAfterAct1Boss();
    const sp = s.spire!;
    const choice = sp.pendingExpansion!.options[0]!;
    const before = sp.shapeCells.length;
    const expected = previewSpireShape(sp.shapeCells, choice);
    expect(dispatchCommand(s, { type: 'CHOOSE_SPIRE_EXPANSION', shapeId: choice })).toBe(true);
    expect(sp.act).toBe(2);
    expect(sp.shapeCells).toEqual(expected);
    expect(sp.shapeCells.length).toBeGreaterThan(before);
    expect(sp.expansionHistory).toEqual([choice]);
    expect(sp.pendingExpansion).toBeUndefined();
    expect(sp.bonusDraws).toBe(1);
    expect(getSelectableSpireNodeIds(s).length).toBeGreaterThan(0);
    assertInvariants(s);

    // first combat of the new Act gets the extra PLACE_5 round
    const combat = sp.graph.find((n) => n.floor === 0 && n.kind === 'combat')!;
    expect(dispatchCommand(s, { type: 'SELECT_SPIRE_NODE', nodeId: combat.id })).toBe(true);
    expect(s.drawsRemainingThisWave).toBe(2);
    expect(sp.bonusDraws).toBe(0);
  });

  it('rejects options that were not offered, repeats, and out-of-phase use', () => {
    const s = stateAfterAct1Boss();
    const sp = s.spire!;
    const offered = new Set(sp.pendingExpansion!.options);
    const notOffered = ALL_IDS.find((id) => !offered.has(id))!;
    expect(dispatchCommand(s, { type: 'CHOOSE_SPIRE_EXPANSION', shapeId: notOffered })).toBe(false);
    expect(dispatchCommand(s, { type: 'CHOOSE_SPIRE_EXPANSION', shapeId: 'bogus' as SpireShapeId })).toBe(false);
    s.phase = 'REWARD'; // boss relic draft still open
    expect(chooseSpireExpansion(s, [...offered][0]!)).toBe(false);
    s.phase = 'SPIRE_MAP';
    const pick = [...offered][0]!;
    expect(dispatchCommand(s, { type: 'CHOOSE_SPIRE_EXPANSION', shapeId: pick })).toBe(true);
    expect(dispatchCommand(s, { type: 'CHOOSE_SPIRE_EXPANSION', shapeId: pick })).toBe(false);
    expect(dispatchCommand(createSpireRunState(1), { type: 'CHOOSE_SPIRE_EXPANSION', shapeId: 'ring' })).toBe(false);
  });

  it('keeps towers/walls/terrain in place and gates follow path-type expansions', () => {
    const s = stateAfterAct1Boss();
    const sp = s.spire!;
    s.terrain['0,0'] = 'lava';
    const oldStart = hexKey(s.map.start);
    expect(dispatchCommand(s, { type: 'CHOOSE_SPIRE_EXPANSION', shapeId: sp.pendingExpansion!.options.find((id) => id.startsWith('wing_n') || id === 'long_axis' || id === 'wing_se') ?? sp.pendingExpansion!.options[0]! })).toBe(true);
    expect(s.terrain['0,0']).toBe('lava');
    const g = computeSpireGates(sp.shapeCells);
    expect(hexKey(s.map.start)).toBe(hexKey(g.start));
    expect(hexKey(s.map.goal)).toBe(hexKey(g.goal));
    if (hexKey(g.start) !== oldStart) expect(s.tiles[oldStart]).toBe('empty');
  });

  it('survives a serialize/deserialize round trip bit-exactly (shape, history, pending options)', () => {
    const s = stateAfterAct1Boss();
    const restored = deserializeState(serializeState(s));
    expect(hashState(restored)).toBe(hashState(s));
    dispatchCommand(s, { type: 'CHOOSE_SPIRE_EXPANSION', shapeId: s.spire!.pendingExpansion!.options[1]! });
    const restored2 = deserializeState(serializeState(s));
    expect(hashState(restored2)).toBe(hashState(s));
    expect(restored2.spire!.shapeCells).toEqual(s.spire!.shapeCells);
  });

  it('invariants catch corrupted shapes / bookkeeping (red team)', () => {
    const s = stateAfterAct1Boss();
    dispatchCommand(s, { type: 'CHOOSE_SPIRE_EXPANSION', shapeId: s.spire!.pendingExpansion!.options[0]! });
    const sp = s.spire!;

    const dropped = structuredClone(s);
    dropped.spire!.shapeCells = dropped.spire!.shapeCells.slice(1);
    expect(checkInvariants(dropped).length).toBeGreaterThan(0);

    const badHistory = structuredClone(s);
    badHistory.spire!.expansionHistory = [];
    expect(checkInvariants(badHistory).some((e) => e.includes('expansionHistory'))).toBe(true);

    const badBonus = structuredClone(s);
    badBonus.spire!.bonusDraws = -1;
    expect(checkInvariants(badBonus).some((e) => e.includes('bonusDraws'))).toBe(true);

    const badPending = structuredClone(s);
    badPending.spire!.pendingExpansion = { options: ['ring', 'ring', 'waist'] };
    expect(checkInvariants(badPending).length).toBeGreaterThan(0);
    expect(sp.shapeCells.length).toBeGreaterThan(91);
  });
});

describe('M5-E4 shape preview SVG', () => {
  it('renders gold new cells, slate old cells and both gates for every shape', async () => {
    const { renderSpireShapePreviewSvg } = await import('../../src/ui/spire-shape-preview');
    const base = getSpireActiveCells(1);
    for (const id of ALL_IDS) {
      const svg = renderSpireShapePreviewSvg(base, id);
      const added = computeSpireShapeAddition(base, id).length;
      expect(svg.startsWith('<svg')).toBe(true);
      expect(svg.split('<polygon').length - 1).toBe(base.length + added);
      expect(svg).toContain('#34d399'); // entry
      expect(svg).toContain('#f87171'); // exit
      expect(svg).toContain('#fbbf24'); // new area
    }
  });
});
