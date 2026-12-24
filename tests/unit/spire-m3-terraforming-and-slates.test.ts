import assert from 'node:assert/strict';
import { test } from 'vitest';
import { dealDamageToEnemy, spawnEnemy } from '../../src/core/combat';
import { axialToUnitPixel, hexKey, hexNeighbors } from '../../src/core/hex';
import { spireHex } from '../helpers/spire-coords';
import {
  RUNIC_SLATE_IDS,
  applyTerraformCard,
  assertInvariants,
  canPlaceTerraformCard,
  createSpireRunState,
  createTerraformCard,
  deserializeState,
  dispatchCommand,
  getTowerAttackSpeed,
  getTowerBaseDamage,
  getTowerEffectiveRange,
  getTowerSameColorCount,
  pickSpireShrineCard,
  serializeState,
  stepSimulation,
  FIXED_DT,
} from '../../src/core/simulation';
import type { Tower } from '../../src/core/types';

function addTestTower(
  state: ReturnType<typeof createSpireRunState>,
  coord: { q: number; r: number },
  color: Tower['color'] = 'blue',
  tier: Tower['tier'] = 2,
): Tower {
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
    kills: 0,
    totalDamage: 0,
    mergeHasteBonus: 0,
    lastFireAngle: 0,
    lastFireTime: -99,
  };
  state.towers.push(tower);
  state.tiles[hexKey(coord)] = 'tower';
  return tower;
}

test('M3: Spire starts with starter terraformHand and Shrine 3-choice draft works', () => {
  const state = createSpireRunState(20260301);
  assert.ok(state.spire);
  assert.equal(state.spire.terraformHand.length, 2);
  assert.equal(state.spire.terraformHand[0]!.kind, 'checkpoint');
  assert.equal(state.spire.terraformHand[1]!.kind, 'slate');

  // Force a shrine node to be selectable and test 3-choice draft
  const f0 = state.spire.graph.find((n) => n.floor === 0)!;
  f0.kind = 'shrine';
  assert.equal(dispatchCommand(state, { type: 'SELECT_SPIRE_NODE', nodeId: f0.id }), true);
  assert.equal(state.spire.pendingShrineChoices?.length, 3);
  assert.equal(state.spire.totalFloorsCleared, 0);

  const handBefore = state.spire.terraformHand.length;
  assert.equal(pickSpireShrineCard(state, 1), true);
  assert.equal(state.spire.pendingShrineChoices, undefined);
  assert.equal(state.spire.terraformHand.length, handBefore + 1);
  assert.equal(state.spire.totalFloorsCleared, 1);
  assertInvariants(state);
});

test('M3: Affix Checkpoint auto-longest-path insertion, spacing check, and all 5 affixes trigger once', () => {
  const state = createSpireRunState(20260302);
  const startLen = state.path.length;

  // Placing adjacent to Start (distance 1) is rejected
  const cpCard = state.spire!.terraformHand[0]!;
  // Adjacent (distance 1) to the entry gate, which now sits on the hexagon's top-left corner
  const nearStart = hexNeighbors(state.map.start).find((h) => state.tiles[hexKey(h)] === 'empty')!;
  const bad = canPlaceTerraformCard(state, cpCard.uid, nearStart);
  assert.equal(bad.valid, false);

  // Placing in upper arena (col 7, row 3) extends the path cleanly
  const cpCoord = spireHex(7, 3);
  assert.equal(
    dispatchCommand(state, { type: 'APPLY_TERRAFORM_CARD', cardUid: cpCard.uid, coord: cpCoord }),
    true,
  );
  assert.equal(state.tiles[hexKey(cpCoord)], 'checkpoint');
  assert.equal(state.map.checkpoints.length, 1);
  assert.ok(state.path.length > startLen, 'Checkpoint should lengthen the path');
  assertInvariants(state);

  // Checkpoints are pure maze-routing waypoints (no extra affix effects)
  const s = createSpireRunState(20260303);
  const c = createTerraformCard(s, 'checkpoint');
  s.spire!.terraformHand.push(c);
  const coord = spireHex(7, 6);
  assert.equal(applyTerraformCard(s, c.uid, coord), true);
  s.phase = 'COMBAT';
  const goldBefore = s.gold;
  const e = spawnEnemy(s, 'JUGGER', 500, {
    x: 0,
    y: 0,
    path: [coord, spireHex(8, 6)],
    pathIndex: 1,
    progress: 0,
    currentHex: coord,
  });
  const armorBefore = e.baseArmor;
  stepSimulation(s, FIXED_DT);
  assert.equal(e.baseArmor, armorBefore);
  assert.equal(s.gold, goldBefore);
  assert.equal(e.chillRatio, 0);
  assert.equal(e.poisonStacks.length, 0);
  assert.equal(e.burnRemaining, 0);
});

test('M3: All 6 Spatial Altar Slates work and can be placed directly under an existing tower', () => {
  const state = createSpireRunState(20260304);
  const coord = spireHex(6, 5);
  const tower = addTestTower(state, coord, 'blue', 2);
  const adjList = hexNeighbors(coord);
  for (const ah of adjList) {
    state.tiles[hexKey(ah)] = 'empty';
  }

  const baseDmg = getTowerBaseDamage(tower, state);
  const baseRange = getTowerEffectiveRange(tower, state);
  const baseSpd = getTowerAttackSpeed(tower, state);

  // 1. slate_sniper: +2 range, no flat dmg bonus, no speed penalty, +10%/hex (>1) distance dmg
  const sniperCard = createTerraformCard(state, 'slate', { slateId: 'slate_sniper' });
  state.spire!.terraformHand.push(sniperCard);
  assert.equal(applyTerraformCard(state, sniperCard.uid, coord), true);
  assert.ok(Math.abs(getTowerBaseDamage(tower, state) - baseDmg) < 0.01);
  assert.equal(getTowerEffectiveRange(tower, state), baseRange + 2);
  assert.ok(Math.abs(getTowerAttackSpeed(tower, state) - baseSpd) < 0.01);

  const farHex = { q: coord.q + 3, r: coord.r };
  const eFar = spawnEnemy(state, 'GRUNT', 500, { x: 0, y: 0, path: [farHex], pathIndex: 0, progress: 0, currentHex: farHex });
  const dealtFar = dealDamageToEnemy(state, eFar, 100, { sourceTower: tower, isTrueDamage: true });
  assert.ok(Math.abs(dealtFar - 130) < 0.01, `Expected 130 (+30% for dist 3), got ${dealtFar}`);

  // 2. slate_path_haste: +15% haste per adjacent path hex (cap 6 = +90%)
  const hasteCard = createTerraformCard(state, 'slate', { slateId: 'slate_path_haste' });
  state.spire!.terraformHand.push(hasteCard);
  assert.equal(applyTerraformCard(state, hasteCard.uid, coord), true);
  const origPath = state.path;
  state.path = [adjList[0]!, adjList[1]!];
  assert.ok(Math.abs(getTowerAttackSpeed(tower, state) / baseSpd - 1.3) < 0.01);
  state.path = origPath;

  // 3. slate_solo: +45% dmg & +15% atk spd when no adjacent tower
  const soloCard = createTerraformCard(state, 'slate', { slateId: 'slate_solo' });
  state.spire!.terraformHand.push(soloCard);
  assert.equal(applyTerraformCard(state, soloCard.uid, coord), true);
  assert.ok(Math.abs(getTowerBaseDamage(tower, state) / baseDmg - 1.45) < 0.01);
  assert.ok(Math.abs(getTowerAttackSpeed(tower, state) / baseSpd - 1.15) < 0.01);

  // 4. slate_axis: +15% dmg per adjacent tower/fixture (cap 3 = +45%); >=3 gives +1 range
  const axisCard = createTerraformCard(state, 'slate', { slateId: 'slate_axis' });
  state.spire!.terraformHand.push(axisCard);
  assert.equal(applyTerraformCard(state, axisCard.uid, coord), true);
  state.tiles[hexKey(adjList[0]!)] = 'tower';
  state.tiles[hexKey(adjList[1]!)] = 'ember_crucible';
  state.tiles[hexKey(adjList[2]!)] = 'arc_pylon';
  assert.ok(Math.abs(getTowerBaseDamage(tower, state) / baseDmg - 1.45) < 0.01);
  assert.equal(getTowerEffectiveRange(tower, state), baseRange + 1);
  for (const ah of adjList) {
    state.tiles[hexKey(ah)] = 'empty';
  }

  // 5. slate_purity: pure mono-color only (+1 virtual same-color socket)
  const purityCard = createTerraformCard(state, 'slate', { slateId: 'slate_purity' });
  state.spire!.terraformHand.push(purityCard);
  assert.equal(applyTerraformCard(state, purityCard.uid, coord), true);
  assert.equal(getTowerSameColorCount(tower, state), 1);
  assert.equal(getTowerEffectiveRange(tower, state), baseRange + 1);
  assert.ok(getTowerBaseDamage(tower, state) > baseDmg);

  // 6. slate_prism_amp: +18% dmg per distinct color (cap 3 = +54%)
  const prismCard = createTerraformCard(state, 'slate', { slateId: 'slate_prism_amp' });
  state.spire!.terraformHand.push(prismCard);
  assert.equal(applyTerraformCard(state, prismCard.uid, coord), true);
  tower.elementSockets = [{ color: 'red', tier: 1 }, { color: 'green', tier: 1 }];
  assert.ok(Math.abs(getTowerBaseDamage(tower, state) / baseDmg - 1.54) < 0.01);
});

test('M3: All 5 Spatial Path Slates (repulse, vortex, stasis, bend, alchemy) function accurately with zero direct damage', () => {
  const pHex = spireHex(6, 6);

  // 1. slate_repulse: pushes enemy back 2 hexes with 0 direct damage
  const s1 = createSpireRunState(20260305);
  const pathSeg = [spireHex(4, 6), spireHex(5, 6), spireHex(6, 6), spireHex(7, 6)];
  const repCard = createTerraformCard(s1, 'slate', { slateId: 'slate_repulse' });
  s1.spire!.terraformHand.push(repCard);
  assert.equal(applyTerraformCard(s1, repCard.uid, pHex), true);
  s1.phase = 'COMBAT';
  const e1 = spawnEnemy(s1, 'GRUNT', 500, {
    x: 0,
    y: 0,
    path: pathSeg,
    pathIndex: 2,
    progress: 2,
    currentHex: pHex,
  });
  stepSimulation(s1, FIXED_DT);
  assert.equal(e1.hp, 500);
  assert.ok(e1.pathIndex <= 1);
  assert.ok((e1.repulseImmunity ?? 0) > 4.0);

  // 2. slate_vortex: pulls enemy within 2 hexes onto slate center with 0.6s stun & 0 direct damage
  const s2 = createSpireRunState(20260306);
  const vorCard = createTerraformCard(s2, 'slate', { slateId: 'slate_vortex' });
  s2.spire!.terraformHand.push(vorCard);
  assert.equal(applyTerraformCard(s2, vorCard.uid, pHex), true);
  s2.phase = 'COMBAT';
  const e2 = spawnEnemy(s2, 'JUGGER', 500, {
    x: 0,
    y: 0,
    path: pathSeg,
    pathIndex: 0,
    progress: 0,
    currentHex: pathSeg[0]!,
  });
  stepSimulation(s2, FIXED_DT);
  assert.equal(e2.hp, 500);
  assert.deepEqual(e2.currentHex, pHex);
  assert.ok((e2.stunRemaining ?? 0) > 0.4);

  // 3. slate_stasis: extends soft debuffs on entry (+2s cap 6s, CD 4s), 0 direct damage
  const s3 = createSpireRunState(20260307);
  const stCard = createTerraformCard(s3, 'slate', { slateId: 'slate_stasis' });
  s3.spire!.terraformHand.push(stCard);
  assert.equal(applyTerraformCard(s3, stCard.uid, pHex), true);
  s3.phase = 'COMBAT';
  const e3 = spawnEnemy(s3, 'GRUNT', 500, {
    x: 0,
    y: 0,
    path: pathSeg,
    pathIndex: 2,
    progress: 2,
    currentHex: pHex,
  });
  e3.vulnRemaining = 2.0;
  stepSimulation(s3, FIXED_DT);
  assert.equal(e3.hp, 500);
  assert.ok((e3.vulnRemaining ?? 0) >= 3.9);
  assert.ok((e3.stasisExtendCd ?? 0) > 3.0);

  // 4. slate_bend: turn angle sets bendImbalanceRemaining (3.5s, +40% gem tower dmg), 0 direct damage
  const s4b = createSpireRunState(20260310);
  const bendCard = createTerraformCard(s4b, 'slate', { slateId: 'slate_bend' });
  s4b.spire!.terraformHand.push(bendCard);
  assert.equal(applyTerraformCard(s4b, bendCard.uid, pHex), true);
  const cornerPath = [spireHex(5, 6), pHex, spireHex(6, 5)];
  const prevPx = axialToUnitPixel(cornerPath[0]!);
  s4b.phase = 'COMBAT';
  const eb = spawnEnemy(s4b, 'GRUNT', 500, {
    x: prevPx.x,
    y: prevPx.y,
    path: cornerPath,
    pathIndex: 1,
    progress: 0,
    currentHex: cornerPath[0]!,
  });
  for (let i = 0; i < 160 && (eb.bendImbalanceRemaining ?? 0) === 0; i++) {
    stepSimulation(s4b, FIXED_DT);
  }
  assert.equal(eb.hp, 500);
  assert.ok((eb.bendImbalanceRemaining ?? 0) > 3.0);
  const tower = addTestTower(s4b, spireHex(5, 5), 'red', 1);
  const dealtBend = dealDamageToEnemy(s4b, eb, 100, { sourceTower: tower, isTrueDamage: true });
  assert.ok(Math.abs(dealtBend - 140) < 0.01, `Expected 140 (+40% bend imbalance), got ${dealtBend}`);

  // 5. slate_alchemy (+4G when enemy dies on or adjacent to slate)
  const s4 = createSpireRunState(20260308);
  const alcCard = createTerraformCard(s4, 'slate', { slateId: 'slate_alchemy' });
  s4.spire!.terraformHand.push(alcCard);
  assert.equal(applyTerraformCard(s4, alcCard.uid, pHex), true);
  const adjHex = hexNeighbors(pHex)[0]!;
  const e4 = spawnEnemy(s4, 'GRUNT', 10, { x: 0, y: 0, path: [adjHex], pathIndex: 0, progress: 0, currentHex: adjHex });
  const goldBefore = s4.gold;
  dealDamageToEnemy(s4, e4, 50, { sourceTower: null, isTrueDamage: true });
  assert.equal(s4.gold, goldBefore + e4.rewardGold + 4);
});

test('M3: Terrain cards support 點石成地貌, multi-charge consumption, and Save/Load round-trip', () => {
  const state = createSpireRunState(20260309);
  const wallCoord = spireHex(5, 4);
  state.tiles[hexKey(wallCoord)] = 'wall';

  // Plateau card has 2 charges and can convert a wall directly into a plateau!
  const plat = createTerraformCard(state, 'plateau');
  state.spire!.terraformHand.push(plat);
  assert.equal(plat.charges, 2);
  assert.equal(applyTerraformCard(state, plat.uid, wallCoord), true);
  assert.equal(state.tiles[hexKey(wallCoord)], 'plateau');
  assert.equal(state.elevation[hexKey(wallCoord)], 1);
  assert.equal(plat.charges, 1);

  // Ancient prism is immediately restored
  const prismCoord = spireHex(8, 4);
  const prism = createTerraformCard(state, 'ancient_prism');
  state.spire!.terraformHand.push(prism);
  assert.equal(applyTerraformCard(state, prism.uid, prismCoord), true);
  assert.equal(state.tiles[hexKey(prismCoord)], 'ancient_prism');
  assert.ok(state.restoredPrisms.includes(hexKey(prismCoord)));

  // Save/Load round-trip preserves slates and terraformHand
  const slateCard = createTerraformCard(state, 'slate', { slateId: RUNIC_SLATE_IDS[0]! });
  state.spire!.terraformHand.push(slateCard);
  const slateCoord = spireHex(6, 6);
  assert.equal(applyTerraformCard(state, slateCard.uid, slateCoord), true);

  const saved = serializeState(state);
  const restored = deserializeState(saved);
  assert.equal(restored.slates?.[hexKey(slateCoord)], RUNIC_SLATE_IDS[0]);
  assert.equal(restored.spire?.terraformHand.length, state.spire!.terraformHand.length);
  assertInvariants(restored);
});
