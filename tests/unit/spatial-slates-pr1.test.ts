import { describe, expect, it } from 'vitest';
import { dealDamageToEnemy, spawnEnemy } from '../../src/core/combat';
import { axialToUnitPixel, hexKey, hexNeighbors } from '../../src/core/hex';
import {
  FIXED_DT,
  applyTerraformCard,
  assertInvariants,
  canMoveSlate,
  createSpireRunState,
  createTerraformCard,
  dispatchCommand,
  generateTerraformChoices,
  getTowerAttackSpeed,
  getTowerBaseDamage,
  getTowerEffectiveRange,
  getTowerSameColorCount,
  stepSimulation,
} from '../../src/core/simulation';
import { isPureMonoColorTower } from '../../src/core/state';
import { spawnExpansionLandmarks } from '../../src/core/spire2-events';
import { pickSculptorCard } from '../../src/core/schools';
import type { Tower } from '../../src/core/types';

function makeTower(id: number, coord: { q: number; r: number }, color: Tower['color'], tier: Tower['tier']): Tower {
  return {
    id,
    coord,
    color,
    tier,
    overcharge: 0,
    elementSockets: [],
    awakeningId: null,
    masteryLevel: 0,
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
}

describe('Zero-Damage Spatial Slates (11 Slates) & Plan B Sculptor (PR-1)', () => {
  it('generateTerraformChoices drafts 100% distinct Spatial Slates and expansion tiles are clean empty hexes', () => {
    for (const schoolId of ['tinker', 'ember_mortar', 'volt_conductor', 'prism_lens', 'prism_weaver', 'sculptor'] as const) {
      const s = createSpireRunState(5100, { schoolId });
      for (let i = 0; i < 20; i++) {
        const choices = generateTerraformChoices(s, 3);
        expect(choices).toHaveLength(3);
        expect(choices.every((c) => c.kind === 'slate')).toBe(true);
        expect(new Set(choices.map((c) => c.slateId)).size).toBe(3);
      }
      expect(spawnExpansionLandmarks(s, s.path.slice(1, 5), 3)).toEqual([]);
    }
  });

  it('slate_repulse pushes enemies back 2 hexes (Boss 1 hex) with 5s immunity and ZERO direct damage', () => {
    const s = createSpireRunState(5101, { schoolId: 'tinker' });
    const p = s.path.slice(0, 8);
    const slateHex = p[4]!;
    const px = axialToUnitPixel(slateHex);
    s.slates = { [hexKey(slateHex)]: 'slate_repulse' };
    s.phase = 'COMBAT';

    const grunt = spawnEnemy(s, 'GRUNT', 1000, {
      x: px.x,
      y: px.y,
      path: p,
      pathIndex: 5,
      progress: 4,
      currentHex: slateHex,
    });
    const boss = spawnEnemy(s, 'BOSS_STONEHIDE', 5000, {
      x: px.x,
      y: px.y,
      path: p,
      pathIndex: 5,
      progress: 4,
      currentHex: slateHex,
    });

    stepSimulation(s, FIXED_DT);
    expect(grunt.currentHex).toEqual(p[2]);
    expect(boss.currentHex).toEqual(p[3]);
    expect(grunt.repulseImmunity ?? 0).toBeGreaterThan(4.5);
    expect(boss.repulseImmunity ?? 0).toBeGreaterThan(4.5);
    expect(grunt.hp).toBe(1000);
    expect(boss.hp).toBe(5000);
    expect(s.slatePulseTimers?.[hexKey(slateHex)]).toBeGreaterThan(3.0);
  });

  it('slate_vortex pulls enemies within 2 hexes onto center, applies 0.6s stun, 5s immunity, ZERO direct damage', () => {
    const s = createSpireRunState(5102, { schoolId: 'tinker' });
    const p = s.path.slice(0, 8);
    const center = p[4]!;
    const src = p[2]!;
    const srcPx = axialToUnitPixel(src);
    s.slates = { [hexKey(center)]: 'slate_vortex' };
    s.phase = 'COMBAT';

    const e = spawnEnemy(s, 'JUGGER', 1000, {
      x: srcPx.x,
      y: srcPx.y,
      path: p,
      pathIndex: 3,
      progress: 2,
      currentHex: src,
    });

    stepSimulation(s, FIXED_DT);
    expect(e.currentHex).toEqual(center);
    expect(e.stunRemaining ?? 0).toBeGreaterThan(0.5);
    expect(e.vortexImmunity ?? 0).toBeGreaterThan(4.5);
    expect(e.displacementCount).toBe(1);
    expect(e.hp).toBe(1000);
  });

  it('caps spatial slate displacements (Boss 2, normal 3) and prevents distant switchback vortex pulls', () => {
    const s = createSpireRunState(5109, { schoolId: 'tinker' });
    const p = s.path.slice(0, 8);
    const slateHex = p[4]!;
    s.slates = { [hexKey(slateHex)]: 'slate_repulse' };
    s.phase = 'COMBAT';

    const boss = spawnEnemy(s, 'BOSS_STONEHIDE', 5000, {
      ...axialToUnitPixel(slateHex),
      path: p,
      pathIndex: 5,
      progress: 4,
      currentHex: slateHex,
    });
    boss.displacementCount = 2; // Boss cap reached
    const grunt = spawnEnemy(s, 'GRUNT', 1000, {
      ...axialToUnitPixel(slateHex),
      path: p,
      pathIndex: 5,
      progress: 4,
      currentHex: slateHex,
    });
    grunt.displacementCount = 3; // Normal cap reached

    stepSimulation(s, FIXED_DT);
    expect(boss.currentHex).toEqual(slateHex);
    expect(grunt.currentHex).toEqual(slateHex);

    // Vortex ignores a switchback path visit > 4 indices away
    const sv = createSpireRunState(5110, { schoolId: 'tinker' });
    const vHex = { q: 10, r: 10 };
    const farLeg = { q: 11, r: 10 }; // spatially adj (dist 1) but 6 steps away in path index
    const switchPath = [
      vHex,
      { q: 10, r: 9 },
      { q: 10, r: 8 },
      { q: 11, r: 8 },
      { q: 12, r: 8 },
      { q: 12, r: 9 },
      farLeg,
      { q: 11, r: 11 },
    ];
    sv.slates = { [hexKey(vHex)]: 'slate_vortex' };
    sv.phase = 'COMBAT';
    const eSwitch = spawnEnemy(sv, 'JUGGER', 1000, {
      ...axialToUnitPixel(farLeg),
      path: switchPath,
      pathIndex: 7,
      progress: 6,
      currentHex: farLeg,
    });
    stepSimulation(sv, FIXED_DT);
    expect(eSwitch.currentHex).toEqual(farLeg);
    expect(eSwitch.displacementCount ?? 0).toBe(0);
  });

  it('slate_stasis freezes soft debuffs, extends active timers +2s (cap 6s), NEVER freezes stun/freeze (anti-softlock)', () => {
    const s = createSpireRunState(5103, { schoolId: 'tinker' });
    const p = s.path.slice(0, 6);
    const prevHex = p[2]!;
    const stasisHex = p[3]!;
    const prevPx = axialToUnitPixel(prevHex);
    s.slates = { [hexKey(stasisHex)]: 'slate_stasis' };
    s.phase = 'COMBAT';

    const e = spawnEnemy(s, 'JUGGER', 2000, {
      x: prevPx.x,
      y: prevPx.y,
      path: p,
      pathIndex: 3,
      progress: 2,
      currentHex: prevHex,
    });
    e.burnRemaining = 3.0;
    e.burnDps = 0; // isolate timer behavior with zero burn damage
    e.chillRemaining = 3.0;
    e.vulnRemaining = 3.0;
    e.shatterRemaining = 5.0; // capped at 6.0 on extend

    for (let i = 0; i < 160 && hexKey(e.currentHex) !== hexKey(stasisHex); i++) {
      stepSimulation(s, FIXED_DT);
    }
    expect(e.currentHex).toEqual(stasisHex);
    expect(e.burnRemaining).toBeGreaterThan(4.0);
    expect(e.shatterRemaining).toBeLessThanOrEqual(6.0);

    // Zero direct damage from slate_stasis on non-DoT soft debuffs
    const eClean = spawnEnemy(s, 'JUGGER', 2000, {
      x: prevPx.x,
      y: prevPx.y,
      path: p,
      pathIndex: 3,
      progress: 2,
      currentHex: stasisHex,
    });
    eClean.vulnRemaining = 3.0;
    stepSimulation(s, FIXED_DT);
    expect(eClean.hp).toBe(2000);
    expect(eClean.vulnRemaining).toBeGreaterThan(4.5);

    // While standing on stasis, soft debuffs stay paused while stun still ticks down!
    const burnAtEntry = e.burnRemaining;
    e.stunRemaining = 1.0;
    stepSimulation(s, FIXED_DT);
    stepSimulation(s, FIXED_DT);
    expect(e.burnRemaining).toBeCloseTo(burnAtEntry, 4);
    expect(e.stunRemaining).toBeLessThan(1.0);
  });

  it('slate_bend grants +40% gem tower damage ONLY on turns (not straight paths) and ZERO direct damage', () => {
    const s = createSpireRunState(5104, { schoolId: 'tinker' });
    const turnCenter = { q: 10, r: 10 };
    const n = hexNeighbors(turnCenter);
    // straight line: prev -> center -> opposite
    const prevStraight = { q: 9, r: 10 };
    const nextStraight = { q: 11, r: 10 };
    const nextTurn = { q: 10, r: 11 };
    const prevPx = axialToUnitPixel(prevStraight);
    s.slates = { [hexKey(turnCenter)]: 'slate_bend' };
    s.phase = 'COMBAT';

    const eStraight = spawnEnemy(s, 'JUGGER', 1000, {
      x: prevPx.x,
      y: prevPx.y,
      path: [prevStraight, turnCenter, nextStraight, n[0]!],
      pathIndex: 1,
      progress: 0,
      currentHex: prevStraight,
    });
    for (let i = 0; i < 160 && hexKey(eStraight.currentHex) !== hexKey(turnCenter); i++) {
      stepSimulation(s, FIXED_DT);
    }
    expect(eStraight.bendImbalanceRemaining ?? 0).toBe(0);
    expect(eStraight.hp).toBe(1000);

    s.enemies = [];
    const eTurn = spawnEnemy(s, 'JUGGER', 1000, {
      x: prevPx.x,
      y: prevPx.y,
      path: [prevStraight, turnCenter, nextTurn, { q: 10, r: 12 }],
      pathIndex: 1,
      progress: 0,
      currentHex: prevStraight,
    });
    for (let i = 0; i < 160 && hexKey(eTurn.currentHex) !== hexKey(turnCenter); i++) {
      stepSimulation(s, FIXED_DT);
    }
    expect(eTurn.bendImbalanceRemaining ?? 0).toBeGreaterThan(3.0);
    expect(eTurn.hp).toBe(1000); // zero direct damage

    const tower = makeTower(1, { q: 9, r: 11 }, 'red', 2);
    const dealt = dealDamageToEnemy(s, eTurn, 100, { sourceTower: tower, isTrueDamage: true });
    expect(dealt).toBeCloseTo(140, 1);
  });

  it('implements all 6 Altar Slates (path_haste, sniper distance, solo, axis, purity mono-only, prism_amp)', () => {
    const s = createSpireRunState(5105, { schoolId: 'tinker' });
    const h = { q: 10, r: 10 };
    const ns = hexNeighbors(h);
    const t = makeTower(1, h, 'red', 4);
    s.tiles[hexKey(h)] = 'tower';
    s.towers = [t];
    for (const n of ns) s.tiles[hexKey(n)] = 'empty';
    const baseDmg = getTowerBaseDamage(t, s);
    const baseSpd = getTowerAttackSpeed(t, s);
    const baseRange = getTowerEffectiveRange(t, s);

    // slate_solo: no neighbor towers -> +45% dmg, +15% haste
    s.slates = { [hexKey(h)]: 'slate_solo' };
    expect(getTowerBaseDamage(t, s) / baseDmg).toBeCloseTo(1.45, 2);
    expect(getTowerAttackSpeed(t, s) / baseSpd).toBeCloseTo(1.15, 2);
    s.tiles[hexKey(ns[0]!)] = 'tower';
    expect(getTowerBaseDamage(t, s) / baseDmg).toBeCloseTo(1.0, 2);

    // slate_axis: +15% per neighbor tower/fixture (cap +45%), +1 range at 3
    s.slates = { [hexKey(h)]: 'slate_axis' };
    s.tiles[hexKey(ns[1]!)] = 'ember_crucible';
    s.tiles[hexKey(ns[2]!)] = 'arc_pylon';
    expect(getTowerBaseDamage(t, s) / baseDmg).toBeCloseTo(1.45, 2);
    expect(getTowerEffectiveRange(t, s)).toBe(baseRange + 1);

    // slate_path_haste: +15% per adjacent path hex (cap 6 = +90%)
    s.slates = { [hexKey(h)]: 'slate_path_haste' };
    s.path = [ns[0]!, ns[1]!, ns[2]!, ns[3]!, ns[4]!, ns[5]!];
    expect(getTowerAttackSpeed(t, s) / baseSpd).toBeCloseTo(1.9, 2);

    // slate_sniper: +2 range, distance > 1 adds +10%/hex (cap 6 = +60%)
    s.slates = { [hexKey(h)]: 'slate_sniper' };
    expect(getTowerEffectiveRange(t, s)).toBe(baseRange + 2);
    const farEnemy = spawnEnemy(s, 'JUGGER', 1000, {
      x: 0,
      y: 0,
      path: [{ q: 14, r: 10 }],
      pathIndex: 0,
      progress: 0,
      currentHex: { q: 14, r: 10 }, // dist 4
    });
    expect(dealDamageToEnemy(s, farEnemy, 100, { sourceTower: t, isTrueDamage: true })).toBeCloseTo(140, 1);

    // slate_purity: pure mono-color only
    s.slates = { [hexKey(h)]: 'slate_purity' };
    t.elementSockets = [{ color: 'red', tier: 2, overcharge: 0 }];
    expect(isPureMonoColorTower(t)).toBe(true);
    expect(getTowerSameColorCount(t, s)).toBe(2);
    t.elementSockets = [{ color: 'blue', tier: 2, overcharge: 0 }];
    expect(isPureMonoColorTower(t)).toBe(false);
    expect(getTowerSameColorCount(t, s)).toBe(0);

    // slate_prism_amp: +18% per distinct color (cap 3 = +54%)
    s.slates = { [hexKey(h)]: 'slate_prism_amp' };
    t.elementSockets = [
      { color: 'blue', tier: 2, overcharge: 0 },
      { color: 'yellow', tier: 2, overcharge: 0 },
    ];
    expect(getTowerBaseDamage(t, s) / baseDmg).toBeCloseTo(1.54, 2);
  });

  it('Plan B Sculptor builds gem towers, starts with 2 slates, moves slates freely, gets 1.3x altar & +35% imbalance, -12% base dmg, and S2R-S01..S05', () => {
    const s = createSpireRunState(5106, { schoolId: 'sculptor' });
    // Start kit: 1 checkpoint + 2 spatial slates
    expect(s.spire!.terraformHand.filter((c) => c.kind === 'slate')).toHaveLength(2);
    expect(s.spire!.terraformHand.filter((c) => c.kind === 'checkpoint')).toHaveLength(1);

    // Can place gem towers normally (enters PLACE_5)
    const f0 = s.spire!.graph.find((n) => n.floor === 0)!;
    expect(dispatchCommand(s, { type: 'SELECT_SPIRE_NODE', nodeId: f0.id })).toBe(true);
    expect(s.phase).toBe('PLACE_5');
    expect(s.drawsRemainingThisWave).toBe(2);

    // Free MOVE_SLATE
    const fromHex = s.path[2]!;
    const toHex = s.path[3]!;
    const wallHex = { q: 10, r: 9 };
    s.tiles[hexKey(wallHex)] = 'wall';
    s.slates = { [hexKey(fromHex)]: 'slate_repulse' };
    expect(canMoveSlate(s, fromHex, wallHex).valid).toBe(false); // path slate needs empty
    expect(dispatchCommand(s, { type: 'MOVE_SLATE', from: fromHex, to: toHex })).toBe(true);
    expect(s.slates[hexKey(fromHex)]).toBeUndefined();
    expect(s.slates[hexKey(toHex)]).toBe('slate_repulse');

    // -12% base tower damage, +35% spatial imbalance, 3s S2R-S04 anti-heal, 1.3x altar mult, S2R-S03 distinct slate haste
    s.relics.push('S2R-S01', 'S2R-S02', 'S2R-S03', 'S2R-S04', 'S2R-S05');
    const towerHex = { q: 10, r: 10 };
    const t = makeTower(10, towerHex, 'red', 3);
    s.tiles[hexKey(towerHex)] = 'tower';
    s.towers = [t];
    s.slates[hexKey(towerHex)] = 'slate_solo';
    const tinkerRef = createSpireRunState(5106, { schoolId: 'tinker' });
    const tRef = makeTower(10, towerHex, 'red', 3);
    tinkerRef.tiles[hexKey(towerHex)] = 'tower';
    tinkerRef.towers = [tRef];
    expect(getTowerBaseDamage(t, s) / getTowerBaseDamage(tRef, tinkerRef)).toBeCloseTo(1 + 0.45 * 1.3, 2);

    // Spatial imbalance +35% * 0.88 school mult = 1.188x
    const enemy = spawnEnemy(s, 'BOSS_STONEHIDE', 5000, {
      x: 0,
      y: 0,
      path: s.path.slice(0, 6),
      pathIndex: 4,
      progress: 3,
      currentHex: toHex,
    });
    s.phase = 'COMBAT';
    stepSimulation(s, FIXED_DT);
    expect(enemy.spatialImbalanceRemaining ?? 0).toBeGreaterThan(3.5);
    expect(enemy.antiHealRemaining ?? 0).toBeGreaterThan(2.5); // S2R-S04
    expect(enemy.stunRemaining ?? 0).toBeGreaterThan(0.5); // S2R-S02
    expect(s.slatePulseTimers?.[hexKey(toHex)]).toBeCloseTo(3.5 * 0.7, 1); // S2R-S01
    const dmg = dealDamageToEnemy(s, enemy, 100, { sourceTower: t, isTrueDamage: true });
    expect(dmg).toBeCloseTo(100 * 0.88 * 1.35, 1);

    // S2R-S05 bonus slate draft has 4 choices
    s.phase = 'PREP';
    s.spire!.pendingSculptorChoices = generateTerraformChoices(s, 4);
    expect(pickSculptorCard(s, 3)).toBe(true);

    // ancient_prism clears underlying slate/terrain
    const pCard = createTerraformCard(s, 'ancient_prism');
    s.spire!.terraformHand.push(pCard);
    const prismDest = hexNeighbors(s.path[4]!).find((n) => s.tiles[hexKey(n)] === 'empty')!;
    s.terrain[hexKey(prismDest)] = 'lava';
    s.slates[hexKey(prismDest)] = 'slate_solo';
    expect(applyTerraformCard(s, pCard.uid, prismDest)).toBe(true);
    expect(s.terrain[hexKey(prismDest)]).toBeUndefined();
    expect(s.slates[hexKey(prismDest)]).toBeUndefined();
    assertInvariants(s);
  });
});
