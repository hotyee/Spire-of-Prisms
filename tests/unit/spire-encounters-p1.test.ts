import { describe, expect, it } from 'vitest';
import { ENEMY_META } from '../../src/core/data';
import { generateSpireActGraph } from '../../src/core/simulation';
import { SPIRE_ENCOUNTERS } from '../../src/data/spire-encounters-schema';

describe('Spire encounters PR-1 (data-driven, 3-enemy legions, floor gating)', () => {
  it('loads 18 validated legion templates including 3-enemy formations', () => {
    expect(SPIRE_ENCOUNTERS.legions.length).toBeGreaterThanOrEqual(18);
    expect(SPIRE_ENCOUNTERS.legions.some((l) => l.archetypes.length === 3)).toBe(true);
  });

  it('emits all 3 archetypes in waveDef.groups for 3-enemy legions', () => {
    const graph = generateSpireActGraph(42, 2, 0, 7);
    const threeEnemyNodes = graph.filter(
      (n) => (n.enemyArchetypes?.length ?? 0) === 3 && n.waveDef,
    );
    for (const node of threeEnemyNodes) {
      expect(node.waveDef!.groups.length).toBeGreaterThanOrEqual(3);
      const uniqueArchetypes = Array.from(new Set(node.waveDef!.groups.map((g) => g.archetype)));
      for (const arch of node.enemyArchetypes!) {
        expect(uniqueArchetypes).toContain(arch);
      }
      if (!node.waveDef!.isElite && !node.affixes?.includes('fortified_boss')) {
        expect(uniqueArchetypes).toEqual(node.enemyArchetypes);
      }
    }
    // Verify across several seeds that at least one 3-enemy legion actually spawns
    let sawThree = threeEnemyNodes.length > 0;
    for (let seed = 1; seed <= 12 && !sawThree; seed++) {
      const g = generateSpireActGraph(seed, 2, 0, 7);
      if (g.some((n) => (n.enemyArchetypes?.length ?? 0) === 3 && (n.waveDef?.groups.length ?? 0) >= 3)) {
        sawThree = true;
      }
    }
    expect(sawThree).toBe(true);
  });

  it('gates advanced mechanic legions inside Act 1 (no F0 AEGIS/REGEN/BERSERKER)', () => {
    const restricted = new Set(['AEGIS', 'REGEN', 'BERSERKER', 'PHASER', 'UNSTOPPABLE', 'JAMMER']);
    for (let seed = 1; seed <= 15; seed++) {
      const g = generateSpireActGraph(seed, 1, 0, 7);
      for (const node of g.filter((n) => n.floor === 0 && n.kind === 'combat')) {
        for (const arch of node.enemyArchetypes ?? []) {
          expect(restricted.has(arch)).toBe(false);
        }
      }
    }
  });

  it('keeps Act 1-3 enemy tips aligned with Spire 2.0 three-primary refraction language', () => {
    expect(ENEMY_META.JUGGER.tip).toContain('紅＋藍');
    expect(ENEMY_META.JUGGER.tip).not.toContain('怕紫破甲');
    expect(ENEMY_META.SWARM.tip).not.toContain('綠毒池');
    expect(ENEMY_META.JAMMER.tip).not.toContain('紫塔超遠程');
  });
});
