import { describe, expect, it } from 'vitest';
import { dealDamageToEnemy, spawnEnemy } from '../../src/core/combat';
import { createSpireRunState, FIXED_DT, generateSpireActGraph, selectSpireNode, startWave } from '../../src/core/simulation';
import { stepCombatTick } from '../../src/core/waves';
import { SPIRE_ENCOUNTERS } from '../../src/data/spire-encounters-schema';
import type { SpireAffixId } from '../../src/core/types';

const BEHAVIOR_AFFIXES = new Set<SpireAffixId>([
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

describe('Spire encounter overhaul (Step 3A)', () => {
  it('differentiates pacing patterns with sharper intervals, delays, and champion HP', () => {
    let sawSurge = false;
    let sawChampion = false;
    let sawVanguard = false;
    let sawFlank = false;

    for (let seed = 1; seed <= 20; seed++) {
      for (const act of [1, 2, 3] as const) {
        const graph = generateSpireActGraph(seed, act, 0, 7);
        for (const n of graph) {
          if (n.kind !== 'combat' && n.kind !== 'elite') continue;
          const wave = n.waveDef!;
          if (n.pacingPattern === 'surge') {
            sawSurge = true;
            expect(wave.groups[0]!.interval).toBeLessThanOrEqual(0.35);
            expect(wave.groups[1]!.interval).toBeLessThanOrEqual(0.35);
          } else if (n.pacingPattern === 'champion') {
            sawChampion = true;
            expect(wave.groups[0]!.count).toBe(1);
            expect(wave.groups[0]!.hpPerUnit).toBeGreaterThanOrEqual(Math.floor(wave.groups[1]!.hpPerUnit * 2.2));
          } else if (n.pacingPattern === 'vanguard') {
            sawVanguard = true;
            // First secondary group starts close behind the vanguard primary group
            expect(wave.groups[1]!.delay).toBeLessThanOrEqual(1.0);
          } else if (n.pacingPattern === 'flank') {
            sawFlank = true;
            expect(wave.groups[1]!.interval).toBeLessThanOrEqual(0.48);
          }
        }
      }
    }

    expect(sawSurge).toBe(true);
    expect(sawChampion).toBe(true);
    expect(sawVanguard).toBe(true);
    expect(sawFlank).toBe(true);
  });

  it('spawns elite commanders in Act 1 and dual commanders in Acts 2-3', () => {
    for (const act of [1, 2, 3] as const) {
      let checked = false;
      for (let seed = 1; seed <= 10 && !checked; seed++) {
        const graph = generateSpireActGraph(seed, act, 0, 7);
        const elite = graph.find((n) => n.kind === 'elite' && n.waveDef && !n.affixes?.includes('fortified_boss'));
        if (!elite) continue;
        checked = true;
        const groups = elite.waveDef!.groups;
        const heralds = groups.filter((g) => g.archetype === 'HERALD');
        const chanters = groups.filter((g) => g.archetype === 'CHANTER');

        if (act === 1) {
          expect(heralds.length).toBeGreaterThanOrEqual(1);
          const leader = groups[groups.length - 1]!;
          expect(leader.archetype).toBe('HERALD');
          expect(leader.count).toBe(1);
          expect(leader.hpPerUnit).toBeGreaterThan(groups[0]!.hpPerUnit * 1.15);
        } else if (act === 2) {
          expect(heralds.length).toBeGreaterThanOrEqual(1);
          expect(chanters.length).toBeGreaterThanOrEqual(1);
          expect(groups[groups.length - 1]!.archetype).toBe('CHANTER');
          expect(groups[groups.length - 2]!.archetype).toBe('HERALD');
        } else {
          expect(heralds.length).toBeGreaterThanOrEqual(2);
          expect(groups[groups.length - 1]!.archetype).toBe('HERALD');
          expect(groups[groups.length - 2]!.archetype).toBe('HERALD');
        }
      }
      expect(checked).toBe(true);
    }
  });

  it('fixes rally for non-elites on id%3===0 (skipping SPLITTER_MINI) and rebalances rich affix', () => {
    expect(SPIRE_ENCOUNTERS.affixes.rich).toMatchObject({ hpMult: 1.2, armorBonus: 12, goldMult: 1.4 });

    const state = createSpireRunState(404, { schoolId: 'tinker' });
    state.spire!.activeAffixes = ['rally'];
    const e1 = spawnEnemy(state, 'GRUNT', 100);
    const e2 = spawnEnemy(state, 'GRUNT', 100);
    const e3 = spawnEnemy(state, 'GRUNT', 100);
    const ally = spawnEnemy(state, 'GRUNT', 100);

    // Pick whichever non-mini grunt has id % 3 === 0 vs !== 0
    const nonTrigger = [e1, e2, e3].find((e) => e.id % 3 !== 0)!;
    const trigger = [e1, e2, e3].find((e) => e.id % 3 === 0)!;
    ally.currentHex = { ...nonTrigger.currentHex };
    dealDamageToEnemy(state, nonTrigger, 500, { sourceTower: null, isTrueDamage: true });
    expect(ally.rallyTimer ?? 0).toBe(0);

    ally.currentHex = { ...trigger.currentHex };
    dealDamageToEnemy(state, trigger, 500, { sourceTower: null, isTrueDamage: true });
    expect(ally.rallyTimer).toBeCloseTo(1.2, 4);

    // SPLITTER_MINI with id % 3 === 0 must NOT trigger rally
    const ally2 = spawnEnemy(state, 'GRUNT', 100);
    let mini = spawnEnemy(state, 'SPLITTER_MINI', 50);
    for (let i = 0; i < 3 && mini.id % 3 !== 0; i++) {
      mini = spawnEnemy(state, 'SPLITTER_MINI', 50);
    }
    expect(mini.id % 3).toBe(0);
    ally2.currentHex = { ...mini.currentHex };
    dealDamageToEnemy(state, mini, 500, { sourceTower: null, isTrueDamage: true });
    expect(ally2.rallyTimer ?? 0).toBe(0);
  });

  it('clusters synchronized spawns into 3-unit volleys (0.08s apart) and skips bosses', () => {
    const state = createSpireRunState(505, { schoolId: 'tinker' });
    const first = state.spire!.graph.find((n) => n.floor === 0 && n.kind === 'combat')!;
    expect(selectSpireNode(state, first.id)).toBe(true);
    state.spire!.activeAffixes = ['synchronized'];
    state.phase = 'PREP';
    expect(startWave(state)).toBe(true);

    const primaryArch = first.waveDef!.groups[0]!.archetype;
    const primaryTimes = state.spawnQueue
      .filter((s) => s.archetype === primaryArch)
      .map((s) => s.time)
      .sort((a, b) => a - b);
    expect(primaryTimes.length).toBeGreaterThanOrEqual(6);
    expect(primaryTimes[1]! - primaryTimes[0]!).toBeCloseTo(0.08, 4);
    expect(primaryTimes[2]! - primaryTimes[1]!).toBeCloseTo(0.08, 4);
    expect(primaryTimes[3]! - primaryTimes[2]!).toBeGreaterThan(0.5);

    // Boss wave ignores synchronized volley clustering
    const bState = createSpireRunState(506, { schoolId: 'tinker' });
    const boss = bState.spire!.graph.find((n) => n.kind === 'boss')!;
    const bossWave = boss.waveDef!;
    bState.spire!.activeNodeId = boss.id;
    bState.wave = bossWave.waveNumber;
    bState.map = {
      ...bState.map,
      waves: Array.from({ length: Math.max(bState.map.waves.length, bossWave.waveNumber) }, (_, idx) =>
        idx === bossWave.waveNumber - 1 ? bossWave : bState.map.waves[idx] ?? bossWave,
      ),
    };
    bState.spire!.activeAffixes = ['synchronized'];
    bState.phase = 'PREP';
    expect(startWave(bState)).toBe(true);
    const escortArch = bossWave.groups[0]!.archetype;
    const escortTimes = bState.spawnQueue
      .filter((s) => s.archetype === escortArch)
      .map((s) => s.time)
      .sort((a, b) => a - b);
    expect(escortTimes[1]! - escortTimes[0]!).toBeGreaterThan(0.3);
  });

  it('adds +1 leak HP damage under heavy_leak on non-boss waves only', () => {
    const state = createSpireRunState(606, { schoolId: 'tinker' });
    const combat = state.spire!.graph.find((n) => n.floor === 0 && n.kind === 'combat')!;
    expect(selectSpireNode(state, combat.id)).toBe(true);
    state.spire!.activeAffixes = ['heavy_leak'];
    state.phase = 'COMBAT';
    state.spawnQueue = [];
    const startHp = state.hp;
    const grunt = spawnEnemy(state, 'GRUNT', 100);
    grunt.pathIndex = grunt.path.length;
    stepCombatTick(state, FIXED_DT);
    // GRUNT leakCost (1) + heavy_leak (1) = 2
    expect(state.hp).toBe(startHp - 2);

    const bState = createSpireRunState(607, { schoolId: 'tinker' });
    const boss = bState.spire!.graph.find((n) => n.kind === 'boss')!;
    const bossWave = boss.waveDef!;
    bState.spire!.activeNodeId = boss.id;
    bState.wave = bossWave.waveNumber;
    bState.map = {
      ...bState.map,
      waves: Array.from({ length: Math.max(bState.map.waves.length, bossWave.waveNumber) }, (_, idx) =>
        idx === bossWave.waveNumber - 1 ? bossWave : bState.map.waves[idx] ?? bossWave,
      ),
    };
    bState.spire!.activeAffixes = ['heavy_leak'];
    bState.phase = 'COMBAT';
    bState.spawnQueue = [];
    const bStartHp = bState.hp;
    const escort = spawnEnemy(bState, 'GRUNT', 100);
    escort.pathIndex = escort.path.length;
    stepCombatTick(bState, FIXED_DT);
    // Boss wave non-boss leak stays 1
    expect(bState.hp).toBe(bStartHp - 1);
  });

  it('gives Act 2-3 elites 2 distinct affixes with at least 1 behavior affix', () => {
    for (let seed = 1; seed <= 25; seed++) {
      for (const act of [2, 3] as const) {
        const graph = generateSpireActGraph(seed, act, 0, 7);
        for (const n of graph.filter((x) => x.kind === 'elite')) {
          const affixes = n.affixes ?? [];
          expect(affixes.length).toBe(2);
          expect(new Set(affixes).size).toBe(2);
          expect(affixes.some((a) => BEHAVIOR_AFFIXES.has(a))).toBe(true);
        }
      }
    }
  });

  it('unlocks Act 1 counter-enemies by F3 and provides 3-archetype mixed normal legions in Acts 2-3', () => {
    const act1F3Ids = new Set(
      SPIRE_ENCOUNTERS.legions.filter((l) => l.minAct === 1 && l.minFloor <= 2 && !l.isElitePool).map((l) => l.id),
    );
    expect(act1F3Ids.has('aegis_swarm')).toBe(true);
    expect(act1F3Ids.has('regen_line')).toBe(true);
    expect(act1F3Ids.has('chanter_aegis')).toBe(true);

    const act2NormalThree = SPIRE_ENCOUNTERS.legions.filter(
      (l) => l.minAct === 2 && !l.isElitePool && l.archetypes.length === 3,
    );
    const act3NormalThree = SPIRE_ENCOUNTERS.legions.filter(
      (l) => l.minAct === 3 && !l.isElitePool && l.archetypes.length === 3,
    );
    expect(act2NormalThree.length).toBeGreaterThanOrEqual(4);
    expect(act3NormalThree.length).toBeGreaterThanOrEqual(2);
  });
});
