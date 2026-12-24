import { describe, expect, it } from 'vitest';
import { GEM_SPECS } from '../../src/core/data';
import { axialToUnitPixel, hexKey } from '../../src/core/hex';
import { createSpireRunState, FIXED_DT, stepSimulation } from '../../src/core/simulation';
import { getTowerColorStatusValues, triggerSupportGemProcs } from '../../src/core/combat';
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

  it('pure red tower applies Burn only, scaling with hitDmg and total gem tier', () => {
    const setup = (tier: GemTier, sockets: Array<{ color: GemColor; tier: GemTier }>) => {
      const state = createSpireRunState(1001, { schoolId: 'tinker', spire2Mode: true });
      state.phase = 'COMBAT';
      const tc = state.map.start;
      const ec = { q: tc.q + 1, r: tc.r };
      state.tiles[hexKey(tc)] = 'tower';
      state.tiles[hexKey(ec)] = 'empty';
      state.towers.push(makeTower(1, tc, 'red', tier, sockets));
      const enemy = makeDummyEnemy(2, ec, 5000);
      state.enemies.push(enemy);
      stepSimulation(state, FIXED_DT);
      return enemy;
    };

    const low = setup(2, []);
    expect(low.burnRemaining).toBeGreaterThan(0);
    expect(low.burnDps).toBeGreaterThan(0);
    expect(low.stunRemaining ?? 0).toBe(0);
    expect(low.chillRemaining).toBe(0);
    expect(low.vulnRemaining ?? 0).toBe(0);
    expect(low.shatterRemaining).toBe(0);
    expect(low.poisonStacks.length).toBe(0);

    const high = setup(3, [{ color: 'red', tier: 3 }]);
    expect(high.burnDps).toBeGreaterThan(low.burnDps);
  });

  it('pure yellow tower applies Stun only with anti-permalock immunity and halved boss duration', () => {
    const state = createSpireRunState(1002, { schoolId: 'tinker', spire2Mode: true });
    state.phase = 'COMBAT';
    const tc = state.map.start;
    const ec = { q: tc.q + 1, r: tc.r };
    state.tiles[hexKey(tc)] = 'tower';
    state.tiles[hexKey(ec)] = 'empty';
    const tower = makeTower(1, tc, 'yellow', 3, []);
    state.towers.push(tower);
    const enemy = makeDummyEnemy(2, ec, 5000);
    state.enemies.push(enemy);

    stepSimulation(state, FIXED_DT);
    expect(enemy.stunRemaining ?? 0).toBeGreaterThan(0);
    expect(enemy.stunImmunity ?? 0).toBeGreaterThan(0);
    expect(enemy.burnRemaining).toBe(0);
    expect(enemy.chillRemaining).toBe(0);
    expect(enemy.vulnRemaining ?? 0).toBe(0);
    expect(enemy.shatterRemaining).toBe(0);
    expect(enemy.poisonStacks.length).toBe(0);

    // Anti-permalock: hitting while stunImmunity > 0 does not re-apply stun
    const prevStun = enemy.stunRemaining!;
    enemy.stunRemaining = 0;
    tower.cooldown = 0;
    stepSimulation(state, FIXED_DT);
    expect(enemy.stunRemaining ?? 0).toBe(0);

    // Boss gets halved stun duration
    const bossState = createSpireRunState(1003, { schoolId: 'tinker', spire2Mode: true });
    bossState.phase = 'COMBAT';
    bossState.tiles[hexKey(tc)] = 'tower';
    bossState.tiles[hexKey(ec)] = 'empty';
    bossState.towers.push(makeTower(1, tc, 'yellow', 3, []));
    const boss = makeDummyEnemy(3, ec, 5000);
    boss.isBoss = true;
    bossState.enemies.push(boss);
    stepSimulation(bossState, FIXED_DT);
    expect(boss.stunRemaining ?? 0).toBeGreaterThan(0);
    expect(boss.stunRemaining ?? 0).toBeLessThan(prevStun + 0.02);
    expect(boss.stunImmunity ?? 0).toBeGreaterThan(3.0);
  });

  it('pure blue tower applies Chill only (no freeze/frostAccum)', () => {
    const state = createSpireRunState(1004, { schoolId: 'tinker', spire2Mode: true });
    state.phase = 'COMBAT';
    const tc = state.map.start;
    const ec = { q: tc.q + 1, r: tc.r };
    state.tiles[hexKey(tc)] = 'tower';
    state.tiles[hexKey(ec)] = 'empty';
    state.towers.push(makeTower(1, tc, 'blue', 3, []));
    const enemy = makeDummyEnemy(2, ec, 5000);
    state.enemies.push(enemy);

    stepSimulation(state, FIXED_DT);
    expect(enemy.chillRemaining).toBeGreaterThan(0);
    expect(enemy.chillRatio).toBeGreaterThan(0);
    expect(enemy.frostAccum).toBe(0);
    expect(enemy.freezeRemaining).toBe(0);
    expect(enemy.burnRemaining).toBe(0);
    expect(enemy.stunRemaining ?? 0).toBe(0);
    expect(enemy.vulnRemaining ?? 0).toBe(0);
    expect(enemy.shatterRemaining).toBe(0);
    expect(enemy.poisonStacks.length).toBe(0);
  });

  it('refraction forms replace primary status (Option 1): orange->vuln, purple->shatter, green->poison, white->all 6', () => {
    const fireOnce = (
      color: GemColor,
      tier: GemTier,
      sockets: Array<{ color: GemColor; tier: GemTier }>,
      seed: number,
    ) => {
      const state = createSpireRunState(seed, { schoolId: 'tinker', spire2Mode: true });
      state.phase = 'COMBAT';
      const tc = state.map.start;
      const ec = { q: tc.q + 1, r: tc.r };
      state.tiles[hexKey(tc)] = 'tower';
      state.tiles[hexKey(ec)] = 'empty';
      state.towers.push(makeTower(1, tc, color, tier, sockets));
      const enemy = makeDummyEnemy(2, ec, 5000);
      state.enemies.push(enemy);
      stepSimulation(state, FIXED_DT);
      return enemy;
    };

    const orangeLow = fireOnce('red', 3, [{ color: 'yellow', tier: 1 }], 1010);
    const orangeHigh = fireOnce('red', 3, [{ color: 'yellow', tier: 4 }], 1011);
    expect(orangeLow.vulnRemaining ?? 0).toBeGreaterThan(0);
    expect(orangeHigh.vulnBonus ?? 0).toBeGreaterThan(orangeLow.vulnBonus ?? 0);
    expect(orangeLow.burnRemaining).toBe(0);
    expect(orangeLow.stunRemaining ?? 0).toBe(0);

    const purpleLow = fireOnce('red', 3, [{ color: 'blue', tier: 1 }], 1012);
    const purpleHigh = fireOnce('red', 3, [{ color: 'blue', tier: 4 }], 1013);
    expect(purpleLow.shatterRemaining).toBeGreaterThan(0);
    expect(purpleHigh.shatterAmount).toBeGreaterThan(purpleLow.shatterAmount);
    expect(purpleLow.burnRemaining).toBe(0);
    expect(purpleLow.chillRemaining).toBe(0);

    const greenLow = fireOnce('blue', 3, [{ color: 'yellow', tier: 1 }], 1014);
    const greenHigh = fireOnce('blue', 3, [{ color: 'yellow', tier: 4 }], 1015);
    expect(greenLow.poisonStacks.length).toBeGreaterThan(0);
    expect(greenHigh.poisonStacks[0]!.dps).toBeGreaterThan(greenLow.poisonStacks[0]!.dps);
    expect(greenLow.chillRemaining).toBe(0);
    expect(greenLow.stunRemaining ?? 0).toBe(0);

    const white = fireOnce(
      'red',
      4,
      [
        { color: 'yellow', tier: 2 },
        { color: 'blue', tier: 2 },
      ],
      1016,
    );
    expect(white.burnRemaining).toBeGreaterThan(0);
    expect(white.stunRemaining ?? 0).toBeGreaterThan(0);
    expect(white.chillRemaining).toBeGreaterThan(0);
    expect(white.vulnRemaining ?? 0).toBeGreaterThan(0);
    expect(white.shatterRemaining).toBeGreaterThan(0);
    expect(white.poisonStacks.length).toBeGreaterThan(0);
  });

  it('applies color status to ALL struck enemies and skips legacy support procs in spire2Mode', () => {
    const state = createSpireRunState(1020, { schoolId: 'tinker', spire2Mode: true });
    state.phase = 'COMBAT';
    const tc = state.map.start;
    const ec = { q: tc.q + 1, r: tc.r };
    const neighbor = { q: tc.q + 2, r: tc.r };
    const farBystander = { q: tc.q + 3, r: tc.r };
    state.tiles[hexKey(tc)] = 'tower';
    state.tiles[hexKey(ec)] = 'empty';
    state.tiles[hexKey(neighbor)] = 'empty';
    state.tiles[hexKey(farBystander)] = 'empty';
    // Red+Blue T3 -> Purple (shatter), 1-hex splash hits ec and neighbor, should NOT proc blue shockwave onto farBystander
    state.towers.push(makeTower(1, tc, 'red', 3, [{ color: 'blue', tier: 3 }]));
    const e1 = makeDummyEnemy(10, ec, 5000);
    const e2 = makeDummyEnemy(11, neighbor, 5000);
    const eFar = makeDummyEnemy(12, farBystander, 5000);
    state.enemies.push(e1, e2, eFar);

    stepSimulation(state, FIXED_DT);

    expect(e1.shatterRemaining).toBeGreaterThan(0);
    expect(e2.shatterRemaining).toBeGreaterThan(0);
    expect(e1.burnRemaining).toBe(0);
    expect(e2.burnRemaining).toBe(0);
    expect(eFar.hp).toBe(5000);
    expect(state.visualEvents.some((v) => v.kind === 'ring' && v.color === '#c084fc')).toBe(true);
  });

  it('legacy triggerSupportGemProcs still deals secondary damage with zero status when called directly', () => {
    const state = createSpireRunState(1021, { schoolId: 'tinker' });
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
    expect(neighbor.vulnRemaining ?? 0).toBe(0);
    expect(neighbor.poisonStacks.length).toBe(0);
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

  it('scales getTowerColorStatusValues monotonically by totalGemTier and applies prism_weaver / S2R-P04 multipliers', () => {
    const tinker = createSpireRunState(2026, { schoolId: 'tinker', spire2Mode: true });
    const weaver = createSpireRunState(2027, { schoolId: 'prism_weaver', spire2Mode: true });
    const tc = tinker.map.start;

    const rLow = getTowerColorStatusValues(makeTower(1, tc, 'red', 1, []), tinker);
    const rHigh = getTowerColorStatusValues(makeTower(2, tc, 'red', 4, [{ color: 'red', tier: 3 }]), tinker);
    expect(rHigh.totalTier).toBe(7);
    expect(rHigh.burnTotalRatio).toBeGreaterThan(rLow.burnTotalRatio);

    const yLow = getTowerColorStatusValues(makeTower(3, tc, 'yellow', 1, []), tinker);
    const yHigh = getTowerColorStatusValues(makeTower(4, tc, 'yellow', 3, [{ color: 'yellow', tier: 2 }]), tinker);
    expect(yHigh.stunDurationSec).toBeGreaterThan(yLow.stunDurationSec);

    const bLow = getTowerColorStatusValues(makeTower(5, tc, 'blue', 1, []), tinker);
    const bHigh = getTowerColorStatusValues(makeTower(6, tc, 'blue', 3, [{ color: 'blue', tier: 2 }]), tinker);
    expect(bHigh.chillRatio).toBeGreaterThan(bLow.chillRatio);

    const orangeBase = makeTower(7, tc, 'red', 3, [{ color: 'yellow', tier: 1 }]);
    const orangeUp = makeTower(8, tc, 'red', 3, [{ color: 'yellow', tier: 3 }]);
    const oBase = getTowerColorStatusValues(orangeBase, tinker);
    const oUp = getTowerColorStatusValues(orangeUp, tinker);
    expect(oBase.activeKey).toBe('orange_flare');
    expect(oUp.vulnBonus).toBeGreaterThan(oBase.vulnBonus);

    const pBase = getTowerColorStatusValues(makeTower(9, tc, 'red', 3, [{ color: 'blue', tier: 1 }]), tinker);
    const pUp = getTowerColorStatusValues(makeTower(10, tc, 'red', 3, [{ color: 'blue', tier: 3 }]), tinker);
    expect(pBase.activeKey).toBe('purple_shatter');
    expect(pUp.shatterAmount).toBeGreaterThan(pBase.shatterAmount);

    const gBase = getTowerColorStatusValues(makeTower(11, tc, 'blue', 3, [{ color: 'yellow', tier: 1 }]), tinker);
    const gUp = getTowerColorStatusValues(makeTower(12, tc, 'blue', 3, [{ color: 'yellow', tier: 3 }]), tinker);
    expect(gBase.activeKey).toBe('green_blight');
    expect(gUp.poisonDpsRatio).toBeGreaterThan(gBase.poisonDpsRatio);

    // prism_weaver boosts refraction forms by 1.25x, S2R-P04 pushes it to 1.50x
    const wBase = getTowerColorStatusValues(orangeBase, weaver);
    expect(wBase.refractMult).toBeCloseTo(1.25, 5);
    expect(wBase.vulnBonus).toBeCloseTo(oBase.vulnBonus * 1.25, 5);
    weaver.relics.push('S2R-P04');
    const wRelic = getTowerColorStatusValues(orangeBase, weaver);
    expect(wRelic.refractMult).toBeCloseTo(1.5, 5);
    expect(wRelic.vulnBonus).toBeCloseTo(oBase.vulnBonus * 1.5, 5);

    // White prism reflects all 6 values at total tier 8
    const white = getTowerColorStatusValues(
      makeTower(13, tc, 'red', 4, [
        { color: 'yellow', tier: 2 },
        { color: 'blue', tier: 2 },
      ]),
      tinker,
    );
    expect(white.activeKey).toBe('white_prism');
    expect(white.totalTier).toBe(8);
  });
});
