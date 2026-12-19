import { describe, expect, it } from 'vitest';
import { CONFIG_HASH } from '../../src/core/data';
import { hexDistance, hexKey } from '../../src/core/hex';
import {
  assertInvariants,
  canonicalSerialize,
  checkInvariants,
  createRunState,
  deserializeState,
  dispatchCommand,
  FIXED_DT,
  hashState,
  listAllMapHexes,
  replayLog,
  SAVE_FORMAT_VERSION,
  serializeState,
  stepSimulation,
  type GameCommand,
  type ReplayLog,
} from '../../src/core/simulation';
import economyRaw from '../../src/data/economy.json';
import enemiesRaw from '../../src/data/enemies.json';
import gemsRaw from '../../src/data/gems.json';
import mapsRaw from '../../src/data/maps.json';
import relicsRaw from '../../src/data/relics.json';
import ruleCoresRaw from '../../src/data/rule-cores.json';
import { GAME_CONFIG, validateGameConfig } from '../../src/data/schema';

function pickFiveNearPath(seedState: ReturnType<typeof createRunState>) {
  const pathSet = new Set(seedState.path.map(hexKey));
  return listAllMapHexes(seedState)
    .filter((h) => {
      const k = hexKey(h);
      if (seedState.tiles[k] !== 'empty' || pathSet.has(k)) return false;
      const minD = Math.min(...seedState.path.map((p) => hexDistance(h, p)));
      return minD === 1;
    })
    .sort((a, b) => hexDistance(a, seedState.map.start) - hexDistance(b, seedState.map.start))
    .slice(0, 5);
}

describe('Track B M0: Data Schema, Invariants, Save/Load Round-Trip, and Replay Determinism', () => {
  it('validates all 6 JSON data files via Zod and rejects malformed config', () => {
    expect(GAME_CONFIG.gemColors).toHaveLength(5);
    expect(GAME_CONFIG.maxGemTier).toBe(7);
    expect(GAME_CONFIG.maps.length).toBe(12);
    expect(GAME_CONFIG.maps.slice(0, 7).map((m) => [m.stageNumber, m.id, m.waves.length])).toEqual([
      [1, 'map_1_vein', 15],
      [2, 'map_2_canyon', 20],
      [3, 'map_2_narrow_gold', 20],
      [4, 'map_2_magma_rift', 25],
      [5, 'map_3_phantom_mine', 25],
      [6, 'map_3_obsidian_citadel', 30],
      [7, 'map_3_prism_sanctum', 30],
    ]);
    expect(GAME_CONFIG.totalStages).toBe(1);
    expect(GAME_CONFIG.ruleCoreIds.length).toBe(12);
    expect(GAME_CONFIG.relicIds.length).toBe(24);
    expect(CONFIG_HASH).toMatch(/^[0-9a-f]{8}$/);

    // Invalid pool odds (sum != 100) must be rejected by Zod
    const badEconomy = {
      ...economyRaw,
      poolLevels: [
        { level: 1, upgradeCost: 0, odds: [50, 10, 0, 0, 0] },
      ],
    };
    expect(() =>
      validateGameConfig({
        gems: gemsRaw,
        ruleCores: ruleCoresRaw,
        relics: relicsRaw,
        enemies: enemiesRaw,
        maps: mapsRaw,
        economy: badEconomy,
      }),
    ).toThrow();

    // Invalid negative attack speed must be rejected
    const badGems = structuredClone(gemsRaw);
    badGems.gemSpecs.red.attackSpeed = -1;
    expect(() =>
      validateGameConfig({
        gems: badGems,
        ruleCores: ruleCoresRaw,
        relics: relicsRaw,
        enemies: enemiesRaw,
        maps: mapsRaw,
        economy: economyRaw,
      }),
    ).toThrow();
  });

  it('Save/Load round-trip is bit-exact after mid-combat serialization and 180 more ticks', () => {
    const original = createRunState(20261209);
    for (let draw = 0; draw < 2; draw++) {
      const spots = pickFiveNearPath(original);
      for (const h of spots) {
        expect(dispatchCommand(original, { type: 'PLACE_CANDIDATE', coord: h })).toBe(true);
      }
      expect(dispatchCommand(original, { type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 })).toBe(true);
    }
    expect(dispatchCommand(original, { type: 'START_WAVE' })).toBe(true);

    // Advance into active combat so enemies, cooldowns, and RNG have progressed
    for (let i = 0; i < 180; i++) {
      stepSimulation(original, FIXED_DT);
      assertInvariants(original);
    }

    const savedJson = serializeState(original);
    const restored = deserializeState(savedJson);

    // Immediately after restore, state hashes must match bit-for-bit
    expect(hashState(restored)).toBe(hashState(original));
    expect(canonicalSerialize(restored)).toBe(canonicalSerialize(original));

    // Continue stepping BOTH states 180 more ticks and mutate RNG via a command if combat ends
    for (let i = 0; i < 180; i++) {
      stepSimulation(original, FIXED_DT);
      stepSimulation(restored, FIXED_DT);
      assertInvariants(original);
      assertInvariants(restored);
    }

    expect(hashState(restored)).toBe(hashState(original));
    expect(restored.rngState).toBe(original.rngState);
    expect(restored.totalKills).toBe(original.totalKills);
    expect(restored.gold).toBe(original.gold);
  });

  it('Replay Determinism: replaying the same (seed, ReplayLog) twice yields identical State Hash', () => {
    const seed = 777123;
    const probe = createRunState(seed);
    const commands: Array<{ tick: number; cmd: GameCommand }> = [];

    const record = (cmd: GameCommand) => {
      const ok = dispatchCommand(probe, cmd);
      expect(ok).toBe(true);
      commands.push({ tick: probe.tick, cmd });
    };

    // Draw 1: build tower
    for (const h of pickFiveNearPath(probe)) {
      record({ type: 'PLACE_CANDIDATE', coord: h });
    }
    record({ type: 'REROLL_CANDIDATES' });
    record({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 1 });

    // Draw 2: socket into tower 1
    for (const h of pickFiveNearPath(probe)) {
      record({ type: 'PLACE_CANDIDATE', coord: h });
    }
    record({ type: 'CONFIRM_SOCKET_TOWER', candidateIndex: 0, targetTowerId: probe.towers[0]!.id });
    record({ type: 'START_WAVE' });

    const endTick = 600;
    for (let t = 0; t < endTick; t++) {
      stepSimulation(probe, FIXED_DT);
      assertInvariants(probe);
    }

    const log: ReplayLog = {
      version: SAVE_FORMAT_VERSION,
      seed,
      configHash: CONFIG_HASH,
      commands,
    };

    const replayA = replayLog(log, endTick);
    const replayB = replayLog(log, endTick);

    assertInvariants(replayA);
    assertInvariants(replayB);
    expect(hashState(replayA)).toBe(hashState(probe));
    expect(hashState(replayB)).toBe(hashState(replayA));
    expect(replayA.rngState).toBe(probe.rngState);
    expect(replayA.totalKills).toBe(probe.totalKills);
  });

  it('checkInvariants detects injected NaN, ghost enemies, duplicate rule cores, and orphan tower tiles', () => {
    const s = createRunState(55);
    expect(checkInvariants(s)).toEqual([]);

    // Inject NaN gold
    s.gold = Number.NaN;
    expect(checkInvariants(s).some((m) => m.includes('Non-finite'))).toBe(true);
    s.gold = 25;

    // Inject orphan tower tile
    const emptyKey = Object.keys(s.tiles).find((k) => s.tiles[k] === 'empty')!;
    s.tiles[emptyKey] = 'tower';
    expect(checkInvariants(s).some((m) => m.includes('Orphan tower tile'))).toBe(true);
    s.tiles[emptyKey] = 'empty';

    // Inject ghost enemy (hp <= 0)
    s.enemies.push({
      id: 999,
      archetype: 'GRUNT',
      name: 'Ghost',
      isElite: false,
      isBoss: false,
      hp: 0,
      maxHp: 50,
      baseSpeed: 1,
      baseArmor: 0,
      leakCost: 1,
      rewardGold: 1,
      x: 0,
      y: 0,
      currentHex: s.map.start,
      path: s.path,
      pathIndex: 1,
      progress: 0,
      lastMoveDir: -1,
      straightSteps: 0,
      recentTurnTimer: 0,
      phasedWallKeys: [],
      bossThresholdTriggered: 0,
      bossStepCounter: 0,
      bossPhase: 1,
      auraDamageReduction: 0,
      auraSpeedBonus: 0,
      burnDps: 0,
      burnRemaining: 0,
      chillRatio: 0,
      chillRemaining: 0,
      frostAccum: 0,
      freezeRemaining: 0,
      freezeImmunity: 0,
      bossTenacityMax: 100,
      shockBonus: 0,
      shockRemaining: 0,
      shatterAmount: 0,
      shatterRemaining: 0,
      poisonStacks: [],
      detonateCooldown: 0,
      hazardLingerTimer: 0,
      hazardLingerDps: 0,
      hitFlash: 0,
    });
    expect(checkInvariants(s).some((m) => m.includes('Ghost enemy'))).toBe(true);
  });

  it('Multi-tick Replay Determinism: commands recorded across non-zero ticks replay bit-exact (P1-1 regression)', () => {
    const seed = 12345;
    const live = createRunState(seed);
    const commands: Array<{ tick: number; cmd: GameCommand }> = [];

    const stepAndRecord = (ticks: number, cmd?: GameCommand) => {
      for (let i = 0; i < ticks; i++) {
        stepSimulation(live, FIXED_DT);
      }
      if (cmd) {
        expect(dispatchCommand(live, cmd)).toBe(true);
        commands.push({ tick: live.tick, cmd });
      }
    };

    // Wait 5 ticks before first action, then issue commands across distinct ticks 5, 6, 7, 8, ...
    stepAndRecord(5);
    const draw1 = pickFiveNearPath(live);
    for (const h of draw1) {
      stepAndRecord(1, { type: 'PLACE_CANDIDATE', coord: h });
    }
    stepAndRecord(2, { type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });

    const draw2 = pickFiveNearPath(live);
    for (const h of draw2) {
      stepAndRecord(1, { type: 'PLACE_CANDIDATE', coord: h });
    }
    stepAndRecord(1, { type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
    stepAndRecord(3, { type: 'START_WAVE' });

    // Change tower targeting mid-combat at tick +60, then step 120 more ticks
    stepAndRecord(60, { type: 'SET_TOWER_TARGETING', towerId: live.towers[0]!.id, mode: 'strongest' });
    stepAndRecord(120);

    const log: ReplayLog = {
      version: SAVE_FORMAT_VERSION,
      seed,
      configHash: CONFIG_HASH,
      commands,
    };

    const replayed = replayLog(log, live.tick);
    assertInvariants(live);
    assertInvariants(replayed);
    expect(replayed.tick).toBe(live.tick);
    expect(replayed.waveElapsed).toBe(live.waveElapsed);
    expect(hashState(replayed)).toBe(hashState(live));
    expect(canonicalSerialize(replayed)).toBe(canonicalSerialize(live));
  });

  it('dispatchCommand safely rejects NaN/float indices and terminal-phase mutations (P1-2 regression)', () => {
    const s = createRunState(515);
    const spots = pickFiveNearPath(s);
    for (const h of spots) {
      expect(dispatchCommand(s, { type: 'PLACE_CANDIDATE', coord: h })).toBe(true);
    }

    // NaN and float candidate selection must be rejected
    expect(dispatchCommand(s, { type: 'SELECT_CANDIDATE', index: Number.NaN })).toBe(false);
    expect(dispatchCommand(s, { type: 'SELECT_CANDIDATE', index: 1.5 })).toBe(false);
    expect(Number.isNaN(s.selectedCandidateIndex)).toBe(false);

    // Build tower 1 (T1 has 1 element socket)
    expect(dispatchCommand(s, { type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 })).toBe(true);
    const t1 = s.towers[0]!;
    t1.elementSockets.push({ color: 'red', tier: 1 }); // fill 1/1 socket

    // Draw 2: attempt socketing with NaN and float slotIndex -> must reject & NOT corrupt array keys
    const spots2 = pickFiveNearPath(s);
    for (const h of spots2) {
      expect(dispatchCommand(s, { type: 'PLACE_CANDIDATE', coord: h })).toBe(true);
    }
    expect(
      dispatchCommand(s, {
        type: 'CONFIRM_SOCKET_TOWER',
        candidateIndex: 0,
        targetTowerId: t1.id,
        slotIndex: Number.NaN,
      }),
    ).toBe(false);
    expect(
      dispatchCommand(s, {
        type: 'CONFIRM_SOCKET_TOWER',
        candidateIndex: 0,
        targetTowerId: t1.id,
        slotIndex: 0.5,
      }),
    ).toBe(false);
    expect(Object.keys(t1.elementSockets)).toEqual(['0']);

    // Terminal phase (DEFEAT / VICTORY) must reject upgradePool, rule core equip, and tower controls
    s.gold = 200;
    s.ruleCoreBag.push('RC-08');
    s.phase = 'DEFEAT';
    expect(dispatchCommand(s, { type: 'UPGRADE_POOL' })).toBe(false);
    expect(s.poolLevel).toBe(1);
    expect(dispatchCommand(s, { type: 'EQUIP_RULE_CORE', towerId: t1.id, coreId: 'RC-08' })).toBe(false);
    expect(dispatchCommand(s, { type: 'SET_TOWER_TARGETING', towerId: t1.id, mode: 'strongest' })).toBe(false);
  });

  it('deserializeState rejects truncated, structurally corrupt, and invariant-violating saves (P1-3 regression)', () => {
    expect(() =>
      deserializeState(`{"version":${SAVE_FORMAT_VERSION},"state":{"mapIndex":0}}`),
    ).toThrow(/Corrupt save payload/);
    // M5-E1: pre-hexagon (v1) saves are discarded
    expect(() => deserializeState('{"version":1,"state":{"mapIndex":0}}')).toThrow(/Unsupported/);
    expect(() => deserializeState('{"version":999,"state":{}}')).toThrow(/Unsupported/);

    // Valid structure but negative gold (invariant violation) must be rejected
    const s = createRunState(42);
    const saved = JSON.parse(serializeState(s)) as { version: number; state: { gold: number } };
    saved.state.gold = -10;
    expect(() => deserializeState(JSON.stringify(saved))).toThrow(/invariant/i);
  });
});
