import { describe, expect, it } from 'vitest';
import { fireTower, spawnEnemy } from '../../src/core/combat';
import { AWAKENINGS, GEM_COLORS } from '../../src/core/data';
import { hexKey } from '../../src/core/hex';
import { assertInvariants } from '../../src/core/invariants';
import {
  awakenTower,
  confirmBuildTower,
  createRunState,
  FIXED_DT,
  getTowerAttackSpeed,
  getTowerBaseDamage,
  getTowerEffectiveRange,
  listAllMapHexes,
  placeCandidate,
  stepSimulation,
} from '../../src/core/simulation';
import type { Enemy, GameState, GemColor, GemTier, Tower } from '../../src/core/types';

function makeTower(
  state: GameState,
  color: GemColor,
  tier: GemTier,
  sockets: Array<{ color: GemColor; tier: GemTier }>,
): Tower {
  state.phase = 'PLACE_5';
  const emptyHexes = listAllMapHexes(state).filter((h) => state.tiles[hexKey(h)] === 'empty');
  let placed = 0;
  for (const h of emptyHexes) {
    if (placeCandidate(state, h)) {
      placed++;
      if (placed === 5) break;
    }
  }
  state.candidates[0]!.color = color;
  state.candidates[0]!.tier = tier;
  for (let i = 1; i < 5; i++) {
    state.candidates[i]!.color = color === 'red' ? 'blue' : 'red';
    state.candidates[i]!.tier = 1;
  }
  expect(confirmBuildTower(state, 0)).toBe(true);
  const t = state.towers[state.towers.length - 1]!;
  t.elementSockets = sockets.map((s) => ({ ...s }));
  // Clear any prior test tower at path[0] so invariants stay clean
  for (const old of state.towers) {
    if (old.id !== t.id) {
      state.tiles[hexKey(old.coord)] = 'empty';
    }
  }
  state.towers = [t];
  state.tiles[hexKey(t.coord)] = 'empty';
  t.coord = state.path[0]!;
  t.targeting = 'first';
  state.tiles[hexKey(t.coord)] = 'tower';
  return t;
}

function spawnAt(state: GameState, archetype: Enemy['archetype'], hp: number, idx: number): Enemy {
  const e = spawnEnemy(state, archetype, hp);
  const clamped = Math.min(state.path.length - 1, Math.max(0, idx));
  e.pathIndex = Math.min(state.path.length, clamped + 1);
  e.currentHex = state.path[clamped]!;
  e.progress = clamped;
  return e;
}

describe('M3.20: Awakening Expansion (10/10 Complete 2-Color + 4 3-Color = 16 Awakenings)', () => {
  it('covers 100% of all 10 unordered 2-color pairs and 4 distinct 3-color recipes', () => {
    const twoColorSigs = new Set(
      AWAKENINGS.filter((a) => a.colors.length === 2).map((a) => [...a.colors].sort().join('+')),
    );
    expect(twoColorSigs.size).toBe(10);
    for (let i = 0; i < GEM_COLORS.length; i++) {
      for (let j = i + 1; j < GEM_COLORS.length; j++) {
        const sig = [GEM_COLORS[i]!, GEM_COLORS[j]!].sort().join('+');
        expect(twoColorSigs.has(sig), `Missing 2-color awakening for ${sig}`).toBe(true);
      }
    }
    const threeColorCount = AWAKENINGS.filter((a) => a.colors.length === 3).length;
    expect(threeColorCount).toBe(4);
    expect(AWAKENINGS.length).toBe(16);
  });

  it('executes AW-RB (2.2x shield vaporize), AW-RY (+20% speed & plasma chain), and AW-BG (frozen poison pause)', () => {
    const s = createRunState(3201);
    s.gold = 2000;
    s.phase = 'PREP';

    // 1. AW-RB thermal shock breaks AEGIS shield with 2.2x shield damage
    const tRB = makeTower(s, 'red', 3, [{ color: 'blue', tier: 2 }]);
    expect(awakenTower(s, tRB.id, 'AW-RB')).toBe(false);
    tRB.awakeningId = 'AW-RB';
    s.phase = 'COMBAT';
    const aegis = spawnAt(s, 'AEGIS', 2000, 1);
    aegis.shieldMax = 600;
    aegis.shieldHp = 600;
    aegis.shieldTimer = 3.0;
    aegis.chillRemaining = 2.0;
    aegis.chillRatio = 0.25;
    expect(fireTower(s, tRB)).toBe(true);
    expect(aegis.shieldHp).toBeLessThan(600);
    s.enemies = [];

    // 2. AW-RY gains +20% attack speed and chains plasma burn+shock
    s.phase = 'PREP';
    const tRY = makeTower(s, 'yellow', 3, [{ color: 'red', tier: 2 }]);
    const spdBefore = getTowerAttackSpeed(tRY, s);
    expect(awakenTower(s, tRY.id, 'AW-RY')).toBe(false);
    tRY.awakeningId = 'AW-RY';
    expect(getTowerAttackSpeed(tRY, s)).toBeCloseTo(spdBefore * 1.2, 4);
    s.phase = 'COMBAT';
    const e1 = spawnAt(s, 'JUGGER', 5000, 1);
    const e2 = spawnAt(s, 'JUGGER', 5000, 2);
    expect(fireTower(s, tRY)).toBe(true);
    expect(e1.burnRemaining).toBeGreaterThan(0);
    expect(e2.shockRemaining).toBeGreaterThan(0);
    s.enemies = [];

    // 3. AW-BG pauses poison stack decay while enemy is frozen, yet still deals poison damage
    s.phase = 'PREP';
    const tBG = makeTower(s, 'blue', 3, [{ color: 'green', tier: 2 }]);
    expect(awakenTower(s, tBG.id, 'AW-BG')).toBe(false);
    tBG.awakeningId = 'AW-BG';
    s.phase = 'COMBAT';
    const frozenTarget = spawnAt(s, 'JUGGER', 5000, 2);
    frozenTarget.freezeRemaining = 2.0;
    frozenTarget.poisonStacks.push({ dps: 50, remaining: 3.0 });
    tBG.cooldown = 10; // isolate frozen poison duration pause without tower re-applying stacks
    const hpBefore = frozenTarget.hp;
    for (let i = 0; i < 30; i++) stepSimulation(s, FIXED_DT); // 0.5s
    expect(frozenTarget.hp).toBeLessThan(hpBefore - 20);
    expect(frozenTarget.poisonStacks[0]!.remaining).toBeCloseTo(3.0, 4); // paused!
    assertInvariants(s);
  });

  it('executes AW-YG (acid poison contagion), AW-GP (poison stack dmg + kill detonate), and AW-RP (+1 range & 2-hex ember overkill)', () => {
    const s = createRunState(3202);
    s.gold = 2000;

    // 1. AW-YG copies poison stacks from primary (higher progress -> targeted first) to bounced target
    const tYG = makeTower(s, 'yellow', 3, [{ color: 'green', tier: 2 }]);
    expect(awakenTower(s, tYG.id, 'AW-YG')).toBe(false);
    tYG.awakeningId = 'AW-YG';
    s.phase = 'COMBAT';
    const p1 = spawnAt(s, 'JUGGER', 5000, 2);
    const p2 = spawnAt(s, 'JUGGER', 5000, 1);
    for (let i = 0; i < 4; i++) p1.poisonStacks.push({ dps: 30, remaining: 4.0 });
    expect(fireTower(s, tYG)).toBe(true);
    expect(p2.poisonStacks.length).toBeGreaterThanOrEqual(2);
    s.enemies = [];

    // 2. AW-GP scales damage with poison stacks and detonates poison on kill
    s.phase = 'PREP';
    const tGP = makeTower(s, 'purple', 3, [{ color: 'green', tier: 2 }]);
    expect(awakenTower(s, tGP.id, 'AW-GP')).toBe(false);
    tGP.awakeningId = 'AW-GP';
    s.phase = 'COMBAT';
    const victim = spawnAt(s, 'GRUNT', 10, 2);
    const neighbor = spawnAt(s, 'JUGGER', 5000, 1);
    for (let i = 0; i < 5; i++) victim.poisonStacks.push({ dps: 40, remaining: 4.0 });
    expect(fireTower(s, tGP)).toBe(true);
    expect(victim.hp).toBeLessThanOrEqual(0);
    expect(neighbor.hp).toBeLessThan(5000);
    s.enemies = [];

    // 3. AW-RP grants +1 range and 2-hex ember overkill ignite
    s.phase = 'PREP';
    const tRP = makeTower(s, 'purple', 3, [{ color: 'red', tier: 2 }]);
    const rangeBefore = getTowerEffectiveRange(tRP, s);
    expect(awakenTower(s, tRP.id, 'AW-RP')).toBe(false);
    tRP.awakeningId = 'AW-RP';
    expect(getTowerEffectiveRange(tRP, s)).toBe(rangeBefore + 1);
    s.phase = 'COMBAT';
    const lowVictim = spawnAt(s, 'GRUNT', 5, 3);
    const farSurvivor = spawnAt(s, 'JUGGER', 5000, 1); // 2 hexes away from idx 3
    expect(fireTower(s, tRP)).toBe(true);
    expect(lowVictim.hp).toBeLessThanOrEqual(0);
    expect(farSurvivor.hp).toBeLessThan(5000);
    expect(farSurvivor.burnRemaining).toBeGreaterThan(0);
    stepSimulation(s, FIXED_DT);
    assertInvariants(s);
  });

  it('executes 3-color AW-RBY (3-hit elemental collapse), AW-RYP (+3 range), and AW-RGP (2-hex spread + wave kill ramp)', () => {
    const s = createRunState(3203);
    s.gold = 3000;

    // 1. AW-RBY triggers Elemental Collapse on 3rd attack against a 3-status target
    const tRBY = makeTower(s, 'red', 4, [
      { color: 'blue', tier: 3 },
      { color: 'yellow', tier: 3 },
    ]);
    expect(awakenTower(s, tRBY.id, 'AW-RBY')).toBe(false);
    tRBY.awakeningId = 'AW-RBY';
    s.phase = 'COMBAT';
    const tank = spawnAt(s, 'JUGGER', 10000, 1);
    tank.burnRemaining = 3;
    tank.chillRemaining = 3;
    tank.shockRemaining = 3;
    fireTower(s, tRBY);
    fireTower(s, tRBY);
    expect(tank.collapseCooldown ?? 0).toBe(0);
    fireTower(s, tRBY); // 3rd hit -> Elemental Collapse!
    expect(tank.collapseCooldown).toBeCloseTo(2.0, 2);
    s.enemies = [];

    // 2. AW-RYP grants +3 range
    s.phase = 'PREP';
    const tRYP = makeTower(s, 'purple', 4, [
      { color: 'red', tier: 3 },
      { color: 'yellow', tier: 3 },
    ]);
    const rypBaseRange = getTowerEffectiveRange(tRYP, s);
    expect(awakenTower(s, tRYP.id, 'AW-RYP')).toBe(false);
    tRYP.awakeningId = 'AW-RYP';
    expect(getTowerEffectiveRange(tRYP, s)).toBe(rypBaseRange + 3);

    // 3. AW-RGP spreads poison+burn within 2 hexes on kill and ramps waveKillStacks
    const tRGP = makeTower(s, 'purple', 4, [
      { color: 'red', tier: 3 },
      { color: 'green', tier: 3 },
    ]);
    expect(awakenTower(s, tRGP.id, 'AW-RGP')).toBe(false);
    tRGP.awakeningId = 'AW-RGP';
    const dmgBefore = getTowerBaseDamage(tRGP, s);
    s.phase = 'COMBAT';
    const dying = spawnAt(s, 'GRUNT', 5, 3);
    dying.burnRemaining = 4;
    dying.burnDps = 35;
    dying.poisonStacks.push({ dps: 25, remaining: 4 });
    const nearby = spawnAt(s, 'JUGGER', 5000, 1);
    expect(fireTower(s, tRGP)).toBe(true);
    expect(tRGP.waveKillStacks).toBe(1);
    expect(getTowerBaseDamage(tRGP, s)).toBeCloseTo(dmgBefore * 1.02, 2);
    expect(nearby.burnRemaining).toBeGreaterThan(0);
    expect(nearby.poisonStacks.length).toBeGreaterThanOrEqual(1);
    stepSimulation(s, FIXED_DT);
    assertInvariants(s);
  });
});
