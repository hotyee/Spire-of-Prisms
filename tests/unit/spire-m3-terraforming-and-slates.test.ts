import assert from 'node:assert/strict';
import { test } from 'vitest';
import { dealDamageToEnemy, spawnEnemy } from '../../src/core/combat';
import { hexKey, hexNeighbors } from '../../src/core/hex';
import { spireHex } from '../helpers/spire-coords';
import {
  CHECKPOINT_AFFIX_IDS,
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

  // Test all 5 checkpoint affixes trigger once per enemy
  for (const affix of CHECKPOINT_AFFIX_IDS) {
    const s = createSpireRunState(20260303);
    const c = createTerraformCard(s, 'checkpoint', { checkpointAffix: affix });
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
    if (affix === 'shred') assert.equal(e.baseArmor, Math.max(0, armorBefore - 12));
    if (affix === 'gold') assert.equal(s.gold, goldBefore + 2);
    if (affix === 'frost') assert.ok(e.chillRatio >= 0.4 && e.chillRemaining > 2.5);
    if (affix === 'poison') assert.equal(e.poisonStacks.length, 3);
    if (affix === 'burn') assert.ok(e.burnRemaining > 3.5 && e.burnDps > 0);
    // Stepping again on the same checkpoint must NOT trigger a second time
    const goldAfterFirst = s.gold;
    e.currentHex = coord;
    stepSimulation(s, FIXED_DT);
    if (affix === 'gold') assert.equal(s.gold, goldAfterFirst);
  }
});

test('M3: All 4 Runic Altar Slates work and can be placed directly under an existing tower', () => {
  const state = createSpireRunState(20260304);
  const coord = spireHex(6, 5);
  const tower = addTestTower(state, coord, 'blue', 2);

  const baseDmg = getTowerBaseDamage(tower, state);
  const baseRange = getTowerEffectiveRange(tower, state);
  const baseSpd = getTowerAttackSpeed(tower, state);

  // 1. slate_sniper: +40% dmg, +2 range, -15% spd (placed directly under existing tower!)
  const sniperCard = createTerraformCard(state, 'slate', { slateId: 'slate_sniper' });
  state.spire!.terraformHand.push(sniperCard);
  assert.equal(applyTerraformCard(state, sniperCard.uid, coord), true);
  assert.ok(Math.abs(getTowerBaseDamage(tower, state) - baseDmg * 1.4) < 0.01);
  assert.equal(getTowerEffectiveRange(tower, state), baseRange + 2);
  assert.ok(Math.abs(getTowerAttackSpeed(tower, state) - baseSpd * 0.85) < 0.01);

  // 2. slate_path_haste: +14% haste per adjacent path hex
  const hasteCard = createTerraformCard(state, 'slate', { slateId: 'slate_path_haste' });
  state.spire!.terraformHand.push(hasteCard);
  assert.equal(applyTerraformCard(state, hasteCard.uid, coord), true);
  assert.ok(getTowerAttackSpeed(tower, state) > baseSpd, 'Adjacent to path row should boost haste');

  // 3. slate_purity: +1 virtual same-color socket -> +1 range on blue + dmg/haste boost
  const purityCard = createTerraformCard(state, 'slate', { slateId: 'slate_purity' });
  state.spire!.terraformHand.push(purityCard);
  assert.equal(applyTerraformCard(state, purityCard.uid, coord), true);
  assert.equal(getTowerSameColorCount(tower, state), 1);
  assert.equal(getTowerEffectiveRange(tower, state), baseRange + 1);
  assert.ok(getTowerBaseDamage(tower, state) > baseDmg);

  // 4. slate_echo: refracts 35% rawDamage to 1 nearby enemy within 2 hexes
  const echoCard = createTerraformCard(state, 'slate', { slateId: 'slate_echo' });
  state.spire!.terraformHand.push(echoCard);
  assert.equal(applyTerraformCard(state, echoCard.uid, coord), true);
  const h1 = spireHex(6, 6);
  const h2 = spireHex(7, 6);
  const e1 = spawnEnemy(state, 'GRUNT', 200, { x: 0, y: 0, path: [h1], pathIndex: 0, progress: 0, currentHex: h1 });
  const e2 = spawnEnemy(state, 'GRUNT', 200, { x: 1, y: 0, path: [h2], pathIndex: 0, progress: 0, currentHex: h2 });
  dealDamageToEnemy(state, e1, 100, { sourceTower: tower });
  assert.ok(e2.hp < 200, 'slate_echo should refract 35% damage to nearby enemy');
});

test('M3: All 4 Runic Path Slates (vuln, shatter, catalyze, alchemy) function accurately', () => {
  // 1. slate_vuln (+25% damage taken)
  const s1 = createSpireRunState(20260305);
  const pHex = spireHex(6, 6);
  const vulnCard = createTerraformCard(s1, 'slate', { slateId: 'slate_vuln' });
  s1.spire!.terraformHand.push(vulnCard);
  assert.equal(applyTerraformCard(s1, vulnCard.uid, pHex), true);
  s1.phase = 'COMBAT';
  const e1 = spawnEnemy(s1, 'GRUNT', 500, { x: 0, y: 0, path: [pHex, spireHex(7, 6)], pathIndex: 1, progress: 0, currentHex: pHex });
  stepSimulation(s1, FIXED_DT);
  assert.ok((e1.vulnRemaining ?? 0) > 2.5);
  const dealt = dealDamageToEnemy(s1, e1, 100, { sourceTower: null, isTrueDamage: true });
  assert.ok(Math.abs(dealt - 125) < 0.01, `Expected 125 with +25% vuln, got ${dealt}`);

  // 2. slate_shatter (chill + shatter)
  const s2 = createSpireRunState(20260306);
  const shCard = createTerraformCard(s2, 'slate', { slateId: 'slate_shatter' });
  s2.spire!.terraformHand.push(shCard);
  assert.equal(applyTerraformCard(s2, shCard.uid, pHex), true);
  s2.phase = 'COMBAT';
  const e2 = spawnEnemy(s2, 'JUGGER', 500, { x: 0, y: 0, path: [pHex, spireHex(7, 6)], pathIndex: 1, progress: 0, currentHex: pHex });
  stepSimulation(s2, FIXED_DT);
  assert.ok(e2.chillRatio >= 0.35 && e2.shatterAmount >= 15);

  // 3. slate_catalyze (detonates 25% of remaining burn + poison as true damage with 3s CD)
  const s3 = createSpireRunState(20260307);
  const catCard = createTerraformCard(s3, 'slate', { slateId: 'slate_catalyze' });
  s3.spire!.terraformHand.push(catCard);
  assert.equal(applyTerraformCard(s3, catCard.uid, pHex), true);
  s3.phase = 'COMBAT';
  const e3 = spawnEnemy(s3, 'GRUNT', 500, { x: 0, y: 0, path: [pHex, spireHex(7, 6)], pathIndex: 1, progress: 0, currentHex: pHex });
  e3.burnDps = 40;
  e3.burnRemaining = 4.0; // 160 remaining burn -> 25% = 40 burst!
  stepSimulation(s3, FIXED_DT);
  assert.ok(e3.hp <= 461, `Expected catalyze burst of ~40 true damage, hp=${e3.hp}`);
  assert.ok((e3.slateCatalyzeCd ?? 0) > 2.5);

  // 4. slate_alchemy (+3G when enemy dies on or adjacent to slate)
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

  // Save/Load round-trip preserves slates, checkpointAffixes, and terraformHand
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
