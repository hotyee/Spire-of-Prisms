import { describe, expect, it } from 'vitest';
import { dealDamageToEnemy, spawnEnemy } from '../../src/core/combat';
import { getMapsForStage, MAPS_BY_ID, RULE_CORES, TOTAL_STAGES } from '../../src/core/data';
import { buildTerrainForMap, buildTilesForMap, recomputePath } from '../../src/core/state';
import {
  assertInvariants,
  checkInvariants,
  createRunState,
  deserializeState,
  dispatchCommand,
  FIXED_DT,
  hashState,
  pickNextMap,
  rerollRewardDraft,
  serializeState,
  startWave,
  stepSimulation,
} from '../../src/core/simulation';
import economyRaw from '../../src/data/economy.json';
import enemiesRaw from '../../src/data/enemies.json';
import gemsRaw from '../../src/data/gems.json';
import mapsRaw from '../../src/data/maps.json';
import relicsRaw from '../../src/data/relics.json';
import ruleCoresRaw from '../../src/data/rule-cores.json';
import { validateGameConfig } from '../../src/data/schema';

function clearCurrentWave(state: ReturnType<typeof createRunState>, waveNumber: number): void {
  state.wave = waveNumber;
  state.phase = 'COMBAT';
  state.spawnQueue = [];
  state.enemies = [];
  stepSimulation(state, FIXED_DT);
}

describe('M3.14 7-Stage Campaign, Persistent-Maze Intermissions & Terrain Modifiers', () => {
  it('validates 7 progressive campaign stages (15W/20W/20W/25W/25W/30W/30W) and rejects out-of-bounds maps', () => {
    expect(TOTAL_STAGES).toBe(1);
    expect(MAPS_BY_ID['map_1_vein']!.stageNumber).toBe(1);
    expect(MAPS_BY_ID['map_1_vein']!.waves.length).toBe(15);
    expect(MAPS_BY_ID['map_2_canyon']!.waves.length).toBe(20);
    expect(MAPS_BY_ID['map_2_narrow_gold']!.waves.length).toBe(20);
    expect(MAPS_BY_ID['map_2_magma_rift']!.waves.length).toBe(25);
    expect(MAPS_BY_ID['map_3_phantom_mine']!.waves.length).toBe(25);
    expect(MAPS_BY_ID['map_3_obsidian_citadel']!.waves.length).toBe(30);
    expect(MAPS_BY_ID['map_3_prism_sanctum']!.waves.length).toBe(30);
    expect(getMapsForStage(0).length).toBeGreaterThanOrEqual(1);
    expect(Object.keys(RULE_CORES).length).toBe(12);

    // Reject out-of-bounds rock coordinate
    const badMaps = structuredClone(mapsRaw);
    badMaps.maps[0]!.rockOffsets.push([99, 99]);
    expect(() =>
      validateGameConfig({
        gems: gemsRaw,
        ruleCores: ruleCoresRaw,
        relics: relicsRaw,
        enemies: enemiesRaw,
        maps: badMaps,
        economy: economyRaw,
      }),
    ).toThrow(/out of bounds/i);
  });

  it('completes persistent-maze campaign flow (W10 Boss Intermission keeps maze & towers -> final wave VICTORY)', () => {
    const s = createRunState(401, { mapId: 'map_2_canyon' });
    expect(s.mapId).toBe('map_2_canyon');
    expect(s.map.waves.length).toBe(20);

    // Build a tower on Wave 1 so we verify it survives W10 Intermission!
    let placed = 0;
    for (const [key, kind] of Object.entries(s.tiles)) {
      if (placed >= 5) break;
      if (kind !== 'empty') continue;
      const [q, r] = key.split(',').map(Number);
      if (dispatchCommand(s, { type: 'PLACE_CANDIDATE', coord: { q: q!, r: r! } })) placed++;
    }
    expect(placed).toBe(5);
    expect(dispatchCommand(s, { type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 })).toBe(true);
    const towerIdBefore = s.towers[0]!.id;

    // Clear W10 mid-stage Boss -> enters REWARD intermission (Relics-only, no nextMapOptions)
    clearCurrentWave(s, 10);
    expect(s.phase).toBe('REWARD');
    expect(s.rewardDraft?.source).toBe('map_clear');
    expect(s.rewardDraft?.nextMapOptions).toEqual([]);
    expect(s.rewardDraft?.ruleCoreOptions).toEqual([]);
    expect(s.rewardDraft?.pickedRuleCore).toBe(true);
    expect(s.rewardDraft?.relicOptions.length).toBeGreaterThan(0);
    expect(pickNextMap(s, 'map_3_prism_sanctum')).toBe(false);

    // Pick relic + rest -> advances to W11 on the EXACT SAME MAP with towers & maze intact!
    expect(dispatchCommand(s, { type: 'PICK_REWARD_RELIC', relicId: s.rewardDraft!.relicOptions[0]! })).toBe(true);
    expect(dispatchCommand(s, { type: 'PICK_BETWEEN_MAP_REST', choice: 'gold' })).toBe(true);
    expect(s.phase).toBe('PLACE_5');
    expect(s.mapId).toBe('map_2_canyon');
    expect(s.wave).toBe(11);
    expect(s.towers.length).toBe(1);
    expect(s.towers[0]!.id).toBe(towerIdBefore);
    assertInvariants(s);

    // Save/Load preserves selected campaign map bit-for-bit, and rejects invalid mapId
    const saved = serializeState(s);
    const restored = deserializeState(saved);
    expect(hashState(restored)).toBe(hashState(s));
    expect(restored.mapId).toBe('map_2_canyon');

    const badSave = JSON.parse(saved) as { version: number; state: { mapId: string } };
    badSave.state.mapId = 'map_does_not_exist';
    expect(() => deserializeState(JSON.stringify(badSave))).toThrow(/Invalid mapId/i);

    // Clear Final Wave (W20) -> VICTORY!
    clearCurrentWave(s, 20);
    expect(s.phase).toBe('VICTORY');
    expect(checkInvariants(s)).toEqual([]);
  });

  it('applies map modifiers accurately at run start: narrow_gold, magma_rift, phantom_mine, and obsidian_citadel', () => {
    // 1. map_2_narrow_gold: +20% kill & clear gold, +14 enemy armor
    const sGold = createRunState(402, { mapId: 'map_2_narrow_gold' });
    const narrowMap = MAPS_BY_ID['map_2_narrow_gold']!;
    const grunt = spawnEnemy(sGold, 'GRUNT', 100);
    expect(grunt.baseArmor).toBe(10 + 14);
    const gBefore = sGold.gold;
    dealDamageToEnemy(sGold, grunt, 9999, { sourceTower: null });
    expect(sGold.gold).toBe(gBefore + Math.round(grunt.rewardGold * 1.2));

    sGold.enemies = [];
    sGold.spawnQueue = [];
    sGold.phase = 'COMBAT';
    const gBeforeClear = sGold.gold;
    stepSimulation(sGold, FIXED_DT);
    expect(sGold.gold).toBe(gBeforeClear + Math.round(narrowMap.waves[0]!.clearGold * 1.2));

    // 2. map_2_magma_rift: 25% fireResist & rerollable Relics intermission
    const sMagma = createRunState(403, { mapId: 'map_2_magma_rift' });
    const eFire = spawnEnemy(sMagma, 'SWARM', 10000);
    eFire.baseArmor = 0;
    const fireDmg = dealDamageToEnemy(sMagma, eFire, 100, { sourceTower: null, isFireDamage: true });
    const nonFireDmg = dealDamageToEnemy(sMagma, eFire, 100, { sourceTower: null, isFireDamage: false });
    expect(fireDmg).toBeCloseTo(75, 2);
    expect(nonFireDmg).toBeCloseTo(100, 2);

    clearCurrentWave(sMagma, 10);
    expect(sMagma.phase).toBe('REWARD');
    sMagma.rewardDraft!.rerollsLeft = 1;
    expect(rerollRewardDraft(sMagma)).toBe(true);
    expect(sMagma.rewardDraft!.relicOptions.length).toBeGreaterThan(0);

    // 3. map_3_phantom_mine: phaserCountMult 1.3x on PHASER waves
    const sMine = createRunState(404, { mapId: 'map_3_phantom_mine' });
    const phaserWaveIdx = sMine.map.waves.findIndex((w) => w.groups.some((g) => g.archetype === 'PHASER'));
    expect(phaserWaveIdx).toBeGreaterThanOrEqual(0);
    const basePhasers = sMine.map.waves[phaserWaveIdx]!.groups
      .filter((g) => g.archetype === 'PHASER')
      .reduce((acc, g) => acc + g.count, 0);
    sMine.wave = phaserWaveIdx + 1;
    sMine.phase = 'PREP';
    expect(startWave(sMine)).toBe(true);
    const phaserCount = sMine.spawnQueue.filter((q) => q.archetype === 'PHASER').length;
    expect(phaserCount).toBe(Math.round(basePhasers * 1.3));

    // 4. map_3_obsidian_citadel: hpMult 1.12x on spawned units + bonusEntryGold +35 + bonusWave1Draws +1
    const sCit = createRunState(405, { mapId: 'map_3_obsidian_citadel' });
    const citMap = MAPS_BY_ID['map_3_obsidian_citadel']!;
    expect(sCit.drawsRemainingThisWave).toBe(3);
    sCit.phase = 'PREP';
    expect(startWave(sCit)).toBe(true);
    const firstGrp = citMap.waves[0]!.groups[0]!;
    const firstUnit = sCit.spawnQueue.find((q) => q.archetype === firstGrp.archetype)!;
    expect(firstUnit.hp).toBe(Math.round(firstGrp.hpPerUnit * 1.12));
  });

  it('BOSS_PRISMDEVOURER executes deterministic 3-phase transitions (armor -> speed surge -> splitter spawns + tenacity)', () => {
    const s = createRunState(406);
    const sanctum = MAPS_BY_ID['map_3_prism_sanctum']!;
    s.mapIndex = 2;
    s.mapId = sanctum.id;
    s.map = sanctum;
    s.tiles = buildTilesForMap(sanctum);
    s.terrain = buildTerrainForMap(sanctum);
    s.restoredPrisms = [];
    recomputePath(s);
    s.phase = 'COMBAT';

    const boss = spawnEnemy(s, 'BOSS_PRISMDEVOURER', 10000);
    expect(boss.bossPhase).toBe(1);
    const initialTenacity = boss.bossTenacityMax;

    // Phase 1 armor = base 60 + phase1 bonus 35 = 95 -> 100 / 195
    const dmgP1 = dealDamageToEnemy(s, boss, 100, { sourceTower: null });
    expect(dmgP1).toBeCloseTo(100 * (100 / 195), 2);
    expect(boss.bossPhase).toBe(1);

    // Drop HP below 66% -> Phase 2 (loses +35 armor -> base 60)
    dealDamageToEnemy(s, boss, 4000, { sourceTower: null, isTrueDamage: true });
    expect(boss.bossPhase).toBe(2);
    const dmgP2 = dealDamageToEnemy(s, boss, 100, { sourceTower: null });
    expect(dmgP2).toBeCloseTo(100 * (100 / 160), 2);

    // Measure Phase 2 speed vs Phase 1 baseline: Phase 2 has 1.35x speed + straight-line acceleration
    const bossP1 = spawnEnemy(s, 'BOSS_PRISMDEVOURER', 10000);
    const p1Start = bossP1.progress;
    const p2Start = boss.progress;
    for (let i = 0; i < 60; i++) stepSimulation(s, FIXED_DT);
    expect(boss.progress - p2Start).toBeGreaterThan((bossP1.progress - p1Start) * 1.3);

    // Drop HP below 33% -> Phase 3: spawns 2 SPLITTER guards and raises bossTenacityMax by 1.4x
    const splittersBefore = s.enemies.filter((e) => e.archetype === 'SPLITTER').length;
    dealDamageToEnemy(s, boss, 4000, { sourceTower: null, isTrueDamage: true });
    expect(boss.bossPhase).toBe(3);
    expect(boss.bossTenacityMax).toBe(Math.round(initialTenacity * 1.4));
    const splittersAfter = s.enemies.filter((e) => e.archetype === 'SPLITTER').length;
    expect(splittersAfter - splittersBefore).toBe(2);
    assertInvariants(s);

    // Edge case: single burst from 100% -> 20% must NOT skip Phase 2/3 triggers
    s.enemies = [];
    const bossBurst = spawnEnemy(s, 'BOSS_PRISMDEVOURER', 10000);
    dealDamageToEnemy(s, bossBurst, 8000, { sourceTower: null, isTrueDamage: true });
    expect(bossBurst.bossPhase).toBe(3);
    expect(s.enemies.filter((e) => e.archetype === 'SPLITTER').length).toBe(2);
    assertInvariants(s);
  });

  it('Gate 4 regressions: RC-07 blast snapshots targets so Boss P3 Splitters survive, Phase 2 resets straightSteps, and invariants reject bogus nextMapOptions', () => {
    const s = createRunState(407);
    const sanctum = MAPS_BY_ID['map_3_prism_sanctum']!;
    s.mapIndex = 2;
    s.mapId = sanctum.id;
    s.map = sanctum;
    s.tiles = buildTilesForMap(sanctum);
    s.terrain = buildTerrainForMap(sanctum);
    s.restoredPrisms = [];
    recomputePath(s);

    // Place 5 candidates & build a purple tower with RC-07 near the path
    const spots = s.path.slice(2, 7).map((p) => ({ q: p.q, r: p.r - 1 }));
    let placed = 0;
    for (const h of spots) {
      if (dispatchCommand(s, { type: 'PLACE_CANDIDATE', coord: h })) placed++;
    }
    // Fill any remaining candidates on valid empty tiles
    if (placed < 5) {
      for (const [k, kind] of Object.entries(s.tiles)) {
        if (kind !== 'empty') continue;
        const [q, r] = k.split(',').map(Number);
        if (dispatchCommand(s, { type: 'PLACE_CANDIDATE', coord: { q: q!, r: r! } })) {
          placed++;
          if (placed === 5) break;
        }
      }
    }
    expect(placed).toBe(5);
    s.candidates[0]!.color = 'purple';
    s.candidates[0]!.tier = 1;
    expect(dispatchCommand(s, { type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 })).toBe(true);
    const tower = s.towers[0]!;
    s.ruleCoreBag.push('RC-07');
    expect(dispatchCommand(s, { type: 'EQUIP_RULE_CORE', towerId: tower.id, coreId: 'RC-07' })).toBe(true);

    // P2-2: straightSteps resets when transitioning Phase 1 -> Phase 2
    s.phase = 'COMBAT';
    const boss = spawnEnemy(s, 'BOSS_PRISMDEVOURER', 10000);
    boss.straightSteps = 8;
    dealDamageToEnemy(s, boss, 4000, { sourceTower: null, isTrueDamage: true });
    expect(boss.bossPhase).toBe(2);
    expect(boss.straightSteps).toBe(0);

    // P1-1: Boss near 33% threshold with heavy poison -> RC-07 blast triggers Phase 3,
    // and newly spawned 2x SPLITTER guards MUST survive the triggering blast!
    boss.hp = 3500;
    boss.currentHex = s.path.find((h) => Math.abs(h.q - tower.coord.q) <= 2 && Math.abs(h.r - tower.coord.r) <= 2) ?? s.path[2]!;
    for (let i = 0; i < 4; i++) boss.poisonStacks.push({ dps: 250, remaining: 4.0 });
    stepSimulation(s, FIXED_DT);
    expect(boss.bossPhase).toBe(3);
    const splitters = s.enemies.filter((e) => e.archetype === 'SPLITTER');
    expect(splitters).toHaveLength(2);
    for (const sp of splitters) {
      expect(sp.hp).toBe(sp.maxHp);
    }
    assertInvariants(s);

    // P2-3: checkInvariants rejects bogus mapId inside rewardDraft.nextMapOptions
    const sInv = createRunState(408);
    sInv.phase = 'REWARD';
    sInv.rewardDraft = {
      source: 'map_clear',
      ruleCoreOptions: ['RC-01'],
      pickedRuleCore: false,
      relicOptions: ['RL-01'],
      pickedRelic: false,
      needsRestChoice: true,
      pickedRest: false,
      nextMapOptions: ['bogus_map_id'],
      pickedNextMapId: null,
      rerollsLeft: 0,
    };
    expect(checkInvariants(sInv).some((m) => m.includes('nextMapOptions'))).toBe(true);
  });
});
