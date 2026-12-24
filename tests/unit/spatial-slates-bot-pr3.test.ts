import { describe, expect, it } from 'vitest';
import { hexKey, hexNeighbors } from '../../src/core/hex';
import { createSpireRunState, createTerraformCard } from '../../src/core/simulation';
import type { Tower } from '../../src/core/types';
import {
  chooseBestAltarSlateCoord,
  chooseBestPathSlateCoord,
  chooseBestTerraformCoord,
} from '../bots/strategies/base';
import { sculptorStrategy } from '../bots/strategies/sculptor';

function makeTower(
  id: number,
  coord: { q: number; r: number },
  color: Tower['color'] = 'red',
  tier: Tower['tier'] = 2,
  elementSockets: Tower['elementSockets'] = [],
): Tower {
  return {
    id,
    coord,
    color,
    tier,
    overcharge: 0,
    elementSockets,
    awakeningId: null,
    masteryLevel: 0,
    ruleCoreIds: [],
    targeting: 'first',
    pinnedDir: null,
    pinnedHex: null,
    cooldown: 0,
    mergeHasteBonus: 0,
    totalDamage: 0,
    kills: 0,
    lastFireAngle: 0,
    lastFireTime: -99,
  };
}

describe('Smart Spatial Slate Bot & Sculptor Relocation (PR-3)', () => {
  it('places slate_bend strictly on a turn hex and returns null on a straight path', () => {
    const s = createSpireRunState(6101, { schoolId: 'tinker' });
    const t = makeTower(1, { q: 10, r: 9 }, 'red', 3);
    s.towers.push(t);
    s.tiles[hexKey(t.coord)] = 'tower';

    // Straight path: no turns
    s.path = [
      { q: 8, r: 10 },
      { q: 9, r: 10 },
      { q: 10, r: 10 },
      { q: 11, r: 10 },
      { q: 12, r: 10 },
    ];
    expect(chooseBestPathSlateCoord(s, 'slate_bend', () => true)).toBeNull();

    // Path with a 60°/120° corner at { q: 10, r: 10 }
    s.path = [
      { q: 8, r: 10 },
      { q: 9, r: 10 },
      { q: 10, r: 10 },
      { q: 10, r: 11 },
      { q: 10, r: 12 },
    ];
    expect(chooseBestPathSlateCoord(s, 'slate_bend', () => true)).toEqual({ q: 10, r: 10 });
  });

  it('places slate_solo on an isolated tower and slate_purity on a pure mono-color tower', () => {
    const s = createSpireRunState(6102, { schoolId: 'tinker' });
    const tMixedA = makeTower(1, { q: 9, r: 10 }, 'red', 3, [{ color: 'blue', tier: 1 }]);
    const tMixedB = makeTower(2, { q: 10, r: 10 }, 'red', 3, [{ color: 'green', tier: 1 }]);
    const tPureIso = makeTower(3, { q: 12, r: 9 }, 'blue', 2, [{ color: 'blue', tier: 2 }]);
    s.towers.push(tMixedA, tMixedB, tPureIso);
    for (const t of s.towers) s.tiles[hexKey(t.coord)] = 'tower';

    expect(chooseBestAltarSlateCoord(s, 'slate_solo', () => true)).toEqual(tPureIso.coord);
    expect(chooseBestAltarSlateCoord(s, 'slate_purity', () => true)).toEqual(tPureIso.coord);

    // Waiting before towers exist returns null (does not waste card on empty hex)
    const empty = createSpireRunState(6103, { schoolId: 'sculptor' });
    const altarCard = createTerraformCard(empty, 'slate', { slateId: 'slate_solo' });
    empty.spire!.terraformHand.push(altarCard);
    expect(chooseBestTerraformCoord(empty, altarCard)).toBeNull();
  });

  it('Sculptor bot uses MOVE_SLATE to rescue off-path path slate and empty-hex altar slate', () => {
    const s = createSpireRunState(6104, { schoolId: 'sculptor' });
    s.phase = 'PREP';
    s.spire!.terraformHand = [];
    const pathSet = new Set(s.path.map(hexKey));
    const t = makeTower(1, hexNeighbors(s.path[3]!).find((n) => s.tiles[hexKey(n)] === 'empty' && !pathSet.has(hexKey(n)))!, 'red', 3);
    s.towers.push(t);
    s.tiles[hexKey(t.coord)] = 'tower';

    const offPath = Object.keys(s.tiles)
      .filter((k) => s.tiles[k] === 'empty' && !pathSet.has(k) && k !== hexKey(t.coord))
      .map((k) => {
        const [q, r] = k.split(',').map(Number);
        return { q: q!, r: r! };
      });
    const badPathSlate = offPath[0]!;
    const badAltarSlate = offPath[1]!;
    s.slates = {
      [hexKey(badPathSlate)]: 'slate_repulse',
      [hexKey(badAltarSlate)]: 'slate_solo',
    };

    sculptorStrategy.runPrepActions({ state: s, seed: 6104, triedCardUids: new Set() });

    expect(s.slates[hexKey(badPathSlate)]).toBeUndefined();
    expect(s.slates[hexKey(badAltarSlate)]).toBeUndefined();
    // slate_repulse moved onto an interior path hex; slate_solo moved under tower t
    const repulseKey = Object.entries(s.slates).find(([, id]) => id === 'slate_repulse')?.[0];
    expect(repulseKey).toBeTruthy();
    expect(pathSet.has(repulseKey!)).toBe(true);
    expect(s.slates[hexKey(t.coord)]).toBe('slate_solo');
  });
});
