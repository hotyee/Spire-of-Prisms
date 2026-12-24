import { describe, expect, it } from 'vitest';
import { GEM_SPECS } from '../../src/core/data';
import { axialToUnitPixel, hexKey } from '../../src/core/hex';
import { createSpireRunState, FIXED_DT, stepSimulation } from '../../src/core/simulation';
import { triggerSupportGemProcs } from '../../src/core/combat';
import type { Enemy, GemColor, GemTier, SocketedGem, Tower } from '../../src/core/types';

function makeDummyEnemy(id: number, coord: { q: number; r: number }, hp = 5000): Enemy {
  const px = axialToUnitPixel(coord);
  return {
    id,
    kind: 'runner',
    archetype: 'GRUNT',
    hp,
    maxHp: hp,
    armor: 0,
    baseArmor: 0,
    baseSpeed: 0,
    speed: 0,
    x: px.x,
    y: px.y,
    currentHex: { ...coord },
    path: [{ ...coord }, { q: coord.q + 1, r: coord.r }],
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
    bossTenacityMax: 100,
    shockBonus: 0,
    shockRemaining: 0,
    shatterAmount: 0,
    shatterRemaining: 0,
    poisonStacks: [],
    vulnRemaining: 0,
    detonateCooldown: 0,
    hazardLingerTimer: 0,
    hazardLingerDps: 0,
    hitFlash: 0,
    isBoss: false,
    isElite: false,
  } as unknown as Enemy;
}

function makeTower(
  id: number,
  coord: { q: number; r: number },
  color: GemColor,
  tier: GemTier,
  elementSockets: SocketedGem[] = [],
): Tower {
  return {
    id,
    coord: { ...coord },
    color,
    tier,
    overcharge: 0,
    elementSockets,
    ruleCoreIds: [],
    targeting: 'first',
    cooldown: 0,
    totalDamage: 0,
    kills: 0,
    socketLocked: false,
    pinnedDir: null,
    pinnedHex: null,
    masteryCount: 0,
  } as unknown as Tower;
}

describe('Pure Primary Colors (Scheme A) & 3-Status Refraction (PR-A)', () => {
  it('orders pure primary roles in gems.json: red highest hit, blue longest range, yellow fastest', () => {
    const red = GEM_SPECS.red;
    const blue = GEM_SPECS.blue;
    const yellow = GEM_SPECS.yellow;

    for (let i = 0; i < 7; i++) {
      expect(red.baseDamage[i]!).toBeGreaterThan(blue.baseDamage[i]!);
      expect(blue.baseDamage[i]!).toBeGreaterThan(yellow.baseDamage[i]!);
      expect(blue.range[i]!).toBeGreaterThan(red.range[i]!);
      expect(blue.range[i]!).toBeGreaterThan(yellow.range[i]!);
    }
    expect(yellow.attackSpeed).toBeGreaterThan(blue.attackSpeed);
    expect(blue.attackSpeed).toBeGreaterThan(red.attackSpeed);
  });

  it.each<GemColor>(['red', 'blue', 'yellow'])(
    'pure %s tower (unsocketed & same-color socket) deals damage with zero status effects',
    (color) => {
      for (const sockets of [[], [{ color, tier: 2 as GemTier }]]) {
        const state = createSpireRunState(1001, { schoolId: 'tinker' });
        state.phase = 'COMBAT';
        const tc = state.map.start;
        const ec = { q: tc.q + 1, r: tc.r };
        state.tiles[hexKey(tc)] = 'tower';
        state.tiles[hexKey(ec)] = 'empty';
        state.towers.push(makeTower(1, tc, color, 2, sockets));
        const enemy = makeDummyEnemy(2, ec, 5000);
        state.enemies.push(enemy);

        stepSimulation(state, FIXED_DT);

        expect(enemy.hp).toBeLessThan(5000);
        expect(enemy.burnRemaining).toBe(0);
        expect(enemy.burnDps).toBe(0);
        expect(enemy.chillRemaining).toBe(0);
        expect(enemy.chillRatio).toBe(0);
        expect(enemy.frostAccum).toBe(0);
        expect(enemy.freezeRemaining).toBe(0);
        expect(enemy.shockRemaining).toBe(0);
        expect(enemy.shockBonus).toBe(0);
        expect(enemy.shatterRemaining).toBe(0);
        expect(enemy.vulnRemaining ?? 0).toBe(0);
        expect(enemy.poisonStacks.length).toBe(0);
      }
    },
  );

  it('pure primary support procs (red/blue/yellow) deal pure secondary damage with zero status', () => {
    const state = createSpireRunState(1002, { schoolId: 'tinker' });
    const tc = state.map.start;
    const ec = { q: tc.q + 1, r: tc.r };
    const nCoord = { q: tc.q + 2, r: tc.r };
    const primary = makeDummyEnemy(10, ec, 5000);
    const neighbor = makeDummyEnemy(11, nCoord, 5000);
    state.enemies.push(primary, neighbor);

    const tower = makeTower(1, tc, 'red', 2, [
      { color: 'blue', tier: 2 },
      { color: 'yellow', tier: 2 },
    ]);
    triggerSupportGemProcs(state, tower, primary, 100);

    expect(neighbor.hp).toBeLessThan(5000);
    expect(neighbor.burnRemaining).toBe(0);
    expect(neighbor.chillRemaining).toBe(0);
    expect(neighbor.frostAccum).toBe(0);
    expect(neighbor.freezeRemaining).toBe(0);
    expect(neighbor.shockRemaining).toBe(0);
    expect(neighbor.vulnRemaining ?? 0).toBe(0);
    expect(neighbor.poisonStacks.length).toBe(0);
  });

  it('orange_flare (red+yellow T3) applies Vulnerable only (no burn/chill/shock/shatter)', () => {
    const state = createSpireRunState(1003, { schoolId: 'tinker' });
    state.phase = 'COMBAT';
    const tc = state.map.start;
    const ec = { q: tc.q + 1, r: tc.r };
    state.tiles[hexKey(tc)] = 'tower';
    state.tiles[hexKey(ec)] = 'empty';
    state.towers.push(makeTower(1, tc, 'red', 3, [{ color: 'yellow', tier: 2 }]));
    const enemy = makeDummyEnemy(2, ec, 5000);
    state.enemies.push(enemy);

    stepSimulation(state, FIXED_DT);

    expect(enemy.vulnRemaining ?? 0).toBeGreaterThan(0);
    expect(enemy.burnRemaining).toBe(0);
    expect(enemy.chillRemaining).toBe(0);
    expect(enemy.shockRemaining).toBe(0);
    expect(enemy.shatterRemaining).toBe(0);
    expect(enemy.poisonStacks.length).toBe(0);
  });

  it('green_blight (blue+yellow T3) applies stacking Poison only (no shatter/burn/shock/chill)', () => {
    const state = createSpireRunState(1004, { schoolId: 'tinker' });
    state.phase = 'COMBAT';
    const tc = state.map.start;
    const ec = { q: tc.q + 1, r: tc.r };
    state.tiles[hexKey(tc)] = 'tower';
    state.tiles[hexKey(ec)] = 'empty';
    state.towers.push(makeTower(1, tc, 'blue', 3, [{ color: 'yellow', tier: 2 }]));
    const enemy = makeDummyEnemy(2, ec, 5000);
    state.enemies.push(enemy);

    stepSimulation(state, FIXED_DT);

    expect(enemy.poisonStacks.length).toBeGreaterThan(0);
    expect(enemy.shatterRemaining).toBe(0);
    expect(enemy.burnRemaining).toBe(0);
    expect(enemy.shockRemaining).toBe(0);
    expect(enemy.chillRemaining).toBe(0);
    expect(enemy.vulnRemaining ?? 0).toBe(0);
  });

  it('purple_shatter (red+blue T3) applies pure Chill (no freeze/frostAccum/shatter/burn)', () => {
    const state = createSpireRunState(1005, { schoolId: 'tinker' });
    state.phase = 'COMBAT';
    const tc = state.map.start;
    const ec = { q: tc.q + 1, r: tc.r };
    state.tiles[hexKey(tc)] = 'tower';
    state.tiles[hexKey(ec)] = 'empty';
    state.towers.push(makeTower(1, tc, 'red', 3, [{ color: 'blue', tier: 2 }]));
    const enemy = makeDummyEnemy(2, ec, 5000);
    state.enemies.push(enemy);

    stepSimulation(state, FIXED_DT);

    expect(enemy.chillRemaining).toBeGreaterThan(0);
    expect(enemy.chillRatio).toBeGreaterThanOrEqual(0.3);
    expect(enemy.frostAccum).toBe(0);
    expect(enemy.freezeRemaining).toBe(0);
    expect(enemy.shatterRemaining).toBe(0);
    expect(enemy.burnRemaining).toBe(0);
  });

  it('white_prism (red+yellow+blue T4) applies Poison + Chill + Vulnerable without legacy statuses', () => {
    const state = createSpireRunState(1006, { schoolId: 'tinker' });
    state.phase = 'COMBAT';
    const tc = state.map.start;
    const ec = { q: tc.q + 1, r: tc.r };
    state.tiles[hexKey(tc)] = 'tower';
    state.tiles[hexKey(ec)] = 'empty';
    state.towers.push(
      makeTower(1, tc, 'red', 4, [
        { color: 'yellow', tier: 2 },
        { color: 'blue', tier: 2 },
      ]),
    );
    const enemy = makeDummyEnemy(2, ec, 5000);
    state.enemies.push(enemy);

    stepSimulation(state, FIXED_DT);

    expect(enemy.poisonStacks.length).toBeGreaterThan(0);
    expect(enemy.chillRemaining).toBeGreaterThan(0);
    expect(enemy.vulnRemaining ?? 0).toBeGreaterThan(0);
    expect(enemy.burnRemaining).toBe(0);
    expect(enemy.shockRemaining).toBe(0);
    expect(enemy.frostAccum).toBe(0);
    expect(enemy.freezeRemaining).toBe(0);
    expect(enemy.shatterRemaining).toBe(0);
  });

  it('wires S2R-C04 as pure 50% Chill at steps 10/20/30 (no freeze/root, capped at 3 triggers)', () => {
    const state = createSpireRunState(1007, { schoolId: 'tinker' });
    state.phase = 'COMBAT';
    state.relics.push('S2R-C04');
    const h0 = { q: 0, r: 0 };
    const h1 = { q: 1, r: 0 };
    const h2 = { q: 2, r: 0 };
    const h3 = { q: 3, r: 0 };
    const p0 = axialToUnitPixel(h0);
    const enemy = makeDummyEnemy(10, h0, 5000);
    enemy.baseSpeed = 2.0;
    enemy.x = p0.x;
    enemy.y = p0.y;
    enemy.path = [h0, h1, h2, h3];
    enemy.pathIndex = 1;
    enemy.progress = 9;
    state.enemies.push(enemy);
    state.wave = 1;

    stepSimulation(state, 0.9);

    expect(enemy.progress).toBeGreaterThanOrEqual(10);
    expect(enemy.chillRatio).toBeCloseTo(0.5, 2);
    expect(enemy.chillRemaining).toBeGreaterThan(0.8);
    expect(enemy.freezeRemaining).toBe(0);

    // At progress 39 -> 40 (4th crossing) S2R-C04 must not re-trigger
    enemy.chillRatio = 0;
    enemy.chillRemaining = 0;
    enemy.x = p0.x;
    enemy.y = p0.y;
    enemy.pathIndex = 1;
    enemy.progress = 39;
    stepSimulation(state, 0.9);
    expect(enemy.chillRemaining).toBe(0);
  });

  it('suppresses REGEN healing by 70% when enemy has Poison stacks', () => {
    const state = createSpireRunState(1008, { schoolId: 'tinker' });
    state.phase = 'COMBAT';
    const eClean = makeDummyEnemy(20, state.map.start, 1000);
    eClean.archetype = 'REGEN';
    eClean.hp = 500;
    const ePoison = makeDummyEnemy(21, state.map.start, 1000);
    ePoison.archetype = 'REGEN';
    ePoison.hp = 500;
    ePoison.poisonStacks = [{ dps: 1, remaining: 5 }];
    state.enemies.push(eClean, ePoison);

    stepSimulation(state, 0.1);

    const healClean = eClean.hp - 500;
    const healPoison = ePoison.hp - 500 + 0.1; // offset tiny poison tick
    expect(healClean).toBeGreaterThan(3);
    expect(healPoison).toBeLessThan(healClean * 0.4);
  });

  it('routes Sculptor hex step kills through dealDamageToEnemy (increments totalKills & awards gold)', () => {
    const state = createSpireRunState(1009, { schoolId: 'sculptor' });
    state.phase = 'COMBAT';
    state.wave = 1;
    const h0 = { q: 0, r: 0 };
    const h1 = { q: 1, r: 0 };
    const h2 = { q: 2, r: 0 };
    const p0 = axialToUnitPixel(h0);
    state.terrain[hexKey(h1)] = 'lava';
    const enemy = makeDummyEnemy(30, h0, 10);
    enemy.baseSpeed = 2.0;
    enemy.rewardGold = 12;
    enemy.x = p0.x;
    enemy.y = p0.y;
    enemy.path = [h0, h1, h2];
    enemy.pathIndex = 1;
    const bystander = makeDummyEnemy(31, h2, 5000);
    bystander.baseSpeed = 0;
    state.enemies.push(enemy, bystander);

    const killsBefore = state.totalKills;
    const goldBefore = state.gold;
    stepSimulation(state, 0.9);

    expect(state.totalKills).toBe(killsBefore + 1);
    expect(state.gold).toBeGreaterThanOrEqual(goldBefore + 12);
  });

  it('blue support gem fires a 60° piercing tail beam (T2: 2 hexes/45%, T3: 3 hexes/50%, T5: 4 hexes/60%) with zero status', () => {
    const setupCase = (tier: 2 | 3 | 5) => {
      const state = createSpireRunState(1010 + tier, { schoolId: 'tinker' });
      const tc = { q: 1, r: 10 };
      const ec = { q: 2, r: 10 };
      const wallHex = { q: 3, r: 10 };
      const d2 = { q: 4, r: 10 };
      const d3 = { q: 5, r: 10 };
      const d4 = { q: 6, r: 10 };
      const d5 = { q: 7, r: 10 };
      const offAxis = { q: 2, r: 11 };

      state.tiles[hexKey(tc)] = 'tower';
      for (const h of [ec, d2, d3, d4, d5, offAxis]) state.tiles[hexKey(h)] = 'empty';
      state.tiles[hexKey(wallHex)] = 'wall';

      const primary = makeDummyEnemy(10, ec, 5000);
      const e2 = makeDummyEnemy(11, d2, 5000);
      const e3 = makeDummyEnemy(12, d3, 5000);
      const e4 = makeDummyEnemy(13, d4, 5000);
      const e5 = makeDummyEnemy(14, d5, 5000);
      const eOff = makeDummyEnemy(15, offAxis, 5000);
      state.enemies.push(primary, e2, e3, e4, e5, eOff);

      const tower = makeTower(1, tc, 'red', 3, [{ color: 'blue', tier }]);
      triggerSupportGemProcs(state, tower, primary, 100);
      return { state, e2, e3, e4, e5, eOff };
    };

    const t2 = setupCase(2);
    expect(t2.e2.hp).toBeCloseTo(5000 - 45, 5);
    expect(t2.e3.hp).toBe(5000);
    expect(t2.e4.hp).toBe(5000);
    expect(t2.eOff.hp).toBe(5000);
    expect(t2.e2.chillRemaining).toBe(0);
    expect(t2.e2.frostAccum).toBe(0);
    expect(t2.e2.freezeRemaining).toBe(0);
    expect(t2.e2.burnRemaining).toBe(0);
    expect(t2.e2.shockRemaining).toBe(0);
    expect(t2.e2.vulnRemaining ?? 0).toBe(0);
    expect(t2.e2.poisonStacks.length).toBe(0);
    expect(t2.state.visualEvents.some((v) => v.kind === 'beam' && v.color === '#7dd3fc')).toBe(true);

    const t3 = setupCase(3);
    expect(t3.e2.hp).toBeCloseTo(5000 - 50, 5);
    expect(t3.e3.hp).toBeCloseTo(5000 - 50, 5);
    expect(t3.e4.hp).toBe(5000);

    const t5 = setupCase(5);
    expect(t5.e2.hp).toBeCloseTo(5000 - 60, 5);
    expect(t5.e3.hp).toBeCloseTo(5000 - 60, 5);
    expect(t5.e4.hp).toBeCloseTo(5000 - 60, 5);
    expect(t5.e5.hp).toBe(5000);
  });
});
