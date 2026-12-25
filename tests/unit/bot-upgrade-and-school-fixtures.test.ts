import { describe, expect, it } from 'vitest';
import { hexKey, hexNeighbors } from '../../src/core/hex';
import { assertInvariants, createSpireRunState, createTerraformCard } from '../../src/core/simulation';
import { SCHOOL_IDS } from '../../src/core/schools';
import type { Tower } from '../../src/core/types';
import { runHeuristicGame } from '../bots/heuristic-driver';
import {
  chooseBestSocketTarget,
  chooseBestTerraformCoord,
  relocateSchoolFixtures,
} from '../bots/strategies/base';

function makeTower(
  id: number,
  coord: { q: number; r: number },
  color: Tower['color'],
  tier: Tower['tier'],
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

describe('Bot v2: refraction-aware socketing, school fixture optimization & 6-school stability', () => {
  it('prioritizes completing white_prism (T4+) and missing orange_flare / purple_shatter', () => {
    const s = createSpireRunState(7001, { schoolId: 'tinker' });
    const mid = s.path[Math.floor(s.path.length / 2)]!;
    const adj = hexNeighbors(mid).filter((n) => s.tiles[hexKey(n)] === 'empty');

    const tOrangeReady = makeTower(1, adj[0]!, 'red', 3, []);
    const tWhiteReady = makeTower(2, adj[1]!, 'red', 4, [{ color: 'yellow', tier: 2 }]);
    const tAlreadyOrange = makeTower(3, adj[2] ?? mid, 'red', 3, [{ color: 'yellow', tier: 2 }]);
    s.towers.push(tOrangeReady, tWhiteReady, tAlreadyOrange);
    for (const t of s.towers) s.tiles[hexKey(t.coord)] = 'tower';

    // Blue into T4 [red+yellow] completes white_prism -> highest priority!
    expect(chooseBestSocketTarget(s, 'blue', 2)?.id).toBe(2);

    // Without T4 white option, yellow into red T3 completes missing orange_flare
    s.towers = [
      makeTower(10, adj[0]!, 'blue', 3, []),
      makeTower(11, adj[1]!, 'red', 3, []),
    ];
    expect(chooseBestSocketTarget(s, 'yellow', 2)?.id).toBe(11);

    // If orange_flare already exists, red into blue T3 completes missing purple_shatter
    s.towers.push(makeTower(12, adj[2] ?? mid, 'red', 3, [{ color: 'yellow', tier: 2 }]));
    expect(chooseBestSocketTarget(s, 'red', 2)?.id).toBe(10);
  });

  it('places ember_crucible near red towers+path and arc_pylon near yellow towers+path', () => {
    const sr = createSpireRunState(7002, { schoolId: 'ember_mortar' });
    const anchor = sr.path[Math.floor(sr.path.length / 2)]!;
    const redSpot = hexNeighbors(anchor).find((n) => sr.tiles[hexKey(n)] === 'empty')!;
    sr.towers.push(makeTower(1, redSpot, 'red', 3));
    sr.tiles[hexKey(redSpot)] = 'tower';
    const crucibleCard = createTerraformCard(sr, 'ember_crucible');
    sr.spire!.terraformHand.push(crucibleCard);
    const chosenCrucible = chooseBestTerraformCoord(sr, crucibleCard);
    expect(chosenCrucible).not.toBeNull();
    const dRed =
      (Math.abs(chosenCrucible!.q - redSpot.q) +
        Math.abs(chosenCrucible!.q + chosenCrucible!.r - redSpot.q - redSpot.r) +
        Math.abs(chosenCrucible!.r - redSpot.r)) /
      2;
    expect(dRed).toBeLessThanOrEqual(3);

    const sy = createSpireRunState(7003, { schoolId: 'volt_conductor' });
    const yAnchor = sy.path[Math.floor(sy.path.length / 2)]!;
    const yellowSpot = hexNeighbors(yAnchor).find((n) => sy.tiles[hexKey(n)] === 'empty')!;
    sy.towers.push(makeTower(1, yellowSpot, 'yellow', 3));
    sy.tiles[hexKey(yellowSpot)] = 'tower';
    const pylonCard = createTerraformCard(sy, 'arc_pylon');
    sy.spire!.terraformHand.push(pylonCard);
    const chosenPylon = chooseBestTerraformCoord(sy, pylonCard);
    expect(chosenPylon).not.toBeNull();
    const dYellow =
      (Math.abs(chosenPylon!.q - yellowSpot.q) +
        Math.abs(chosenPylon!.q + chosenPylon!.r - yellowSpot.q - yellowSpot.r) +
        Math.abs(chosenPylon!.r - yellowSpot.r)) /
      2;
    expect(dYellow).toBeLessThanOrEqual(3);
  });

  it('relocates a far-away ember_crucible closer to the red kill zone during PREP', () => {
    const s = createSpireRunState(7004, { schoolId: 'ember_mortar' });
    s.phase = 'PREP';
    const pathSet = new Set(s.path.map(hexKey));
    const mid = s.path[Math.floor(s.path.length / 2)]!;
    const redCoord = hexNeighbors(mid).find((n) => s.tiles[hexKey(n)] === 'empty' && !pathSet.has(hexKey(n)))!;
    s.towers.push(makeTower(1, redCoord, 'red', 3));
    s.tiles[hexKey(redCoord)] = 'tower';

    // Put a crucible at the farthest empty hex from redCoord
    const farKey = Object.entries(s.tiles)
      .filter(([k, t]) => t === 'empty' && !pathSet.has(k))
      .map(([k]) => {
        const [q, r] = k.split(',').map(Number);
        const d = (Math.abs(q! - redCoord.q) + Math.abs(q! + r! - redCoord.q - redCoord.r) + Math.abs(r! - redCoord.r)) / 2;
        return { k, d };
      })
      .sort((a, b) => b.d - a.d)[0]!.k;
    s.tiles[farKey] = 'ember_crucible';

    relocateSchoolFixtures(s, 'ember_crucible', 2);
    expect(s.tiles[farKey]).toBe('empty');
    expect(Object.values(s.tiles).includes('ember_crucible')).toBe(true);
    assertInvariants(s);
  });

  it(
    'completes seed 42 across all 6 schools at A0 and A10 with zero crashes or softlocks',
    () => {
      for (const asc of [0, 10]) {
        for (const schoolId of SCHOOL_IDS) {
          const res = runHeuristicGame(42, {
            mode: 'spire',
            checkInvariantsEveryNTicks: 0,
            runConfig: { lordId: 'architect', ascension: asc, schoolId },
          });
          expect(res.finalPhase === 'VICTORY' || res.finalPhase === 'DEFEAT').toBe(true);
        }
      }
    },
    120_000,
  );
});
