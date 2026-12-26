import { describe, expect, it } from 'vitest';
import { ECONOMY } from '../../src/core/data';
import { hexKey } from '../../src/core/hex';
import { assertInvariants } from '../../src/core/invariants';
import { deserializeState, serializeState } from '../../src/core/save';
import {
  awakenTower,
  canExtractTowerGem,
  confirmBuildTower,
  createRunState,
  dispatchCommand,
  equipElementSocketFromBag,
  extractTowerToGemBag,
  hashState,
  listAllMapHexes,
  placeCandidate,
} from '../../src/core/simulation';
import type { GameState, GemColor, GemTier, Tower } from '../../src/core/types';

function buildTower(state: GameState, color: GemColor, tier: GemTier): Tower {
  state.phase = 'PLACE_5';
  const emptyHexes = listAllMapHexes(state).filter((h) => state.tiles[hexKey(h)] === 'empty');
  let placed = 0;
  for (const h of emptyHexes) {
    if (placeCandidate(state, h)) {
      placed++;
      if (placed === 5) break;
    }
  }
  state.candidates[0]!.color = color;
  state.candidates[0]!.tier = tier;
  for (let i = 1; i < 5; i++) {
    state.candidates[i]!.color = color === 'red' ? 'blue' : 'red';
    state.candidates[i]!.tier = 1;
  }
  expect(confirmBuildTower(state, 0)).toBe(true);
  return state.towers[state.towers.length - 1]!;
}

describe('M3.19: Transitional Tower Gem Extraction (Option 1: Unawakened T1-T3, Non-Combat, 15G Fee)', () => {
  it('extracts unawakened T1-T3 tower + sockets into gemBag, deducts 15G, preserves maze wall, and round-trips cleanly', () => {
    const s = createRunState(3191);
    s.gold = 200;
    const t2 = buildTower(s, 'blue', 2);
    t2.elementSockets.push({ color: 'yellow', tier: 2 });
    const t2CoordKey = hexKey(t2.coord);
    const pathLenBefore = s.path.length;
    s.selectedTowerId = t2.id;
    s.phase = 'PREP';

    expect(ECONOMY.extractTowerCost).toBe(15);
    expect(canExtractTowerGem(s, t2)).toBe(true);

    const goldBefore = s.gold;
    expect(dispatchCommand(s, { type: 'EXTRACT_TOWER_GEM', towerId: t2.id })).toBe(true);
    expect(s.gold).toBe(goldBefore - 15);
    expect(s.towers.find((t) => t.id === t2.id)).toBeUndefined();
    expect(s.selectedTowerId).toBeNull();
    // Maze tile becomes stone wall (or plateau if elevated), path unchanged
    expect(s.tiles[t2CoordKey]).toBe((s.elevation?.[t2CoordKey] ?? 0) >= 1 ? 'plateau' : 'wall');
    expect(s.path.length).toBe(pathLenBefore);

    // Base gem (blue T2) + socketed gem (yellow T2) both returned to gemBag
    expect(s.gemBag).toHaveLength(2);
    expect(s.gemBag.some((g) => g.color === 'blue' && g.tier === 2)).toBe(true);
    expect(s.gemBag.some((g) => g.color === 'yellow' && g.tier === 2)).toBe(true);
    assertInvariants(s);

    // Extracted gem can immediately be socketed into another tower!
    const t4 = buildTower(s, 'purple', 4);
    expect(equipElementSocketFromBag(s, t4.id, 0)).toBe(true);
    expect(t4.elementSockets).toHaveLength(1);
    assertInvariants(s);

    // Save/Load round-trip is bit-exact
    const saved = serializeState(s);
    const loaded = deserializeState(saved);
    expect(hashState(loaded)).toBe(hashState(s));
  });

  it('rejects T4+ towers, awakened T2/T3 towers, COMBAT/REWARD phases, and insufficient gold', () => {
    const s = createRunState(3192);
    s.gold = 300;
    const t4 = buildTower(s, 'red', 4);
    const t2Awakened = buildTower(s, 'yellow', 2);
    expect(awakenTower(s, t2Awakened.id, 'AW-BY')).toBe(false);
    t2Awakened.awakeningId = 'AW-BY';
    const t3 = buildTower(s, 'green', 3);

    s.phase = 'PREP';
    // T4 rejected
    expect(canExtractTowerGem(s, t4)).toBe(false);
    expect(extractTowerToGemBag(s, t4.id)).toBe(false);

    // Awakened T2 rejected
    expect(canExtractTowerGem(s, t2Awakened)).toBe(false);
    expect(extractTowerToGemBag(s, t2Awakened.id)).toBe(false);

    // COMBAT & REWARD rejected even for unawakened T3
    s.phase = 'COMBAT';
    expect(canExtractTowerGem(s, t3)).toBe(false);
    expect(extractTowerToGemBag(s, t3.id)).toBe(false);
    s.phase = 'REWARD';
    expect(canExtractTowerGem(s, t3)).toBe(false);
    expect(extractTowerToGemBag(s, t3.id)).toBe(false);

    // Insufficient gold rejected
    s.phase = 'PREP';
    s.gold = 14;
    expect(canExtractTowerGem(s, t3)).toBe(false);
    expect(extractTowerToGemBag(s, t3.id)).toBe(false);

    // Exactly 15G succeeds
    s.gold = 15;
    expect(canExtractTowerGem(s, t3)).toBe(true);
    expect(extractTowerToGemBag(s, t3.id)).toBe(true);
    expect(s.gold).toBe(0);
    expect(() => assertInvariants(s)).toThrow(/retired awakeningId/);
    t2Awakened.awakeningId = null;
    assertInvariants(s);
  });
});
