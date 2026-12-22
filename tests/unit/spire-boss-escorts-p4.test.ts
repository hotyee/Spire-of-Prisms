import { describe, expect, it } from 'vitest';
import { generateSpireActGraph } from '../../src/core/simulation';
import { SPIRE_ENCOUNTERS } from '../../src/data/spire-encounters-schema';

describe('Spire Boss escort rotation PR-4', () => {
  it('rotates multiple escort archetypes across seeds for every Act Boss and includes phase hints', () => {
    for (const act of [1, 2, 3] as const) {
      const seenEscorts = new Set<string>();
      const pool = SPIRE_ENCOUNTERS.bosses[String(act) as '1' | '2' | '3'];
      for (let seed = 1; seed <= 30; seed++) {
        const graph = generateSpireActGraph(seed, act, 0, 7);
        const bossNode = graph.find((n) => n.kind === 'boss')!;
        expect(bossNode).toBeDefined();
        const bossArch = bossNode.enemyArchetypes?.[0];
        const meta = pool.find((b) => b.archetype === bossArch)!;
        expect(meta).toBeDefined();
        expect(bossNode.waveDef?.summaryTag).toContain(meta.phaseHint);
        const escort = bossNode.enemyArchetypes?.[1];
        expect(escort).toBeDefined();
        expect(meta.escorts).toContain(escort);
        expect(bossNode.waveDef?.groups.some((g) => g.archetype === escort)).toBe(true);
        seenEscorts.add(escort!);
      }
      expect(seenEscorts.size).toBeGreaterThanOrEqual(2);
    }
  });
});
