import { describe, expect, it } from 'vitest';
import { spawnEnemy } from '../../src/core/combat';
import { hexKey } from '../../src/core/hex';
import { spireHex } from '../helpers/spire-coords';
import { checkInvariants } from '../../src/core/invariants';
import {
  SPIRE_COLS,
  SPIRE_FLOORS_PER_ACT,
  SPIRE_ROWS,
  createSpireRunState,
  deserializeState,
  dispatchCommand,
  expandSpireBoardToAct,
  generateSpireActGraph,
  getSelectableSpireNodeIds,
  serializeState,
} from '../../src/core/simulation';

describe('Spire of Prisms M2: Spire DAG Generator & Expanding Blank Board', () => {
  it('generates deterministic 9-floor Act DAGs with full reachability and single Act Boss on Floor 8', () => {
    const g1 = generateSpireActGraph(20260101, 1, 0);
    const g2 = generateSpireActGraph(20260101, 1, 0);
    expect(g1).toEqual(g2);

    const byId = new Map(g1.map((n) => [n.id, n]));
    for (let f = 0; f < SPIRE_FLOORS_PER_ACT; f++) {
      const floorNodes = g1.filter((n) => n.floor === f);
      expect(floorNodes.length).toBeGreaterThanOrEqual(1);
      if (f === SPIRE_FLOORS_PER_ACT - 1) {
        expect(floorNodes).toHaveLength(1);
        expect(floorNodes[0]!.kind).toBe('boss');
      } else {
        for (const n of floorNodes) {
          expect(n.nextIds.length).toBeGreaterThanOrEqual(1);
          for (const nid of n.nextIds) {
            const target = byId.get(nid);
            expect(target).toBeDefined();
            expect(target!.floor).toBe(f + 1);
          }
        }
      }
      if (f > 0) {
        const prevFloor = g1.filter((n) => n.floor === f - 1);
        for (const n of floorNodes) {
          const hasParent = prevFloor.some((p) => p.nextIds.includes(n.id));
          expect(hasParent).toBe(true);
        }
      }
    }
  });

  it('starts Act 1 with a blank r=5 hexagon (91 cells) inside the 21x21 grid and expands to r=6 (Act 2) and r=7 (Act 3) preserving existing builds, with gates following the top-left/bottom-right boundary', () => {
    const s = createSpireRunState(20260202);
    expect(s.phase).toBe('SPIRE_MAP');
    expect(s.spire?.act).toBe(1);
    expect(s.map.checkpoints).toHaveLength(0);
    expect(s.map.rocks).toHaveLength(0);

    const countActive = () => Object.values(s.tiles).filter((t) => t !== 'void').length;
    expect(Object.keys(s.tiles)).toHaveLength(SPIRE_COLS * SPIRE_ROWS); // 441
    expect(countActive()).toBe(91); // r=5 hexagon: 3r(r+1)+1
    expect(s.path.length).toBeGreaterThanOrEqual(11);
    expect(checkInvariants(s)).toEqual([]);
    // Gates: entry = top-left corner, exit = bottom-right corner of the hexagon (axis length 10)
    const g1 = { start: hexKey(s.map.start), goal: hexKey(s.map.goal) };
    expect(s.map.start.q + 2 * s.map.start.r).toBeLessThan(s.map.goal.q + 2 * s.map.goal.r);
    expect(s.tiles[g1.start]).toBe('start');
    expect(s.tiles[g1.goal]).toBe('goal');

    // Place a permanent stone wall inside Act 1 arena
    const wallHex = spireHex(6, 5);
    s.tiles[hexKey(wallHex)] = 'wall';

    // Expand to Act 2 (r=6 = 127 active tiles)
    expect(expandSpireBoardToAct(s, 2)).toBe(true);
    expect(s.spire?.act).toBe(2);
    expect(countActive()).toBe(127);
    // Gates moved outward; former gates became plain path hexes
    expect(hexKey(s.map.start)).not.toBe(g1.start);
    expect(s.tiles[g1.start]).toBe('empty');
    expect(s.tiles[g1.goal]).toBe('empty');
    expect(s.tiles[hexKey(s.map.start)]).toBe('start');
    expect(s.tiles[hexKey(s.map.goal)]).toBe('goal');
    expect(s.tiles[hexKey(wallHex)]).toBe('wall'); // Preserved in place!
    expect(checkInvariants(s)).toEqual([]);

    // Expand to Act 3 (r=7 = 169 active tiles)
    expect(expandSpireBoardToAct(s, 3)).toBe(true);
    expect(s.spire?.act).toBe(3);
    expect(countActive()).toBe(169);
    expect(s.tiles[hexKey(wallHex)]).toBe('wall'); // Still preserved!
    expect(checkInvariants(s)).toEqual([]);
  });

  it('supports selecting Spire nodes, applying node affixes to spawned enemies, resolving Campfire, and bit-exact Save/Load', () => {
    const s = createSpireRunState(20260303);
    const selectable0 = getSelectableSpireNodeIds(s);
    expect(selectable0).toHaveLength(3);

    // Save/Load during SPIRE_MAP preserves full Spire state
    const restored = deserializeState(serializeState(s));
    expect(restored.phase).toBe('SPIRE_MAP');
    expect(restored.spire?.act).toBe(1);
    expect(restored.spire?.graph).toHaveLength(s.spire!.graph.length);

    // Select Floor 0 combat node -> enters PLACE_5 with injected WaveDef
    expect(dispatchCommand(s, { type: 'SELECT_SPIRE_NODE', nodeId: selectable0[0]! })).toBe(true);
    expect(s.phase).toBe('PLACE_5');
    expect(s.map.waves.length).toBeGreaterThanOrEqual(1);

    // Verify Spire active affixes apply armor & speed bonuses on spawn
    s.spire!.activeAffixes = ['armored', 'swift'];
    const baseEnemy = spawnEnemy(createSpireRunState(20260303), 'GRUNT', 100);
    const affixEnemy = spawnEnemy(s, 'GRUNT', 100);
    expect(affixEnemy.baseArmor).toBe(baseEnemy.baseArmor + 18);
    expect(affixEnemy.baseSpeed).toBeCloseTo(baseEnemy.baseSpeed * 1.15, 4);

    // Campfire resolution restores HP and returns to SPIRE_MAP
    s.phase = 'SPIRE_MAP';
    s.spire!.pendingCampfire = true;
    s.hp = 10;
    expect(dispatchCommand(s, { type: 'RESOLVE_SPIRE_CAMPFIRE', choice: 'heal' })).toBe(true);
    expect(s.hp).toBe(15);
    expect(s.spire!.pendingCampfire).toBe(false);
    expect(s.phase).toBe('SPIRE_MAP');
    expect(checkInvariants(s)).toEqual([]);
  });
});
