import { describe, expect, it } from 'vitest';
import { countEnemyActiveStatuses, dealDamageToEnemy, spawnEnemy } from '../../src/core/combat';
import { axialToUnitPixel, hexKey, hexNeighbors } from '../../src/core/hex';
import { applySculptorHexStepDamage, getAxisMonolithClusterBonus } from '../../src/core/schools';
import {
  FIXED_DT,
  applyTerraformCard,
  assertInvariants,
  createSpireRunState,
  createTerraformCard,
  generateTerraformChoices,
  getSlateDisplayForSchool,
  getTowerSameColorCount,
  getTowerSameColorPurityBonus,
  previewTerrainFusion,
  stepSimulation,
} from '../../src/core/simulation';
import { isPureMonoColorTower } from '../../src/core/state';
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

function stepEnemyInto(
  state: ReturnType<typeof createSpireRunState>,
  targetHex: { q: number; r: number },
  hp = 1000,
) {
  const prevHex = hexNeighbors(targetHex).find((n) => state.tiles[hexKey(n)] !== 'void')!;
  const afterHex = hexNeighbors(targetHex).find(
    (n) => state.tiles[hexKey(n)] !== 'void' && hexKey(n) !== hexKey(prevHex),
  )!;
  const px = axialToUnitPixel(prevHex);
  const enemy = spawnEnemy(state, 'JUGGER', hp, {
    x: px.x,
    y: px.y,
    path: [prevHex, targetHex, afterHex],
    pathIndex: 1,
    progress: 0,
    currentHex: prevHex,
  });
  state.phase = 'COMBAT';
  for (let i = 0; i < 160 && hexKey(enemy.currentHex) !== hexKey(targetHex); i++) {
    stepSimulation(state, FIXED_DT);
  }
  return enemy;
}

describe('Slate x Terrain x Sculptor Overhaul (PR-1)', () => {
  it('slate_vuln applies status resonance (+12%/status, cap 5 = +60%) stacking with vuln', () => {
    const s = createSpireRunState(4101, { schoolId: 'tinker' });
    const h = s.path[3]!;
    s.slates = { [hexKey(h)]: 'slate_vuln' };
    s.phase = 'COMBAT';
    const e = spawnEnemy(s, 'JUGGER', 1000, {
      x: 0,
      y: 0,
      path: [h],
      pathIndex: 0,
      progress: 0,
      currentHex: h,
    });
    e.burnRemaining = 3;
    e.stunRemaining = 1;
    e.chillRemaining = 3;
    e.vulnRemaining = 3;
    e.vulnBonus = 0.25;
    e.shatterRemaining = 3;
    e.poisonStacks = [{ dps: 1, remaining: 3 }];
    expect(countEnemyActiveStatuses(e)).toBe(6);

    stepSimulation(s, FIXED_DT);
    expect(e.resonanceMarkRemaining ?? 0).toBeGreaterThan(3.5);
    // vuln (+0.25) + resonance cap (5 * 0.12 = +0.60) => 1.85x
    const dealt = dealDamageToEnemy(s, e, 100, { sourceTower: null, isTrueDamage: true });
    expect(dealt).toBeCloseTo(185, 1);
  });

  it('slate_shatter applies 40 armor shred and deals crack true damage on re-entry while shattered', () => {
    const s = createSpireRunState(4102, { schoolId: 'tinker' });
    const h = s.path[3]!;
    s.slates = { [hexKey(h)]: 'slate_shatter' };
    const e1 = stepEnemyInto(s, h, 1000);
    expect(e1.shatterAmount).toBeGreaterThanOrEqual(40);
    expect(e1.shatterRemaining).toBeGreaterThan(3.0);
    expect(e1.hp).toBe(1000); // first entry applies shred only

    const s2 = createSpireRunState(4102, { schoolId: 'tinker' });
    s2.slates = { [hexKey(h)]: 'slate_shatter' };
    const prevHex = hexNeighbors(h).find((n) => s2.tiles[hexKey(n)] !== 'void')!;
    const afterHex = hexNeighbors(h).find(
      (n) => s2.tiles[hexKey(n)] !== 'void' && hexKey(n) !== hexKey(prevHex),
    )!;
    const px = axialToUnitPixel(prevHex);
    const e2 = spawnEnemy(s2, 'JUGGER', 1000, {
      x: px.x,
      y: px.y,
      path: [prevHex, h, afterHex],
      pathIndex: 1,
      progress: 0,
      currentHex: prevHex,
    });
    e2.shatterRemaining = 4.0;
    e2.shatterAmount = 40;
    s2.phase = 'COMBAT';
    for (let i = 0; i < 160 && hexKey(e2.currentHex) !== hexKey(h); i++) {
      stepSimulation(s2, FIXED_DT);
    }
    expect(e2.hp).toBeLessThanOrEqual(975); // 2.5% maxHp = 25 crack dmg
    expect(s2.visualEvents.some((v) => v.kind === 'float_text' && v.text?.includes('碎甲'))).toBe(true);
  });

  it('slate_catalyze detonates BOTH poison and burn with 1-hex 50% splash and respects 2.5s CD', () => {
    const s = createSpireRunState(4103, { schoolId: 'tinker' });
    const h = s.path[3]!;
    const adj = hexNeighbors(h)[0]!;
    s.slates = { [hexKey(h)]: 'slate_catalyze' };
    s.phase = 'COMBAT';
    const e = spawnEnemy(s, 'JUGGER', 2000, {
      x: 0,
      y: 0,
      path: [h],
      pathIndex: 0,
      progress: 0,
      currentHex: h,
    });
    const splashEnemy = spawnEnemy(s, 'GRUNT', 1000, {
      x: 0.5,
      y: 0,
      path: [adj],
      pathIndex: 0,
      progress: 0,
      currentHex: adj,
    });
    e.burnDps = 50;
    e.burnRemaining = 4.0; // 200 remaining burn
    e.poisonStacks = [{ dps: 50, remaining: 4.0 }]; // 200 remaining poison => 400 total * 0.4 = 160 burst

    stepSimulation(s, FIXED_DT);
    expect(2000 - e.hp).toBeGreaterThanOrEqual(155);
    expect(1000 - splashEnemy.hp).toBeGreaterThanOrEqual(75); // 50% splash (~80)
    expect(e.slateCatalyzeCd ?? 0).toBeGreaterThan(2.0);
    expect(e.burnRemaining).toBeGreaterThanOrEqual(2.9);

    const hpAfterFirst = e.hp;
    stepSimulation(s, FIXED_DT);
    expect(hpAfterFirst - e.hp).toBeLessThan(20); // CD blocks second detonation
  });

  it('slate_purity applies ONLY to pure mono-color towers and not mixed/white towers', () => {
    const s = createSpireRunState(4104, { schoolId: 'tinker' });
    const h = s.path[3]!;
    s.slates = { [hexKey(h)]: 'slate_purity' };

    const mono = makeTower(1, h, 'red', 4);
    mono.elementSockets = [{ color: 'red', tier: 2, overcharge: 0 }];
    expect(isPureMonoColorTower(mono)).toBe(true);
    expect(getTowerSameColorCount(mono, s)).toBe(2);
    expect(getTowerSameColorPurityBonus(mono, s).count).toBe(2);

    const mixed = makeTower(2, h, 'red', 4);
    mixed.elementSockets = [
      { color: 'blue', tier: 2, overcharge: 0 },
      { color: 'yellow', tier: 2, overcharge: 0 },
    ];
    expect(isPureMonoColorTower(mixed)).toBe(false);
    expect(getTowerSameColorCount(mixed, s)).toBe(0);
    expect(getTowerSameColorPurityBonus(mixed, s).count).toBe(0);
  });

  it('unifies lava/magma_core, mire/stasis_bog (no double-slow), steam_vent (2s CD) across non-Sculptor schools', () => {
    const h = { q: 10, r: 10 };
    // magma_core: 1.5x fire DPS + strong vuln (+30%) + burn
    const sMagma = createSpireRunState(4105, { schoolId: 'tinker' });
    sMagma.terrain[hexKey(h)] = 'lava';
    sMagma.fusedTerrain = { [hexKey(h)]: 'magma_core' };
    const eMagma = stepEnemyInto(sMagma, h, 1000);
    expect(eMagma.vulnBonus).toBe(0.3);
    expect(eMagma.burnRemaining).toBeGreaterThan(3.0);

    // stasis_bog: 40% chill, 2 poison stacks, extends active debuffs (+1s, cap 6s)
    const sBog = createSpireRunState(4106, { schoolId: 'tinker' });
    sBog.terrain[hexKey(h)] = 'mire';
    sBog.fusedTerrain = { [hexKey(h)]: 'stasis_bog' };
    const prevHex = hexNeighbors(h).find((n) => sBog.tiles[hexKey(n)] !== 'void')!;
    const afterHex = hexNeighbors(h).find(
      (n) => sBog.tiles[hexKey(n)] !== 'void' && hexKey(n) !== hexKey(prevHex),
    )!;
    const px = axialToUnitPixel(prevHex);
    const eBog = spawnEnemy(sBog, 'JUGGER', 1000, {
      x: px.x,
      y: px.y,
      path: [prevHex, h, afterHex],
      pathIndex: 1,
      progress: 0,
      currentHex: prevHex,
    });
    eBog.burnRemaining = 3.0;
    sBog.phase = 'COMBAT';
    for (let i = 0; i < 160 && hexKey(eBog.currentHex) !== hexKey(h); i++) {
      stepSimulation(sBog, FIXED_DT);
    }
    expect(eBog.chillRatio).toBeGreaterThanOrEqual(0.4);
    expect(eBog.poisonStacks.length).toBeGreaterThanOrEqual(2);
    expect(eBog.burnRemaining).toBeGreaterThan(3.0); // extended
    expect(eBog.stasisExtendCd ?? 0).toBeGreaterThan(1.5);

    // steam_vent: non-Sculptor burst + 1-hex 65% splash + 2s CD
    const sSteam = createSpireRunState(4107, { schoolId: 'tinker' });
    sSteam.terrain[hexKey(h)] = 'lava';
    sSteam.fusedTerrain = { [hexKey(h)]: 'steam_vent' };
    const adj = hexNeighbors(h)[0]!;
    const eMain = spawnEnemy(sSteam, 'JUGGER', 1000, {
      x: px.x,
      y: px.y,
      path: [prevHex, h, afterHex],
      pathIndex: 1,
      progress: 0,
      currentHex: prevHex,
    });
    const eSplash = spawnEnemy(sSteam, 'GRUNT', 1000, {
      x: 0,
      y: 0,
      path: [adj],
      pathIndex: 0,
      progress: 0,
      currentHex: adj,
    });
    sSteam.phase = 'COMBAT';
    for (let i = 0; i < 160 && hexKey(eMain.currentHex) !== hexKey(h); i++) {
      stepSimulation(sSteam, FIXED_DT);
    }
    expect(eMain.steamVentCd ?? 0).toBeGreaterThan(1.0);
    expect(1000 - eMain.hp).toBeGreaterThanOrEqual(35);
    expect(1000 - eSplash.hp).toBeGreaterThanOrEqual(20);

    // previewTerrainFusion is read-only
    const sPrev = createSpireRunState(4108, { schoolId: 'tinker' });
    const n1 = hexNeighbors(h)[0]!;
    sPrev.terrain[hexKey(n1)] = 'lava';
    expect(previewTerrainFusion(sPrev, h, 'lava')?.result).toBe('magma_core');
    expect(previewTerrainFusion(sPrev, h, 'mire')?.result).toBe('steam_vent');
    expect(sPrev.fusedTerrain?.[hexKey(h)]).toBeUndefined();
  });

  it('differentiates Sculptor 3 monoliths (脈動碑, 擴散碑, 樞紐碑) and raises slate_rift_amp cap to 8', () => {
    const h = { q: 10, r: 10 };
    const ns = hexNeighbors(h);

    // 脈動碑 (slate_path_haste): +35% aftershock on chilled/stunned enemy
    const sHaste = createSpireRunState(4109, { schoolId: 'sculptor' });
    sHaste.terrain[hexKey(h)] = 'lava';
    sHaste.slates = { [hexKey(ns[0]!)]: 'slate_path_haste' };
    const eChill = spawnEnemy(sHaste, 'JUGGER', 5000);
    eChill.chillRemaining = 2.0;
    const baseDmg = applySculptorHexStepDamage(sHaste, eChill, h);
    expect(5000 - eChill.hp).toBe(baseDmg + Math.round(baseDmg * 0.35));

    // 擴散碑 (slate_echo): +25% step dmg and 45% refract to 1 nearby enemy
    const sEcho = createSpireRunState(4110, { schoolId: 'sculptor' });
    sEcho.terrain[hexKey(h)] = 'lava';
    const eEchoBase = spawnEnemy(sEcho, 'JUGGER', 5000);
    const dmgNoEcho = applySculptorHexStepDamage(sEcho, eEchoBase, h);

    sEcho.slates = { [hexKey(ns[0]!)]: 'slate_echo' };
    const eEcho = spawnEnemy(sEcho, 'JUGGER', 5000);
    const eNear = spawnEnemy(sEcho, 'GRUNT', 5000);
    eEcho.currentHex = h;
    eNear.currentHex = ns[1]!;
    const dmgWithEcho = applySculptorHexStepDamage(sEcho, eEcho, h);
    expect(dmgWithEcho).toBeGreaterThan(dmgNoEcho);
    expect(5000 - eNear.hp).toBe(Math.round(dmgWithEcho * 0.45));

    // 樞紐碑 (slate_axis): +15% per adjacent fused/path slate around the axis, cap 4 (+60%)
    const sAxis = createSpireRunState(4111, { schoolId: 'sculptor' });
    const axisHex = ns[0]!;
    sAxis.slates = { [hexKey(axisHex)]: 'slate_axis' };
    const axisNeighbors = hexNeighbors(axisHex);
    sAxis.fusedTerrain = {
      [hexKey(axisNeighbors[0]!)]: 'magma_core',
      [hexKey(axisNeighbors[1]!)]: 'stasis_bog',
    };
    sAxis.slates[hexKey(axisNeighbors[2]!)] = 'slate_vuln';
    sAxis.slates[hexKey(axisNeighbors[3]!)] = 'slate_shatter';
    sAxis.slates[hexKey(axisNeighbors[4]!)] = 'slate_alchemy';
    expect(getAxisMonolithClusterBonus(sAxis, h)).toBeCloseTo(1.6, 5);

    // slate_rift_amp stacks up to 8
    const sRift = createSpireRunState(4112, { schoolId: 'sculptor' });
    sRift.terrain[hexKey(h)] = 'lava';
    sRift.slates = { [hexKey(h)]: 'slate_rift_amp' };
    const eRift = spawnEnemy(sRift, 'JUGGER', 50000);
    for (let i = 0; i < 10; i++) {
      applySculptorHexStepDamage(sRift, eRift, h);
    }
    expect(eRift.riftAmpStacks).toBe(8);
  });

  it('excludes ancient_prism from non-prism_lens pools, clears tiles on placement, and provides school-filtered copy', () => {
    const s = createSpireRunState(4113, { schoolId: 'ember_mortar' });
    for (let i = 0; i < 50; i++) {
      const picks = generateTerraformChoices(s, 3);
      expect(picks.some((c) => c.kind === 'ancient_prism')).toBe(false);
    }
    const target = hexNeighbors(s.path[4]!).find((n) => s.tiles[hexKey(n)] === 'empty')!;
    const tk = hexKey(target);
    s.terrain[tk] = 'lava';
    s.fusedTerrain = { [tk]: 'magma_core' };
    s.slates = { [tk]: 'slate_vuln' };
    const prism = createTerraformCard(s, 'ancient_prism');
    s.spire!.terraformHand.push(prism);
    expect(applyTerraformCard(s, prism.uid, target)).toBe(true);
    expect(s.terrain[tk]).toBeUndefined();
    expect(s.fusedTerrain[tk]).toBeUndefined();
    expect(s.slates[tk]).toBeUndefined();
    expect(getSlateDisplayForSchool('slate_path_haste', 'tinker').description).toContain('攻速');
    expect(getSlateDisplayForSchool('slate_path_haste', 'sculptor').description).toContain('脈動碑');
    assertInvariants(s);
  });
});
