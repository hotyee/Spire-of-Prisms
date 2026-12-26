import { describe, expect, it } from 'vitest';
import { applySpire2ColorStatus, dealDamageToEnemy, spawnEnemy } from '../../src/core/combat';
import { SPIRE_DATA } from '../../src/core/data';
import { createSpireRunState, generateSpireActGraph, SPIRE2_FLOORS_PER_ACT } from '../../src/core/simulation';
import type { Tower } from '../../src/core/types';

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

describe('Plan A cross-act curve stride & Spire 2.0 freeze/RL-18 cleanup', () => {
  it('uses continuous waveNumbers (1..7, 8..14, 15..21) and Plan A boss HP for Spire 2.0 (7 floors/act)', () => {
    const ws = SPIRE_DATA.waveScaling;
    const expectedBossHp = {
      1: Math.round(Math.round(ws.baseHp * Math.pow(ws.hpExp, 6) * ws.actHpMult[0]) * ws.bossHpMult),
      2: Math.round(Math.round(ws.baseHp * Math.pow(ws.hpExp, 13) * ws.actHpMult[1]) * ws.bossHpMult),
      3: Math.round(Math.round(ws.baseHp * Math.pow(ws.hpExp, 20) * ws.actHpMult[2]) * ws.bossHpMult),
    } as const;
    const expectedRanges = {
      1: [1, 7],
      2: [8, 14],
      3: [15, 21],
    } as const;

    for (const act of [1, 2, 3] as const) {
      const graph = generateSpireActGraph(42, act, 0, SPIRE2_FLOORS_PER_ACT);
      const waveNums = [...new Set(graph.map((n) => n.waveDef?.waveNumber).filter((n): n is number => n !== undefined))].sort(
        (a, b) => a - b,
      );
      const [lo, hi] = expectedRanges[act];
      expect(waveNums[0]).toBe(lo);
      expect(waveNums[waveNums.length - 1]).toBe(hi);
      expect(waveNums).toEqual(Array.from({ length: hi - lo + 1 }, (_, i) => lo + i));

      const bossNode = graph.find((n) => n.kind === 'boss')!;
      const bossGroup = bossNode.waveDef!.groups.find((g) => g.archetype.startsWith('BOSS_'))!;
      expect(bossGroup.hpPerUnit).toBe(expectedBossHp[act]);
    }
  });

  it('preserves legacy 9-floor stride when floorsPerAct is omitted', () => {
    const graph = generateSpireActGraph(42, 2, 0);
    const f0 = graph.find((n) => n.floor === 0 && n.waveDef)!;
    expect(f0.waveDef!.waveNumber).toBe(10);
  });

  it('applies non-boss pacing knobs only to combat/elite floors without altering bosses or escorts', () => {
    const ws = SPIRE_DATA.waveScaling;
    expect(ws.combatHpMult).toBe(1.35);
    expect(ws.nonBossActHpMult).toEqual([1.22, 1.18, 0.92]);
    expect(ws.nonBossCountBonus).toEqual([8, 7, 4]);
    expect(ws.nonBossIntervalMult).toBe(0.72);

    const graph = generateSpireActGraph(42, 1, 0, SPIRE2_FLOORS_PER_ACT);
    const combatNode = graph.find((n) => n.kind === 'combat' && n.floor === 0 && (n.affixes?.length ?? 0) === 0 && n.waveDef)!;
    const eliteNode = graph.find((n) => n.kind === 'elite' && n.waveDef)!;
    const bossNode = graph.find((n) => n.kind === 'boss' && n.waveDef)!;

    // Boss HP and escort HP must ignore combatHpMult and nonBossActHpMult
    const bossBaseHp = Math.round(ws.baseHp * Math.pow(ws.hpExp, 6) * ws.actHpMult[0]);
    expect(bossNode.waveDef!.groups.find((g) => g.archetype.startsWith('BOSS_'))!.hpPerUnit).toBe(
      Math.round(bossBaseHp * ws.bossHpMult),
    );
    const escortGroup = bossNode.waveDef!.groups[0]!;
    expect(escortGroup.count).toBe(escortGroup.archetype === 'SWARM' ? 10 : 6);
    expect(escortGroup.hpPerUnit).toBe(Math.round(bossBaseHp * (escortGroup.archetype === 'SWARM' ? 0.6 : 1.1)));

    // Combat floor 0 (no affixes) applies nonBossActHpMult[0] * combatHpMult and count bonus
    const combatFirstGroup = combatNode.waveDef!.groups[0]!;
    const unscaledBaseHp = Math.round(ws.baseHp * Math.pow(ws.hpExp, combatNode.floor) * ws.actHpMult[0]);
    const scaledCombatBase = Math.round(unscaledBaseHp * ws.nonBossActHpMult![0] * ws.combatHpMult!);
    const expectedPrimary =
      combatFirstGroup.archetype === 'SWARM' ? Math.round(scaledCombatBase * 0.55) : scaledCombatBase;
    const ratio = combatFirstGroup.hpPerUnit / expectedPrimary;
    // Pattern multipliers: steady=1.0, flank=1.0, vanguard=1.08, surge first burst=0.95, champion leader=2.4
    expect([0.95, 1.0, 1.08, 2.4].some((m) => Math.abs(ratio - m) < 0.03)).toBe(true);
    expect(combatFirstGroup.interval).toBeGreaterThanOrEqual(0.22);

    // Elite wave includes count bonus + nonBossActHpMult[0] and obeys the 0.22s spawn interval floor
    expect(eliteNode.waveDef!.isElite).toBe(true);
    for (const g of eliteNode.waveDef!.groups) {
      expect(g.interval).toBeGreaterThanOrEqual(0.22);
    }
    const eliteBaseHp = Math.round(ws.baseHp * Math.pow(ws.hpExp, eliteNode.floor) * ws.actHpMult[0]);
    const herald = eliteNode.waveDef!.groups.find((g) => g.archetype === 'HERALD')!;
    if ((eliteNode.affixes?.length ?? 0) === 0) {
      expect(herald.hpPerUnit).toBe(Math.round(eliteBaseHp * ws.nonBossActHpMult![0] * 2.1));
    }
    expect(ws.eliteHpMult).toBeGreaterThan(ws.combatHpMult!);
  });

  it('yellow stun delays PHASER blinkCooldown without setting freezeRemaining and hardens BOSS_PRISMDEVOURER Phase 3 stunImmunity', () => {
    const state = createSpireRunState(202, { schoolId: 'tinker' });
    state.phase = 'COMBAT';
    const yellowTower = makeYellowTower(1);

    const phaser = spawnEnemy(state, 'PHASER', 1000);
    phaser.blinkCooldown = 0.5;
    applySpire2ColorStatus(state, yellowTower, phaser, 50);
    expect(phaser.freezeRemaining).toBe(0);
    expect(phaser.stunRemaining).toBeGreaterThan(0);
    expect(phaser.blinkCooldown).toBeCloseTo(1.5, 5);

    // Clamp at 3.5s
    phaser.stunRemaining = 0;
    phaser.stunImmunity = 0;
    phaser.blinkCooldown = 3.2;
    applySpire2ColorStatus(state, yellowTower, phaser, 50);
    expect(phaser.blinkCooldown).toBe(3.5);

    const bossP1 = spawnEnemy(state, 'BOSS_PRISMDEVOURER', 10000);
    bossP1.bossPhase = 1;
    applySpire2ColorStatus(state, yellowTower, bossP1, 50);
    expect(bossP1.stunImmunity).toBe(4.0);

    const bossP3 = spawnEnemy(state, 'BOSS_PRISMDEVOURER', 10000);
    bossP3.bossPhase = 3;
    applySpire2ColorStatus(state, yellowTower, bossP3, 50);
    expect(bossP3.stunImmunity).toBe(6.0);
  });

  it('disables legacy RL-18 frozen damage bonus and cryo shatter in spire2Mode', () => {
    const state = createSpireRunState(303, { schoolId: 'tinker' });
    state.phase = 'COMBAT';
    state.relics.push('RL-18');

    const baseTarget = spawnEnemy(state, 'GRUNT', 1000);
    baseTarget.baseArmor = 0;
    baseTarget.freezeRemaining = 0;
    dealDamageToEnemy(state, baseTarget, 100, { sourceTower: null, isTrueDamage: true });

    const frozenTarget = spawnEnemy(state, 'GRUNT', 1000);
    frozenTarget.baseArmor = 0;
    frozenTarget.freezeRemaining = 2.0;
    dealDamageToEnemy(state, frozenTarget, 100, { sourceTower: null, isTrueDamage: true });

    // No +35% RL-18 bonus in spire2Mode
    expect(frozenTarget.hp).toBe(baseTarget.hp);

    // Killing a frozen target in spire2Mode must not trigger RL-18 12% cryo shatter blast
    const bystander = spawnEnemy(state, 'GRUNT', 1000);
    bystander.currentHex = frozenTarget.currentHex;
    const beforeBystanderHp = bystander.hp;
    dealDamageToEnemy(state, frozenTarget, 2000, { sourceTower: null, isTrueDamage: true });
    expect(frozenTarget.hp).toBeLessThanOrEqual(0);
    expect(bystander.hp).toBe(beforeBystanderHp);
  });
});
