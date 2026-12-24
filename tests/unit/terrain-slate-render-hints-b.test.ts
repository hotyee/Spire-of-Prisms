import { describe, expect, it } from 'vitest';
import { hexKey } from '../../src/core/hex';
import { createSpireRunState } from '../../src/core/simulation';
import { getTileHoverHint } from '../../src/render/renderer';

describe('Classic Terrain & Spatial Slate Hover Hints (PR-B)', () => {
  it('shows unified hints for lava, mire, and vein across schools, and plain hint for checkpoint', () => {
    const state = createSpireRunState(202, { schoolId: 'sculptor' });
    const c = { q: 5, r: 5 };
    const k = hexKey(c);
    state.tiles[k] = 'empty';

    state.terrain[k] = 'lava';
    expect(getTileHoverHint(state, c)?.label).toContain('每秒灼燒 2.5%');
    expect(getTileHoverHint(state, c)?.label).not.toContain('1.25×');

    state.terrain[k] = 'mire';
    expect(getTileHoverHint(state, c)?.label).toContain('移速 -25%');
    expect(getTileHoverHint(state, c)?.label).not.toContain('0.65×');

    state.terrain[k] = 'vein';
    expect(getTileHoverHint(state, c)?.label).toContain('+8% 攻速');
    expect(getTileHoverHint(state, c)?.label).not.toContain('+30%');

    delete state.terrain[k];
    state.tiles[k] = 'checkpoint';
    expect(getTileHoverHint(state, c)?.label).toContain('純路徑折返點');
  });

  it('shows updated descriptions and Sculptor free-move note for spatial slates', () => {
    const state = createSpireRunState(203, { schoolId: 'sculptor' });
    state.phase = 'PREP';
    const c = { q: 5, r: 5 };
    const k = hexKey(c);
    state.tiles[k] = 'empty';

    state.slates = { [k]: 'slate_repulse' };
    expect(getTileHoverHint(state, c)?.label).toContain('震盪回推板');
    expect(getTileHoverHint(state, c)?.label).toContain('3.5s');
    expect(getTileHoverHint(state, c)?.label).toContain('免費搬移');

    state.slates = { [k]: 'slate_axis' };
    expect(getTileHoverHint(state, c)?.label).toContain('鄰塔共振板');

    state.slates = { [k]: 'slate_stasis' };
    expect(getTileHoverHint(state, c)?.label).toContain('凝時沙漏板');
    expect(getTileHoverHint(state, c)?.label).toContain('+2.0s');

    state.slates = { [k]: 'slate_alchemy' };
    expect(getTileHoverHint(state, c)?.label).toContain('+4G');
  });
});
