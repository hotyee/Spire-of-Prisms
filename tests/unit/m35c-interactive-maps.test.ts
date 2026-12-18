import { describe, expect, it } from 'vitest';
import { CONFIG_HASH, ECONOMY, MAPS, MAPS_BY_ID } from '../../src/core/data';
import { axialToUnitPixel, castHexRay, findFullPath, hexDistance, hexKey, offsetToAxial } from '../../src/core/hex';
import {
  assertInvariants,
  buildTerrainForMap,
  buildTilesForMap,
  checkInvariants,
  createRunState,
  deserializeState,
  dispatchCommand,
  EXCAVATE_MINE_COST,
  FIXED_DT,
  getTowerAttackSpeed,
  getTowerBaseDamage,
  getTowerCoveragePreview,
  getTowerEffectiveRange,
  getTowerEffectiveness,
  hashState,
  isTowerNearRestoredPrism,
  isTowerOnVein,
  listAllMapHexes,
  previewCandidatePlacement,
  replayLog,
  RESTORE_PRISM_COST,
  serializeState,
  stepSimulation,
  type GameCommand,
  type ReplayLog,
} from '../../src/core/simulation';
import { fireTower, spawnEnemy } from '../../src/core/combat';
import type { GameState, HexCoord, Tower } from '../../src/core/types';

function placeTowerDirect(state: GameState, coord: HexCoord, color: Tower['color'], tier: Tower['tier'] = 3): Tower {
  state.tiles[hexKey(coord)] = 'tower';
  const t: Tower = {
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
    mergeHasteBonus: 0,
    totalDamage: 0,
    kills: 0,
    lastFireAngle: 0,
    lastFireTime: -99,
  };
  state.towers.push(t);
  return t;
}

describe('M3.5-C: Interactive 3D-Sculpted Maps 2.0 (Silhouettes, 4 Terrains, 3 Ancient Landmarks & Warp A*)', () => {
  it('sculpts all 7 maps with non-rectangular void silhouettes, interactive terrains, landmarks, and valid direct + portal paths', () => {
    expect(CONFIG_HASH).toMatch(/^[0-9a-f]{8}$/);
    expect(MAPS.length).toBe(12);

    const silhouetteSignatures = new Set<string>();
    for (const m of MAPS) {
      expect((m.voidHexes ?? []).length).toBeGreaterThanOrEqual(12);
      expect((m.chasms ?? []).length).toBeGreaterThanOrEqual(2);
      expect((m.mines ?? []).length).toBeGreaterThanOrEqual(1);
      expect((m.ancientPrisms ?? []).length).toBeGreaterThanOrEqual(1);
      expect(Object.keys(m.terrain ?? {}).length).toBeGreaterThanOrEqual(3);

      const tiles = buildTilesForMap(m);
      const directPath = findFullPath(m.start, m.checkpoints, m.goal, tiles, m.cols, m.rows);
      expect(directPath, `${m.id} direct path`).not.toBeNull();
      expect(directPath!.length).toBeGreaterThan(8);

      if (m.warpPair) {
        const portalPath = findFullPath(m.start, m.checkpoints, m.goal, tiles, m.cols, m.rows, undefined, m.warpPair);
        expect(portalPath, `${m.id} portal path`).not.toBeNull();
      }

      silhouetteSignatures.add(`${m.cols}x${m.rows}:${(m.voidHexes ?? []).map(hexKey).sort().join('|')}`);
    }
    // Every map has a distinct silhouette (or stage geometry)
    expect(silhouetteSignatures.size).toBeGreaterThanOrEqual(6);
  });

  it('enforces placement rules on void/chasm/special terrains while granting Vein (+8% atkSpd, +5% eff) tower bonuses', () => {
    const s = createRunState(2026);
    const map = s.map;

    // listAllMapHexes skips void tiles
    const listedKeys = new Set(listAllMapHexes(s).map(hexKey));
    for (const v of map.voidHexes ?? []) {
      expect(listedKeys.has(hexKey(v))).toBe(false);
      expect(previewCandidatePlacement(s, v).valid).toBe(false);
    }
    for (const ch of map.chasms ?? []) {
      expect(previewCandidatePlacement(s, ch).valid).toBe(false);
    }
    for (const mn of map.mines ?? []) {
      expect(previewCandidatePlacement(s, mn).valid).toBe(false);
    }
    for (const pr of map.ancientPrisms ?? []) {
      expect(previewCandidatePlacement(s, pr).valid).toBe(false);
    }
    // Non-vein terrain (mire on map_1) rejects placement
    const mireKey = Object.entries(s.terrain).find(([, tk]) => tk === 'mire')?.[0];
    expect(mireKey).toBeDefined();
    const [mq, mr] = mireKey!.split(',').map(Number);
    expect(previewCandidatePlacement(s, { q: mq!, r: mr! }).valid).toBe(false);

    // Vein allows placement and grants +8% attack speed & +0.05 effectiveness
    const veinKey = Object.entries(s.terrain).find(([, tk]) => tk === 'vein')?.[0];
    expect(veinKey).toBeDefined();
    const [vq, vr] = veinKey!.split(',').map(Number);
    const veinCoord = { q: vq!, r: vr! };
    expect(previewCandidatePlacement(s, veinCoord).valid).toBe(true);

    const normalHex = listAllMapHexes(s).find(
      (h) => s.tiles[hexKey(h)] === 'empty' && !s.terrain[hexKey(h)],
    )!;
    const tNormal = placeTowerDirect(s, normalHex, 'red', 3);
    const tVein = placeTowerDirect(s, veinCoord, 'red', 3);

    expect(isTowerOnVein(tNormal, s)).toBe(false);
    expect(isTowerOnVein(tVein, s)).toBe(true);
    expect(getTowerAttackSpeed(tVein, s)).toBeCloseTo(getTowerAttackSpeed(tNormal, s) * 1.08, 5);
    expect(getTowerEffectiveness(tVein, s)).toBeCloseTo(getTowerEffectiveness(tNormal, s) + 0.05, 5);
    assertInvariants(s);
  });

  it('allows Blue lasers to pierce Abyssal Chasms (Light-Bridge +range) while ground pathing detours and Phasers cross without wall-damage', () => {
    const s = createRunState(3030);
    // Clear a clean horizontal corridor on row 6 with a chasm in the middle
    const origin = offsetToAxial(3, 6);
    const chasmHex = offsetToAxial(4, 6);
    const behindChasm = offsetToAxial(5, 6);
    s.tiles[hexKey(origin)] = 'tower';
    s.tiles[hexKey(chasmHex)] = 'chasm';
    s.tiles[hexKey(behindChasm)] = 'empty';
    s.tiles[hexKey(offsetToAxial(6, 6))] = 'empty';
    s.tiles[hexKey(offsetToAxial(7, 6))] = 'empty';
    delete s.terrain[hexKey(chasmHex)];

    const ray = castHexRay(origin, 0, 3, s.tiles, s.map.cols, s.map.rows);
    expect(ray.piercedChasm).toBe(true);
    expect(ray.hexes.map(hexKey)).toContain(hexKey(chasmHex));
    expect(ray.hexes.map(hexKey)).toContain(hexKey(behindChasm));
    // Chasm Light-Bridge extends range by +1 free hex across 1 chasm (4 total hexes for range 3)
    expect(ray.hexes.length).toBe(4);

    // Phaser crossing a chasm does NOT take obstacle phasing damage
    s.phase = 'COMBAT';
    const phaser = spawnEnemy(s, 'PHASER', 1000, {
      x: 0,
      y: 0,
      path: [origin, chasmHex, behindChasm],
      pathIndex: 1,
      progress: 0,
      currentHex: origin,
    });
    for (let i = 0; i < 60; i++) {
      stepSimulation(s, FIXED_DT);
    }
    expect(phaser.hp).toBe(1000);
    expect(phaser.phasedWallKeys.includes(hexKey(chasmHex))).toBe(false);
  });

  it('executes Lava DoT (even while frozen), Mire 0.75x slow, and Ice Slide 1.35x haste accurately', () => {
    const runSpeedBench = (terrainType: 'normal' | 'mire' | 'ice_slide'): number => {
      const s = createRunState(4040);
      s.phase = 'COMBAT';
      const a = offsetToAxial(3, 6);
      const b = offsetToAxial(4, 6);
      const c = offsetToAxial(5, 6);
      s.tiles[hexKey(a)] = 'empty';
      s.tiles[hexKey(b)] = 'empty';
      s.tiles[hexKey(c)] = 'empty';
      s.terrain = {};
      if (terrainType !== 'normal') {
        s.terrain[hexKey(a)] = terrainType;
        s.terrain[hexKey(b)] = terrainType;
      }
      const e = spawnEnemy(s, 'GRUNT', 1000, {
        x: 0,
        y: 0,
        path: [a, b, c],
        pathIndex: 1,
        progress: 0,
        currentHex: a,
      });
      // Snap pixel position to `a`
      const startSteps = 20;
      for (let i = 0; i < startSteps; i++) stepSimulation(s, FIXED_DT);
      return e.progress;
    };

    const normalProg = runSpeedBench('normal');
    const mireProg = runSpeedBench('mire');
    const iceProg = runSpeedBench('ice_slide');
    expect(mireProg).toBeLessThan(normalProg * 0.8);
    expect(iceProg).toBeGreaterThan(normalProg * 1.25);

    // Lava deals 2.5%/s to non-Boss even while frozen, and 1%/s to Boss
    const sLava = createRunState(4041);
    sLava.phase = 'COMBAT';
    const lavaHex = offsetToAxial(4, 6);
    sLava.tiles[hexKey(lavaHex)] = 'empty';
    sLava.terrain = { [hexKey(lavaHex)]: 'lava' };

    const grunt = spawnEnemy(sLava, 'GRUNT', 1000, {
      x: 0,
      y: 0,
      path: [lavaHex, offsetToAxial(5, 6)],
      pathIndex: 1,
      progress: 0,
      currentHex: lavaHex,
    });
    grunt.freezeRemaining = 2.0;

    const boss = spawnEnemy(sLava, 'BOSS_STONEHIDE', 10000, {
      x: 0,
      y: 0,
      path: [lavaHex, offsetToAxial(5, 6)],
      pathIndex: 1,
      progress: 0,
      currentHex: lavaHex,
    });
    boss.freezeRemaining = 2.0;

    for (let i = 0; i < 60; i++) stepSimulation(sLava, FIXED_DT);
    // 1 second on lava: Grunt loses 2.5% * 100/(100+baseArmor), Boss loses 1% * 100/(100+baseArmor)
    const expectedGruntLoss = 1000 * 0.025 * (100 / (100 + grunt.baseArmor));
    const expectedBossLoss = 10000 * 0.01 * (100 / (100 + boss.baseArmor));
    expect(1000 - grunt.hp).toBeCloseTo(expectedGruntLoss, 1);
    expect(10000 - boss.hp).toBeCloseTo(expectedBossLoss, 1);
  });

  it('executes EXCAVATE_MINE (45G -> Vein +1 reroll +1 transmute) and RESTORE_PRISM (75G -> 2-hex aura + Blue laser refraction)', () => {
    const s = createRunState(5050);
    const mineHex = s.map.mines![0]!;
    const prismHex = s.map.ancientPrisms![0]!;

    // Insufficient gold blocked cleanly
    s.gold = 20;
    expect(dispatchCommand(s, { type: 'EXCAVATE_MINE', coord: mineHex })).toBe(false);
    expect(dispatchCommand(s, { type: 'RESTORE_PRISM', coord: prismHex })).toBe(false);

    // Excavate Mine (45G)
    s.gold = 200;
    const prevRerolls = s.freeRerollsLeftThisMap;
    const prevTransmutes = s.freeTransmutesLeftThisMap;
    expect(dispatchCommand(s, { type: 'EXCAVATE_MINE', coord: mineHex })).toBe(true);
    expect(s.gold).toBe(200 - EXCAVATE_MINE_COST);
    expect(s.tiles[hexKey(mineHex)]).toBe('empty');
    expect(s.terrain[hexKey(mineHex)]).toBe('vein');
    expect(s.freeRerollsLeftThisMap).toBe(prevRerolls + 1);
    expect(s.freeTransmutesLeftThisMap).toBe(prevTransmutes + 1);
    // Double excavate rejected
    expect(dispatchCommand(s, { type: 'EXCAVATE_MINE', coord: mineHex })).toBe(false);

    // Place a tower 2 hexes away from the Ancient Prism and verify aura before/after restoration
    const nearHex = { q: prismHex.q - 2, r: prismHex.r };
    s.tiles[hexKey(nearHex)] = 'empty';
    delete s.terrain[hexKey(nearHex)];
    const blueTower = placeTowerDirect(s, nearHex, 'blue', 3);
    const dmgBefore = getTowerBaseDamage(blueTower, s);
    const rangeBefore = getTowerEffectiveRange(blueTower, s);
    const covBefore = getTowerCoveragePreview(s, nearHex, 'red', 3, null, null, [], 0).hexes.length;
    expect(isTowerNearRestoredPrism(blueTower, s)).toBe(false);

    expect(dispatchCommand(s, { type: 'RESTORE_PRISM', coord: prismHex })).toBe(true);
    expect(s.gold).toBe(200 - EXCAVATE_MINE_COST - RESTORE_PRISM_COST);
    expect(s.restoredPrisms).toContain(hexKey(prismHex));
    expect(dispatchCommand(s, { type: 'RESTORE_PRISM', coord: prismHex })).toBe(false);

    expect(isTowerNearRestoredPrism(blueTower, s)).toBe(true);
    expect(getTowerBaseDamage(blueTower, s)).toBeCloseTo(dmgBefore * 1.15, 5);
    expect(getTowerEffectiveRange(blueTower, s)).toBe(rangeBefore + 1);
    const covAfter = getTowerCoveragePreview(s, nearHex, 'red', 3, null, null, [], 0).hexes.length;
    expect(covAfter).toBeGreaterThan(covBefore);

    // Blue laser hitting restored Ancient Prism refracts 1-hex 35% burst onto an enemy hiding behind/beside the prism!
    const midHex = { q: prismHex.q - 1, r: prismHex.r };
    const behindPrism = { q: prismHex.q, r: prismHex.r + 1 };
    s.tiles[hexKey(midHex)] = 'empty';
    s.tiles[hexKey(behindPrism)] = 'empty';
    s.phase = 'COMBAT';
    const hiddenEnemy = spawnEnemy(s, 'GRUNT', 2000, {
      x: 0,
      y: 0,
      path: [behindPrism],
      pathIndex: 0,
      progress: 1,
      currentHex: behindPrism,
    });
    blueTower.pinnedDir = 0; // Aim East directly into prismHex
    expect(fireTower(s, blueTower)).toBe(true);
    expect(hiddenEnemy.hp).toBeLessThan(2000);
    assertInvariants(s);
  });

  it('routes enemies through bidirectional Warp Portals (A<->B) via admissible A* and teleports instantaneously', () => {
    const s = createRunState(6060);
    const canyon = MAPS_BY_ID['map_2_canyon']!;
    s.map = canyon;
    s.mapId = canyon.id;
    s.mapIndex = 1;
    s.tiles = buildTilesForMap(canyon);
    s.terrain = buildTerrainForMap(canyon);
    s.restoredPrisms = [];

    const wp = canyon.warpPair!;
    expect(wp).toBeTruthy();

    // Build a full horizontal wall across row 7 to separate north (start/cp1/warpB) from south (warpA/cp2/goal)
    for (let col = 0; col < canyon.cols; col++) {
      const h = offsetToAxial(col, 7);
      const k = hexKey(h);
      if (s.tiles[k] === 'empty' && !s.terrain[k]) {
        s.tiles[k] = 'wall';
      }
    }
    const directBlocked = findFullPath(canyon.start, canyon.checkpoints, canyon.goal, s.tiles, canyon.cols, canyon.rows);
    const portalPath = findFullPath(
      canyon.start,
      canyon.checkpoints,
      canyon.goal,
      s.tiles,
      canyon.cols,
      canyon.rows,
      undefined,
      wp,
    );
    expect(directBlocked).toBeNull();
    expect(portalPath).not.toBeNull();

    // Verify path contains a non-adjacent warp jump step between wp.a and wp.b
    let jumpIdx = -1;
    for (let i = 0; i < portalPath!.length - 1; i++) {
      if (hexDistance(portalPath![i]!, portalPath![i + 1]!) > 1) {
        jumpIdx = i;
        break;
      }
    }
    expect(jumpIdx).toBeGreaterThanOrEqual(0);

    // Verify enemy teleports cleanly across the jump step and resets straightSteps
    s.path = portalPath!;
    s.phase = 'COMBAT';
    const charger = spawnEnemy(s, 'CHARGER', 1000, {
      x: 0,
      y: 0,
      path: [portalPath![jumpIdx]!, portalPath![jumpIdx + 1]!],
      pathIndex: 1,
      progress: 5,
      currentHex: portalPath![jumpIdx]!,
    });
    charger.straightSteps = 6;
    stepSimulation(s, FIXED_DT);
    expect(hexKey(charger.currentHex)).toBe(hexKey(portalPath![jumpIdx + 1]!));
    expect(charger.straightSteps).toBe(0);
    expect(s.visualEvents.some((ev) => ev.kind === 'burst' && ev.color === '#22d3ee')).toBe(true);
  });

  it('preserves terrain, excavated mines, and restored prisms identically across Save/Load & ReplayLog determinism', () => {
    const seed = 77777;
    const s = createRunState(seed);
    s.gold = 250;
    const mineHex = s.map.mines![0]!;
    const prismHex = s.map.ancientPrisms![0]!;

    const cmds: Array<{ tick: number; cmd: GameCommand }> = [
      { tick: 0, cmd: { type: 'EXCAVATE_MINE', coord: mineHex } },
      { tick: 0, cmd: { type: 'RESTORE_PRISM', coord: prismHex } },
    ];
    for (const c of cmds) {
      expect(dispatchCommand(s, c.cmd)).toBe(true);
    }
    for (let t = 0; t < 15; t++) stepSimulation(s, FIXED_DT);

    // Save/Load roundtrip
    const json = serializeState(s);
    const loaded = deserializeState(json);
    expect(hashState(loaded)).toBe(hashState(s));
    expect(loaded.terrain[hexKey(mineHex)]).toBe('vein');
    expect(loaded.restoredPrisms).toContain(hexKey(prismHex));

    // Corrupt save with fake restoredPrism rejected by invariants
    const badObj = JSON.parse(json);
    badObj.state.restoredPrisms.push('0,0');
    expect(() => deserializeState(JSON.stringify(badObj))).toThrow();

    // Replay determinism: clear Wave 1 to earn >= 45G, then execute EXCAVATE_MINE in Wave 2 via ReplayLog
    const runCfg = { lordId: 'architect' as const };
    const s2 = createRunState(88888, runCfg);
    const recorded: Array<{ tick: number; cmd: GameCommand }> = [];
    const issue = (cmd: GameCommand) => {
      expect(dispatchCommand(s2, cmd)).toBe(true);
      recorded.push({ tick: s2.tick, cmd });
    };
    const draw1: HexCoord[] = [
      { q: -2, r: 5 },
      { q: -1, r: 5 },
      { q: 0, r: 5 },
      { q: 1, r: 5 },
      { q: 2, r: 5 },
    ];
    const draw2: HexCoord[] = [
      { q: -2, r: 7 },
      { q: -1, r: 7 },
      { q: 0, r: 7 },
      { q: 1, r: 7 },
      { q: 2, r: 7 },
    ];
    for (const c of draw1) issue({ type: 'PLACE_CANDIDATE', coord: c });
    issue({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
    for (const c of draw2) issue({ type: 'PLACE_CANDIDATE', coord: c });
    issue({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
    issue({ type: 'START_WAVE' });
    while (s2.phase === 'COMBAT' && s2.tick < 60 * 60) {
      stepSimulation(s2, FIXED_DT);
    }
    expect(s2.phase).toBe('PLACE_5');
    expect(s2.gold).toBeGreaterThanOrEqual(EXCAVATE_MINE_COST);
    issue({ type: 'EXCAVATE_MINE', coord: s2.map.mines![0]! });
    for (let t = 0; t < 20; t++) stepSimulation(s2, FIXED_DT);

    const log: ReplayLog = {
      version: 1,
      seed: 88888,
      configHash: CONFIG_HASH,
      runConfig: runCfg,
      commands: recorded,
    };
    const replayed = replayLog(log, s2.tick);
    expect(hashState(replayed)).toBe(hashState(s2));
    expect(replayed.terrain[hexKey(s2.map.mines![0]!)]).toBe('vein');
    expect(checkInvariants(replayed)).toEqual([]);
    expect(ECONOMY.excavateMineCost).toBe(45);
    expect(ECONOMY.restorePrismCost).toBe(75);
  });

  it('Gate 4 regressions: AW-BGP pull stops at Warp Portal edge, AoE ring VFX exclude void hexes, and PIN_TOWER_HEX rejects void/non-integer coords', () => {
    // 1. AW-BGP pullEnemyAlongPath must NEVER drag enemies across a non-adjacent Warp Portal jump
    const sWarp = createRunState(31415);
    const canyon = MAPS_BY_ID['map_2_canyon']!;
    sWarp.map = canyon;
    sWarp.mapId = canyon.id;
    sWarp.mapIndex = 1;
    sWarp.tiles = buildTilesForMap(canyon);
    sWarp.terrain = buildTerrainForMap(canyon);
    sWarp.restoredPrisms = [];
    const warpIn = canyon.warpPair!.a;
    const warpOut = canyon.warpPair!.b;
    const afterOut: HexCoord = { q: warpOut.q + 1, r: warpOut.r };
    const beforeIn: HexCoord = { q: warpIn.q, r: warpIn.r + 1 };
    const warpOutPx = axialToUnitPixel(warpOut);
    const afterOutPx = axialToUnitPixel(afterOut);

    // Enemy has just exited warpOut (0.15 hexes past warpOut toward afterOut)
    const eWarp = spawnEnemy(sWarp, 'GRUNT', 2000);
    eWarp.path = [beforeIn, warpIn, warpOut, afterOut];
    eWarp.currentHex = warpOut;
    eWarp.pathIndex = 3; // heading toward afterOut; prevIdx=2 is warpOut, prevIdx=1 is warpIn (dist >= 9)
    eWarp.x = warpOutPx.x + (afterOutPx.x - warpOutPx.x) * 0.15;
    eWarp.y = warpOutPx.y + (afterOutPx.y - warpOutPx.y) * 0.15;

    const bgpSpot: HexCoord = { q: warpOut.q + 1, r: warpOut.r - 1 };
    const bgpTower = placeTowerDirect(sWarp, bgpSpot, 'purple', 4);
    bgpTower.awakeningId = 'AW-BGP';
    sWarp.phase = 'COMBAT';

    expect(fireTower(sWarp, bgpTower)).toBe(true);
    // Enemy should snap back at most to warpOut, NEVER drift toward warpIn
    expect(Math.hypot(eWarp.x - warpOutPx.x, eWarp.y - warpOutPx.y)).toBeLessThan(1e-5);
    expect(eWarp.currentHex).toEqual(warpOut);

    // 2. Red splash ring VFX on an island-edge hex must NEVER include any 'void' tiles
    const sEdge = createRunState(27182);
    const voidSet = new Set((sEdge.map.voidHexes ?? []).map(hexKey));
    const edgeHex = listAllMapHexes(sEdge).find((h) => {
      if (sEdge.tiles[hexKey(h)] !== 'empty') return false;
      // Find a playable hex adjacent to at least one void hex
      return (sEdge.map.voidHexes ?? []).some((v) => hexDistance(h, v) === 1);
    });
    expect(edgeHex).toBeDefined();

    const redSpot = listAllMapHexes(sEdge).find(
      (h) => sEdge.tiles[hexKey(h)] === 'empty' && hexDistance(h, edgeHex!) === 1,
    )!;
    const redTower = placeTowerDirect(sEdge, redSpot, 'red', 3);
    const eEdge = spawnEnemy(sEdge, 'GRUNT', 5000);
    eEdge.currentHex = edgeHex!;
    const ePx = axialToUnitPixel(edgeHex!);
    eEdge.x = ePx.x;
    eEdge.y = ePx.y;
    sEdge.visualEvents = [];
    sEdge.phase = 'COMBAT';

    expect(fireTower(sEdge, redTower)).toBe(true);
    const rings = sEdge.visualEvents.filter((v) => v.kind === 'ring' && v.hexes && v.hexes.length > 0);
    expect(rings.length).toBeGreaterThan(0);
    for (const r of rings) {
      for (const h of r.hexes!) {
        expect(voidSet.has(hexKey(h))).toBe(false);
      }
    }

    // 3. PIN_TOWER_HEX must reject 'void' hexes and non-integer coords while allowing valid hexes in range
    const greenTower = placeTowerDirect(sEdge, edgeHex!, 'green', 3);
    const adjVoid = (sEdge.map.voidHexes ?? []).find((v) => hexDistance(edgeHex!, v) === 1)!;
    expect(dispatchCommand(sEdge, { type: 'PIN_TOWER_HEX', towerId: greenTower.id, coord: adjVoid })).toBe(false);
    expect(
      dispatchCommand(sEdge, {
        type: 'PIN_TOWER_HEX',
        towerId: greenTower.id,
        coord: { q: edgeHex!.q + 0.5, r: edgeHex!.r },
      }),
    ).toBe(false);
    expect(dispatchCommand(sEdge, { type: 'PIN_TOWER_HEX', towerId: greenTower.id, coord: redSpot })).toBe(true);
    expect(greenTower.pinnedHex).toEqual(redSpot);
  });
});
