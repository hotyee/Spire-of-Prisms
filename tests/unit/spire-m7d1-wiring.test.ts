import { describe, expect, it } from 'vitest';
import {
  assertInvariants,
  createSpireRunState,
  dispatchCommand,
  expandSpireBoardToAct,
  getSchoolTowerDamageMult,
  getSelectableSpireNodeIds,
  getTowerUnifiedBaseDamage,
  selectSpireNode,
} from '../../src/core/simulation';
import { GEM_SPECS } from '../../src/core/data';
import { dealDamageToEnemy, spawnEnemy } from '../../src/core/combat';
import { stepCombatTick } from '../../src/core/waves';
import { hexKey } from '../../src/core/hex';
import { getSpireCenter } from '../../src/core/spire';
import type { Tower } from '../../src/core/types';

function makeTower(state: ReturnType<typeof createSpireRunState>, q: number, r: number, color: Tower['color']): Tower {
  const tower: Tower = {
    id: state.nextEntityId++,
    coord: { q, r },
    color,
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

describe('Spire M7-D1: End-to-end 4-school wiring', () => {
  it('wires tinker run-start kit and Act expansion free reroll', () => {
    const base = createSpireRunState(101);
    const tinker = createSpireRunState(101, { schoolId: 'tinker' });
    expect(tinker.schoolId).toBe('tinker');
    expect(tinker.freeRerollsLeftThisMap).toBe(base.freeRerollsLeftThisMap + 1);
    expect(tinker.spire!.terraformHand.length).toBe(base.spire!.terraformHand.length);

    const beforeExp = tinker.freeRerollsLeftThisMap;
    expect(expandSpireBoardToAct(tinker, 2, 'ring')).toBe(true);
    expect(tinker.freeRerollsLeftThisMap).toBe(beforeExp + 2);
    assertInvariants(tinker);
  });

  it('wires prism_lens run-start kit, 75% non-blue tradeoff, and Act expansion prism card', () => {
    const s = createSpireRunState(202, { schoolId: 'prism_lens', spire2Mode: true });
    expect(s.spire!.terraformHand.filter((c) => c.kind === 'ancient_prism').length).toBe(2);
    expect(s.gemBag).toHaveLength(0);

    const c = getSpireCenter();
    const blue = makeTower(s, c.q, c.r, 'blue');
    const red = makeTower(s, c.q + 1, c.r, 'red');
    expect(getSchoolTowerDamageMult(s, blue)).toBe(1);
    expect(getSchoolTowerDamageMult(s, red)).toBe(0.75);

    const e1 = spawnEnemy(s, 'GRUNT', 1000);
    const e2 = spawnEnemy(s, 'GRUNT', 1000);
    const blueBase = getTowerUnifiedBaseDamage(s, blue);
    const redBase = getTowerUnifiedBaseDamage(s, red);
    expect(dealDamageToEnemy(s, e1, blueBase, { sourceTower: blue, isTrueDamage: true, critChance: 0 })).toBeCloseTo(blueBase, 4);
    expect(dealDamageToEnemy(s, e2, redBase, { sourceTower: red, isTrueDamage: true, critChance: 0 })).toBeCloseTo(redBase, 4);
    expect(redBase / blueBase).toBeCloseTo((GEM_SPECS.red.baseDamage[1]! * 0.75) / GEM_SPECS.blue.baseDamage[1]!, 4);

    const prismsBefore = s.spire!.terraformHand.filter((card) => card.kind === 'ancient_prism').length;
    expect(expandSpireBoardToAct(s, 2, 'ring')).toBe(true);
    expect(s.spire!.terraformHand.filter((card) => card.kind === 'ancient_prism').length).toBe(prismsBefore + 1);
    assertInvariants(s);
  });

  it('wires Plan B Sculptor start kit, PLACE_5 flow, every-2-floors bonus draft, and zero-damage terrain decoupling', () => {
    const s = createSpireRunState(404, { schoolId: 'sculptor' });
    expect(s.spire!.terraformHand.filter((c) => c.kind === 'slate')).toHaveLength(2);
    expect(s.spire!.terraformHand.filter((c) => c.kind === 'checkpoint')).toHaveLength(2);

    const firstNode = getSelectableSpireNodeIds(s)[0]!;
    expect(selectSpireNode(s, firstNode)).toBe(true);
    expect(s.phase).toBe('PLACE_5');

    // Bonus 3-pick-1 spatial slate draft triggers after every 2 cleared floors
    s.spire!.totalFloorsCleared = 2;
    s.spire!.currentNodeId = firstNode;
    s.phase = 'SPIRE_MAP';
    const nextId = getSelectableSpireNodeIds(s)[0]!;
    const nextNode = s.spire!.graph.find((n) => n.id === nextId)!;
    nextNode.kind = 'combat';
    nextNode.waveDef = s.spire!.graph.find((n) => n.id === firstNode)!.waveDef;
    expect(selectSpireNode(s, nextId)).toBe(true);
    expect(s.spire!.pendingSculptorChoices?.length).toBe(3);

    expect(dispatchCommand(s, { type: 'PICK_SCULPTOR_CARD', choiceIndex: 0 })).toBe(true);
    expect(s.spire!.pendingSculptorChoices).toBeUndefined();

    // Terrain deals zero direct step damage in Spire Plan B
    const targetHex = s.path[1]!;
    s.terrain![hexKey(targetHex)] = 'lava';
    const e = spawnEnemy(s, 'GRUNT', 500);
    e.path = [...s.path];
    e.pathIndex = 1;
    s.enemies.push(e);
    s.spawnQueue = [];
    s.phase = 'COMBAT';
    const hpBefore = e.hp;
    for (let i = 0; i < 30; i++) {
      stepCombatTick(s, 0.05);
    }
    expect(e.hp).toBe(hpBefore);
    assertInvariants(s);
  });
});
