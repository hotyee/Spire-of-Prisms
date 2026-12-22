import { describe, expect, it } from 'vitest';
import { hexKey } from '../../src/core/hex';
import { createSpireRunState } from '../../src/core/simulation';
import { FUSED_TERRAIN_META } from '../../src/core/spire2-world';
import { getTileHoverHint } from '../../src/render/renderer';

describe('Terrain, Slate & Fused Hover Hints (PR-B)', () => {
  it('shows accurate hover hints for all 3 fused terrains', () => {
    const state = createSpireRunState(201, { schoolId: 'sculptor' });
    const coord = { q: 5, r: 5 };
    const k = hexKey(coord);
    state.tiles[k] = 'empty';
    state.terrain[k] = 'lava';

    for (const kind of ['magma_core', 'stasis_bog', 'steam_vent'] as const) {
      state.fusedTerrain = { [k]: kind };
      const hint = getTileHoverHint(state, coord);
      expect(hint).not.toBeNull();
      expect(hint!.label).toContain(FUSED_TERRAIN_META[kind].name);
      expect(hint!.label).toContain(FUSED_TERRAIN_META[kind].summary);
      expect(hint!.label).toContain('融合');
    }
  });

  it('shows Sculptor-specific hints for lava, mire, and vein, and plain hint for checkpoint', () => {
    const state = createSpireRunState(202, { schoolId: 'sculptor' });
    const c = { q: 5, r: 5 };
    const k = hexKey(c);
    state.tiles[k] = 'empty';

    state.terrain[k] = 'lava';
    expect(getTileHoverHint(state, c)?.label).toContain('1.25×');
    expect(getTileHoverHint(state, c)?.label).toContain('星核岩漿');

    state.terrain[k] = 'mire';
    expect(getTileHoverHint(state, c)?.label).toContain('0.65×');
    expect(getTileHoverHint(state, c)?.label).toContain('時滯沼澤');

    state.terrain[k] = 'vein';
    expect(getTileHoverHint(state, c)?.label).toContain('+30%');

    delete state.terrain[k];
    state.tiles[k] = 'checkpoint';
    expect(getTileHoverHint(state, c)?.label).toContain('純路徑折返點');
  });

  it('shows updated descriptions for slate_rift_amp, slate_axis, slate_catalyze, and slate_alchemy', () => {
    const state = createSpireRunState(203, { schoolId: 'sculptor' });
    const c = { q: 5, r: 5 };
    const k = hexKey(c);
    state.tiles[k] = 'empty';

    state.slates = { [k]: 'slate_rift_amp' };
    expect(getTileHoverHint(state, c)?.label).toContain('裂谷倍增');
    expect(getTileHoverHint(state, c)?.label).toContain('上限 6');

    state.slates = { [k]: 'slate_axis' };
    expect(getTileHoverHint(state, c)?.label).toContain('折光樞紐');

    state.slates = { [k]: 'slate_catalyze' };
    expect(getTileHoverHint(state, c)?.label).toContain('40%');
    expect(getTileHoverHint(state, c)?.label).toContain('2.5s');

    state.slates = { [k]: 'slate_alchemy' };
    expect(getTileHoverHint(state, c)?.label).toContain('+4G');
  });
});
