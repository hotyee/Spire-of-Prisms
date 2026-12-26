import { describe, expect, it } from 'vitest';
import { ECONOMY, GEM_SPECS, MAPS } from '../../src/core/data';
import { hexKey, offsetToAxial } from '../../src/core/hex';
import { isObstacleTile } from '../../src/core/combat';
import {
  confirmBuildTower,
  confirmSocketIntoTower,
  createRunState,
  deserializeState,
  getTowerBaseDamage,
  getTowerCoveragePreview,
  getTowerEffectiveRange,
  isCoordOnPlateau,
  isTowerOnPlateau,
  placeCandidate,
  previewCandidatePlacement,
  previewDemolishWall,
  serializeState,
} from '../../src/core/simulation';

describe('M3.10: High-Ground Plateau (Plan B) core rules & save compatibility', () => {
  it('initializes plateaus on all 7 maps, blocks ground path, and allows PHASER to cross', () => {
    for (const map of MAPS) {
      expect(map.plateaus && map.plateaus.length >= 2).toBe(true);
    }

    const state = createRunState(20261216, { lordId: 'architect', ascension: 0, unlockedFeatures: [] });
    const plateaus = state.map.plateaus ?? [];
    expect(plateaus.length).toBeGreaterThanOrEqual(3);

    const pathKeys = new Set(state.path.map(hexKey));
    for (const pl of plateaus) {
      const k = hexKey(pl);
      expect(state.tiles[k]).toBe('plateau');
      expect(state.elevation[k]).toBe(1);
      expect(isCoordOnPlateau(pl, state)).toBe(true);
      expect(pathKeys.has(k)).toBe(false);
    }
    expect(isObstacleTile('plateau')).toBe(false);
  });

  it('allows 5-pick-1 placement on plateau (+0 path extension, 0-unlock friendly) and reverts unselected plateaus', () => {
    const state = createRunState(42, { lordId: 'architect', ascension: 0, unlockedFeatures: [] });
    const plateaus = state.map.plateaus!;
    const pl0 = plateaus[0]!;
    const pl1 = plateaus[1]!;

    const preview = previewCandidatePlacement(state, pl0);
    expect(preview.valid).toBe(true);
    expect(preview.onPlateau).toBe(true);
    expect(preview.deltaSteps).toBe(0);

    // Place 2 candidates on plateaus and 3 on normal ground
    expect(placeCandidate(state, pl0)).toBe(true);
    expect(placeCandidate(state, pl1)).toBe(true);
    expect(placeCandidate(state, offsetToAxial(2, 5))).toBe(true);
    expect(placeCandidate(state, offsetToAxial(3, 5))).toBe(true);
    expect(placeCandidate(state, offsetToAxial(4, 5))).toBe(true);

    // Candidate on plateau previews +plateauRangeBonus range before confirmation
    const cand0 = state.candidates[0]!;
    const groundCand = state.candidates[2]!;
    const plCov = getTowerCoveragePreview(state, cand0.coord, 'red', 1, null, null, [], 0);
    const groundCov = getTowerCoveragePreview(state, groundCand.coord, 'red', 1, null, null, [], 0);
    expect(plCov.hexes.length).toBeGreaterThan(groundCov.hexes.length);

    // Confirm candidate #0 (on pl0) -> pl0 becomes tower (elevation stays 1), pl1 reverts to plateau (NOT wall)
    expect(confirmBuildTower(state, 0)).toBe(true);
    expect(state.tiles[hexKey(pl0)]).toBe('tower');
    expect(state.elevation[hexKey(pl0)]).toBe(1);
    expect(state.tiles[hexKey(pl1)]).toBe('plateau');
    expect(state.elevation[hexKey(pl1)]).toBe(1);

    // Unselected plateau cannot be wall-demolished
    expect(previewDemolishWall(state, pl1).valid).toBe(false);

    // Ground candidates became walls
    expect(state.tiles[hexKey(offsetToAxial(2, 5))]).toBe('wall');

    // Tower on plateau gets +plateauRangeBonus range & *plateauDamageMult base damage
    const tower = state.towers[0]!;
    expect(isTowerOnPlateau(tower, state)).toBe(true);
    const baseSpecRange = GEM_SPECS[tower.color].range[tower.tier - 1]!;
    const baseSpecDmg = GEM_SPECS[tower.color].baseDamage[tower.tier - 1]! * Math.pow(2, tower.overcharge);
    expect(getTowerEffectiveRange(tower, state)).toBe(baseSpecRange + ECONOMY.plateauRangeBonus);
    expect(getTowerBaseDamage(tower, state)).toBeCloseTo(baseSpecDmg * ECONOMY.plateauDamageMult, 6);
  });

  it('reverts plateau candidates to plateau when socketing into an existing tower', () => {
    const state = createRunState(77, { lordId: 'architect', ascension: 0 });
    const pl0 = state.map.plateaus![0]!;
    const pl1 = state.map.plateaus![1]!;

    // Draw 1: build a ground tower
    for (const col of [1, 2, 3, 4, 5]) {
      expect(placeCandidate(state, offsetToAxial(col, 5))).toBe(true);
    }
    expect(confirmBuildTower(state, 0)).toBe(true);
    state.towers[0]!.tier = 3;
    const targetTowerId = state.towers[0]!.id;

    // Draw 2: place candidates on plateaus and socket #0 into existing tower
    expect(placeCandidate(state, pl0)).toBe(true);
    expect(placeCandidate(state, pl1)).toBe(true);
    expect(placeCandidate(state, offsetToAxial(1, 7))).toBe(true);
    expect(placeCandidate(state, offsetToAxial(2, 7))).toBe(true);
    expect(placeCandidate(state, offsetToAxial(3, 7))).toBe(true);
    expect(confirmSocketIntoTower(state, 0, targetTowerId)).toBe(true);

    expect(state.tiles[hexKey(pl0)]).toBe('plateau');
    expect(state.tiles[hexKey(pl1)]).toBe('plateau');
    expect(state.tiles[hexKey(offsetToAxial(1, 7))]).toBe('wall');
  });

  it('backfills elevation cleanly when loading a legacy save without elevation field', () => {
    const state = createRunState(99, { lordId: 'architect', ascension: 0 });
    const raw = JSON.parse(serializeState(state)) as { version: number; state: Record<string, unknown> };
    delete raw.state.elevation;
    const restored = deserializeState(JSON.stringify(raw));

    const pl0 = restored.map.plateaus![0]!;
    expect(restored.elevation[hexKey(pl0)]).toBe(1);
    expect(isCoordOnPlateau(pl0, restored)).toBe(true);
  });
});
