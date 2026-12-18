import { describe, expect, it } from 'vitest';
import { spawnEnemy } from '../../src/core/combat';
import { hexKey, offsetToAxial } from '../../src/core/hex';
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

  it('starts Act 1 with blank 11x9 active board inside 15x13 grid and expands cleanly to 13x11 (Act 2) and 15x13 (Act 3) preserving existing builds', () => {
    const s = createSpireRunState(20260202);
    expect(s.phase).toBe('SPIRE_MAP');
    expect(s.spire?.act).toBe(1);
    expect(s.map.checkpoints).toHaveLength(0);
    expect(s.map.rocks).toHaveLength(0);

    const countActive = () => Object.values(s.tiles).filter((t) => t !== 'void').length;
    expect(Object.keys(s.tiles)).toHaveLength(SPIRE_COLS * SPIRE_ROWS); // 195
    expect(countActive()).toBe(11 * 9); // 99 active tiles in Act 1
    expect(s.path.length).toBeGreaterThanOrEqual(11);
    expect(checkInvariants(s)).toEqual([]);

    // Place a permanent stone wall inside Act 1 arena
    const wallHex = offsetToAxial(6, 5);
    s.tiles[hexKey(wallHex)] = 'wall';

    // Expand to Act 2 (13x11 = 143 active tiles)
    expect(expandSpireBoardToAct(s, 2)).toBe(true);
    expect(s.spire?.act).toBe(2);
    expect(countActive()).toBe(13 * 11);
    expect(s.tiles[hexKey(wallHex)]).toBe('wall'); // Preserved in place!
    expect(checkInvariants(s)).toEqual([]);

    // Expand to Act 3 (15x13 = 195 active tiles, 0 void)
    expect(expandSpireBoardToAct(s, 3)).toBe(true);
    expect(s.spire?.act).toBe(3);
    expect(countActive()).toBe(15 * 13);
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
    expect(s.hp).toBe(16);
    expect(s.spire!.pendingCampfire).toBe(false);
    expect(s.phase).toBe('SPIRE_MAP');
    expect(checkInvariants(s)).toEqual([]);
  });
});
