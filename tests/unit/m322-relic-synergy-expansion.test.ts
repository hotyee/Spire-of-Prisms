import { describe, expect, it } from 'vitest';
import { dealDamageToEnemy, spawnEnemy } from '../../src/core/combat';
import { RELICS, RELIC_IDS } from '../../src/core/data';
import { axialToUnitPixel, hexKey, hexNeighbors } from '../../src/core/hex';
import { checkInvariants } from '../../src/core/invariants';
import {
  awakenTower,
  canExtractTowerGem,
  createRunState,
  extractTowerToGemBag,
  getAwakeningUpgradeCost,
  getExtractTowerCost,
  getTowerAttackSpeed,
  getTowerBaseDamage,
  getTowerEffectiveRange,
  startWave,
  stepSimulation,
} from '../../src/core/simulation';
import type {
  Enemy,
  EnemyArchetype,
  GameState,
  GemColor,
  GemTier,
  HexCoord,
  Tower,
} from '../../src/core/types';

function addTower(
  state: GameState,
  coord: HexCoord,
  color: GemColor,
  tier: GemTier = 2,
  awakeningId: string | null = null,
): Tower {
  const id = state.nextEntityId++;
  const tower: Tower = {
    id,
    coord,
    color,
    tier,
    overcharge: 0,
    elementSockets: [],
    awakeningId,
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

function spawnAt(state: GameState, archetype: EnemyArchetype, hp: number, coord: HexCoord): Enemy {
  const p = axialToUnitPixel(coord);
  return spawnEnemy(state, archetype, hp, {
    x: p.x,
    y: p.y,
    path: state.path,
    pathIndex: 0,
    progress: 0,
    currentHex: coord,
  });
}

describe('M3.22: Relic Synergy Expansion (RL-21 .. RL-28)', () => {
  it('registers all 8 new relics (24 total) in RELICS schema', () => {
    expect(RELIC_IDS).toHaveLength(24);
    for (let i = 21; i <= 28; i++) {
      const id = `RL-${i}`;
      expect(RELICS[id]).toBeDefined();
      expect(RELICS[id]!.name.length).toBeGreaterThan(0);
    }
  });

  it('RL-21 破盾震盪器 deals 2x shield damage and triggers 1-ring 10% maxHp shockwave + 25 shatter on shield break (Boss capped at 2000)', () => {
    const s = createRunState(202621);
    s.relics.push('RL-21');
    const aegis = spawnAt(s, 'AEGIS', 50000, s.path[2]!);
    aegis.shieldMax = 200;
    aegis.shieldHp = 200;
    aegis.shieldTimer = 2.5;

    const neighbor = spawnAt(s, 'GRUNT', 1000, s.path[3]!);
    const boss = spawnAt(s, 'BOSS_STONEHIDE', 50000, s.path[2]!);

    // 100 raw dmg * 2.0 shield mult = 200 shield damage -> breaks shield!
    dealDamageToEnemy(s, aegis, 100, { sourceTower: null, isTrueDamage: true });

    expect(aegis.shieldHp).toBe(0);
    // Neighbor takes 10% of AEGIS maxHp (5000), killing it; Boss capped at 2000 + 25 shatter
    expect(neighbor.hp).toBeLessThanOrEqual(0);
    expect(boss.hp).toBe(50000 - 2000);
    expect(boss.shatterAmount).toBeGreaterThanOrEqual(25);
    expect(boss.shatterRemaining).toBeGreaterThanOrEqual(2.0);
  });

  it('RL-22 灼血禁療印 boosts burn DoT by +30%, halves burning REGEN/HEALER recovery, and refreshes burn duration', () => {
    const sBase = createRunState(202622);
    const sRelic = createRunState(202622);
    sRelic.relics.push('RL-22');

    for (const st of [sBase, sRelic]) {
      st.phase = 'COMBAT';
      const e = spawnAt(st, 'REGEN', 10000, st.path[2]!);
      e.hp = 5000;
      e.burnDps = 100;
      e.burnRemaining = 0.5;
    }

    stepSimulation(sBase, 0.25);
    stepSimulation(sRelic, 0.25);

    const eBase = sBase.enemies[0]!;
    const eRelic = sRelic.enemies[0]!;
    // With RL-22: more burn dmg + half regen => strictly lower HP, and burn refreshed to >= 3.0s
    expect(eRelic.hp).toBeLessThan(eBase.hp);
    expect(eRelic.burnRemaining).toBeGreaterThanOrEqual(2.9);
    expect(eBase.burnRemaining).toBeLessThan(0.3);
  });

  it('RL-23 制高星象儀 grants +25% dmg, +1 range, and JAMMER immunity on plateaus', () => {
    const s = createRunState(202623, { mapId: 'stage_9_star_plateaus' });
    const plateauCoord = s.map.plateaus![0]!;
    const tower = addTower(s, plateauCoord, 'purple', 3);

    // Spawn a JAMMER right next to the plateau tower
    spawnAt(s, 'JAMMER', 500, hexNeighbors(plateauCoord)[0]!);

    const baseDmg = getTowerBaseDamage(tower, s);
    const baseRange = getTowerEffectiveRange(tower, s);
    const jammedSpd = getTowerAttackSpeed(tower, s);

    s.relics.push('RL-23');
    // M1 unified additive bucket: plateau (+0.10) + RL-23 (+0.25) = 1.35x raw (vs 1.10x without RL-23)
    expect(getTowerBaseDamage(tower, s)).toBeCloseTo((baseDmg / 1.1) * 1.35, 4);
    expect(getTowerEffectiveRange(tower, s)).toBe(baseRange + 1);
    // Immune to 0.7x jammer penalty => speed increases by 1 / 0.7
    expect(getTowerAttackSpeed(tower, s)).toBeCloseTo(jammedSpd / 0.7, 4);
  });

  it('RL-24 煉晶共鳴腔 discounts awakening cost by 20% and scales all awakened towers (+10% dmg, +6% spd per awakened tower, cap 6)', () => {
    const s = createRunState(202624);
    const t1 = addTower(s, s.path[2]!, 'red', 2);
    t1.elementSockets.push({ color: 'blue', tier: 2 });

    const fullCost = getAwakeningUpgradeCost(t1, 'AW-RB', s)!;
    expect(fullCost).toBe(60);

    s.relics.push('RL-24');
    const discounted = getAwakeningUpgradeCost(t1, 'AW-RB', s)!;
    expect(discounted).toBe(48);

    s.gold = 50;
    expect(awakenTower(s, t1.id, 'AW-RB')).toBe(true);
    expect(s.gold).toBe(2);

    // 1 awakened tower => +10% dmg, +6% haste
    const dmg1 = getTowerBaseDamage(t1, s);
    const spd1 = getTowerAttackSpeed(t1, s);

    // Add 2nd awakened tower => +20% dmg, +12% haste
    addTower(s, s.path[4]!, 'blue', 2, 'AW-BY');
    expect(getTowerBaseDamage(t1, s)).toBeCloseTo((dmg1 / 1.1) * 1.2, 4);
    expect(getTowerAttackSpeed(t1, s)).toBeCloseTo((spd1 / 1.06) * 1.12, 4);
  });

  it('RL-25 寶石萃取鉗 makes extraction 0G and grants +8G and +1 HP (clamped to maxHp)', () => {
    const s = createRunState(202625);
    s.phase = 'PREP';
    s.gold = 0;
    s.hp = 15;
    const t = addTower(s, s.path[2]!, 'red', 2);

    expect(getExtractTowerCost(s)).toBe(15);
    expect(canExtractTowerGem(s, t)).toBe(false);

    s.relics.push('RL-25');
    expect(getExtractTowerCost(s)).toBe(0);
    expect(canExtractTowerGem(s, t)).toBe(true);

    expect(extractTowerToGemBag(s, t.id)).toBe(true);
    expect(s.gold).toBe(8);
    expect(s.hp).toBe(16);
    expect(s.gemBag).toHaveLength(1);
    expect(checkInvariants(s)).toEqual([]);
  });

  it('RL-26 過載暴擊鏡 grants +12% crit chance, +0.45x crit mult, and sets lastShotCrit for 20% cooldown reduction', () => {
    const s = createRunState(202626);
    s.phase = 'COMBAT';
    s.relics.push('RL-26');

    const t = addTower(s, s.path[2]!, 'purple', 3);
    const e = spawnAt(s, 'GRUNT', 10000, s.path[3]!);
    const hpBefore = e.hp;
    // Force crit to verify +0.45x crit mult (1.75 + 0.45 = 2.20) and lastShotCrit flag
    dealDamageToEnemy(s, e, 100, { sourceTower: t, forceCrit: true, isTrueDamage: true });
    expect(hpBefore - e.hp).toBeCloseTo(220, 2);
    expect(t.lastShotCrit).toBe(true);
  });

  it('RL-27 雙生星環 grants +8% haste per adjacent tower and +6% damage per diff-color neighbor (cap 4)', () => {
    const s = createRunState(202627);
    const center = s.path[4]!;
    const tCenter = addTower(s, center, 'red', 2);
    const nbrs = hexNeighbors(center);
    addTower(s, nbrs[0]!, 'red', 2); // same color: +8% haste only
    addTower(s, nbrs[1]!, 'blue', 2); // diff color: +8% haste, +6% dmg
    addTower(s, nbrs[2]!, 'yellow', 2); // diff color: +8% haste, +6% dmg

    const baseDmg = getTowerBaseDamage(tCenter, s);
    const baseSpd = getTowerAttackSpeed(tCenter, s);

    s.relics.push('RL-27');
    expect(getTowerBaseDamage(tCenter, s)).toBeCloseTo(baseDmg * 1.12, 4);
    expect(getTowerAttackSpeed(tCenter, s)).toBeCloseTo(baseSpd * 1.24, 4);
  });

  it('RL-28 虛空脈衝核 deducts 1 HP non-lethally on wave start, shreds 10 armor, and adds 1.5% current-HP true dmg (Boss 0.4%, cap 300)', () => {
    const s = createRunState(202628);
    s.relics.push('RL-28');
    s.phase = 'PREP';
    s.hp = 10;

    expect(startWave(s)).toBe(true);
    expect(s.hp).toBe(9);

    // Non-lethal at 1 HP
    s.phase = 'PREP';
    s.hp = 1;
    expect(startWave(s)).toBe(true);
    expect(s.hp).toBe(1);

    // Armor -10 (baseArmor 10 -> effective 0 -> 1.0x) + 1.5% current HP true dmg (1000 * 0.015 = 15)
    const t = addTower(s, s.path[2]!, 'red', 2);
    const e = spawnAt(s, 'GRUNT', 1000, s.path[3]!);
    e.baseArmor = 10;
    dealDamageToEnemy(s, e, 100, { sourceTower: t });
    // 100 * 1.0 (0 eff armor) + 15 (1.5% of 1000) = 115
    expect(1000 - e.hp).toBeCloseTo(115, 2);

    // Boss cap 300
    const boss = spawnAt(s, 'BOSS_STONEHIDE', 200000, s.path[3]!);
    boss.baseArmor = 10;
    dealDamageToEnemy(s, boss, 100, { sourceTower: t });
    // 100 + 300 (capped from 200000 * 0.004 = 800) = 400
    expect(200000 - boss.hp).toBeCloseTo(400, 2);
  });
});
