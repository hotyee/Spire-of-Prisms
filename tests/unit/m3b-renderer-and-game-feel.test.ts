import { describe, expect, it } from 'vitest';
import { CONFIG_HASH } from '../../src/core/data';
import { createRunState, dispatchCommand, FIXED_DT, stepSimulation } from '../../src/core/simulation';
import {
  computeBossBannerInfo,
  deterministicUnitHash,
  GameFeelController,
  MAX_VFX_PARTICLES,
  MAX_VFX_SHOCKWAVES,
} from '../../src/render/game-feel';
import { probeWebGLSupport } from '../../src/render/pixi-renderer';

const DRAW_1_COORDS = [
  { q: -2, r: 5 },
  { q: -1, r: 5 },
  { q: 0, r: 5 },
  { q: 1, r: 5 },
  { q: 2, r: 5 },
];

const DRAW_2_COORDS = [
  { q: -2, r: 7 },
  { q: -1, r: 7 },
  { q: 0, r: 7 },
  { q: 1, r: 7 },
  { q: 2, r: 7 },
];

describe('M3-B: GameFeelController Pools, Screen Shake Accessibility, Boss Banners & WebGL Fallback Probe', () => {
  it('maintains valid deterministic CONFIG_HASH and deterministic unit hashing', () => {
    expect(CONFIG_HASH).toMatch(/^[0-9a-f]{8}$/);
    const a = deterministicUnitHash(42, 7);
    const b = deterministicUnitHash(42, 7);
    const c = deterministicUnitHash(42, 8);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThan(1);
  });

  it('enforces zero screen shake in testMode=1 and when disabled, while producing bounded damped shake in live mode', () => {
    const s = createRunState(42);
    const feelTest = new GameFeelController({ testMode: true, screenShakeEnabled: true });
    feelTest.reset(s);
    feelTest.triggerShake('leak', 99);
    s.simTime += 0.016;
    expect(feelTest.update(s)).toEqual({ x: 0, y: 0 });

    const feelDisabled = new GameFeelController({ testMode: false, screenShakeEnabled: false });
    feelDisabled.reset(s);
    feelDisabled.triggerShake('bossPhase', 99);
    s.simTime += 0.016;
    expect(feelDisabled.update(s)).toEqual({ x: 0, y: 0 });

    const feelLive = new GameFeelController({ testMode: false, screenShakeEnabled: true });
    feelLive.reset(s);
    feelLive.triggerShake('leak', 99);
    s.simTime += 0.016;
    const offset = feelLive.update(s);
    expect(Math.hypot(offset.x, offset.y)).toBeGreaterThan(0);
    expect(Math.abs(offset.x)).toBeLessThanOrEqual(7);
    expect(Math.abs(offset.y)).toBeLessThanOrEqual(7);

    // Toggling off clears active shake immediately
    feelLive.setScreenShakeEnabled(false);
    expect(feelLive.getLastShakeOffset()).toEqual({ x: 0, y: 0 });
  });

  it('spawns pooled wall-dust and combat particles without growing pools and expires cleanly', () => {
    const s = createRunState(42);
    const feel = new GameFeelController({ testMode: false, screenShakeEnabled: true });
    feel.reset(s);

    for (const coord of DRAW_1_COORDS) {
      expect(dispatchCommand(s, { type: 'PLACE_CANDIDATE', coord })).toBe(true);
    }
    feel.update(s);
    expect(dispatchCommand(s, { type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 })).toBe(true);
    feel.update(s);

    // Building 1 tower + 4 walls must spawn pooled particles & shockwave within fixed caps
    expect(feel.particles.length).toBe(MAX_VFX_PARTICLES);
    expect(feel.shockwaves.length).toBe(MAX_VFX_SHOCKWAVES);
    expect(feel.getActiveParticleCount()).toBeGreaterThan(0);
    expect(feel.getActiveShockwaveCount()).toBeGreaterThan(0);

    // Complete 2nd Wave 1 draw so phase transitions to PREP
    for (const coord of DRAW_2_COORDS) {
      expect(dispatchCommand(s, { type: 'PLACE_CANDIDATE', coord })).toBe(true);
    }
    feel.update(s);
    expect(dispatchCommand(s, { type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 })).toBe(true);
    feel.update(s);

    // Run 120 frames of combat -> pool sizes remain strictly constant (zero allocation growth)
    expect(dispatchCommand(s, { type: 'START_WAVE' })).toBe(true);
    for (let i = 0; i < 120; i++) {
      stepSimulation(s, FIXED_DT);
      feel.update(s);
    }
    expect(feel.particles.length).toBe(MAX_VFX_PARTICLES);
    expect(feel.shockwaves.length).toBe(MAX_VFX_SHOCKWAVES);

    // Resetting clears all active VFX cleanly
    feel.reset(s);
    expect(feel.getActiveParticleCount()).toBe(0);
    expect(feel.getActiveShockwaveCount()).toBe(0);
  });

  it('detects Boss entrance and BOSS_PRISMDEVOURER 3-phase transitions accurately', () => {
    const s = createRunState(77);
    const feel = new GameFeelController({ testMode: false, screenShakeEnabled: true });
    feel.reset(s);
    expect(computeBossBannerInfo(s)).toBeNull();

    // Inject a synthetic BOSS_PRISMDEVOURER enemy to verify phase 1 -> phase 2 -> phase 3 banner transitions
    s.enemies.push({
      id: 9001,
      archetype: 'BOSS_PRISMDEVOURER',
      name: '稜鏡吞噬者',
      isElite: false,
      isBoss: true,
      hp: 1000,
      maxHp: 1000,
      baseSpeed: 1,
      baseArmor: 10,
      leakCost: 10,
      rewardGold: 100,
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
      bossTenacityMax: 1.5,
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

    s.simTime += 0.05;
    feel.update(s);
    const p1 = feel.getBossBannerInfo(s);
    expect(p1).not.toBeNull();
    expect(p1?.phaseLabel).toContain('P1');
    expect(p1?.isTransitionFlash).toBe(true);

    // Transition to phase 2 -> triggers shockwave + phase 2 label + flash
    s.enemies[0]!.bossPhase = 2;
    s.enemies[0]!.hp = 600;
    s.simTime += 2.0;
    feel.update(s);
    const p2 = feel.getBossBannerInfo(s);
    expect(p2?.phaseLabel).toContain('P2');
    expect(p2?.hpRatio).toBeCloseTo(0.6, 5);
    expect(feel.getActiveShockwaveCount()).toBeGreaterThan(0);

    // Transition to phase 3
    s.enemies[0]!.bossPhase = 3;
    s.enemies[0]!.hp = 250;
    s.simTime += 0.05;
    feel.update(s);
    const p3 = feel.getBossBannerInfo(s);
    expect(p3?.phaseLabel).toContain('P3');
  });

  it('triggers detonate/prismatic VFX on real core cues and resets cleanly on same-seed tick-0 restart', () => {
    const s = createRunState(55);
    const feel = new GameFeelController({ testMode: false, screenShakeEnabled: true });
    feel.reset(s);

    // Emit Poison+Burn detonation ring (#fb923c) and float_text matching src/core/combat.ts:646-660
    s.visualEvents.push({
      id: 1,
      kind: 'ring',
      color: '#fb923c',
      x1: 0,
      y1: 0,
      age: 0,
      duration: 0.3,
    });
    s.visualEvents.push({
      id: 2,
      kind: 'float_text',
      color: '#f0abfc',
      x1: 0,
      y1: 0,
      text: '🌈 五晶稜鏡大滿貫！',
      age: 0,
      duration: 0.9,
    });
    s.nextVisualId = 3;
    s.simTime += 0.016;
    const shake = feel.update(s);
    expect(Math.hypot(shake.x, shake.y)).toBeGreaterThan(0);
    // 1 ring shockwave + 5 rainbow prism shockwaves = 6 active shockwaves
    expect(feel.getActiveShockwaveCount()).toBe(6);

    // Same-seed restart at simTime === 0 with reset nextVisualId must clear pools cleanly
    const restarted = createRunState(55);
    feel.update(restarted);
    expect(feel.getActiveShockwaveCount()).toBe(0);
    expect(feel.getActiveParticleCount()).toBe(0);
  });

  it('safely returns false from probeWebGLSupport in Node headless environment without throwing', () => {
    expect(probeWebGLSupport()).toBe(false);
  });
});
