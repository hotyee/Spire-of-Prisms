import { describe, expect, it } from 'vitest';
import { dealDamageToEnemy, spawnEnemy } from '../../src/core/combat';
import { axialToUnitPixel, hexKey } from '../../src/core/hex';
import { checkInvariants } from '../../src/core/invariants';
import {
  awakenTower,
  createRunState,
  deserializeState,
  dispatchCommand,
  equipElementSocketFromBag,
  getAwakeningMasteryCost,
  getAwakeningUpgradeCost,
  getTowerAttackSpeed,
  getTowerBaseDamage,
  getTowerMasteryProcMult,
  getTowerSameColorPurityBonus,
  hasFlagshipAwakeningOnBoard,
  masterAwakeningTower,
  serializeState,
} from '../../src/core/simulation';
import type { GameState, GemColor, GemTier, HexCoord, Tower } from '../../src/core/types';

function addTower(state: GameState, coord: HexCoord, color: GemColor, tier: GemTier = 4): Tower {
  const id = state.nextEntityId++;
  const tower: Tower = {
    id,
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
    lastFireTime: 0,
  };
  state.towers.push(tower);
  state.tiles[hexKey(coord)] = 'tower';
  return tower;
}

describe('M3.24: Flagship Uniqueness, 2/3-Color Mastery & Same-Color Purity Stacking', () => {
  it('enforces max 1 AW-PRISM and max 1 AW-RYGP flagship on board at a time', () => {
    const s = createRunState(2026241);
    s.gold = 2000;

    const t1 = addTower(s, s.path[2]!, 'red', 4);
    t1.slotLimitBroken = true;
    t1.elementSockets.push(
      { color: 'blue', tier: 3 },
      { color: 'yellow', tier: 3 },
      { color: 'green', tier: 3 },
      { color: 'purple', tier: 3 },
    );

    const t2 = addTower(s, s.path[4]!, 'blue', 4);
    t2.slotLimitBroken = true;
    t2.elementSockets.push(
      { color: 'red', tier: 3 },
      { color: 'yellow', tier: 3 },
      { color: 'green', tier: 3 },
      { color: 'purple', tier: 3 },
    );

    expect(hasFlagshipAwakeningOnBoard(s, 'AW-PRISM')).toBe(false);
    expect(awakenTower(s, t1.id, 'AW-PRISM')).toBe(true);
    expect(hasFlagshipAwakeningOnBoard(s, 'AW-PRISM')).toBe(true);

    // Second tower cannot also become AW-PRISM
    expect(getAwakeningUpgradeCost(t2, 'AW-PRISM', s)).toBeNull();
    expect(awakenTower(s, t2.id, 'AW-PRISM')).toBe(false);

    // Second tower CAN still become the unique 4-color AW-RYGP (with red/yellow/green/purple)
    expect(awakenTower(s, t2.id, 'AW-RYGP')).toBe(true);
    expect(hasFlagshipAwakeningOnBoard(s, 'AW-RYGP')).toBe(true);
    expect(checkInvariants(s)).toEqual([]);
  });

  it('AW-PRISM resonance mark grants +15% damage to 2/3-color awakened towers (not to AW-PRISM itself)', () => {
    const s = createRunState(2026242);
    const t2Color = addTower(s, s.path[2]!, 'red', 3);
    t2Color.awakeningId = 'AW-RB';
    const tPrism = addTower(s, s.path[4]!, 'blue', 4);
    tPrism.awakeningId = 'AW-PRISM';

    const p = axialToUnitPixel(s.path[3]!);
    const enemy = spawnEnemy(s, 'GRUNT', 10000, {
      x: p.x,
      y: p.y,
      path: s.path,
      pathIndex: 3,
      progress: 3,
      currentHex: s.path[3]!,
    });
    enemy.prismMarkRemaining = 3.0;

    const hp0 = enemy.hp;
    dealDamageToEnemy(s, enemy, 100, { sourceTower: t2Color, isTrueDamage: true });
    expect(hp0 - enemy.hp).toBeCloseTo(115, 2);

    const hp1 = enemy.hp;
    dealDamageToEnemy(s, enemy, 100, { sourceTower: tPrism, isTrueDamage: true });
    expect(hp1 - enemy.hp).toBeCloseTo(100, 2);
  });

  it('supports 2/3-color Specialization Mastery (M1/M2) with RL-24 discount, stat/proc scaling, and branch lock', () => {
    const s = createRunState(2026243);
    s.gold = 500;
    const t = addTower(s, s.path[2]!, 'red', 4);
    t.slotLimitBroken = true;
    t.elementSockets.push({ color: 'blue', tier: 3 }, { color: 'yellow', tier: 3 }, { color: 'green', tier: 3 }, { color: 'purple', tier: 3 });
    expect(awakenTower(s, t.id, 'AW-RB')).toBe(true);

    const baseDmg0 = getTowerBaseDamage(t, s);
    const baseSpd0 = getTowerAttackSpeed(t, s);
    expect(getAwakeningMasteryCost(t, s)).toBe(90);

    // Master Lv.1 via command
    expect(dispatchCommand(s, { type: 'MASTER_AWAKENING', towerId: t.id })).toBe(true);
    expect(t.masteryLevel).toBe(1);
    expect(getTowerBaseDamage(t, s)).toBeCloseTo(baseDmg0 * 1.22, 4);
    expect(getTowerAttackSpeed(t, s)).toBeCloseTo(baseSpd0 * 1.14, 4);
    expect(getTowerMasteryProcMult(t)).toBeCloseTo(1.35, 4);

    // Branch locked: cannot overwrite into AW-PRISM after investing in Mastery
    expect(getAwakeningUpgradeCost(t, 'AW-PRISM', s)).toBeNull();
    expect(awakenTower(s, t.id, 'AW-PRISM')).toBe(false);

    // RL-24 discounts M2 cost from 150 -> 120
    s.relics.push('RL-24');
    expect(getAwakeningMasteryCost(t, s)).toBe(120);
    expect(masterAwakeningTower(s, t.id)).toBe(true);
    expect(t.masteryLevel).toBe(2);
    expect(getTowerMasteryProcMult(t)).toBeCloseTo(1.7, 4);
    expect(getAwakeningMasteryCost(t, s)).toBeNull();
    expect(checkInvariants(s)).toEqual([]);
  });

  it('allows stacking multiple base-color support gems for Purity bonus, survives Save/Load, and lets specialized 2-color T4 out-DPS AW-PRISM flagship', () => {
    const s = createRunState(2026244);
    s.gold = 1000;

    // Specialized T4 Red AW-RP (Mastery 2) with 1 Purple T3 + 3 stacked Red T4 gems
    const tSpec = addTower(s, s.path[2]!, 'red', 4);
    tSpec.slotLimitBroken = true;
    s.gemBag.push(
      { color: 'purple', tier: 3 },
      { color: 'red', tier: 4 },
      { color: 'red', tier: 4 },
      { color: 'red', tier: 4 },
    );
    expect(equipElementSocketFromBag(s, tSpec.id, 0)).toBe(true);
    expect(equipElementSocketFromBag(s, tSpec.id, 0)).toBe(true);
    expect(equipElementSocketFromBag(s, tSpec.id, 0)).toBe(true);
    expect(equipElementSocketFromBag(s, tSpec.id, 0)).toBe(true);
    expect(tSpec.elementSockets).toHaveLength(4);

    const purity = getTowerSameColorPurityBonus(tSpec);
    expect(purity.count).toBe(3);
    expect(purity.damageBonus).toBeCloseTo(0.72, 4); // 3 * (0.12 * 4/2) = +72%
    expect(purity.hasteBonus).toBeCloseTo(0.18, 4); // 3 * 6% = +18%

    expect(awakenTower(s, tSpec.id, 'AW-RP')).toBe(true);
    expect(masterAwakeningTower(s, tSpec.id)).toBe(true);
    expect(masterAwakeningTower(s, tSpec.id)).toBe(true);

    // Compare against T4 Red AW-PRISM flagship (all 4 slots used by non-base colors -> 0 purity)
    const tPrism = addTower(s, s.path[4]!, 'red', 4);
    tPrism.slotLimitBroken = true;
    tPrism.elementSockets.push(
      { color: 'blue', tier: 4 },
      { color: 'yellow', tier: 4 },
      { color: 'green', tier: 4 },
      { color: 'purple', tier: 4 },
    );
    expect(awakenTower(s, tPrism.id, 'AW-PRISM')).toBe(true);

    const specDps = getTowerBaseDamage(tSpec, s) * getTowerAttackSpeed(tSpec, s);
    const prismDps = getTowerBaseDamage(tPrism, s) * getTowerAttackSpeed(tPrism, s);
    expect(specDps).toBeGreaterThan(prismDps * 1.5);

    // Save/Load preserves all 3 stacked base-color sockets & masteryLevel
    expect(checkInvariants(s)).toEqual([]);
    const restored = deserializeState(serializeState(s));
    const rSpec = restored.towers.find((t) => t.id === tSpec.id)!;
    expect(rSpec.elementSockets).toHaveLength(4);
    expect(rSpec.masteryLevel).toBe(2);
    expect(checkInvariants(restored)).toEqual([]);
  });
});
