import { describe, expect, it } from 'vitest';
import {
  createSpireRunState,
  getTowerDistinctColors,
  getTowerSameColorPurityBonus,
  isSocketColorLockedByAwakening,
  resolveRefractionForm,
  stepSimulation,
  FIXED_DT,
} from '../../src/core/simulation';
import type { Enemy, Tower } from '../../src/core/types';
import { hexKey, axialToUnitPixel } from '../../src/core/hex';

function makeDummyEnemy(id: number, coord: { q: number; r: number }, hp = 500): Enemy {
  const px = axialToUnitPixel(coord);
  return {
    id,
    kind: 'runner',
    archetype: 'GRUNT',
    hp,
    maxHp: hp,
    armor: 10,
    baseArmor: 10,
    shield: 0,
    maxShield: 0,
    baseSpeed: 0,
    speed: 0,
    reward: 1,
    damage: 1,
    x: px.x,
    y: px.y,
    currentHex: { ...coord },
    path: [{ ...coord }, { q: coord.q + 1, r: coord.r }],
    pathIndex: 0,
    progress: 0,
    reachedGoal: false,
    isBoss: false,
    isElite: false,
    flying: false,
    stealth: false,
    stealthRevealed: true,
    burnRemaining: 0,
    burnDps: 0,
    burnSourceTowerId: null,
    chillRemaining: 0,
    chillRatio: 0,
    shockRemaining: 0,
    shockBonus: 0,
    poisonStacks: [],
    shatterAmount: 0,
    shatterRemaining: 0,
    markedBonus: 0,
    markedRemaining: 0,
    straightSteps: 0,
    stunRemaining: 0,
    burnTimer: 0,
    pullImmunity: 0,
    terrainResonance: 0,
    auraDamageReduction: 0,
    freezeRemaining: 0,
  } as unknown as Enemy;
}

describe('Spire 2.0 M18: Refraction Combat Wiring, Purity Floor & Unlocked Sockets', () => {
  it('activates orange_flare, purple_shatter, and white_prism directly from sockets in combat', () => {
    const state = createSpireRunState(20261221, { schoolId: 'tinker', spire2Mode: true });
    expect(state.spire2Mode).toBe(true);
    state.phase = 'COMBAT';

    const towerCoord = state.map.start;
    const enemyCoord = { q: towerCoord.q + 1, r: towerCoord.r };
    const tower: Tower = {
      id: 9001,
      coord: { ...towerCoord },
      color: 'red',
      tier: 3,
      overcharge: 0,
      elementSockets: [{ color: 'yellow', tier: 2 }],
      ruleCoreIds: [],
      targeting: 'first',
      pinnedDir: null,
      pinnedHex: null,
      lastFireTime: -10,
      cooldown: 0,
      mergeHasteBonus: 0,
      lastFireAngle: 0,
      totalDamage: 0,
      kills: 0,
      slotLimitBroken: false,
      masteryLevel: 0,
      awakeningId: null,
      awakeningAttackCounter: 0,
    };
    state.towers.push(tower);
    expect(resolveRefractionForm(getTowerDistinctColors(tower), tower.tier)?.id).toBe('orange_flare');

    const enemy = makeDummyEnemy(1, enemyCoord, 5000);
    state.enemies.push(enemy);
    state.spawnQueue = [];

    stepSimulation(state, FIXED_DT);
    // Orange flare applies vulnerable and triggers visual ring
    expect(enemy.vulnRemaining ?? 0).toBeGreaterThan(0);
    expect(state.visualEvents.some((v) => v.kind === 'ring' && v.color === '#fb923c')).toBe(true);

    // Switch sockets to red + blue -> purple_shatter
    tower.elementSockets = [{ color: 'blue', tier: 2 }];
    tower.cooldown = 0;
    expect(resolveRefractionForm(getTowerDistinctColors(tower), tower.tier)?.id).toBe('purple_shatter');
    stepSimulation(state, FIXED_DT);
    expect(enemy.shatterRemaining).toBeGreaterThan(0);
    expect(enemy.shatterAmount).toBeGreaterThan(0);

    // Tier 4 + red + yellow + blue -> white_prism (all 6 statuses)
    tower.tier = 4;
    tower.elementSockets = [
      { color: 'yellow', tier: 2 },
      { color: 'blue', tier: 2 },
    ];
    tower.cooldown = 0;
    enemy.burnRemaining = 0;
    enemy.stunRemaining = 0;
    enemy.stunImmunity = 0;
    enemy.chillRemaining = 0;
    enemy.vulnRemaining = 0;
    enemy.shatterRemaining = 0;
    enemy.poisonStacks = [];
    state.visualEvents = [];
    expect(resolveRefractionForm(getTowerDistinctColors(tower), tower.tier)?.id).toBe('white_prism');
    stepSimulation(state, FIXED_DT);
    expect(state.visualEvents.some((v) => v.kind === 'ring' && v.color === '#f8fafc')).toBe(true);
    expect(enemy.burnRemaining).toBeGreaterThan(0);
    expect(enemy.stunRemaining ?? 0).toBeGreaterThan(0);
    expect(enemy.chillRemaining).toBeGreaterThan(0);
    expect(enemy.vulnRemaining ?? 0).toBeGreaterThan(0);
    expect(enemy.shatterRemaining).toBeGreaterThan(0);
    expect(enemy.poisonStacks.length).toBeGreaterThan(0);
  });

  it('unlocks awakening sockets in spire2Mode while keeping legacy lock intact', () => {
    const spire2 = createSpireRunState(42, { schoolId: 'tinker', spire2Mode: true });

    const tower: Tower = {
      id: 9002,
      coord: { q: 1, r: 1 },
      color: 'red',
      tier: 4,
      overcharge: 0,
      elementSockets: [{ color: 'blue', tier: 2 }],
      ruleCoreIds: [],
      targeting: 'first',
      pinnedDir: null,
      pinnedHex: null,
      lastFireTime: 0,
      cooldown: 0,
      mergeHasteBonus: 0,
      lastFireAngle: 0,
      totalDamage: 0,
      kills: 0,
      slotLimitBroken: false,
      masteryLevel: 0,
      awakeningId: 'AW-RB',
      awakeningAttackCounter: 0,
    };

    expect(isSocketColorLockedByAwakening(tower, 'blue', spire2)).toBe(false);
  });

  it('raises T1 same-color purity floor to 8% in spire2Mode and counts slate2_purity', () => {
    const state = createSpireRunState(77, { schoolId: 'tinker', spire2Mode: true });
    const coord = { q: state.map.start.q + 1, r: state.map.start.r };
    const tower: Tower = {
      id: 9003,
      coord,
      color: 'red',
      tier: 1,
      overcharge: 0,
      elementSockets: [{ color: 'red', tier: 1 }],
      ruleCoreIds: [],
      targeting: 'first',
      pinnedDir: null,
      pinnedHex: null,
      lastFireTime: 0,
      cooldown: 0,
      mergeHasteBonus: 0,
      lastFireAngle: 0,
      totalDamage: 0,
      kills: 0,
      slotLimitBroken: false,
      masteryLevel: 0,
      awakeningId: null,
      awakeningAttackCounter: 0,
    };

    const basePurity = getTowerSameColorPurityBonus(tower, state);
    expect(basePurity.count).toBe(1);
    expect(basePurity.damageBonus).toBeCloseTo(0.08, 4);

    state.slates = state.slates ?? {};
    state.slates[hexKey(coord)] = 'slate2_purity' as unknown as import('../../src/core/types').RunicSlateId;
    const withSlate = getTowerSameColorPurityBonus(tower, state);
    expect(withSlate.count).toBe(2);
    expect(withSlate.damageBonus).toBeCloseTo(0.16, 4);
  });
});
