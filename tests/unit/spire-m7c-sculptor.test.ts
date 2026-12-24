import { describe, expect, it } from 'vitest';
import { hexKey } from '../../src/core/hex';
import {
  applySculptorHexStepDamage,
  applySculptorRunStartKit,
  assertInvariants,
  checkInvariants,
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

describe('Spire M7-C: Sculptor (萬象刻紋師 — Plan B gem towers + spatial slates)', () => {
  it('allows gem tower placement and building normally in Plan B', () => {
    const s = createSpireRunState(42);
    s.schoolId = 'sculptor';
    expect(isSculptorMode(s)).toBe(true);
    const c = getSpireCenter();
    s.phase = 'PLACE_5';
    expect(placeCandidate(s, c)).toBe(true);
    assertInvariants(s);
  });

  it('grants starting toolkit (2 spatial slates replacing starter slate) and supports free 3-pick-1 card choice', () => {
    const s = createSpireRunState(42);
    s.schoolId = 'sculptor';
    applySculptorRunStartKit(s);
    const slateCards = s.spire!.terraformHand.filter((c) => c.kind === 'slate');
    const cpCards = s.spire!.terraformHand.filter((c) => c.kind === 'checkpoint');
    expect(slateCards).toHaveLength(2);
    expect(cpCards).toHaveLength(1);

    // Draw 3 free spatial slate choices and pick via command (keeps PLACE_5 phase in Plan B)
    s.phase = 'PLACE_5';
    expect(drawSculptorCardChoices(s, 3)).toBe(true);
    expect(s.phase).toBe('PLACE_5');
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

  it('decouples terrain hex step damage to 0 for both Grunts and Bosses', () => {
    const s = createSpireRunState(42);
    s.schoolId = 'sculptor';
    const c = getSpireCenter();
    expect(isModifiedTerrainHex(s, c)).toBe(false);
    s.terrain[hexKey(c)] = 'lava';
    expect(isModifiedTerrainHex(s, c)).toBe(true);

    const grunt = makeTestEnemy(1000, false);
    expect(applySculptorHexStepDamage(s, grunt, c)).toBe(0);
    expect(grunt.hp).toBe(1000);

    const boss = makeTestEnemy(10000, true);
    expect(applySculptorHexStepDamage(s, boss, c)).toBe(0);
    expect(boss.hp).toBe(10000);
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

  it('allows gem towers in Plan B while still catching invalid resonance stacks in invariants', () => {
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
    s.tiles[hexKey(c)] = 'tower';
    expect(checkInvariants(s).some((e) => e.includes('Sculptor mode forbids gem towers'))).toBe(false);

    s.towers = [];
    s.tiles[hexKey(c)] = 'empty';
    const badEnemy = makeTestEnemy(100, false);
    badEnemy.terrainResonanceStacks = 99;
    s.enemies.push(badEnemy);
    expect(checkInvariants(s).some((e) => e.includes('terrainResonanceStacks'))).toBe(true);
  });
});
