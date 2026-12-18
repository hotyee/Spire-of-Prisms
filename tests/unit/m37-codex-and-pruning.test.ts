import { describe, expect, it } from 'vitest';
import {
  LORDS_BY_ID,
  MAPS,
  POOL_LEVELS,
  RELIC_IDS,
  RELICS,
  RULE_CORE_IDS,
  RULE_CORES,
  UNLOCK_NODE_IDS,
  UNLOCK_NODES,
} from '../../src/core/data';
import { hexKey } from '../../src/core/hex';
import {
  assertInvariants,
  awakenTower,
  canExpandTowerSlot,
  createDefaultMetaProgression,
  createRunState,
  demolishWall,
  dispatchCommand,
  excavateMine,
  expandTowerElementSlot,
  FIXED_DT,
  getActiveWarpPair,
  getEffectiveUnlockedFeatures,
  getEligibleAwakenings,
  getMaxPoolLevel,
  getNextPoolUpgradeCost,
  getTotalCodexCost,
  getTowerBaseDamage,
  getUnlockedLords,
  isLordUnlocked,
  isUnlockNodePrereqMet,
  previewCandidatePlacement,
  rerollCandidates,
  restoreAncientPrism,
  stepSimulation,
  toggleCandidateLock,
  transmuteCandidate,
  unlockCodexNodeInMeta,
  upgradePool,
} from '../../src/core/simulation';
import type { GameState } from '../../src/core/types';
import {
  loadMetaProgression,
  SAVE_SLOT_META_PROGRESSION,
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

function place5EmptyCandidates(state: GameState): void {
  let count = 0;
  for (const [k, kind] of Object.entries(state.tiles)) {
    if (kind !== 'empty') continue;
    const [q, r] = k.split(',').map(Number);
    if (dispatchCommand(state, { type: 'PLACE_CANDIDATE', coord: { q: q!, r: r! } })) {
      count++;
      if (count === 5) break;
    }
  }
  expect(count).toBe(5);
}

describe('M3.7: Rule Core / Relic Pruning & Observatory Codex Feature Gating', () => {
  it('prunes Rule Cores to 12 (6 starter + 6 advanced) and Relics to 12 (6 starter + 6 advanced) with zero removed IDs', () => {
    const REMOVED_CORES = ['RC-06', 'RC-12', 'RC-13', 'RC-14', 'RC-17', 'RC-18'];
    const REMOVED_RELICS = ['RL-03', 'RL-07', 'RL-13', 'RL-14'];

    expect(RULE_CORE_IDS).toHaveLength(12);
    expect(RELIC_IDS).toHaveLength(24);

    for (const dead of REMOVED_CORES) {
      expect(RULE_CORE_IDS).not.toContain(dead);
      expect(RULE_CORES[dead]).toBeUndefined();
    }
    for (const dead of REMOVED_RELICS) {
      expect(RELIC_IDS).not.toContain(dead);
      expect(RELICS[dead]).toBeUndefined();
    }

    const starterCores = RULE_CORE_IDS.filter((id) => RULE_CORES[id]!.unlockTier === 'starter');
    const advancedCores = RULE_CORE_IDS.filter((id) => RULE_CORES[id]!.unlockTier === 'advanced');
    expect(starterCores).toEqual(['RC-01', 'RC-02', 'RC-03', 'RC-04', 'RC-05', 'RC-15']);
    expect(advancedCores).toEqual(['RC-07', 'RC-08', 'RC-09', 'RC-10', 'RC-11', 'RC-16']);

    const starterRelics = RELIC_IDS.filter((id) => RELICS[id]!.unlockTier === 'starter');
    const advancedRelics = RELIC_IDS.filter((id) => RELICS[id]!.unlockTier === 'advanced');
    expect(starterRelics).toEqual(['RL-01', 'RL-02', 'RL-04', 'RL-05', 'RL-06', 'RL-08', 'RL-23', 'RL-25']);
    expect(advancedRelics).toEqual([
      'RL-09',
      'RL-10',
      'RL-11',
      'RL-12',
      'RL-15',
      'RL-16',
      'RL-17',
      'RL-18',
      'RL-19',
      'RL-20',
      'RL-21',
      'RL-22',
      'RL-24',
      'RL-26',
      'RL-27',
      'RL-28',
    ]);

    // Alchemist lord rewired from pruned RC-12 to retained RC-04
    expect(LORDS_BY_ID.alchemist.startingRuleCoreId).toBe('RC-04');
  });

  it('enforces all 8 feature gates on a 0-unlock Run #1 (unlockedFeatures: [])', () => {
    const s = createRunState(202601, { lordId: 'architect', ascension: 0, unlockedFeatures: [] });
    s.gold = 2000;

    // 1. ancient_leylines locked: no terrain, no chasm/mine/ancient_prism tiles, no active warpPair
    expect(Object.keys(s.terrain)).toHaveLength(0);
    expect(getActiveWarpPair(s)).toBeUndefined();
    const specialTileValues = Object.values(s.tiles).filter(
      (v) => v === 'chasm' || v === 'mine' || v === 'ancient_prism',
    );
    expect(specialTileValues).toHaveLength(0);
    // Original mine/chasm/prism coords became normal rocks preserving obstacle silhouette
    const map1 = MAPS[0]!;
    for (const m of map1.mines ?? []) {
      expect(s.tiles[hexKey(m)]).toBe('rock');
      expect(excavateMine(s, m)).toBe(false);
    }
    for (const p of map1.ancientPrisms ?? []) {
      expect(s.tiles[hexKey(p)]).toBe('rock');
      expect(restoreAncientPrism(s, p)).toBe(false);
    }

    // 2. alchemy_workshop locked: lock & transmute & wall-transmute rejected; base reroll & demolishWall still work
    place5EmptyCandidates(s);
    expect(toggleCandidateLock(s, 0)).toBe(false);
    expect(transmuteCandidate(s, 0)).toBe(false);
    expect(rerollCandidates(s)).toBe(true); // base reroll still works!

    // Build a T4 tower so we have stone walls and a T4 tower to test wall-transmute & awakening/slot gates
    s.candidates[0]!.color = 'yellow';
    s.candidates[0]!.tier = 4;
    expect(dispatchCommand(s, { type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 })).toBe(true);
    const tower = s.towers[0]!;
    tower.elementSockets.push({ color: 'purple', tier: 3 });

    // 3. Wall-transmute rejected when alchemy_workshop is locked, while demolishWall still works
    const wallKey = Object.entries(s.tiles).find(([, kind]) => kind === 'wall')![0];
    const [wq, wr] = wallKey.split(',').map(Number);
    const wallCoord = { q: wq!, r: wr! };
    expect(previewCandidatePlacement(s, wallCoord).valid).toBe(false);
    expect(demolishWall(s, wallCoord)).toBe(true);

    // 4. prism_awakening locked: no awakenings & no 4-slot expansion
    expect(canExpandTowerSlot(tower, s)).toBe(false);
    expect(expandTowerElementSlot(s, tower.id)).toBe(false);
    expect(getEligibleAwakenings(tower, s)).toEqual([]);
    expect(awakenTower(s, tower.id, 'AW-YP')).toBe(false);

    // 5. prism_guild locked: Pool capped at Lv.5 and no Between-Map Prism Shop
    expect(getMaxPoolLevel(s)).toBe(5);
    for (let lvl = 2; lvl <= 5; lvl++) {
      expect(upgradePool(s)).toBe(true);
      expect(s.poolLevel).toBe(lvl);
    }
    expect(getNextPoolUpgradeCost(s)).toBeNull();
    expect(upgradePool(s)).toBe(false);

    // Trigger Stage 2 W10 Intermission reward -> shop opens with Relics + Heal
    const s2 = createRunState(1002, { mapId: 'map_2_canyon', lordId: 'architect', ascension: 0, unlockedFeatures: [] });
    s2.wave = 10;
    s2.phase = 'COMBAT';
    s2.spawnQueue = [];
    s2.enemies = [];
    stepSimulation(s2, FIXED_DT);
    expect(s2.phase).toBe('REWARD');
    expect(s2.rewardDraft!.ruleCoreOptions).toEqual([]);
    expect(s2.rewardDraft!.relicOptions.length).toBeGreaterThan(0);
    assertInvariants(s2);
  });

  it('strictly filters starter-only Relic pools when advanced_relics is locked', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = createRunState(seed, { mapId: 'map_2_canyon', lordId: 'architect', ascension: 0, unlockedFeatures: [] });
      s.wave = 10;
      s.phase = 'COMBAT';
      s.spawnQueue = [];
      s.enemies = [];
      stepSimulation(s, FIXED_DT);

      for (const rid of s.rewardDraft!.relicOptions) {
        expect(RELICS[rid]!.unlockTier).toBe('starter');
      }
    }

    let sawAdvRelic = false;
    for (let seed = 1; seed <= 30; seed++) {
      const s = createRunState(seed, {
        mapId: 'map_2_canyon',
        lordId: 'architect',
        ascension: 0,
        unlockedFeatures: ['alchemy_workshop', 'advanced_relics'],
      });
      s.wave = 10;
      s.phase = 'COMBAT';
      s.spawnQueue = [];
      s.enemies = [];
      stepSimulation(s, FIXED_DT);
      if (s.rewardDraft!.relicOptions.some((id) => RELICS[id]!.unlockTier === 'advanced')) {
        sawAdvRelic = true;
        break;
      }
    }
    expect(sawAdvRelic).toBe(true);
  });

  it('supports Observatory Codex progression, v1->v2 stardust refund migration, and non-destructive fullUnlockMode', () => {
    expect(UNLOCK_NODES).toHaveLength(8);
    expect(getTotalCodexCost()).toBe(330);

    // 1. v1 -> v2 migration refunds 100% of legacy talent spend into stardust
    const platform = createMemoryPlatform();
    const legacyV1 = {
      version: 1,
      stardust: 35,
      totalStardustEarned: 200,
      unlockedLords: ['architect', 'alchemist', 'geometer', 'gambler'],
      maxUnlockedAscension: 3,
      highestAscensionCleared: 2,
      talentRanks: {
        max_hp: 2,
        start_gold: 1,
        free_transmute: 1,
        attack_speed: 1,
      },
      selectedLordId: 'alchemist',
      selectedAscension: 2,
    };
    platform.writeSave(SAVE_SLOT_META_PROGRESSION, JSON.stringify(legacyV1));

    const migrated = loadMetaProgression(platform);
    expect(migrated.corrupted).toBe(false);
    expect(migrated.meta.version).toBe(2);
    expect(migrated.meta.stardust).toBe(205);
    expect(migrated.meta.totalStardustEarned).toBe(205);
    expect(migrated.meta.unlockedFeatures).toEqual([]);
    expect(migrated.meta.selectedLordId).toBe('architect');
    expect(migrated.meta.maxUnlockedAscension).toBe(3);
    expect(migrated.meta.selectedAscension).toBe(2);

    const reloaded = loadMetaProgression(platform);
    expect(reloaded.meta.version).toBe(2);
    expect(reloaded.meta.stardust).toBe(205);

    // 2. M3.14: createDefaultMetaProgression starts with all features unlocked
    const freshMeta = createDefaultMetaProgression();
    expect(freshMeta.unlockedFeatures).toEqual([...UNLOCK_NODE_IDS]);
    freshMeta.unlockedFeatures = [];
    freshMeta.stardust = 42;
    const effOff = getEffectiveUnlockedFeatures(freshMeta, false);
    const effOn = getEffectiveUnlockedFeatures(freshMeta, true);
    expect(effOff).toEqual([]);
    expect(effOn).toEqual([...UNLOCK_NODE_IDS]);
    expect(getUnlockedLords(effOff)).toEqual(['architect']);
    expect(getUnlockedLords(effOn)).toEqual(['architect', 'alchemist', 'geometer', 'gambler']);
    expect(isLordUnlocked('gambler', effOff)).toBe(false);
    expect(isLordUnlocked('gambler', effOn)).toBe(true);
    expect(freshMeta.stardust).toBe(42);
    expect(freshMeta.unlockedFeatures).toEqual([]);

    // 3. Full unlock progression allows unlocking all 8 nodes with 330 stardust
    freshMeta.stardust = 330;
    for (const node of UNLOCK_NODES) {
      expect(isUnlockNodePrereqMet(freshMeta.unlockedFeatures, node.id)).toBe(true);
      expect(unlockCodexNodeInMeta(freshMeta, node.id)).toBe(true);
    }
    expect(freshMeta.stardust).toBe(0);
    expect(freshMeta.unlockedFeatures).toHaveLength(8);
    expect(POOL_LEVELS).toHaveLength(8);
  });

  it('grants +40G and skips empty elite reward modal when Relic pool is exhausted, and applies RL-04 -10% base damage tradeoff', () => {
    const s = createRunState(777, { lordId: 'architect', ascension: 0, unlockedFeatures: [] });
    const starterRelicIds = RELIC_IDS.filter((id) => RELICS[id]!.unlockTier === 'starter');
    expect(starterRelicIds).toHaveLength(8);

    // Exhaust all 6 starter Relics on a 0-unlock run
    s.relics.push(...starterRelicIds);
    const goldBefore = s.gold;
    s.wave = 5; // Wave 5 Elite
    s.phase = 'COMBAT';
    s.spawnQueue = [];
    s.enemies = [];
    stepSimulation(s, FIXED_DT);

    // Must NOT softlock in an empty REWARD draft; instead pays clearGold + 40G bonus and advances to wave 6 PLACE_5
    expect(s.phase).toBe('PLACE_5');
    expect(s.rewardDraft).toBeNull();
    expect(s.wave).toBe(6);
    expect(s.gold).toBe(goldBefore + s.map.waves[4]!.clearGold + 40);
    assertInvariants(s);

    // RL-04 Foundation Blueprint applies -10% global tower base damage
    const sampleTower = {
      id: 999,
      coord: { q: 0, r: 0 },
      color: 'red' as const,
      tier: 3 as const,
      overcharge: 0,
      elementSockets: [],
      ruleCoreIds: [],
      targeting: 'first' as const,
      pinnedDir: null,
      pinnedHex: null,
      cooldown: 0,
      mergeHasteBonus: 0,
      totalDamage: 0,
      kills: 0,
      lastFireAngle: 0,
      lastFireTime: -1,
      slotLimitBroken: false,
      awakeningId: null,
    };
    s.relics = [];
    const baseWithout = getTowerBaseDamage(sampleTower, s);
    s.relics.push('RL-04');
    const baseWith = getTowerBaseDamage(sampleTower, s);
    expect(baseWith).toBeCloseTo(baseWithout * 0.9, 6);
  });
});
