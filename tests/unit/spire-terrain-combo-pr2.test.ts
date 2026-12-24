import { describe, expect, it } from 'vitest';
import { spawnEnemy } from '../../src/core/combat';
import { hexKey } from '../../src/core/hex';
import { createSpireRunState } from '../../src/core/simulation';
import { stepCombatTick } from '../../src/core/waves';

describe('Spire PR-2: Zero-damage spatial slates (Plan B Sculptor)', () => {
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
