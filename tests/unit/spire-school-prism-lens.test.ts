import { describe, expect, it } from 'vitest';
import { fireTower, spawnEnemy } from '../../src/core/combat';
import { castHexRay, castHexRayChain, hexKey } from '../../src/core/hex';
import {
  PRISM_LENS_BLUE_WEIGHT_MULT,
  PRISM_LENS_BOUNCE_BONUS,
  PRISM_LENS_NON_BLUE_MULT,
  assertInvariants,
  createSpireRunState,
  deserializeState,
  dispatchCommand,
  expandSpireBoardToAct,
  getPrismDir,
  getSchoolTowerDamageMult,
  getTowerEffectiveRange,
  hashState,
  pickRewardRelic,
  serializeState,
} from '../../src/core/simulation';
import type { HexCoord, Tower } from '../../src/core/types';

function makeBlueTower(state: ReturnType<typeof createSpireRunState>, coord: HexCoord): Tower {
  const t: Tower = {
    id: state.nextEntityId++,
    coord: { ...coord },
    color: 'blue',
    tier: 2,
    overcharge: 0,
    elementSockets: [],
    ruleCoreIds: [],
    targeting: 'first',
    pinnedDir: 0,
    pinnedHex: null,
    cooldown: 0,
    mergeHasteBonus: 0,
    totalDamage: 0,
    kills: 0,
    lastFireAngle: 0,
    lastFireTime: -99,
  };
  state.towers.push(t);
  state.tiles[hexKey(coord)] = 'tower';
  return t;
}

describe('Spire School: prism_lens (折光稜鏡師)', () => {
  it('supports free ROTATE_PRISM during PREP and rejects invalid targets/phases', () => {
    const s = createSpireRunState(777, { spire2Mode: true, schoolId: 'prism_lens' });
    s.phase = 'PREP';
    const p: HexCoord = { q: 7, r: 5 };
    const pk = hexKey(p);

    // Not a prism yet
    expect(dispatchCommand(s, { type: 'ROTATE_PRISM', coord: p })).toBe(false);

    // Unrestored prism
    s.tiles[pk] = 'ancient_prism';
    expect(dispatchCommand(s, { type: 'ROTATE_PRISM', coord: p })).toBe(false);

    // Restored prism rotates freely & deterministically
    s.restoredPrisms.push(pk);
    expect(dispatchCommand(s, { type: 'ROTATE_PRISM', coord: p, dir: 2 })).toBe(true);
    expect(getPrismDir(s, p)).toBe(2);
    expect(dispatchCommand(s, { type: 'ROTATE_PRISM', coord: p })).toBe(true);
    expect(getPrismDir(s, p)).toBe(3);

    // Combat phase blocks rotation
    s.phase = 'COMBAT';
    expect(dispatchCommand(s, { type: 'ROTATE_PRISM', coord: p })).toBe(false);

    s.phase = 'PREP';
    const restored = deserializeState(serializeState(s));
    expect(hashState(restored)).toBe(hashState(s));
    expect(getPrismDir(restored, p)).toBe(3);
    assertInvariants(restored);
  });

  it('bounces rays across restored prisms, resets range, passes friendly towers, stops on walls, and prevents loops', () => {
    const s = createSpireRunState(888, { spire2Mode: true, schoolId: 'prism_lens' });
    // Clear central area away from start/goal
    for (let q = 3; q <= 9; q++) {
      for (let r = 3; r <= 8; r++) {
        s.tiles[hexKey({ q, r })] = 'empty';
      }
    }
    const tower = { q: 4, r: 5 };
    const friendly = { q: 5, r: 5 };
    const p1 = { q: 6, r: 5 };
    const p2 = { q: 6, r: 7 }; // HEX_DIRS[5] = (0, +1), HEX_DIRS[2] = (0, -1)
    s.tiles[hexKey(tower)] = 'tower';
    s.tiles[hexKey(friendly)] = 'tower';
    s.tiles[hexKey(p1)] = 'ancient_prism';
    s.tiles[hexKey(p2)] = 'ancient_prism';
    s.restoredPrisms.push(hexKey(p1), hexKey(p2));

    // Infinite 2-prism bounce loop (p1 -> dir 5 SE -> p2 -> dir 2 NW -> p1)
    s.prismDirs = {
      [hexKey(p1)]: 5, // (0, +1) -> reaches p2 at (6, 7)
      [hexKey(p2)]: 2, // (0, -1) -> back to p1 at (6, 5)
    };
    const chain = castHexRayChain(tower, 0, 4, s.tiles, s.map.cols, s.map.rows, s.restoredPrisms, s.prismDirs, 4, true);
    expect(chain.length).toBeGreaterThanOrEqual(3);
    expect(chain[0]!.hexes.some((h) => hexKey(h) === hexKey(friendly))).toBe(true);
    expect(chain[0]!.hitPrismHex).toEqual(p1);
    expect(chain[1]!.hitPrismHex).toEqual(p2);
    // Terminates cleanly despite 2-prism loop
    expect(chain.length).toBeLessThanOrEqual(5);

    // Wall still stops ray in prism_lens
    s.tiles[hexKey(friendly)] = 'wall';
    const blocked = castHexRayChain(tower, 0, 4, s.tiles, s.map.cols, s.map.rows, s.restoredPrisms, s.prismDirs, 4, true);
    expect(blocked.length).toBe(1);
    expect(blocked[0]!.hitPrismHex).toBeNull();

    // Cross-school isolation: tinker's default castHexRay stops at friendly towers
    s.tiles[hexKey(friendly)] = 'tower';
    const tinkerRay = castHexRay(tower, 0, 4, s.tiles, s.map.cols, s.map.rows);
    expect(tinkerRay.hitPrismHex).toBeNull();
    expect(tinkerRay.hexes.length).toBe(0);
  });

  it('wires S2R-L01..L05 in live combat/events and preserves blue-only purity', () => {
    const s = createSpireRunState(999, { spire2Mode: true, schoolId: 'prism_lens' });
    s.phase = 'COMBAT';
    for (let q = 3; q <= 9; q++) {
      for (let r = 3; r <= 8; r++) {
        s.tiles[hexKey({ q, r })] = 'empty';
      }
    }
    const blue = makeBlueTower(s, { q: 4, r: 5 });
    const p1 = { q: 6, r: 5 };
    s.tiles[hexKey(p1)] = 'ancient_prism';
    s.restoredPrisms.push(hexKey(p1));
    s.prismDirs = { [hexKey(p1)]: 5 }; // SE (0, +1) -> (6,6), (6,7)...

    // Elite sitting on bounced segment
    const elite = spawnEnemy(s, 'GRUNT', 2000);
    elite.isElite = true;
    elite.currentHex = { q: 6, r: 6 };
    s.enemies.push(elite);

    // Without S2R-L04: pure blue bounce applies Chill only (no vuln/poison/freeze)
    expect(fireTower(s, blue)).toBe(true);
    expect(elite.hp).toBeLessThan(2000);
    expect(elite.vulnRemaining ?? 0).toBe(0);
    expect(elite.chillRemaining).toBeGreaterThan(0);
    expect(elite.freezeRemaining).toBe(0);
    expect(elite.poisonStacks.length).toBe(0);

    // With S2R-L01 (+65%), S2R-L03 (endpoint pulse), S2R-L04 (2s Vuln on bounced elite/boss)
    s.relics.push('S2R-L01', 'S2R-L03', 'S2R-L04');
    const hpBefore = elite.hp;
    const visualBefore = s.visualEvents.length;
    expect(fireTower(s, blue)).toBe(true);
    expect(elite.hp).toBeLessThan(hpBefore);
    expect(elite.vulnRemaining).toBeGreaterThanOrEqual(2);
    expect(s.visualEvents.slice(visualBefore).some((v) => v.kind === 'ring')).toBe(true);

    // S2R-L05 immediate grant via pickRewardRelic + Act expansion bonus
    s.rewardDraft = {
      source: 'elite',
      relicOptions: ['S2R-L05'],
      ruleCoreOptions: [],
      pickedRelic: false,
      pickedRuleCore: true,
      needsRestChoice: false,
      pickedRest: true,
      nextMapOptions: [],
      pickedNextMapId: null,
      rerollsLeft: 0,
    };
    const countBefore = s.spire!.terraformHand.filter((c) => c.kind === 'ancient_prism').length;
    expect(pickRewardRelic(s, 'S2R-L05')).toBe(true);
    expect(s.spire!.terraformHand.filter((c) => c.kind === 'ancient_prism').length).toBe(countBefore + 1);
    expect(expandSpireBoardToAct(s, 2, 'ring')).toBe(true);
    expect(s.spire!.terraformHand.filter((c) => c.kind === 'ancient_prism').length).toBeGreaterThanOrEqual(countBefore + 3); // +1 school +1 S2R-L05 (plus possible random bonus draft)

    // Non-blue tradeoff constant check
    expect(PRISM_LENS_BOUNCE_BONUS).toBe(0.45);
    expect(PRISM_LENS_NON_BLUE_MULT).toBe(0.75);
    const red = { ...blue, color: 'red' as const };
    expect(getSchoolTowerDamageMult(s, red)).toBe(0.75);
  });

  it('previews bounced segments in accentHexes for prism_lens blue towers and shows rotate hover hint', async () => {
    const { getTowerCoveragePreview } = await import('../../src/core/combat');
    const { getTileHoverHint } = await import('../../src/render/renderer');
    const s = createSpireRunState(1001, { spire2Mode: true, schoolId: 'prism_lens' });
    s.phase = 'PREP';
    for (let q = 3; q <= 9; q++) {
      for (let r = 3; r <= 8; r++) {
        s.tiles[hexKey({ q, r })] = 'empty';
      }
    }
    const p1 = { q: 6, r: 5 };
    s.tiles[hexKey(p1)] = 'ancient_prism';
    s.restoredPrisms.push(hexKey(p1));
    s.prismDirs = { [hexKey(p1)]: 5 }; // SE (0, +1) -> (6,6), (6,7)...

    const cov = getTowerCoveragePreview(s, { q: 4, r: 5 }, 'blue', 2, 0, null, [], 0);
    expect(cov.accentHexes?.some((h) => h.q === 6 && h.r === 6)).toBe(true);

    const hint = getTileHoverHint(s, p1);
    expect(hint?.label).toContain('折光稜鏡');
    expect(hint?.label).toContain('旋轉／搬移');

    // Cross-school isolation: tinker does not emit bounced accentHexes
    s.schoolId = 'tinker';
    const tinkerCov = getTowerCoveragePreview(s, { q: 4, r: 5 }, 'blue', 2, 0, null, [], 0);
    expect(tinkerCov.accentHexes).toBeUndefined();
  });

  it('boosts blue candidate draw rate (×2 weight) instead of gifting a socket-only T1 blue gem in gemBag', async () => {
    const { rerollCandidates } = await import('../../src/core/build');
    const lensState = createSpireRunState(2026, { spire2Mode: true, schoolId: 'prism_lens' });
    expect(PRISM_LENS_BLUE_WEIGHT_MULT).toBe(2.0);
    expect(lensState.gemBag).toHaveLength(0);
    expect(lensState.spire!.terraformHand.filter((c) => c.kind === 'ancient_prism')).toHaveLength(2);

    const tinkerState = createSpireRunState(2026, { spire2Mode: true, schoolId: 'tinker' });
    const seedCandidates = (st: typeof lensState) => {
      st.phase = 'PLACE_5';
      st.gold = 99999;
      st.candidates = Array.from({ length: 5 }, (_, idx) => ({
        index: idx,
        coord: { q: 3 + idx, r: 4 },
        color: 'red' as const,
        tier: 1 as const,
      }));
    };
    seedCandidates(lensState);
    seedCandidates(tinkerState);

    const rounds = 60; // 300 draws each via real rerollCandidates pipeline
    let lensBlue = 0;
    let tinkerBlue = 0;
    for (let i = 0; i < rounds; i++) {
      expect(rerollCandidates(lensState)).toBe(true);
      expect(rerollCandidates(tinkerState)).toBe(true);
      lensBlue += lensState.candidates.filter((c) => c.color === 'blue').length;
      tinkerBlue += tinkerState.candidates.filter((c) => c.color === 'blue').length;
    }
    expect(lensBlue / (rounds * 5)).toBeGreaterThan(0.42);
    expect(lensBlue).toBeGreaterThan(tinkerBlue + 20);
  });

  it('moves restored Spire ancient_prism via MOVE_SCHOOL_FIXTURE and keeps metadata, aura, and save/load in sync', async () => {
    const { hexDistance, hexNeighbors } = await import('../../src/core/hex');
    const s = createSpireRunState(3030, { spire2Mode: true, schoolId: 'prism_lens' });
    s.phase = 'PREP';
    const empties: HexCoord[] = Object.entries(s.tiles)
      .filter(([, v]) => v === 'empty')
      .map(([k]) => {
        const [q, r] = k.split(',').map(Number);
        return { q: q!, r: r! };
      });
    const isEmpty = (c: HexCoord) => s.tiles[hexKey(c)] === 'empty';
    let picked: { from: HexCoord; nearFrom: HexCoord; to: HexCoord; nearTo: HexCoord } | null = null;
    for (const from of empties) {
      const nearFrom = hexNeighbors(from).find(isEmpty);
      if (!nearFrom) continue;
      for (const to of empties) {
        if (hexKey(to) === hexKey(from) || hexKey(to) === hexKey(nearFrom)) continue;
        if (hexDistance(to, nearFrom) <= 2) continue;
        const nearTo = hexNeighbors(to).find(
          (n) =>
            isEmpty(n) &&
            hexKey(n) !== hexKey(from) &&
            hexKey(n) !== hexKey(nearFrom) &&
            hexDistance(from, n) > 2,
        );
        if (nearTo) {
          picked = { from, nearFrom, to, nearTo };
          break;
        }
      }
      if (picked) break;
    }
    expect(picked).not.toBeNull();
    const { from, nearFrom, to, nearTo } = picked!;
    const nearFromTower = makeBlueTower(s, nearFrom);
    const nearToTower = makeBlueTower(s, nearTo);

    const fromKey = hexKey(from);
    const toKey = hexKey(to);
    s.tiles[fromKey] = 'ancient_prism';
    s.restoredPrisms.push(fromKey);
    s.map = { ...s.map, ancientPrisms: [...(s.map.ancientPrisms ?? []), { ...from }] };
    s.prismDirs = { ...(s.prismDirs ?? {}), [fromKey]: 4 };

    const rangeFromBefore = getTowerEffectiveRange(nearFromTower, s);
    const rangeToBefore = getTowerEffectiveRange(nearToTower, s);
    expect(rangeFromBefore).toBe(rangeToBefore + 1); // 2-hex aura grants +1 range near `from`

    expect(dispatchCommand(s, { type: 'MOVE_SCHOOL_FIXTURE', from, to })).toBe(true);
    expect(s.tiles[fromKey]).toBe('empty');
    expect(s.tiles[toKey]).toBe('ancient_prism');
    expect(s.restoredPrisms).not.toContain(fromKey);
    expect(s.restoredPrisms).toContain(toKey);
    expect(s.map.ancientPrisms?.some((p) => hexKey(p) === fromKey)).toBe(false);
    expect(s.map.ancientPrisms?.some((p) => hexKey(p) === toKey)).toBe(true);
    expect(s.prismDirs?.[fromKey]).toBeUndefined();
    expect(s.prismDirs?.[toKey]).toBe(4);

    // Aura moved with the prism
    expect(getTowerEffectiveRange(nearFromTower, s)).toBe(rangeToBefore);
    expect(getTowerEffectiveRange(nearToTower, s)).toBe(rangeFromBefore);

    assertInvariants(s);
    const restored = deserializeState(serializeState(s));
    expect(hashState(restored)).toBe(hashState(s));
  });

  it('deals true damage (bypasses armor) on S2R-L03 endpoint pulse', () => {
    const runPulse = (baseArmor: number) => {
      const s = createSpireRunState(3103, { spire2Mode: true, schoolId: 'prism_lens' });
      s.phase = 'COMBAT';
      s.relics = ['S2R-L03'];
      for (let q = 2; q <= 12; q++) {
        for (let r = 3; r <= 7; r++) {
          s.tiles[hexKey({ q, r })] = 'empty';
        }
      }
      const tower = makeBlueTower(s, { q: 4, r: 5 });
      tower.pinnedDir = 0; // E: (5,5),(6,5),(7,5),(8,5)...
      const range = getTowerEffectiveRange(tower, s);
      const endCoord = { q: 4 + range, r: 5 };
      // Target directly on the beam path so the tower fires; bystander 1 hex off-path at endpoint only takes the pulse
      const mainTarget = {
        ...spawnEnemy(s, 'GRUNT', 100),
        hp: 10000,
        maxHp: 10000,
        baseArmor: 0,
        currentHex: { q: 5, r: 5 },
        x: 5,
        y: 5,
        progress: 100,
      };
      const bystander = {
        ...spawnEnemy(s, 'GRUNT', 100),
        hp: 10000,
        maxHp: 10000,
        baseArmor,
        currentHex: { q: endCoord.q, r: endCoord.r + 1 },
        x: endCoord.q,
        y: endCoord.r + 1,
        progress: 50,
      };
      s.enemies = [mainTarget, bystander];
      expect(fireTower(s, tower)).toBe(true);
      return 10000 - bystander.hp;
    };

    const dmgUnarmored = runPulse(0);
    const dmgArmored = runPulse(100);
    expect(dmgUnarmored).toBeGreaterThan(0);
    expect(dmgArmored).toBeCloseTo(dmgUnarmored, 4);
  });
});
