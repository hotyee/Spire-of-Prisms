import { describe, expect, it } from 'vitest';
import { dealDamageToEnemy, spawnEnemy } from '../../src/core/combat';
import { createSpireRunState, generateSpireActGraph, getTowerAttackSpeed } from '../../src/core/simulation';
import { stepCombatTick } from '../../src/core/waves';
import { SPIRE_ENCOUNTERS } from '../../src/data/spire-encounters-schema';
import { ENEMY_SPRITE_FRAMES } from '../../src/render/enemy-sprites';

describe('Spire Act Boss variety (2 bosses per Act)', () => {
  it('rotates both distinct bosses for every Act across deterministic seeds', () => {
    for (const act of [1, 2, 3] as const) {
      const pool = SPIRE_ENCOUNTERS.bosses[String(act) as '1' | '2' | '3'];
      expect(pool.length).toBeGreaterThanOrEqual(2);
      const seenBosses = new Set<string>();
      for (let seed = 1; seed <= 30; seed++) {
        const graph = generateSpireActGraph(seed, act, 0, 7);
        const bossNode = graph.find((n) => n.kind === 'boss')!;
        expect(bossNode).toBeDefined();
        const bossArch = bossNode.enemyArchetypes?.[0];
        expect(bossArch).toBeDefined();
        expect(pool.some((b) => b.archetype === bossArch)).toBe(true);
        expect(bossNode.waveDef?.groups.some((g) => g.archetype === bossArch)).toBe(true);
        seenBosses.add(bossArch!);
      }
      expect(seenBosses.size).toBe(pool.length);
    }
  });

  it('has unique non-overlapping sprite frames for all 3 new bosses', () => {
    const coords = new Set<string>();
    for (const frame of Object.values(ENEMY_SPRITE_FRAMES)) {
      const key = `${frame.x},${frame.y},${frame.w},${frame.h}`;
      expect(coords.has(key)).toBe(false);
      coords.add(key);
    }
    expect(ENEMY_SPRITE_FRAMES.BOSS_SLAGCORE.y).toBe(704);
    expect(ENEMY_SPRITE_FRAMES.BOSS_OBSERVER.y).toBe(704);
    expect(ENEMY_SPRITE_FRAMES.BOSS_PALEASTRAL.y).toBe(704);
    expect(ENEMY_SPRITE_FRAMES.BOSS_SHARDMOTHER.y).toBe(896);
    expect(ENEMY_SPRITE_FRAMES.BOSS_SUNDIAL.y).toBe(896);
    expect(ENEMY_SPRITE_FRAMES.BOSS_KALEIDOSCOPE.y).toBe(896);
  });

  it('BOSS_SLAGCORE triggers overheat surge and vulnerable on 25% HP loss and mildly regenerates', () => {
    const state = createSpireRunState(101, { schoolId: 'tinker' });
    state.phase = 'COMBAT';
    const boss = spawnEnemy(state, 'BOSS_SLAGCORE', 1000);
    expect(boss.isBoss).toBe(true);

    // Trigger 25% threshold
    dealDamageToEnemy(state, boss, 300, { sourceTower: null, isTrueDamage: true });
    expect(boss.bossThresholdTriggered).toBe(1);
    expect(boss.bossOverheatTimer).toBe(4.0);
    expect(boss.vulnRemaining).toBeGreaterThanOrEqual(4.0);

    // Regenerates slowly when not burning
    const hpBefore = boss.hp;
    stepCombatTick(state, 1.0);
    expect(boss.hp).toBeGreaterThan(hpBefore);
    expect(boss.bossOverheatTimer!).toBeLessThan(4.0);
  });

  it('BOSS_OBSERVER jams nearby towers and heals nearby allies', () => {
    const state = createSpireRunState(102, { schoolId: 'tinker' });
    state.phase = 'COMBAT';
    const boss = spawnEnemy(state, 'BOSS_OBSERVER', 2000);
    const ally = spawnEnemy(state, 'GRUNT', 1000);
    ally.currentHex = boss.currentHex;
    ally.hp = 500;

    // Mock tower at boss hex to verify jammer aura
    const fakeTower = {
      id: 999,
      coord: boss.currentHex,
      color: 'red' as const,
      tier: 1,
      baseSpeed: 1.0,
      gems: [],
      cooldown: 0,
      targetMode: 'first' as const,
      kills: 0,
      totalDamage: 0,
      shotsFired: 0,
      isLocked: false,
      placedWave: 0,
      isTemporary: false,
      socketedGem: null,
      inlaidGems: [],
      socketedCores: [],
      ruleCoreIds: [],
      elementSockets: [],
      masteryXp: 0,
      masteryLevel: 1,
      level: 1,
      totalKills: 0,
      shotsFiredThisWave: 0,
      damageThisWave: 0,
      auraMult: 1,
      lastShotCrit: false,
      awakeningId: null,
    };
    const normalSpeed = getTowerAttackSpeed(fakeTower as never);
    const jammedSpeed = getTowerAttackSpeed(fakeTower as never, state);
    expect(jammedSpeed).toBeLessThan(normalSpeed);

    boss.healCooldown = 0.05;
    stepCombatTick(state, 0.1);
    expect(ally.hp).toBeGreaterThan(500);
  });

  it('BOSS_PALEASTRAL starts shielded, stuns on shield break, and refreshes shield + rallies allies at 2/3 HP', () => {
    const state = createSpireRunState(103, { schoolId: 'tinker' });
    state.phase = 'COMBAT';
    const boss = spawnEnemy(state, 'BOSS_PALEASTRAL', 1000);
    const ally = spawnEnemy(state, 'GRUNT', 500);
    ally.currentHex = boss.currentHex;

    expect(boss.shieldHp).toBe(300);
    expect(boss.shieldMax).toBe(300);

    // Break starting shield with true damage
    dealDamageToEnemy(state, boss, 350, { sourceTower: null, isTrueDamage: true });
    expect(boss.shieldHp).toBe(0);
    expect(boss.stunRemaining).toBeGreaterThanOrEqual(1.5);
    expect(boss.freezeRemaining).toBe(0);
    expect(boss.vulnRemaining).toBeGreaterThanOrEqual(3.0);

    // Drop below 2/3 HP (from 950 -> 600) to trigger Phase 2 shield refresh + ally rally
    dealDamageToEnemy(state, boss, 350, { sourceTower: null, isTrueDamage: true });
    expect(boss.bossPhase).toBe(2);
    expect(boss.shieldHp).toBe(300);
    expect(ally.rallyTimer).toBeGreaterThanOrEqual(3.5);
  });

  it('BOSS_SHARDMOTHER splits 2 SPLITTER_MINI and grants 15% thin shield every 20% HP lost', () => {
    const state = createSpireRunState(104, { schoolId: 'tinker' });
    state.phase = 'COMBAT';
    const boss = spawnEnemy(state, 'BOSS_SHARDMOTHER', 1000);

    dealDamageToEnemy(state, boss, 250, { sourceTower: null, isTrueDamage: true });
    expect(boss.bossThresholdTriggered).toBe(1);
    expect(boss.shieldHp).toBe(150);
    expect(state.enemies.filter((e) => e.archetype === 'SPLITTER_MINI').length).toBe(2);
  });

  it('BOSS_SUNDIAL cycles between swift stance (phase 1) and armored stance (phase 2, +30 armor) every 4s', () => {
    const state = createSpireRunState(105, { schoolId: 'tinker' });
    state.phase = 'COMBAT';
    const boss = spawnEnemy(state, 'BOSS_SUNDIAL', 2000);
    expect(boss.bossPhase).toBe(1);

    // Advance 4.1s to enter phase 2 (fortified stance)
    boss.aliveTime = 4.0;
    stepCombatTick(state, 0.1);
    expect(boss.bossPhase).toBe(2);

    // Compare damage taken in phase 2 vs phase 1 (phase 2 has +30 armor)
    const hpBeforeP2 = boss.hp;
    dealDamageToEnemy(state, boss, 100, { sourceTower: null });
    const dmgP2 = hpBeforeP2 - boss.hp;

    boss.bossPhase = 1;
    const hpBeforeP1 = boss.hp;
    dealDamageToEnemy(state, boss, 100, { sourceTower: null });
    const dmgP1 = hpBeforeP1 - boss.hp;
    expect(dmgP2).toBeLessThan(dmgP1);
  });

  it('BOSS_KALEIDOSCOPE spawns 2 PHASER phantoms and enters phase 2 overdrive at 50% HP', () => {
    const state = createSpireRunState(106, { schoolId: 'tinker' });
    state.phase = 'COMBAT';
    const boss = spawnEnemy(state, 'BOSS_KALEIDOSCOPE', 2000);

    dealDamageToEnemy(state, boss, 1100, { sourceTower: null, isTrueDamage: true });
    expect(boss.bossPhase).toBe(2);
    expect(state.enemies.filter((e) => e.archetype === 'PHASER').length).toBe(2);
  });
});
