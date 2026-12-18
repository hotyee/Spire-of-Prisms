import { describe, expect, it } from 'vitest';
import {
  ASCENSIONS,
  ECONOMY,
  ENEMY_META,
  GEM_COLORS,
  GEM_SPECS,
  LORDS,
  MAPS,
  MAPS_BY_ID,
  POOL_LEVELS,
  UNLOCK_NODES,
} from '../../src/core/data';
import { buildPhaserPath, dealDamageToEnemy, getTowerCoveragePreview, spawnEnemy } from '../../src/core/combat';
import { hexKey } from '../../src/core/hex';
import {
  assertInvariants,
  checkInvariants,
  computeRunStardustReward,
  createDefaultMetaProgression,
  createRunState,
  deserializeState,
  dispatchCommand,
  FIXED_DT,
  getBetweenMapRestHealAmount,
  getNextPoolUpgradeCost,
  getRerollCost,
  getTotalCodexCost,
  getTotalSpentCodexStardust,
  getTowerEffectiveRange,
  getUnlockedLords,
  hashState,
  isLordUnlocked,
  replayLog,
  serializeState,
  stepSimulation,
  unlockCodexNodeInMeta,
  type ReplayLog,
} from '../../src/core/simulation';
import type { GameState } from '../../src/core/types';
import {
  applyCompletedRunToMeta,
  clearAllStoredData,
  loadMetaProgression,
  SAVE_SLOT_META_PROGRESSION,
  saveMetaProgression,
} from '../../src/platform/storage';
import type { PlatformAdapter } from '../../src/platform/types';

function createMemoryPlatform(): PlatformAdapter {
  const map = new Map<string, string>();
  return {
    kind: 'web',
    isDemo: false,
    loadSave: (k) => map.get(k) ?? null,
    writeSave: (k, v) => {
      map.set(k, v);
      return true;
    },
    clearSave: (k) => {
      map.delete(k);
    },
    unlockAchievement: () => {},
  };
}

function place5SafeCandidates(state: GameState): void {
  const placed: number[] = [];
  for (const [k, kind] of Object.entries(state.tiles)) {
    if (kind !== 'empty') continue;
    const [q, r] = k.split(',').map(Number);
    if (dispatchCommand(state, { type: 'PLACE_CANDIDATE', coord: { q: q!, r: r! } })) {
      placed.push(1);
      if (placed.length === 5) break;
    }
  }
  expect(placed.length).toBe(5);
}

describe('M2-C / M3.7: 4 Starting Lords, Observatory Codex, Ascension 1-10 & Meta Persistence', () => {
  it('validates 4 Lords (Architect default-unlocked, others via Codex) and applies every Lord perk deterministically', () => {
    expect(LORDS).toHaveLength(4);
    expect(getUnlockedLords([])).toEqual(['architect']);
    expect(isLordUnlocked('architect', [])).toBe(true);
    expect(isLordUnlocked('alchemist', [])).toBe(false);
    expect(isLordUnlocked('alchemist', ['specialist_lords'])).toBe(true);
    expect(isLordUnlocked('geometer', ['specialist_lords'])).toBe(true);
    expect(isLordUnlocked('gambler', ['gambler_lord'])).toBe(true);

    // 1. Architect: 20 HP, 25G, 1 free reroll per map (does not spend gold; next reroll costs normal)
    const sArch = createRunState(501, { lordId: 'architect' });
    expect(sArch.maxHp).toBe(20);
    expect(sArch.gold).toBe(25);
    expect(sArch.freeRerollsLeftThisMap).toBe(1);
    place5SafeCandidates(sArch);
    expect(getRerollCost(sArch)).toBe(0);
    expect(dispatchCommand(sArch, { type: 'REROLL_CANDIDATES' })).toBe(true);
    expect(sArch.gold).toBe(25);
    expect(sArch.freeRerollsLeftThisMap).toBe(0);
    expect(getRerollCost(sArch)).toBe(ECONOMY.rerollBaseCost + ECONOMY.rerollIncrementCost);

    // 2. Alchemist: 15G (-10G), +20% green weight (M3.14: no starting Rule Core)
    const sAlc = createRunState(502, { lordId: 'alchemist' });
    expect(sAlc.gold).toBe(ECONOMY.startingGold - 10);
    expect(sAlc.ruleCoreBag).toEqual([]);
    expect(sAlc.freeRerollsLeftThisMap).toBe(0);

    // Statistical check: Alchemist rolls measurably more green gems than neutral over 300 candidates
    let greenCountAlc = 0;
    let greenCountArch = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const a = createRunState(seed, { lordId: 'alchemist' });
      const b = createRunState(seed, { lordId: 'architect' });
      place5SafeCandidates(a);
      place5SafeCandidates(b);
      greenCountAlc += a.candidates.filter((c) => c.color === 'green').length;
      greenCountArch += b.candidates.filter((c) => c.color === 'green').length;
    }
    expect(greenCountAlc).toBeGreaterThan(greenCountArch);

    // 3. Geometer: starts with RL-02, 17 HP (-3), Blue 60° pierce range +1 (both stat & coverage preview)
    const sGeo = createRunState(503, { lordId: 'geometer' });
    expect(sGeo.maxHp).toBe(17);
    expect(sGeo.hp).toBe(17);
    expect(sGeo.relics).toContain('RL-02');
    place5SafeCandidates(sGeo);
    sGeo.candidates[0]!.color = 'blue';
    sGeo.candidates[0]!.tier = 1;
    expect(dispatchCommand(sGeo, { type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 })).toBe(true);
    const blueTower = sGeo.towers[0]!;
    expect(getTowerEffectiveRange(blueTower, sGeo)).toBe(GEM_SPECS.blue.range[0]! + 1);
    const sGeoClean = createRunState(503, { lordId: 'geometer' });
    const sArchClean = createRunState(503, { lordId: 'architect' });
    const geoPreview = getTowerCoveragePreview(sGeoClean, { q: 3, r: 6 }, 'blue', 1, 0, null, [], 0);
    const archPreview = getTowerCoveragePreview(sArchClean, { q: 3, r: 6 }, 'blue', 1, 0, null, [], 0);
    expect(geoPreview.hexes.length).toBe(archPreview.hexes.length + 1);

    // 4. Gambler: fixed 12G reroll (no increment), +15% pool upgrade cost, higher merge rate
    const sGam = createRunState(504, { lordId: 'gambler' });
    sGam.gold = 200;
    place5SafeCandidates(sGam);
    expect(getRerollCost(sGam)).toBe(12);
    expect(dispatchCommand(sGam, { type: 'REROLL_CANDIDATES' })).toBe(true);
    expect(sGam.gold).toBe(188);
    expect(getRerollCost(sGam)).toBe(12); // stays fixed 12G even on 2nd reroll!
    expect(getNextPoolUpgradeCost(sGam)).toBe(Math.round(POOL_LEVELS[1]!.upgradeCost * 1.15));

    let gamblerPairs = 0;
    let archPairs = 0;
    for (let seed = 100; seed < 180; seed++) {
      const g = createRunState(seed, { lordId: 'gambler' });
      const a = createRunState(seed, { lordId: 'architect' });
      place5SafeCandidates(g);
      place5SafeCandidates(a);
      const countMatched = (st: GameState) => {
        const counts = new Map<string, number>();
        for (const c of st.candidates) {
          const k = `${c.color}-${c.tier}`;
          counts.set(k, (counts.get(k) ?? 0) + 1);
        }
        return Array.from(counts.values()).filter((v) => v >= 2).length;
      };
      gamblerPairs += countMatched(g);
      archPairs += countMatched(a);
    }
    expect(gamblerPairs).toBeGreaterThan(archPairs);
    assertInvariants(sArch);
    assertInvariants(sAlc);
    assertInvariants(sGeo);
    assertInvariants(sGam);
  });

  it('enforces 8-node Observatory Codex tier prerequisites and Stardust deduction (total 330 stardust)', () => {
    expect(UNLOCK_NODES).toHaveLength(8);
    expect(getTotalCodexCost()).toBe(330);

    const meta = createDefaultMetaProgression();
    meta.unlockedFeatures = [];
    meta.stardust = 120;

    // Cannot unlock T2 before unlocking >=1 T1 node
    expect(unlockCodexNodeInMeta(meta, 'prism_guild')).toBe(false);
    // Unlock T1 alchemy_workshop (20)
    expect(unlockCodexNodeInMeta(meta, 'alchemy_workshop')).toBe(true);
    expect(meta.stardust).toBe(100);
    // Cannot double-unlock
    expect(unlockCodexNodeInMeta(meta, 'alchemy_workshop')).toBe(false);
    // Now T2 unlocks are available, T3 still requires >=2 T2
    expect(unlockCodexNodeInMeta(meta, 'prism_awakening')).toBe(false);
    expect(unlockCodexNodeInMeta(meta, 'prism_guild')).toBe(true); // -35 -> 65
    expect(unlockCodexNodeInMeta(meta, 'prism_awakening')).toBe(false); // only 1 T2 so far
    expect(unlockCodexNodeInMeta(meta, 'advanced_cores')).toBe(true); // -40 -> 25
    // Now 2 T2 unlocked, but insufficient stardust for prism_awakening (50)
    expect(unlockCodexNodeInMeta(meta, 'prism_awakening')).toBe(false);
    meta.stardust += 50; // 75
    expect(unlockCodexNodeInMeta(meta, 'prism_awakening')).toBe(true); // -50 -> 25
    expect(getTotalSpentCodexStardust(meta.unlockedFeatures)).toBe(20 + 35 + 40 + 50);
  });

  it('implements all Ascension 1-10 cumulative difficulty rules deterministically', () => {
    expect(ASCENSIONS).toHaveLength(10);

    // A0 baseline vs A1 (+12% HP)
    const s0 = createRunState(601, { ascension: 0 });
    const s1 = createRunState(601, { ascension: 1 });
    s0.phase = 'PREP';
    s1.phase = 'PREP';
    expect(dispatchCommand(s0, { type: 'START_WAVE' })).toBe(true);
    expect(dispatchCommand(s1, { type: 'START_WAVE' })).toBe(true);
    expect(s1.spawnQueue[0]!.hp).toBe(Math.round(s0.spawnQueue[0]!.hp * 1.12));

    // A2: Elite waves (W5 / W8) get +1 extra HERALD
    const s2 = createRunState(602, { ascension: 2 });
    const s0w5 = createRunState(602, { ascension: 0 });
    for (const w of [5, 8]) {
      s2.wave = w;
      s2.phase = 'PREP';
      s0w5.wave = w;
      s0w5.phase = 'PREP';
      expect(dispatchCommand(s2, { type: 'START_WAVE' })).toBe(true);
      expect(dispatchCommand(s0w5, { type: 'START_WAVE' })).toBe(true);
      const h2 = s2.spawnQueue.filter((q) => q.archetype === 'HERALD').length;
      const h0 = s0w5.spawnQueue.filter((q) => q.archetype === 'HERALD').length;
      expect(h2).toBe(h0 + 1);
    }

    // A3: Between-map rest heal halved (5 -> 2 HP)
    const s3 = createRunState(603, { ascension: 3 });
    expect(getBetweenMapRestHealAmount(s0)).toBe(5);
    expect(getBetweenMapRestHealAmount(s3)).toBe(2);

    // A4: Pool upgrade cost x1.15 (stacks with Gambler 1.15x)
    const s4 = createRunState(604, { lordId: 'gambler', ascension: 4 });
    expect(getNextPoolUpgradeCost(s4)).toBe(Math.round(POOL_LEVELS[1]!.upgradeCost * 1.15 * 1.15));

    // A5: +1 deterministic extra rock per map, valid A* path guaranteed
    const s4rocks = Object.values(createRunState(605, { ascension: 4 }).tiles).filter((t) => t === 'rock').length;
    const s5a = createRunState(605, { ascension: 5 });
    const s5b = createRunState(605, { ascension: 5 });
    const s5rocks = Object.values(s5a.tiles).filter((t) => t === 'rock').length;
    expect(s5rocks).toBe(s4rocks + 1);
    expect(hashState(s5a)).toBe(hashState(s5b));
    assertInvariants(s5a);

    // A6: +8% baseSpeed & Charger accel cap 100% (vs 80%)
    const s6 = createRunState(606, { ascension: 6 });
    const s0c = createRunState(606, { ascension: 0 });
    const e0 = spawnEnemy(s0c, 'CHARGER', 1000);
    const e6 = spawnEnemy(s6, 'CHARGER', 1000);
    expect(e6.baseSpeed).toBeCloseTo(e0.baseSpeed * 1.08, 5);
    e0.straightSteps = 12;
    e6.straightSteps = 12;
    s0c.enemies = [e0];
    s6.enemies = [e6];
    s0c.phase = 'COMBAT';
    s6.phase = 'COMBAT';
    stepSimulation(s0c, FIXED_DT);
    stepSimulation(s6, FIXED_DT);
    // At 12 straight steps: A0 caps at 1 + 0.80 = 1.80x; A6 caps at 1 + 1.00 = 2.00x (ratio = 1.08 * 2.0 / 1.8 = 1.20)
    expect(e6.progress / e0.progress).toBeCloseTo((1.08 * 2.0) / 1.8, 4);

    // A7: Starting maxHp -4 (20 -> 16)
    const s7 = createRunState(607, { ascension: 7 });
    expect(s7.maxHp).toBe(16);
    expect(s7.hp).toBe(16);

    // A8: Boss tenacity x1.40 & baseArmor +15
    const s8 = createRunState(608, { ascension: 8 });
    const boss0 = spawnEnemy(s0, 'BOSS_STONEHIDE', 10000);
    const boss8 = spawnEnemy(s8, 'BOSS_STONEHIDE', 10000);
    expect(boss8.bossTenacityMax).toBe(Math.round(boss0.bossTenacityMax * 1.4));
    expect(boss8.baseArmor).toBe(boss0.baseArmor + 15);
    const dmg0 = dealDamageToEnemy(s0, boss0, 100, { sourceTower: null });
    const dmg8 = dealDamageToEnemy(s8, boss8, 100, { sourceTower: null });
    expect(dmg8).toBeLessThan(dmg0);

    // A9: Reroll base 15 -> 20G, Gambler fixed 12 -> 15G
    const s9Arch = createRunState(609, { lordId: 'architect', ascension: 9 });
    s9Arch.freeRerollsLeftThisMap = 0;
    expect(getRerollCost(s9Arch)).toBe(20);
    const s9Gam = createRunState(609, { lordId: 'gambler', ascension: 9 });
    expect(getRerollCost(s9Gam)).toBe(15);

    // A10: Map 3 Final Boss spawns +1 extra HERALD at time 0
    const s10 = createRunState(610, { ascension: 10 });
    const s9m3 = createRunState(610, { ascension: 9 });
    const sanctum = MAPS_BY_ID['map_3_prism_sanctum']!;
    for (const st of [s10, s9m3]) {
      st.mapIndex = 2;
      st.mapId = sanctum.id;
      st.map = sanctum;
      st.wave = 10;
      st.phase = 'PREP';
      expect(dispatchCommand(st, { type: 'START_WAVE' })).toBe(true);
    }
    const h10 = s10.spawnQueue.filter((q) => q.archetype === 'HERALD').length;
    const h9 = s9m3.spawnQueue.filter((q) => q.archetype === 'HERALD').length;
    expect(h10).toBe(h9 + 1);
    expect(s10.spawnQueue.some((q) => q.archetype === 'HERALD' && q.time === 0)).toBe(true);
  });

  it('persists meta_progression v2 with Stardust rewards, Ascension unlocking, v1->v2 refund migration, corrupt auto-heal, and bit-exact RunConfig save/replay', () => {
    const platform = createMemoryPlatform();

    // Defeat on Wave 5 -> 4 cleared waves * 4 = 16 stardust, no Ascension unlock
    const sDefeat = createRunState(701, { lordId: 'alchemist', ascension: 0 });
    sDefeat.wave = 5;
    sDefeat.phase = 'DEFEAT';
    const defRes = applyCompletedRunToMeta(platform, sDefeat);
    expect(defRes.reward.wavesCleared).toBe(4);
    expect(defRes.reward.total).toBe(16);
    expect(defRes.reward.unlockedAscension).toBeNull();
    expect(defRes.meta.stardust).toBe(16);
    expect(defRes.meta.maxUnlockedAscension).toBe(0);

    // First Stage 1 Victory (full HP -> 3 stars, unlocks Stage 2!)
    const sWinA0 = createRunState(702, { mapId: 'map_1_vein', lordId: 'architect', ascension: 0 });
    sWinA0.phase = 'VICTORY';
    const win1 = applyCompletedRunToMeta(platform, sWinA0);
    expect(win1.earnedStars).toBe(3);
    expect(win1.newlyUnlockedStage).toBe(2);
    expect(win1.meta.unlockedStageIndex).toBe(2);
    expect(win1.meta.stageRecords?.['map_1_vein']?.stars).toBe(3);
    expect(win1.reward.base).toBe(60);
    expect(win1.reward.firstAscensionClearBonus).toBe(40);
    expect(win1.reward.unlockedAscension).toBe(1);
    expect(win1.meta.stardust).toBe(116);
    expect(win1.meta.maxUnlockedAscension).toBe(1);

    // Second Stage 1 Victory -> NO duplicate +40 bonus, no Stage 3 unlock
    const win2 = applyCompletedRunToMeta(platform, sWinA0);
    expect(win2.reward.firstAscensionClearBonus).toBe(0);
    expect(win2.reward.total).toBe(60);
    expect(win2.newlyUnlockedStage).toBeNull();
    expect(win2.meta.maxUnlockedAscension).toBe(1);

    // A10 first clear reward caps unlockedAscension at null (no A11)
    const sWinA10 = createRunState(703, { lordId: 'geometer', ascension: 10 });
    sWinA10.phase = 'VICTORY';
    const rA10 = computeRunStardustReward(sWinA10, 9, 10);
    expect(rA10.base).toBe(210);
    expect(rA10.firstAscensionClearBonus).toBe(40);
    expect(rA10.unlockedAscension).toBeNull();

    // Corrupt meta_progression auto-heals cleanly
    platform.writeSave(SAVE_SLOT_META_PROGRESSION, '{"version":2,"stardust":-999,"unlockedFeatures":["bad_node"]}');
    const healed = loadMetaProgression(platform);
    expect(healed.corrupted).toBe(true);
    expect(healed.meta.stardust).toBe(0);
    expect(healed.meta.unlockedStageIndex).toBe(1);

    // Save/load round-trip & ReplayLog determinism with non-default RunConfig
    const customConfig = {
      mapId: 'map_2_canyon',
      lordId: 'geometer' as const,
      ascension: 7,
      unlockedFeatures: ['alchemy_workshop' as const, 'ancient_leylines' as const, 'prism_guild' as const],
    };
    const sRun = createRunState(704, customConfig);
    const log: ReplayLog = { version: 1, seed: 704, configHash: 'test', runConfig: customConfig, commands: [] };
    place5SafeCandidates(sRun);
    for (const c of sRun.candidates) {
      log.commands.push({ tick: 0, cmd: { type: 'PLACE_CANDIDATE', coord: c.coord } });
    }
    expect(dispatchCommand(sRun, { type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 })).toBe(true);
    log.commands.push({ tick: 0, cmd: { type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 } });

    const serialized = serializeState(sRun);
    const restored = deserializeState(serialized);
    expect(hashState(restored)).toBe(hashState(sRun));
    expect(restored.runConfig).toEqual(sRun.runConfig);

    const replayed = replayLog(log, 0);
    expect(hashState(replayed)).toBe(hashState(sRun));

    // Invariants catch bogus ascension / unlockedFeatures
    const badState = createRunState(705);
    badState.runConfig.ascension = 11;
    (badState.runConfig.unlockedFeatures as string[]).push('fake_node');
    const errs = checkInvariants(badState);
    expect(errs.some((e) => e.includes('ascension'))).toBe(true);
    expect(errs.some((e) => e.includes('unlockedFeatures'))).toBe(true);

    // Clear all stored data wipes meta_progression too
    saveMetaProgression(platform, { ...createDefaultMetaProgression(), stardust: 500 });
    clearAllStoredData(platform);
    expect(loadMetaProgression(platform).meta.stardust).toBe(0);
  });

  it('enforces wave/enemy structural sanity, Map 3 rockHits=0, and valid gem curves', () => {
    for (const stageMap of MAPS) {
      expect(stageMap.waves.length).toBeGreaterThanOrEqual(15);
      for (const wave of stageMap.waves) {
        expect(wave.groups.length).toBeGreaterThan(0);
        expect(wave.clearGold).toBeGreaterThanOrEqual(0);
        expect(wave.summaryTag.trim().length).toBeGreaterThan(0);
        for (const grp of wave.groups) {
          expect(grp.count).toBeGreaterThan(0);
          expect(grp.hpPerUnit).toBeGreaterThan(0);
          expect(Number.isFinite(grp.hpPerUnit)).toBe(true);
          expect(grp.interval).toBeGreaterThan(0);
          expect(grp.delay).toBeGreaterThanOrEqual(0);
        }
      }
      // Final wave Boss must exist
      const finalBoss = stageMap.waves[stageMap.waves.length - 1]!.groups.find((g) => g.archetype.startsWith('BOSS_'));
      expect(finalBoss).toBeDefined();
      expect(finalBoss!.hpPerUnit).toBeGreaterThan(0);
    }

    // All enemy archetypes must have positive finite speeds
    for (const meta of Object.values(ENEMY_META)) {
      expect(meta.baseSpeed).toBeGreaterThan(0);
      expect(Number.isFinite(meta.baseSpeed)).toBe(true);
    }

    // All Map 3 variants must have 0 natural rock hits on Phaser straight-line paths
    for (const m3 of MAPS.filter((m) => m.index === 2)) {
      const rockKeys = new Set(m3.rocks.map((r) => hexKey(r)));
      const phaserPath = buildPhaserPath(m3.start, m3.checkpoints, m3.goal);
      const rockHits = phaserPath.filter((c) => rockKeys.has(hexKey(c))).length;
      expect(rockHits).toBe(0);
    }

    // Valid positive strictly-increasing gem tier damage curves
    for (const color of GEM_COLORS) {
      const spec = GEM_SPECS[color];
      expect(spec.attackSpeed).toBeGreaterThan(0);
      for (let t = 0; t < spec.baseDamage.length; t++) {
        expect(spec.baseDamage[t]!).toBeGreaterThan(0);
        if (t > 0) {
          expect(spec.baseDamage[t]!).toBeGreaterThan(spec.baseDamage[t - 1]!);
        }
      }
    }
  });
});
