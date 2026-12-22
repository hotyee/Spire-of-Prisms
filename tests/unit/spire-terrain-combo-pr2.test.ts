import { describe, expect, it } from 'vitest';
import { spawnEnemy } from '../../src/core/combat';
import { hexKey, hexNeighbors } from '../../src/core/hex';
import { applySculptorHexStepDamage, isModifiedTerrainHex } from '../../src/core/schools';
import { createSpireRunState } from '../../src/core/simulation';
import { stepCombatTick } from '../../src/core/waves';

describe('Spire PR-2: Terrain roles, fused combos, amplifiers, and catalyze detonation', () => {
  it('excludes pure checkpoints from modified damage hexes', () => {
    const s = createSpireRunState(201, { schoolId: 'sculptor' });
    const cp = { q: 5, r: 5 };
    s.tiles[hexKey(cp)] = 'checkpoint';
    expect(isModifiedTerrainHex(s, cp)).toBe(false);
    const e = spawnEnemy(s, 'GRUNT', 1000);
    expect(applySculptorHexStepDamage(s, e, cp)).toBe(0);
  });

  it('differentiates lava (burst + vuln), mire (control + poison), and vein (0 dmg + +30% neighbor amp)', () => {
    const s = createSpireRunState(202, { schoolId: 'sculptor' });
    const h = { q: 5, r: 5 };
    const eLava = spawnEnemy(s, 'GRUNT', 1000);
    s.terrain[hexKey(h)] = 'lava';
    const lavaDmg = applySculptorHexStepDamage(s, eLava, h);
    expect(eLava.vulnRemaining ?? 0).toBeGreaterThan(0);

    const eMire = spawnEnemy(s, 'GRUNT', 1000);
    s.terrain[hexKey(h)] = 'mire';
    const mireDmg = applySculptorHexStepDamage(s, eMire, h);
    expect(eMire.poisonStacks.length).toBeGreaterThan(0);
    expect(lavaDmg).toBeGreaterThan(mireDmg);

    // Vein deals 0 direct damage but amplifies adjacent lava by +30%
    const vHex = hexNeighbors(h)[0]!;
    s.terrain[hexKey(h)] = 'vein';
    const eVein = spawnEnemy(s, 'GRUNT', 1000);
    expect(applySculptorHexStepDamage(s, eVein, h)).toBe(0);

    s.terrain[hexKey(h)] = 'lava';
    s.terrain[hexKey(vHex)] = 'vein';
    const eAmped = spawnEnemy(s, 'GRUNT', 1000);
    const ampedLavaDmg = applySculptorHexStepDamage(s, eAmped, h);
    expect(ampedLavaDmg).toBeGreaterThan(lavaDmg);
  });

  it('applies fused terrain effects: magma_core vuln, stasis_bog double poison (no root), steam_vent splashes', () => {
    const s = createSpireRunState(203, { schoolId: 'sculptor' });
    const h = { q: 5, r: 5 };
    s.terrain[hexKey(h)] = 'lava';
    s.fusedTerrain = { [hexKey(h)]: 'magma_core' };
    const e1 = spawnEnemy(s, 'JUGGER', 1000);
    applySculptorHexStepDamage(s, e1, h);
    expect(e1.vulnRemaining ?? 0).toBeGreaterThanOrEqual(4.0);

    s.terrain[hexKey(h)] = 'mire';
    s.fusedTerrain = { [hexKey(h)]: 'stasis_bog' };
    const e2 = spawnEnemy(s, 'GRUNT', 1000);
    applySculptorHexStepDamage(s, e2, h);
    expect(e2.poisonStacks.length).toBe(2);
    expect(e2.freezeRemaining).toBe(0);

    s.terrain[hexKey(h)] = 'lava';
    s.fusedTerrain = { [hexKey(h)]: 'steam_vent' };
    const e3 = spawnEnemy(s, 'GRUNT', 1000);
    const adj = spawnEnemy(s, 'GRUNT', 1000);
    e3.currentHex = h;
    adj.currentHex = hexNeighbors(h)[0]!;
    applySculptorHexStepDamage(s, e3, h);
    expect(adj.hp).toBeLessThan(1000);
  });

  it('slate_catalyze detonates 40% poison with 2.5s CD, echo amp, and ring visual', () => {
    const s = createSpireRunState(204, { schoolId: 'sculptor' });
    s.phase = 'COMBAT';
    const e = spawnEnemy(s, 'GRUNT', 2000);
    const echoHex = hexNeighbors(e.currentHex)[0]!;
    s.slates = {
      [hexKey(e.currentHex)]: 'slate_catalyze',
      [hexKey(echoHex)]: 'slate_echo',
    };
    e.poisonStacks = [
      { dps: 100, remaining: 2.0 }, // 200
      { dps: 100, remaining: 3.0 }, // 300 -> total 500
    ];

    const hpBefore = e.hp;
    stepCombatTick(s, 0.05);
    // 500 * 0.4 * 1.35 (echo) = 270 burst (plus tiny tick dot)
    expect(hpBefore - e.hp).toBeGreaterThanOrEqual(250);
    expect(e.slateCatalyzeCd).toBeGreaterThan(2.0);
    expect(s.visualEvents.some((v) => v.kind === 'ring' && v.color === '#f97316')).toBe(true);
    expect(s.visualEvents.some((v) => v.kind === 'float_text' && v.text?.includes('催化引爆'))).toBe(true);
  });
});
