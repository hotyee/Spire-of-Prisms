import { describe, expect, it } from 'vitest';
import {
  assertInvariants,
  createSpireRunState,
  expandSpireBoardToAct,
  hashState,
} from '../../src/core/simulation';

describe('Spire 2.0 M9-C: Clean expansion rings', () => {
  it('keeps Act 2/3 expansion rings clean with zero random landmarks', () => {
    const s1 = createSpireRunState(400, { spire2Mode: true, schoolId: 'sculptor' });
    const s2 = createSpireRunState(400, { spire2Mode: true, schoolId: 'sculptor' });
    const beforeKeys = new Set(Object.entries(s1.tiles).filter(([, t]) => t !== 'void').map(([k]) => k));
    expect(expandSpireBoardToAct(s1, 2, 'ring')).toBe(true);
    expect(expandSpireBoardToAct(s2, 2, 'ring')).toBe(true);

    const addedEntries = Object.entries(s1.tiles).filter(([k, t]) => t !== 'void' && !beforeKeys.has(k));
    expect(addedEntries.length).toBeGreaterThan(0);
    expect(addedEntries.every(([, t]) => t === 'empty' || t === 'start' || t === 'goal')).toBe(true);
    expect(hashState(JSON.parse(JSON.stringify(s1)))).toBe(hashState(s1));
    assertInvariants(s1);
  });
});
