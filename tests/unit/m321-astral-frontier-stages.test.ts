import { describe, expect, it } from 'vitest';
import { MAPS, MAPS_BY_ID } from '../../src/core/data';
import { assertInvariants } from '../../src/core/invariants';
import { createRunState } from '../../src/core/simulation';
import { MAP_BIOME_THEMES } from '../../src/render/theme';

describe('M3.21: Chapter 2 Astral Frontier (Stages 8-12 Topology, Biomes & Stage-Themed Waves)', () => {
  const CH2_IDS = [
    'stage_8_mirror_hall',
    'stage_9_star_plateaus',
    'stage_10_frost_choke',
    'stage_11_void_warps',
    'stage_12_astral_ring',
  ] as const;

  it('registers all 12 sequential stages with valid paths, invariants, and bespoke biome palettes', () => {
    expect(MAPS.length).toBe(12);
    for (let i = 0; i < MAPS.length; i++) {
      expect(MAPS[i]!.stageNumber).toBe(i + 1);
    }

    for (const id of CH2_IDS) {
      const map = MAPS_BY_ID[id];
      expect(map, `Missing stage ${id}`).toBeDefined();
      expect(MAP_BIOME_THEMES[id], `Missing biome theme for ${id}`).toBeDefined();

      const s = createRunState(3210 + map!.stageNumber, { mapId: id });
      expect(s.path.length).toBeGreaterThanOrEqual(14);
      assertInvariants(s);
    }
  });

  it('applies distinct topological features and pure stage-themed wave overrides across Stage 8-12', () => {
    const s8 = MAPS_BY_ID['stage_8_mirror_hall']!;
    expect(s8.checkpoints.length).toBe(3);
    expect(s8.waves.length).toBe(25);
    expect(s8.waves[7]!.groups).toHaveLength(1);
    expect(s8.waves[7]!.groups[0]!.archetype).toBe('BERSERKER');

    const s9 = MAPS_BY_ID['stage_9_star_plateaus']!;
    expect(s9.plateaus?.length ?? 0).toBeGreaterThanOrEqual(12);
    expect(s9.waves[11]!.groups[0]!.archetype).toBe('JAMMER');

    const s10 = MAPS_BY_ID['stage_10_frost_choke']!;
    expect(s10.waves.length).toBe(30);
    const iceCount = Object.values(s10.terrain ?? {}).filter((t) => t === 'ice_slide').length;
    expect(iceCount).toBeGreaterThanOrEqual(8);
    expect(s10.waves[12]!.groups[0]!.archetype).toBe('CHARGER');

    const s11 = MAPS_BY_ID['stage_11_void_warps']!;
    expect(s11.warpPair).toBeDefined();
    expect(s11.waves[10]!.groups[0]!.archetype).toBe('AEGIS');
    expect(s11.waves[21]!.groups[0]!.archetype).toBe('HEALER');

    const s12 = MAPS_BY_ID['stage_12_astral_ring']!;
    expect(s12.checkpoints.length).toBe(4);
    expect(s12.waves.length).toBe(30);
    const s12State = createRunState(3212, { mapId: 'stage_12_astral_ring' });
    const prismCount = Object.values(s12State.tiles).filter((t) => t === 'ancient_prism').length;
    expect(prismCount).toBe(2);
    expect(s12.waves[17]!.groups[0]!.archetype).toBe('UNSTOPPABLE');
  });
});
