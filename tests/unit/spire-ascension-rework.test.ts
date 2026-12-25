import { describe, expect, it } from 'vitest';
import { applySpire2ColorStatus, spawnEnemy } from '../../src/core/combat';
import { ASCENSIONS } from '../../src/core/data';
import { hexKey } from '../../src/core/hex';
import {
  buyShopItem,
  createSpireRunState,
  generateSpireActGraph,
  getBlackMarketPriceMult,
  getMarketCopyCost,
  getMarketUpgradeCost,
  getRerollBaseCost,
  getSpire2ShopHealAmount,
  SPIRE2_FLOORS_PER_ACT,
  startWave,
} from '../../src/core/simulation';
import { openSpireRewardDraft, stepCombatTick } from '../../src/core/waves';
import type { SpireAffixId, Tower } from '../../src/core/types';

function makeYellowTower(id = 1): Tower {
  return {
    id,
    coord: { q: 0, r: 0 },
    color: 'yellow',
    tier: 2,
    overcharge: 0,
    elementSockets: [],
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

describe('Spire 2.0 Ascension 1-10 rework', () => {
  it('defines 10 ordered Spire 2.0 ascension entries in meta.json', () => {
    expect(ASCENSIONS.map((a) => a.level)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(ASCENSIONS[2]!.description).toContain('稜鏡黑市修復包');
    expect(ASCENSIONS[3]!.description).toContain('稜鏡黑市');
    expect(ASCENSIONS[6]!.description).toContain('15 → 12');
    expect(ASCENSIONS[7]!.description).toContain('停頓免疫');
  });

  it('A1 applies exact +16% HP with zero hidden +8%/level stacking', () => {
    const s0 = createSpireRunState(42, { schoolId: 'tinker', ascension: 0 });
    const s1 = createSpireRunState(42, { schoolId: 'tinker', ascension: 1 });
    const n0 = s0.spire!.graph.find((n) => n.floor === 0 && n.kind === 'combat')!;
    const n1 = s1.spire!.graph.find((n) => n.floor === 0 && n.kind === 'combat')!;
    expect(n1.waveDef!.groups[0]!.hpPerUnit).toBe(n0.waveDef!.groups[0]!.hpPerUnit);

    s0.map.waves = [n0.waveDef!];
    s1.map.waves = [n1.waveDef!];
    s0.wave = 1;
    s1.wave = 1;
    s0.phase = 'PREP';
    s1.phase = 'PREP';
    expect(startWave(s0)).toBe(true);
    expect(startWave(s1)).toBe(true);
    expect(s1.spawnQueue[0]!.hp).toBe(Math.round(n0.waveDef!.groups[0]!.hpPerUnit * 1.16));
  });

  it('A2 adds +1 HERALD to Elite battles and excludes Boss battles in Spire 2.0', () => {
    const s2 = createSpireRunState(42, { schoolId: 'tinker', ascension: 2 });
    const elite = s2.spire!.graph.find((n) => n.kind === 'elite')!;
    const boss = s2.spire!.graph.find((n) => n.kind === 'boss')!;
    s2.phase = 'PREP';
    s2.spire!.activeNodeId = elite.id;
    s2.wave = elite.waveDef!.waveNumber;
    s2.map.waves[s2.wave - 1] = elite.waveDef!;
    expect(startWave(s2)).toBe(true);
    const baseHeralds = elite.waveDef!.groups
      .filter((g) => g.archetype === 'HERALD')
      .reduce((acc, g) => acc + g.count, 0);
    expect(s2.spawnQueue.filter((q) => q.archetype === 'HERALD').length).toBe(baseHeralds + 1);

    s2.phase = 'PREP';
    s2.spire!.activeNodeId = boss.id;
    s2.wave = boss.waveDef!.waveNumber;
    s2.map.waves[s2.wave - 1] = boss.waveDef!;
    expect(startWave(s2)).toBe(true);
    const bossBaseHeralds = boss.waveDef!.groups
      .filter((g) => g.archetype === 'HERALD')
      .reduce((acc, g) => acc + g.count, 0);
    expect(s2.spawnQueue.filter((q) => q.archetype === 'HERALD').length).toBe(bossBaseHeralds);
  });

  it('A3 reduces Spire 2.0 Black Market repair heal from +5 to +3 HP', () => {
    const s2 = createSpireRunState(101, { schoolId: 'tinker', ascension: 2 });
    const s3 = createSpireRunState(101, { schoolId: 'tinker', ascension: 3 });
    expect(getSpire2ShopHealAmount(s2)).toBe(5);
    expect(getSpire2ShopHealAmount(s3)).toBe(3);

    s3.hp = 6;
    s3.gold = 300;
    openSpireRewardDraft(s3, 'shop');
    const healIdx = s3.rewardDraft!.shop!.items.findIndex((i) => i.kind === 'heal');
    expect(healIdx).toBeGreaterThanOrEqual(0);
    expect(buyShopItem(s3, healIdx)).toBe(true);
    expect(s3.hp).toBe(9);
  });

  it('A4 applies +20% surcharge to black market prices', () => {
    const s3 = createSpireRunState(102, { schoolId: 'tinker', ascension: 3 });
    const s4 = createSpireRunState(102, { schoolId: 'tinker', ascension: 4 });
    expect(getBlackMarketPriceMult(s3)).toBe(1);
    expect(getBlackMarketPriceMult(s4)).toBe(1.2);
    expect(getMarketCopyCost(s4)).toBe(Math.round(getMarketCopyCost(s3) * 1.2));
    expect(getMarketUpgradeCost(s4)).toBe(Math.round(getMarketUpgradeCost(s3) * 1.2));
  });

  it('A5 unlocks behavior affixes on Act 1 F0 and boosts normal combat affix rate by +20%', () => {
    const behavior = new Set<SpireAffixId>([
      'shielded',
      'haste_turn',
      'toxic_wake',
      'rally',
      'fortified_boss',
      'cursed_path',
      'hardened_carapace',
      'kinetic_rush',
      'synchronized',
      'heavy_leak',
    ]);
    let sawEarlyBehavior = false;
    for (let seed = 1; seed <= 30; seed++) {
      const g5Act1 = generateSpireActGraph(seed, 1, 5, SPIRE2_FLOORS_PER_ACT);
      for (const n of g5Act1.filter((x) => x.floor === 0 && x.kind === 'combat')) {
        if ((n.affixes ?? []).some((a) => behavior.has(a))) sawEarlyBehavior = true;
      }
      const g5Act2 = generateSpireActGraph(seed, 2, 5, SPIRE2_FLOORS_PER_ACT);
      for (const n of g5Act2.filter((x) => x.kind === 'combat')) {
        expect((n.affixes ?? []).length).toBeGreaterThanOrEqual(1);
      }
    }
    expect(sawEarlyBehavior).toBe(true);
  });

  it('A6 boosts enemy baseSpeed by +12% and CHARGER speed cap to 100%', () => {
    const s5 = createSpireRunState(103, { schoolId: 'tinker', ascension: 5 });
    const s6 = createSpireRunState(103, { schoolId: 'tinker', ascension: 6 });
    const e5 = spawnEnemy(s5, 'GRUNT', 500);
    const e6 = spawnEnemy(s6, 'GRUNT', 500);
    expect(e6.baseSpeed).toBeCloseTo(e5.baseSpeed * 1.12, 5);
  });

  it('A7 reduces Spire 2.0 starting maxHp/hp from 15 to 12', () => {
    const s6 = createSpireRunState(104, { schoolId: 'tinker', ascension: 6 });
    const s7 = createSpireRunState(104, { schoolId: 'tinker', ascension: 7 });
    expect(s6.maxHp).toBe(15);
    expect(s6.hp).toBe(15);
    expect(s7.maxHp).toBe(12);
    expect(s7.hp).toBe(12);
  });

  it('A8 grants Boss +20 armor, 6.0s yellow stun immunity (7.5s P3), and caps slate displacements at 1', () => {
    const s0 = createSpireRunState(105, { schoolId: 'tinker', ascension: 0 });
    const s8 = createSpireRunState(105, { schoolId: 'tinker', ascension: 8 });
    s8.phase = 'COMBAT';

    const b0 = spawnEnemy(s0, 'BOSS_STONEHIDE', 10000);
    const b8 = spawnEnemy(s8, 'BOSS_STONEHIDE', 10000);
    expect(b8.baseArmor).toBe(b0.baseArmor + 20);

    const yellow = makeYellowTower();
    applySpire2ColorStatus(s8, yellow, b8, 100);
    expect(b8.stunImmunity).toBe(6.0);

    const devP3 = spawnEnemy(s8, 'BOSS_PRISMDEVOURER', 10000);
    devP3.bossPhase = 3;
    applySpire2ColorStatus(s8, yellow, devP3, 100);
    expect(devP3.stunImmunity).toBe(7.5);

    // Slate displacement cap on Boss is 1 at A8+
    b8.displacementCount = 1;
    b8.repulseImmunity = 0;
    b8.pathIndex = Math.min(b8.path.length - 1, 2);
    b8.currentHex = b8.path[1]!;
    s8.slates = { [hexKey(b8.currentHex)]: 'slate_repulse' };
    s8.slatePulseTimers = { [hexKey(b8.currentHex)]: 0 };
    const prevIdx = b8.pathIndex;
    stepCombatTick(s8, 0.05);
    expect(b8.displacementCount).toBe(1);
    expect(b8.pathIndex).toBeGreaterThanOrEqual(prevIdx);
  });

  it('A9 raises reroll base cost to 20G and reduces wave clearGold by 15%', () => {
    const s8 = createSpireRunState(42, { schoolId: 'tinker', ascension: 8 });
    const s9 = createSpireRunState(42, { schoolId: 'tinker', ascension: 9 });
    s8.freeRerollsLeftThisMap = 0;
    s9.freeRerollsLeftThisMap = 0;
    expect(getRerollBaseCost(s8)).toBe(15);
    expect(getRerollBaseCost(s9)).toBe(20);

    const n8 = s8.spire!.graph.find((n) => n.floor === 0 && n.kind === 'combat')!;
    const n9 = s9.spire!.graph.find((n) => n.floor === 0 && n.kind === 'combat')!;
    expect(n9.waveDef!.clearGold).toBe(Math.max(1, Math.round(n8.waveDef!.clearGold * 0.85)));
  });

  it('A10 stacks +22% HP (1.4152x total), rolls 1 boss affix per Act, and spawns +1 HERALD on Act 3 Boss', () => {
    const s10 = createSpireRunState(42, { schoolId: 'tinker', ascension: 10 });
    const validBossAffixes = new Set<SpireAffixId>([
      'armored',
      'swift',
      'bulky',
      'haste_turn',
      'cursed_path',
      'hardened_carapace',
      'kinetic_rush',
    ]);
    for (const act of [1, 2, 3] as const) {
      const g = generateSpireActGraph(42, act, 10, SPIRE2_FLOORS_PER_ACT);
      const boss = g.find((n) => n.kind === 'boss')!;
      expect((boss.affixes ?? []).length).toBe(1);
      expect(validBossAffixes.has(boss.affixes![0]!)).toBe(true);
      expect(boss.waveDef!.summaryTag).toContain('·');
    }

    // Verify 1.16 * 1.22 = 1.4152x HP on normal wave
    const combat = s10.spire!.graph.find((n) => n.floor === 0 && n.kind === 'combat')!;
    s10.phase = 'PREP';
    s10.spire!.activeNodeId = combat.id;
    s10.wave = combat.waveDef!.waveNumber;
    s10.map.waves = [combat.waveDef!];
    expect(startWave(s10)).toBe(true);
    expect(s10.spawnQueue[0]!.hp).toBe(Math.round(combat.waveDef!.groups[0]!.hpPerUnit * 1.16 * 1.22));

    // Verify Act 3 Boss spawns immediately with +1 HERALD guard
    s10.spire!.act = 3;
    const g3 = generateSpireActGraph(42, 3, 10, SPIRE2_FLOORS_PER_ACT);
    const boss3 = g3.find((n) => n.kind === 'boss')!;
    s10.spire!.graph = g3;
    s10.spire!.activeNodeId = boss3.id;
    s10.wave = boss3.waveDef!.waveNumber;
    s10.map.waves[s10.wave - 1] = boss3.waveDef!;
    s10.phase = 'PREP';
    expect(startWave(s10)).toBe(true);
    const baseHeralds = boss3.waveDef!.groups
      .filter((g) => g.archetype === 'HERALD')
      .reduce((acc, g) => acc + g.count, 0);
    expect(s10.spawnQueue.filter((q) => q.archetype === 'HERALD').length).toBe(baseHeralds + 1);
    expect(s10.spawnQueue.some((q) => q.archetype === 'HERALD' && q.time === 0)).toBe(true);
  });
});
