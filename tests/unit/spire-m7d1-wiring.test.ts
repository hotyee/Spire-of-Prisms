import { describe, expect, it } from 'vitest';
import {
  assertInvariants,
  confirmBuildTower,
  createSpireRunState,
  demolishWall,
  dispatchCommand,
  expandSpireBoardToAct,
  extractTowerToGemBag,
  getRerollCost,
  getSelectableSpireNodeIds,
  mirrorSpireCoord,
  placeCandidate,
  previewDemolishWall,
  selectSpireNode,
} from '../../src/core/simulation';
import { dealDamageToEnemy, spawnEnemy } from '../../src/core/combat';
import { stepCombatTick } from '../../src/core/waves';
import { hexKey } from '../../src/core/hex';
import { getSpireCenter } from '../../src/core/spire';
import type { HexCoord } from '../../src/core/types';

function pickOpenNonAxisCoords(state: ReturnType<typeof createSpireRunState>, count: number): HexCoord[] {
  const c = getSpireCenter();
  const out: HexCoord[] = [];
  for (let dq = 1; dq <= 4 && out.length < count; dq++) {
    for (let dr = -2; dr <= 2 && out.length < count; dr++) {
      const h = { q: c.q + dq, r: c.r + dr };
      if (state.tiles[hexKey(h)] !== 'empty') continue;
      const m = mirrorSpireCoord(h, c);
      if (state.tiles[hexKey(m)] !== 'empty') continue;
      if (hexKey(h) === hexKey(state.map.start) || hexKey(h) === hexKey(state.map.goal)) continue;
      out.push(h);
    }
  }
  return out;
}

describe('Spire M7-D1: End-to-end 4-school wiring', () => {
  it('wires tinker run-start kit and Act expansion free reroll', () => {
    const base = createSpireRunState(101);
    const tinker = createSpireRunState(101, { schoolId: 'tinker' });
    expect(tinker.schoolId).toBe('tinker');
    expect(tinker.freeRerollsLeftThisMap).toBe(base.freeRerollsLeftThisMap + 1);
    expect(tinker.spire!.terraformHand.length).toBe(base.spire!.terraformHand.length + 1);

    const beforeExp = tinker.freeRerollsLeftThisMap;
    expect(expandSpireBoardToAct(tinker, 2, 'ring')).toBe(true);
    expect(tinker.freeRerollsLeftThisMap).toBe(beforeExp + 1);
    assertInvariants(tinker);
  });

  it('wires mirror projection on confirmBuildTower, 75%/45% combat dmg, and echo demolish/extract guards', () => {
    const s = createSpireRunState(202, { schoolId: 'mirror' });
    const firstNode = getSelectableSpireNodeIds(s)[0]!;
    expect(selectSpireNode(s, firstNode)).toBe(true);
    expect(s.phase).toBe('PLACE_5');

    const coords = pickOpenNonAxisCoords(s, 5);
    expect(coords.length).toBe(5);
    for (const h of coords) {
      expect(placeCandidate(s, h)).toBe(true);
    }
    expect(confirmBuildTower(s, 0)).toBe(true);

    const owner = s.towers.find((t) => !t.isMirrorEcho)!;
    const echo = s.towers.find((t) => t.isMirrorEcho && t.mirrorOwnerId === owner.id);
    expect(echo).toBeTruthy();

    // Damage multipliers: 75% owner, 45% echo
    const e1 = spawnEnemy(s, 'GRUNT', 1000);
    const e2 = spawnEnemy(s, 'GRUNT', 1000);
    const dOwner = dealDamageToEnemy(s, e1, 100, { sourceTower: owner, isTrueDamage: true, critChance: 0 });
    const dEcho = dealDamageToEnemy(s, e2, 100, { sourceTower: echo!, isTrueDamage: true, critChance: 0 });
    expect(dOwner).toBe(75);
    expect(dEcho).toBe(45);

    // Cannot independently extract echo tower; extracting owner removes echo
    s.gold = 999;
    expect(extractTowerToGemBag(s, echo!.id)).toBe(false);
    expect(extractTowerToGemBag(s, owner.id)).toBe(true);
    expect(s.towers.some((t) => t.mirrorOwnerId === owner.id)).toBe(false);

    // Echo wall guards
    const echoWallEntries = Object.entries(s.mirrorWalls ?? {});
    if (echoWallEntries.length > 0) {
      const [echoKey, ownerKey] = echoWallEntries[0]!;
      const [eq, er] = echoKey.split(',').map(Number);
      const [oq, or] = ownerKey.split(',').map(Number);
      expect(previewDemolishWall(s, { q: eq!, r: er! }).valid).toBe(false);
      if (demolishWall(s, { q: oq!, r: or! })) {
        expect(s.mirrorWalls?.[echoKey]).toBeUndefined();
      }
    }
    assertInvariants(s);
  });

  it('wires resonance reroll tax via createSpireRunState', () => {
    const base = createSpireRunState(303, { schoolId: 'tinker' });
    const res = createSpireRunState(303, { schoolId: 'resonance' });
    base.freeRerollsLeftThisMap = 0;
    res.freeRerollsLeftThisMap = 0;
    expect(getRerollCost(res)).toBe(Math.ceil(getRerollCost(base) * 1.5));
    assertInvariants(res);
  });

  it('wires sculptor start kit, PREP 3-pick-1 card flow on combat floor, and hex-step trap damage', () => {
    const s = createSpireRunState(404, { schoolId: 'sculptor' });
    const addedKinds = s.spire!.terraformHand.slice(-3).map((c) => c.kind);
    expect(addedKinds).toEqual(['lava', 'checkpoint', 'slate']);

    const firstNode = getSelectableSpireNodeIds(s)[0]!;
    expect(selectSpireNode(s, firstNode)).toBe(true);
    expect(s.phase).toBe('PREP');
    expect(s.spire!.pendingSculptorChoices?.length).toBe(3);

    expect(dispatchCommand(s, { type: 'PICK_SCULPTOR_CARD', choiceIndex: 0 })).toBe(true);
    expect(s.spire!.pendingSculptorChoices).toBeUndefined();

    // Place lava on the second path hex and verify enemy takes trap damage when stepping on it
    const targetHex = s.path[1]!;
    s.terrain![hexKey(targetHex)] = 'lava';
    const e = spawnEnemy(s, 'GRUNT', 500);
    e.path = [...s.path];
    e.pathIndex = 1;
    s.enemies.push(e);
    s.spawnQueue = [];
    s.phase = 'COMBAT';
    const hpBefore = e.hp;
    for (let i = 0; i < 60 && (e.terrainResonanceStacks ?? 0) === 0; i++) {
      stepCombatTick(s, 0.05);
    }
    expect(e.terrainResonanceStacks ?? 0).toBeGreaterThanOrEqual(1);
    expect(e.hp).toBeLessThan(hpBefore);
    assertInvariants(s);
  });
});
