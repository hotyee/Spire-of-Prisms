import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONFIG_HASH, ENEMY_META, GEM_COLORS, MAPS } from '../../src/core/data';
import type { EnemyArchetype, GemTier } from '../../src/core/types';
import {
  ENEMY_VISUAL_SPECS,
  GEM_VISUAL_SPECS,
  MAP_BIOME_THEMES,
  OBSERVATORY_THEME,
  SHAKE_PRESETS,
  TIER_VISUAL_PROGRESSION,
  VFX_PALETTE,
  getMapBiomeTheme,
  hexToPixiColor,
} from '../../src/render/theme';
import { PIXI_ENGINE_VERSION } from '../../src/render/textures';

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

describe('M3-A: Art Bible Theme Tokens, Asset Manifest & PixiJS v8 Foundation', () => {
  it('exposes a valid deterministic 8-hex CONFIG_HASH', () => {
    expect(CONFIG_HASH).toMatch(/^[0-9a-f]{8}$/);
  });

  it('locks PixiJS v8 engine dependency cleanly', () => {
    expect(PIXI_ENGINE_VERSION).toMatch(/^8\.\d+\.\d+/);
    expect(OBSERVATORY_THEME.id).toBe('arcane-neon-prism-observatory');
  });

  it('covers all 12 map templates in MAP_BIOME_THEMES with valid hex colors', () => {
    expect(MAPS.length).toBe(12);
    for (const map of MAPS) {
      const theme = MAP_BIOME_THEMES[map.id];
      expect(theme, `Missing biome theme for ${map.id}`).toBeDefined();
      expect(getMapBiomeTheme(map.id)).toEqual(theme);
      for (const [k, v] of Object.entries(theme!)) {
        if (k === 'id' || k === 'label') continue;
        expect(v, `${map.id}.${k} must be #rrggbb`).toMatch(HEX_COLOR_RE);
        const numeric = hexToPixiColor(v);
        expect(numeric).toBeGreaterThanOrEqual(0);
        expect(numeric).toBeLessThanOrEqual(0xffffff);
      }
    }
    // Fallback to map_1_vein for unknown IDs
    expect(getMapBiomeTheme('unknown_map_id').id).toBe('map_1_vein');
  });

  it('covers all 5 gem colors and strictly progressive T1-T7 visual tiers', () => {
    for (const color of GEM_COLORS) {
      const spec = GEM_VISUAL_SPECS[color];
      expect(spec, `Missing gem visual spec for ${color}`).toBeDefined();
      expect(spec.coreHex).toMatch(HEX_COLOR_RE);
      expect(spec.midHex).toMatch(HEX_COLOR_RE);
      expect(spec.deepHex).toMatch(HEX_COLOR_RE);
      expect(spec.highlightHex).toMatch(HEX_COLOR_RE);
      expect(spec.glowHex).toMatch(HEX_COLOR_RE);
      expect(spec.beamCoreHex).toMatch(HEX_COLOR_RE);
      expect(spec.beamOuterHex).toMatch(HEX_COLOR_RE);
      expect(spec.facetSides).toBeGreaterThanOrEqual(4);
    }

    const tiers: GemTier[] = [1, 2, 3, 4, 5, 6, 7];
    let prevScale = 0;
    let prevGlow = 0;
    for (const tier of tiers) {
      const prog = TIER_VISUAL_PROGRESSION[tier];
      expect(prog.tier).toBe(tier);
      expect(prog.crystalScale).toBeGreaterThan(prevScale);
      expect(prog.glowAlpha).toBeGreaterThan(prevGlow);
      expect(prog.hasDoubleSockets).toBe(tier >= 3);
      prevScale = prog.crystalScale;
      prevGlow = prog.glowAlpha;
    }
  });

  it('covers all 25 enemy & boss archetypes with distinct palettes and Boss 3 phase palette', () => {
    const archetypes = Object.keys(ENEMY_META) as EnemyArchetype[];
    expect(archetypes.length).toBe(25);
    const silhouettes = new Set<string>();
    for (const arch of archetypes) {
      const spec = ENEMY_VISUAL_SPECS[arch];
      expect(spec, `Missing enemy visual spec for ${arch}`).toBeDefined();
      expect(spec.bodyHex).toMatch(HEX_COLOR_RE);
      expect(spec.rimHex).toMatch(HEX_COLOR_RE);
      expect(spec.coreHex).toMatch(HEX_COLOR_RE);
      expect(spec.glowHex).toMatch(HEX_COLOR_RE);
      expect(spec.radiusScale).toBeGreaterThan(0.5);
      silhouettes.add(spec.silhouette);
    }
    expect(silhouettes.size).toBeGreaterThanOrEqual(11);
    expect(ENEMY_VISUAL_SPECS.BOSS_PRISMDEVOURER.phaseColors).toHaveLength(3);
    expect(VFX_PALETTE.prismRainbow).toHaveLength(5);
    expect(SHAKE_PRESETS.bossPhase.amplitudePx).toBeGreaterThan(SHAKE_PRESETS.crit.amplitudePx);
  });

  it('maintains complete docs/art/asset-manifest.yaml covering all maps, gems, enemies, and provenance', () => {
    const manifestPath = path.resolve(process.cwd(), 'docs/art/asset-manifest.yaml');
    const specPath = path.resolve(process.cwd(), 'docs/specs/m3-visual-and-audio.md');
    expect(fs.existsSync(manifestPath)).toBe(true);
    expect(fs.existsSync(specPath)).toBe(true);

    const yaml = fs.readFileSync(manifestPath, 'utf8');
    expect(yaml).toContain('schemaVersion: 1');
    expect(yaml).toContain('lockedBalanceConfigHash: "3e4b4752"');
    expect(yaml).toContain('licenseDefault: original-procedural-cc0');
    expect(yaml).toContain('totalCount: 35');

    for (const map of MAPS) {
      expect(yaml, `asset-manifest.yaml missing map ${map.id}`).toContain(`id: ${map.id}`);
    }
    for (const color of GEM_COLORS) {
      expect(yaml, `asset-manifest.yaml missing gem color ${color}`).toContain(color);
    }
    for (const arch of Object.keys(ENEMY_META)) {
      expect(yaml, `asset-manifest.yaml missing enemy ${arch}`).toContain(`id: ${arch}`);
    }
  });
});
