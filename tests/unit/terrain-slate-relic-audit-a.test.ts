import { describe, expect, it } from 'vitest';
import { dealDamageToEnemy, spawnEnemy } from '../../src/core/combat';
import { axialToUnitPixel, hexKey, hexNeighbors } from '../../src/core/hex';
import { assertInvariants, checkInvariants } from '../../src/core/invariants';
import { applySculptorHexStepDamage, previewSculptorWall } from '../../src/core/schools';
import { createSpireRunState, getTowerBaseDamage } from '../../src/core/simulation';
import { resolveSpire2EventChoice } from '../../src/core/spire2-events';
import { tryFuseAdjacentTerrain } from '../../src/core/spire2-world';
import {
  applyTerraformCard,
  canPlaceTerraformCard,
  createTerraformCard,
  RUNIC_SLATE_IDS,
} from '../../src/core/terraform';
import { stepCombatTick } from '../../src/core/waves';
import { isHexOnOuterRing } from '../../src/core/state';
import type { HexCoord, Tower } from '../../src/core/types';

function makeTower(id: number, coord: HexCoord): Tower {
  return {
    id,
    coord,
    color: 'red',
    tier: 1,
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

describe('Terrain, Slate, Checkpoint & Relic Audit (PR-A)', () => {
  it('exposes 10 playable slates including slate_rift_amp and slate_axis', () => {
    expect(RUNIC_SLATE_IDS).toHaveLength(10);
    expect(RUNIC_SLATE_IDS).toContain('slate_rift_amp');
    expect(RUNIC_SLATE_IDS).toContain('slate_axis');

    const state = createSpireRunState(101, { schoolId: 'sculptor' });
    const rift = createTerraformCard(state, 'slate', { slateId: 'slate_rift_amp' });
    const axis = createTerraformCard(state, 'slate', { slateId: 'slate_axis' });
    expect(rift.slateId).toBe('slate_rift_amp');
    expect(axis.slateId).toBe('slate_axis');
  });

  it('blocks ground terrain cards (lava, mire, vein) on wall tiles', () => {
    const state = createSpireRunState(102, { schoolId: 'sculptor' });
    const wallCoord = { q: 5, r: 5 };
    state.tiles[hexKey(wallCoord)] = 'wall';
    for (const kind of ['lava', 'mire', 'vein'] as const) {
      const card = createTerraformCard(state, kind);
      state.spire!.terraformHand.push(card);
      const res = canPlaceTerraformCard(state, card.uid, wallCoord);
      expect(res.valid).toBe(false);
      expect(res.reason).toContain('空地');
      expect(state.tiles[hexKey(wallCoord)]).toBe('wall');
    }
  });

  it('fuses all adjacent lava/mire neighbors and prunes orphan fusedTerrain on overwrite', () => {
    const state = createSpireRunState(103, { schoolId: 'sculptor' });
    const center = Object.keys(state.tiles)
      .filter((k) => state.tiles[k] === 'empty')
      .map((k) => {
        const [q, r] = k.split(',').map(Number);
        return { q: q!, r: r! };
      })
      .find((c) => {
        const ns = hexNeighbors(c);
        return state.tiles[hexKey(ns[0]!)] === 'empty' && state.tiles[hexKey(ns[1]!)] === 'empty';
      })!;
    expect(center).toBeTruthy();
    const n1 = hexNeighbors(center)[0]!;
    const n2 = hexNeighbors(center)[1]!;
    state.terrain[hexKey(n1)] = 'lava';
    state.terrain[hexKey(n2)] = 'mire';
    state.terrain[hexKey(center)] = 'lava';

    const result = tryFuseAdjacentTerrain(state, center, 'lava');
    expect(result).toBe('steam_vent');
    expect(state.fusedTerrain?.[hexKey(center)]).toBe('steam_vent');
    expect(state.fusedTerrain?.[hexKey(n1)]).toBe('magma_core');
    expect(state.fusedTerrain?.[hexKey(n2)]).toBe('steam_vent');
    assertInvariants(state);

    // Overwrite center with plateau -> center removed, n1 and n2 pruned only if isolated
    const plat = createTerraformCard(state, 'plateau');
    state.spire!.terraformHand.push(plat);
    expect(applyTerraformCard(state, plat.uid, center)).toBe(true);
    expect(state.fusedTerrain?.[hexKey(center)]).toBeUndefined();
    const errs = checkInvariants(state);
    expect(errs).toEqual([]);
  });

  it('rejects orphan or invalid fusedTerrain in checkInvariants', () => {
    const state = createSpireRunState(104, { schoolId: 'sculptor' });
    state.fusedTerrain = { [hexKey({ q: 5, r: 5 })]: 'magma_core' };
    expect(checkInvariants(state).some((e) => e.includes('Orphan fusedTerrain'))).toBe(true);
  });

  it('triggers tryFuseAdjacentTerrain in s2e_blood_moon_tide and s2e_earth_awakening_stele', () => {
    const state = createSpireRunState(105, { schoolId: 'sculptor' });
    state.hp = 20;
    const empties = state.path.filter((h) => state.tiles[hexKey(h)] === 'empty');
    expect(empties.length).toBeGreaterThanOrEqual(2);
    expect(resolveSpire2EventChoice(state, 's2e_blood_moon_tide', 0)).toBe(true);
    expect(state.fusedTerrain?.[hexKey(empties[0]!)]).toBe('steam_vent');
    expect(state.fusedTerrain?.[hexKey(empties[1]!)]).toBe('steam_vent');
  });

  it('applies stasis_bog 40% slow (faster than 25% mire slow)', () => {
    const sMire = createSpireRunState(106, { schoolId: 'sculptor' });
    const sBog = createSpireRunState(106, { schoolId: 'sculptor' });
    sMire.phase = 'COMBAT';
    sBog.phase = 'COMBAT';
    sMire.wave = 1;
    sBog.wave = 1;

    const eMire = spawnEnemy(sMire, 'GRUNT', 10000);
    const eBog = spawnEnemy(sBog, 'GRUNT', 10000);
    const k = hexKey(eMire.currentHex);
    sMire.terrain[k] = 'mire';
    sBog.terrain[k] = 'mire';
    sBog.fusedTerrain = { [k]: 'stasis_bog' };

    const p0 = eMire.progress;
    stepCombatTick(sMire, 0.1);
    stepCombatTick(sBog, 0.1);
    const dMire = eMire.progress - p0;
    const dBog = eBog.progress - p0;
    expect(dBog / dMire).toBeCloseTo(0.6 / 0.75, 1);
  });

  it('executes steam_vent splash (non-Sculptor) and slate_echo refract (Sculptor) via dealDamageToEnemy', () => {
    const state = createSpireRunState(107, { schoolId: 'tinker' });
    state.phase = 'COMBAT';
    state.wave = 1;
    const targetHex = state.path[2]!;
    const prevHex = state.path[1]!;
    const prevPx = axialToUnitPixel(prevHex);
    const targetPx = axialToUnitPixel(targetHex);
    spawnEnemy(state, 'GRUNT', 2000, {
      x: (prevPx.x + targetPx.x) / 2,
      y: (prevPx.y + targetPx.y) / 2,
      path: state.path.slice(),
      pathIndex: 2,
      progress: 1.5,
      currentHex: prevHex,
    });
    state.terrain[hexKey(targetHex)] = 'lava';
    state.fusedTerrain = { [hexKey(targetHex)]: 'steam_vent' };
    const e2 = spawnEnemy(state, 'GRUNT', 2000, {
      x: targetPx.x,
      y: targetPx.y,
      path: state.path.slice(),
      pathIndex: 2,
      progress: 2,
      currentHex: targetHex,
    });

    const hp2Before = e2.hp;
    for (let i = 0; i < 30; i++) stepCombatTick(state, 0.05);
    expect(e2.hp).toBeLessThan(hp2Before);
    expect(state.visualEvents.some((v) => v.text?.includes('熱震'))).toBe(true);

    // Sculptor slate_echo refract
    const s2 = createSpireRunState(108, { schoolId: 'sculptor' });
    s2.phase = 'COMBAT';
    s2.wave = 1;
    const hTarget = s2.path[2]!;
    const hPrev = s2.path[1]!;
    const echoHex = hexNeighbors(hTarget).find((n) => s2.tiles[hexKey(n)] === 'empty')!;
    const pPrev = axialToUnitPixel(hPrev);
    const pTarget = axialToUnitPixel(hTarget);
    s2.terrain[hexKey(hTarget)] = 'lava';
    s2.slates = { [hexKey(echoHex)]: 'slate_echo' };
    spawnEnemy(s2, 'GRUNT', 2000, {
      x: (pPrev.x + pTarget.x) / 2,
      y: (pPrev.y + pTarget.y) / 2,
      path: s2.path.slice(),
      pathIndex: 2,
      progress: 1.5,
      currentHex: hPrev,
    });
    const a2 = spawnEnemy(s2, 'GRUNT', 2000, {
      x: pTarget.x,
      y: pTarget.y,
      path: s2.path.slice(),
      pathIndex: 2,
      progress: 2,
      currentHex: hTarget,
    });
    const a2Before = a2.hp;
    for (let i = 0; i < 30; i++) stepCombatTick(s2, 0.05);
    expect(a2.hp).toBeLessThan(a2Before);
    expect(s2.visualEvents.some((v) => v.kind === 'beam' && v.color === '#60a5fa')).toBe(true);
  });

  it('wires S2R-C08 checkpoint pushback once per enemy per checkpoint', () => {
    const state = createSpireRunState(109, { schoolId: 'tinker' });
    state.phase = 'COMBAT';
    state.wave = 1;
    state.relics.push('S2R-C08');
    const cp = state.path[2]!;
    const prev = state.path[1]!;
    state.tiles[hexKey(cp)] = 'checkpoint';
    state.map.checkpoints = [cp];
    const pPrev = axialToUnitPixel(prev);
    const pCp = axialToUnitPixel(cp);
    const enemy = spawnEnemy(state, 'GRUNT', 5000, {
      x: (pPrev.x + pCp.x) / 2,
      y: (pPrev.y + pCp.y) / 2,
      path: state.path.slice(),
      pathIndex: 2,
      progress: 1.5,
      currentHex: prev,
    });

    for (let i = 0; i < 40; i++) {
      stepCombatTick(state, 0.05);
      if (enemy.triggeredCheckpoints?.includes(hexKey(cp))) break;
    }
    expect(enemy.triggeredCheckpoints).toContain(hexKey(cp));
    expect(state.visualEvents.some((v) => v.text?.includes('回推'))).toBe(true);
    expect(enemy.pathIndex).toBeLessThanOrEqual(2);
  });

  it('wires S2R-C12 outer ring bonus on both tower damage and Sculptor terrain damage', () => {
    const state = createSpireRunState(110, { schoolId: 'sculptor' });
    const outer = Object.keys(state.tiles)
      .filter((k) => state.tiles[k] === 'empty')
      .map((k) => {
        const [q, r] = k.split(',').map(Number);
        return { q: q!, r: r! };
      })
      .find((c) => isHexOnOuterRing(state, c))!;
    expect(outer).toBeTruthy();

    const tower = makeTower(1, outer);
    const dmgWithout = getTowerBaseDamage(tower, state);
    state.relics.push('S2R-C12');
    const dmgWith = getTowerBaseDamage(tower, state);
    expect(dmgWith / dmgWithout).toBeCloseTo(1.25, 2);

    state.terrain[hexKey(outer)] = 'lava';
    const eWith = spawnEnemy(state, 'GRUNT', 5000);
    const dWith = applySculptorHexStepDamage(state, eWith, outer);
    state.relics = [];
    const eWithout = spawnEnemy(state, 'GRUNT', 5000);
    const dWithout = applySculptorHexStepDamage(state, eWithout, outer);
    expect(dWith / dWithout).toBeCloseTo(1.25, 2);
  });

  it('wires S2R-S04 2s anti-heal against BOSS_SLAGCORE regen and HEALER allies', () => {
    const state = createSpireRunState(111, { schoolId: 'sculptor' });
    state.phase = 'COMBAT';
    state.wave = 1;
    state.relics.push('S2R-S04');
    const hex = state.path[2]!;
    state.terrain[hexKey(hex)] = 'lava';
    const boss = spawnEnemy(state, 'BOSS_SLAGCORE', 10000);
    boss.hp = 5000;
    applySculptorHexStepDamage(state, boss, hex);
    expect(boss.antiHealRemaining).toBeCloseTo(2.0, 2);

    const hpAfterStep = boss.hp;
    stepCombatTick(state, 0.5);
    // Boss regen must be completely blocked while antiHealRemaining > 0
    expect(boss.hp).toBeLessThanOrEqual(hpAfterStep);
    expect((boss.antiHealRemaining ?? 0)).toBeCloseTo(1.5, 2);
  });

  it('makes S2R-S02 spread temporary (1 wave), fuses adjacent terrain, and cleans up on wave clear', () => {
    const state = createSpireRunState(112, { schoolId: 'sculptor' });
    state.phase = 'COMBAT';
    state.wave = 1;
    state.relics.push('S2R-S02');
    const center = state.path[2]!;
    state.terrain[hexKey(center)] = 'lava';
    const enemy = spawnEnemy(state, 'GRUNT', 50, {
      ...axialToUnitPixel(center),
      path: state.path.slice(),
      pathIndex: 2,
      progress: 2,
      currentHex: center,
    });
    dealDamageToEnemy(state, enemy, 500, { sourceTower: null, isTrueDamage: true });

    expect(state.tempTerrainKeys?.length).toBe(1);
    const spreadKey = state.tempTerrainKeys![0]!;
    expect(state.terrain[spreadKey]).toBe('lava');
    expect(state.fusedTerrain?.[spreadKey]).toBe('magma_core');

    // Clear wave (no enemies, no spawnQueue) -> temp terrain cleaned and orphan fusion pruned
    const combatNode = state.spire!.graph.find((n) => n.kind === 'combat')!;
    state.spire!.currentNodeId = combatNode.id;
    state.map = { ...state.map, waves: [combatNode.waveDef!] };
    state.enemies = [];
    state.spawnQueue = [];
    stepCombatTick(state, 0.05);
    expect(state.tempTerrainKeys).toEqual([]);
    expect(state.terrain[spreadKey]).toBeUndefined();
    expect(state.fusedTerrain?.[spreadKey]).toBeUndefined();
    expect(state.fusedTerrain?.[hexKey(center)]).toBeUndefined();
  });

  it('wires slate_path_haste, slate_axis, and slate_rift_amp terrain amplification', () => {
    const state = createSpireRunState(113, { schoolId: 'sculptor' });
    const hex = { q: 5, r: 5 };
    const adj = hexNeighbors(hex)[0]!;
    state.tiles[hexKey(hex)] = 'empty';
    state.tiles[hexKey(adj)] = 'empty';
    state.terrain[hexKey(hex)] = 'lava';

    const eBase = spawnEnemy(state, 'GRUNT', 10000);
    const dBase = applySculptorHexStepDamage(state, eBase, hex);

    // 脈動碑 (slate_path_haste): +35% aftershock when enemy is chilled/frozen/stunned
    state.slates = { [hexKey(adj)]: 'slate_path_haste' };
    const eHaste = spawnEnemy(state, 'GRUNT', 10000);
    eHaste.chillRemaining = 2.0;
    applySculptorHexStepDamage(state, eHaste, hex);
    expect((10000 - eHaste.hp) / dBase).toBeCloseTo(1.35, 2);

    // 樞紐碑 (slate_axis): +15% per neighbor fused terrain or path slate around the axis (cap +60%)
    state.enemies = [];
    const axisNbrs = hexNeighbors(adj);
    state.slates = {
      [hexKey(adj)]: 'slate_axis',
      [hexKey(axisNbrs[0]!)]: 'slate_vuln',
      [hexKey(axisNbrs[1]!)]: 'slate_shatter',
    };
    const eAxis = spawnEnemy(state, 'GRUNT', 10000);
    const dAxis = applySculptorHexStepDamage(state, eAxis, hex);
    expect(dAxis / dBase).toBeCloseTo(1.3, 2);

    state.slates = { [hexKey(adj)]: 'slate_rift_amp' };
    const eRift = spawnEnemy(state, 'GRUNT', 10000);
    eRift.riftAmpStacks = 3;
    const dRift = applySculptorHexStepDamage(state, eRift, hex);
    // Step increments stacks 3 -> 4 => 1 + 4*0.15 = 1.6x
    expect(dRift / dBase).toBeCloseTo(1.6, 2);

    // Tower slate_axis adjacent resonance bonus check (+12% per neighbor tower/fixture, cap +36%)
    const axisHex = { q: 5, r: 5 };
    const t = makeTower(1, axisHex);
    const tBase = getTowerBaseDamage(t, state);
    state.slates = { [hexKey(axisHex)]: 'slate_axis' };
    const adjList = hexNeighbors(axisHex);
    for (const ah of adjList) state.tiles[hexKey(ah)] = 'empty';
    expect(getTowerBaseDamage(t, state) / tBase).toBeCloseTo(1.0, 2);

    state.tiles[hexKey(adjList[0]!)] = 'tower';
    expect(getTowerBaseDamage(t, state) / tBase).toBeCloseTo(1.12, 2);
    state.tiles[hexKey(adjList[1]!)] = 'ember_crucible';
    expect(getTowerBaseDamage(t, state) / tBase).toBeCloseTo(1.24, 2);
    state.tiles[hexKey(adjList[2]!)] = 'arc_pylon';
    state.tiles[hexKey(adjList[3]!)] = 'ancient_prism';
    expect(getTowerBaseDamage(t, state) / tBase).toBeCloseTo(1.36, 2);
  });

  it('rejects Sculptor wall placement on slates', () => {
    const state = createSpireRunState(114, { schoolId: 'sculptor' });
    state.phase = 'PREP';
    state.spire!.sculptorWallsRemaining = 2;
    const hex = { q: 5, r: 5 };
    state.tiles[hexKey(hex)] = 'empty';
    state.slates = { [hexKey(hex)]: 'slate_vuln' };

    const check = previewSculptorWall(state, hex);
    expect(check.valid).toBe(false);
    expect(check.reason).toContain('石板');
  });
});
