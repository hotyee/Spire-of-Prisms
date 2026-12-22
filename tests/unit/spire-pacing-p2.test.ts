import { describe, expect, it } from 'vitest';
import { generateSpireActGraph, SPIRE_PACING_META } from '../../src/core/spire';
import type { SpirePacingPattern } from '../../src/core/types';

describe('Spire pacing patterns PR-2', () => {
  it('assigns valid pacing patterns and diverse wave shapes across Acts', () => {
    const seen = new Set<SpirePacingPattern>();
    for (let seed = 1; seed <= 10; seed++) {
      for (const act of [1, 2, 3] as const) {
        const graph = generateSpireActGraph(seed, act, 0, 7);
        for (const node of graph) {
          if (node.kind !== 'combat' && node.kind !== 'elite') continue;
          expect(node.pacingPattern).toBeDefined();
          const p = node.pacingPattern!;
          seen.add(p);
          const wave = node.waveDef!;
          expect(wave.summaryTag).toContain(SPIRE_PACING_META[p].label);
          expect(wave.groups.length).toBeGreaterThanOrEqual(2);
          for (const g of wave.groups) {
            expect(g.count).toBeGreaterThanOrEqual(1);
            expect(g.interval).toBeGreaterThan(0);
            expect(g.delay).toBeGreaterThanOrEqual(0);
            expect(g.hpPerUnit).toBeGreaterThanOrEqual(1);
          }

          if (p === 'champion') {
            expect(wave.groups[0]!.count).toBe(1);
            expect(wave.groups[0]!.hpPerUnit).toBeGreaterThan(wave.groups[1]!.hpPerUnit);
          }
          if (p === 'surge') {
            expect(wave.groups[0]!.archetype).toBe(wave.groups[1]!.archetype);
            expect(wave.groups[1]!.delay).toBeGreaterThan(wave.groups[0]!.delay + 2);
          }
        }
      }
    }
    expect(seen.size).toBe(5);
  });

  it('keeps Act 1 F0 gentle (only steady or surge)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const graph = generateSpireActGraph(seed, 1, 0, 7);
      for (const node of graph.filter((n) => n.floor === 0 && n.kind === 'combat')) {
        expect(['steady', 'surge']).toContain(node.pacingPattern);
      }
    }
  });
});
