import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ASTROLABE_THEME, MAP_BIOME_THEMES, getMapBiomeTheme } from '../../src/render/theme';

const HEX_RE = /^#[0-9a-f]{6}$/i;

describe('Spire M6-A: Brass Astrolabe theme tokens & Act 1-3 palettes', () => {
  it('defines valid hex tokens in ASTROLABE_THEME', () => {
    expect(ASTROLABE_THEME.id).toBe('brass-astrolabe-stained-glass');
    for (const [k, v] of Object.entries(ASTROLABE_THEME)) {
      if (k === 'id') continue;
      expect(v, `ASTROLABE_THEME.${k}`).toMatch(HEX_RE);
    }
  });

  it('provides distinct valid palettes for spire_act_1, spire_act_2, spire_act_3', () => {
    const ids = ['spire_act_1', 'spire_act_2', 'spire_act_3'] as const;
    const voidTops = new Set<string>();
    const hexFills = new Set<string>();
    for (const id of ids) {
      const theme = getMapBiomeTheme(id);
      expect(theme.id).toBe(id);
      expect(MAP_BIOME_THEMES[id]).toEqual(theme);
      voidTops.add(theme.voidTop);
      hexFills.add(theme.hexFill);
      for (const [k, v] of Object.entries(theme)) {
        if (k === 'id' || k === 'label') continue;
        expect(v, `${id}.${k}`).toMatch(HEX_RE);
      }
    }
    expect(voidTops.size).toBe(3);
    expect(hexFills.size).toBe(3);
  });

  it('documents spire_act_1..3 in docs/art/asset-manifest.yaml', () => {
    const yaml = fs.readFileSync(path.resolve(process.cwd(), 'docs/art/asset-manifest.yaml'), 'utf8');
    expect(yaml).toContain('id: spire_act_1');
    expect(yaml).toContain('id: spire_act_2');
    expect(yaml).toContain('id: spire_act_3');
  });
});
