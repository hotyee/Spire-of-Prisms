import { describe, expect, it } from 'vitest';
import { hexKey } from '../../src/core/hex';
import {
  SCULPTOR_BASE_TRAP_DAMAGE,
  SCULPTOR_BOSS_BURN_PCT,
  SCULPTOR_RESONANCE_MAX_STACKS,
  applySculptorHexStepDamage,
  applySculptorRunStartKit,
  assertInvariants,
  checkInvariants,
  computeSculptorResonanceMult,
  confirmBuildTower,
  createSpireRunState,
  deserializeState,
  dispatchCommand,
  drawSculptorCardChoices,
  getSpireCenter,
  hashState,
  isModifiedTerrainHex,
  isSculptorMode,
  placeCandidate,
  serializeState,
} from '../../src/core/simulation';
import type { Enemy } from '../../src/core/types';

function makeTestEnemy(maxHp: number, isBoss = false): Enemy {
  return {
    id: 99,
    archetype: isBoss ? 'BOSS_STONEHIDE' : 'GRUNT',
    name: isBoss ? '石膚泰坦' : '測試敵人',
    isElite: isBoss,
    isBoss,
    hp: maxHp,
    maxHp,
    baseSpeed: 1,
    baseArmor: 0,
    leakCost: 1,
    rewardGold: 5,
    x: 0,
    y: 0,
    currentHex: { q: 0, r: 0 },
    path: [],
    pathIndex: 0,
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
    bossTenacityMax: 0,
    shockBonus: 0,
    shockRemaining: 0,
    shatterAmount: 0,
    shatterRemaining: 0,
    poisonStacks: [],
    detonateCooldown: 0,
    hazardLingerTimer: 0,
    hazardLingerDps: 0,
    hitFlash: 0,
  };
}

describe('Spire M7-C: Sculptor (萬象刻紋師 — zero-gem pure terrain/slate)', () => {
  it('forbids gem tower placement and building completely', () => {
    const s = createSpireRunState(42);
    s.schoolId = 'sculptor';
    expect(isSculptorMode(s)).toBe(true);
    const c = getSpireCenter();
    s.phase = 'PLACE_5';
    expect(placeCandidate(s, c)).toBe(false);
    expect(confirmBuildTower(s, 0)).toBe(false);
    expect(s.towers).toHaveLength(0);
    assertInvariants(s);
  });

  it('grants starting toolkit (lava + checkpoint + slate) and supports free 3-pick-1 card choice', () => {
    const s = createSpireRunState(42);
    s.schoolId = 'sculptor';
    const initialCount = s.spire!.terraformHand.length;
    applySculptorRunStartKit(s);
    const addedKinds = s.spire!.terraformHand.slice(initialCount).map((c) => c.kind);
    expect(addedKinds).toEqual(['lava', 'checkpoint', 'slate', 'lava', 'mire']);

    // Draw 3 free terrain/slate choices and pick via command
    expect(drawSculptorCardChoices(s, 3)).toBe(true);
    expect(s.phase).toBe('PREP');
    expect(s.drawsRemainingThisWave).toBe(0);
    expect(s.spire!.pendingSculptorChoices).toHaveLength(3);

    // Invalid indices safely rejected
    expect(dispatchCommand(s, { type: 'PICK_SCULPTOR_CARD', choiceIndex: -1 })).toBe(false);
    expect(dispatchCommand(s, { type: 'PICK_SCULPTOR_CARD', choiceIndex: 99 })).toBe(false);

    const beforePick = s.spire!.terraformHand.length;
    const pickedUid = s.spire!.pendingSculptorChoices![1]!.uid;
    expect(dispatchCommand(s, { type: 'PICK_SCULPTOR_CARD', choiceIndex: 1 })).toBe(true);
    expect(s.spire!.terraformHand.length).toBe(beforePick + 1);
    expect(s.spire!.terraformHand[s.spire!.terraformHand.length - 1]!.uid).toBe(pickedUid);
    expect(s.spire!.pendingSculptorChoices).toBeUndefined();
    assertInvariants(s);
  });

  it('stacks terrain resonance on modified hexes and deals %HP true damage to Bosses', () => {
    const s = createSpireRunState(42);
    s.schoolId = 'sculptor';
    const c = getSpireCenter();
    expect(isModifiedTerrainHex(s, c)).toBe(false);
    s.terrain[hexKey(c)] = 'lava';
    expect(isModifiedTerrainHex(s, c)).toBe(true);

    const grunt = makeTestEnemy(1000, false);
    const d1 = applySculptorHexStepDamage(s, grunt, c);
    expect(grunt.terrainResonanceStacks).toBe(1);
    expect(d1).toBeGreaterThan(Math.round(SCULPTOR_BASE_TRAP_DAMAGE * computeSculptorResonanceMult(1)));

    const d2 = applySculptorHexStepDamage(s, grunt, c);
    expect(grunt.terrainResonanceStacks).toBe(2);
    expect(d2).toBeGreaterThan(d1);

    // Unmodified hex never triggers resonance damage
    const plain = { q: c.q + 1, r: c.r };
    expect(applySculptorHexStepDamage(s, grunt, plain)).toBe(0);
    expect(grunt.terrainResonanceStacks).toBe(2);

    // Boss takes %maxHP true damage in addition to resonance-scaled trap dmg
    const boss = makeTestEnemy(10000, true);
    const bd = applySculptorHexStepDamage(s, boss, c);
    expect(bd).toBeGreaterThan(
      Math.round(
        SCULPTOR_BASE_TRAP_DAMAGE * computeSculptorResonanceMult(1) + 10000 * SCULPTOR_BOSS_BURN_PCT,
      ),
    );
    expect(boss.hp).toBe(10000 - bd);

    // Hard cap at 20 stacks
    grunt.terrainResonanceStacks = SCULPTOR_RESONANCE_MAX_STACKS;
    applySculptorHexStepDamage(s, grunt, c);
    expect(grunt.terrainResonanceStacks).toBe(SCULPTOR_RESONANCE_MAX_STACKS);
  });

  it('survives bit-exact serialize/deserialize round trips with pending cards', () => {
    const s = createSpireRunState(42);
    s.schoolId = 'sculptor';
    applySculptorRunStartKit(s);
    drawSculptorCardChoices(s, 3);
    const restored = deserializeState(serializeState(s));
    expect(hashState(restored)).toBe(hashState(s));
    expect(restored.spire!.pendingSculptorChoices).toHaveLength(3);
  });

  it('invariants catch towers placed in sculptor mode and invalid resonance stacks (red team)', () => {
    const s = createSpireRunState(42);
    s.schoolId = 'sculptor';
    const c = getSpireCenter();
    s.towers.push({
      id: 1,
      coord: c,
      color: 'red',
      tier: 1,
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
    });
    expect(checkInvariants(s).some((e) => e.includes('Sculptor mode forbids gem towers'))).toBe(true);

    s.towers = [];
    const badEnemy = makeTestEnemy(100, false);
    badEnemy.terrainResonanceStacks = 99;
    s.enemies.push(badEnemy);
    expect(checkInvariants(s).some((e) => e.includes('terrainResonanceStacks'))).toBe(true);
  });
});
