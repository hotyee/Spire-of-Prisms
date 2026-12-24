import { describe, expect, it } from 'vitest';
import {
  getTowerRefractionTintHex,
  getTowerRefractionVisualSpec,
  REFRACTION_VISUAL_SPECS,
  type ActiveRefractionFormId,
} from '../../src/render/theme';
import type { GemTier } from '../../src/core/types';

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

describe('refraction crystal visuals (threshold-gated)', () => {
  it('defines valid #RRGGBB palettes for all 4 optical refraction forms', () => {
    const ids: ActiveRefractionFormId[] = [
      'orange_flare',
      'green_blight',
      'purple_shatter',
      'white_prism',
    ];
    for (const id of ids) {
      const spec = REFRACTION_VISUAL_SPECS[id];
      expect(spec.id).toBe(id);
      expect(spec.coreHex).toMatch(HEX_RE);
      expect(spec.highlightHex).toMatch(HEX_RE);
      expect(spec.midHex).toMatch(HEX_RE);
      expect(spec.deepHex).toMatch(HEX_RE);
      expect(spec.glowHex).toMatch(HEX_RE);
      expect(spec.pedestalTrimHex).toMatch(HEX_RE);
      expect(spec.facetSides).toBeGreaterThanOrEqual(6);
    }
  });

  it('returns null for unsocketed or same-color-socketed towers across all tiers', () => {
    for (const tier of [1, 2, 3, 4, 5, 6, 7] as GemTier[]) {
      expect(getTowerRefractionVisualSpec('red', [], tier)).toBeNull();
      expect(getTowerRefractionVisualSpec('red', ['red'], tier)).toBeNull();
      expect(getTowerRefractionTintHex('blue', ['blue', 'blue'], tier)).toBeNull();
    }
  });

  it('keeps cross-color T1 and T2 towers in primary color until refraction threshold (T3+)', () => {
    for (const tier of [1, 2] as GemTier[]) {
      expect(getTowerRefractionVisualSpec('red', ['yellow'], tier)).toBeNull();
      expect(getTowerRefractionVisualSpec('blue', ['yellow'], tier)).toBeNull();
      expect(getTowerRefractionVisualSpec('red', ['blue'], tier)).toBeNull();
      expect(getTowerRefractionVisualSpec('red', ['yellow', 'blue'], tier)).toBeNull();
      expect(getTowerRefractionTintHex('red', ['yellow'], tier)).toBeNull();
    }
  });

  it('switches to orange, green, or purple at T3+ and only switches to white_prism at T4+', () => {
    expect(getTowerRefractionVisualSpec('red', ['yellow'], 3)?.id).toBe('orange_flare');
    expect(getTowerRefractionVisualSpec('blue', ['yellow'], 3)?.id).toBe('green_blight');
    expect(getTowerRefractionVisualSpec('red', ['blue'], 3)?.id).toBe('purple_shatter');
    expect(getTowerRefractionTintHex('red', ['yellow'], 3)).toBe('#fb923c');
    expect(getTowerRefractionTintHex('blue', ['yellow'], 3)).toBe('#4ade80');
    expect(getTowerRefractionTintHex('red', ['blue'], 3)).toBe('#c084fc');

    // T3 with all 3 primaries matches resolveRefractionForm -> orange_flare (not white_prism)
    expect(getTowerRefractionVisualSpec('red', ['yellow', 'blue'], 3)?.id).toBe('orange_flare');

    // T4+ with all 3 primaries transforms into white_prism
    const white = getTowerRefractionVisualSpec('red', ['yellow', 'blue'], 4);
    expect(white?.id).toBe('white_prism');
    expect(white?.coreHex).toBe('#ffffff');
    expect(white?.glowHex).toBe('#f8fafc');
    expect(getTowerRefractionTintHex('blue', ['red', 'yellow'], 5)).toBe('#f8fafc');
  });
});
