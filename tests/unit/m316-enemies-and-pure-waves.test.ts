import { describe, expect, it } from 'vitest';
import { ENEMY_META, MAPS } from '../../src/core/data';
import { axialToUnitPixel, hexKey } from '../../src/core/hex';
import {
  assertInvariants,
  createRunState,
  deserializeState,
  FIXED_DT,
  getTowerAttackSpeed,
  hashState,
  listAllMapHexes,
  serializeState,
  stepSimulation,
} from '../../src/core/simulation';
import { dealDamageToEnemy, fireTower, spawnEnemy } from '../../src/core/combat';
import type { EnemyArchetype, GameState, GemColor, GemTier, Tower } from '../../src/core/types';

function spawnAtIdx(state: GameState, archetype: EnemyArchetype, hp: number, pathIndex = 1) {
  const hex = state.path[pathIndex]!;
  const p = axialToUnitPixel(hex);
  return spawnEnemy(state, archetype, hp, {
    x: p.x,
    y: p.y,
    path: state.path,
    pathIndex,
    progress: pathIndex,
    currentHex: hex,
  });
}

function addTower(state: GameState, color: GemColor, tier: GemTier, coordIndex = 0): Tower {
  const pathKeys = new Set(state.path.map(hexKey));
  const empty = listAllMapHexes(state).filter(
    (h) => state.tiles[hexKey(h)] === 'empty' && !pathKeys.has(hexKey(h)),
  );
  const coord = empty[coordIndex]!;
  state.tiles[hexKey(coord)] = 'tower';
  const tower: Tower = {
    id: state.nextEntityId++,
    coord,
    color,
    tier,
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
  };
  state.towers.push(tower);
  return tower;
}

describe('M3.16: Pure-Wave Campaign, Reworked PHASER Blinker & 6 New Enemy Archetypes', () => {
  it('enforces 100% pure normal waves (1 group) and <=2 groups on Elite/Boss waves with steep Act & Stage scaling', () => {
    for (const arch of ['BERSERKER', 'AEGIS', 'REGEN', 'HEALER', 'UNSTOPPABLE', 'JAMMER'] as const) {
      expect(ENEMY_META[arch]).toBeDefined();
    }

    for (const map of MAPS) {
      for (const w of map.waves) {
        if (w.isElite || w.isBoss) {
          expect(w.groups.length).toBeLessThanOrEqual(2);
        } else {
          expect(w.groups.length).toBe(1);
        }
      }
    }

    // Stage 7 (30W) has steeper HP than Stage 1 (15W) on W1, and Act III scales sharply above Act I
    const s1 = MAPS.find((m) => m.stageNumber === 1)!;
    const s7 = MAPS.find((m) => m.stageNumber === 7)!;
    expect(s7.waves[0]!.groups[0]!.hpPerUnit).toBeGreaterThan(s1.waves[0]!.groups[0]!.hpPerUnit);
    expect(s7.waves[29]!.groups[0]!.hpPerUnit).toBeGreaterThan(s7.waves[9]!.groups[0]!.hpPerUnit * 10);
  });

  it('reworks PHASER into a maze-following Blinker that blinks 2 hexes along state.path and is paused by freeze', () => {
    const s = createRunState(3161);
    s.phase = 'COMBAT';
    const blinker = spawnEnemy(s, 'PHASER', 1000);
    // 100% follows player maze state.path
    expect(blinker.path).toEqual(s.path);
    expect(blinker.blinkCooldown).toBeCloseTo(3.5, 5);

    // Freeze pauses blinkCooldown
    blinker.freezeRemaining = 1.0;
    blinker.blinkCooldown = 0.2;
    for (let i = 0; i < 30; i++) stepSimulation(s, FIXED_DT); // 0.5s while frozen
    expect(blinker.blinkCooldown).toBeCloseTo(0.2, 5);

    // Once thawed, blink triggers and jumps along path with cyan chain visual
    blinker.freezeRemaining = 0;
    s.visualEvents = [];
    const progressBefore = blinker.progress;
    for (let i = 0; i < 20; i++) stepSimulation(s, FIXED_DT);
    expect(blinker.progress).toBeGreaterThanOrEqual(progressBefore + 2);
    expect(s.visualEvents.some((v) => v.kind === 'chain' && v.color === '#2dd4bf')).toBe(true);
    assertInvariants(s);
  });

  it('activates AEGIS periodic shield that absorbs damage before HP, and REGEN heals (-70% when burning)', () => {
    const s = createRunState(3162);
    s.phase = 'COMBAT';

    // AEGIS activates 30% maxHp shield after 2.0s cooldown
    const aegis = spawnAtIdx(s, 'AEGIS', 1000, 1);
    aegis.shieldCooldown = 0.05;
    for (let i = 0; i < 6; i++) stepSimulation(s, FIXED_DT);
    expect(aegis.shieldHp).toBe(300);

    // 200 dmg absorbed fully by shield, HP untouched
    dealDamageToEnemy(s, aegis, 200, { sourceTower: null, isTrueDamage: true });
    expect(aegis.shieldHp).toBe(100);
    expect(aegis.hp).toBe(1000);

    // 250 dmg breaks remaining 100 shield and deals 150 to HP
    dealDamageToEnemy(s, aegis, 250, { sourceTower: null, isTrueDamage: true });
    expect(aegis.shieldHp).toBe(0);
    expect(aegis.hp).toBe(850);

    // REGEN heals 3.5%/s normally, and only 30% of that (1.05%/s) when burning
    const regenNormal = spawnAtIdx(s, 'REGEN', 1000, 2);
    const regenBurning = spawnAtIdx(s, 'REGEN', 1000, 2);
    regenNormal.hp = 500;
    regenBurning.hp = 500;
    regenBurning.burnDps = 0; // isolate anti-heal penalty
    regenBurning.burnRemaining = 3.0;
    for (let i = 0; i < 60; i++) stepSimulation(s, FIXED_DT); // 1.0s
    expect(regenNormal.hp - 500).toBeCloseTo(35, 0);
    // Base burn deals 6% maxHp/s (60 dmg/s) while burn reduces REGEN healing by 70% (+10.5/s => net -49.5/s)
    expect(regenBurning.hp - 500).toBeCloseTo(10.5 - 60, 0);
  });

  it('runs BERSERKER speed ramp, HEALER aura heal, UNSTOPPABLE freeze immunity, and JAMMER -30% tower speed debuff', () => {
    const s = createRunState(3163);
    s.phase = 'COMBAT';

    // BERSERKER accelerates with aliveTime
    const zerk = spawnAtIdx(s, 'BERSERKER', 5000, 1);
    zerk.aliveTime = 10; // +50% speed
    const progressBefore = zerk.progress;
    for (let i = 0; i < 60; i++) stepSimulation(s, FIXED_DT);
    expect(zerk.progress - progressBefore).toBeGreaterThan(zerk.baseSpeed * 1.35);

    // HEALER heals injured ally within 2 hexes
    const healer = spawnAtIdx(s, 'HEALER', 5000, 2);
    const ally = spawnAtIdx(s, 'GRUNT', 5000, 2);
    ally.hp = 2500;
    healer.healCooldown = 0.05;
    for (let i = 0; i < 6; i++) stepSimulation(s, FIXED_DT);
    expect(ally.hp).toBeGreaterThan(2800);

    // UNSTOPPABLE is immune to freeze and caps chill at 25%
    const unstop = spawnAtIdx(s, 'UNSTOPPABLE', 5000, 1);
    const blueTower = addTower(s, 'blue', 5, 0);
    s.tiles[hexKey(blueTower.coord)] = 'empty';
    blueTower.coord = s.path[0]!;
    s.tiles[hexKey(blueTower.coord)] = 'tower';
    for (let shot = 0; shot < 6; shot++) {
      fireTower(s, blueTower);
    }
    expect(unstop.freezeRemaining).toBe(0);
    expect(unstop.chillRatio).toBeLessThanOrEqual(0.25);

    // JAMMER slows nearby tower attack speed by 30%
    const baseSpd = getTowerAttackSpeed(blueTower, s);
    spawnAtIdx(s, 'JAMMER', 5000, 1); // within 1 hex of s.path[0]
    const jammedSpd = getTowerAttackSpeed(blueTower, s);
    expect(jammedSpd).toBeCloseTo(baseSpd * 0.7, 5);

    // Clean any killed enemies before invariant-checked save/load
    stepSimulation(s, FIXED_DT);

    // Save/Load round-trip with new enemy fields is bit-exact
    const saved = serializeState(s);
    const loaded = deserializeState(saved);
    expect(hashState(loaded)).toBe(hashState(s));
  });
});
