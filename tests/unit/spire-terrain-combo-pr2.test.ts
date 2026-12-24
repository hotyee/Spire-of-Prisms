import { describe, expect, it } from 'vitest';
import { spawnEnemy } from '../../src/core/combat';
import { hexKey } from '../../src/core/hex';
import { applySculptorHexStepDamage, isModifiedTerrainHex } from '../../src/core/schools';
import { createSpireRunState } from '../../src/core/simulation';
import { stepCombatTick } from '../../src/core/waves';

describe('Spire PR-2: Zero-damage decoupling for terrain & spatial slates (Plan B Sculptor)', () => {
  it('excludes pure checkpoints and decoupled terrain hexes from step damage', () => {
    const s = createSpireRunState(201, { schoolId: 'sculptor' });
    const cp = { q: 5, r: 5 };
    s.tiles[hexKey(cp)] = 'checkpoint';
    expect(isModifiedTerrainHex(s, cp)).toBe(false);
    const e = spawnEnemy(s, 'GRUNT', 1000);
    expect(applySculptorHexStepDamage(s, e, cp)).toBe(0);
  });

  it('returns 0 step damage for lava, mire, vein, and fused terrains after decoupling', () => {
    const s = createSpireRunState(202, { schoolId: 'sculptor' });
    const h = { q: 5, r: 5 };
    for (const kind of ['lava', 'mire', 'vein'] as const) {
      const e = spawnEnemy(s, 'GRUNT', 1000);
      s.terrain[hexKey(h)] = kind;
      expect(applySculptorHexStepDamage(s, e, h)).toBe(0);
      expect(e.hp).toBe(1000);
    }

    s.terrain[hexKey(h)] = 'lava';
    s.fusedTerrain = { [hexKey(h)]: 'magma_core' };
    const eFused = spawnEnemy(s, 'JUGGER', 1000);
    expect(applySculptorHexStepDamage(s, eFused, h)).toBe(0);
    expect(eFused.hp).toBe(1000);
  });

  it('applies slate_stasis and Plan B spatial imbalance with zero direct damage', () => {
    const s = createSpireRunState(204, { schoolId: 'sculptor' });
    s.phase = 'COMBAT';
    const e = spawnEnemy(s, 'GRUNT', 2000);
    const h = e.currentHex;
    s.slates = {
      [hexKey(h)]: 'slate_stasis',
    };
    e.vulnRemaining = 2.0;

    const hpBefore = e.hp;
    stepCombatTick(s, 0.05);
    expect(e.hp).toBe(hpBefore);
    expect(e.vulnRemaining ?? 0).toBeGreaterThanOrEqual(3.9);
    expect(e.spatialImbalanceRemaining ?? 0).toBeGreaterThan(3.5);
    expect(s.visualEvents.some((v) => v.kind === 'ring')).toBe(true);
  });
});
