import { describe, expect, it } from 'vitest';
import { spawnEnemy } from '../../src/core/combat';
import { axialToUnitPixel, hexKey, hexNeighbors } from '../../src/core/hex';
import { applySculptorHexStepDamage, isModifiedTerrainHex } from '../../src/core/schools';
import { createSpireRunState } from '../../src/core/simulation';
import { stepCombatTick } from '../../src/core/waves';

function stepIntoHex(
  s: ReturnType<typeof createSpireRunState>,
  targetHex: { q: number; r: number },
  archetype: 'GRUNT' | 'JUGGER' = 'GRUNT',
) {
  const prevHex = hexNeighbors(targetHex).find((n) => s.tiles[hexKey(n)] !== 'void')!;
  const afterHex = hexNeighbors(targetHex).find(
    (n) => s.tiles[hexKey(n)] !== 'void' && hexKey(n) !== hexKey(prevHex),
  )!;
  const px = axialToUnitPixel(prevHex);
  const e = spawnEnemy(s, archetype, 1000, {
    x: px.x,
    y: px.y,
    path: [prevHex, targetHex, afterHex],
    pathIndex: 1,
    progress: 0,
    currentHex: prevHex,
  });
  s.phase = 'COMBAT';
  for (let i = 0; i < 120 && hexKey(e.currentHex) !== hexKey(targetHex); i++) {
    stepCombatTick(s, 0.05);
  }
  return e;
}

describe('Spire PR-2: Terrain roles, fused combos, amplifiers, and catalyze detonation', () => {
  it('excludes pure checkpoints from modified damage hexes', () => {
    const s = createSpireRunState(201, { schoolId: 'sculptor' });
    const cp = { q: 5, r: 5 };
    s.tiles[hexKey(cp)] = 'checkpoint';
    expect(isModifiedTerrainHex(s, cp)).toBe(false);
    const e = spawnEnemy(s, 'GRUNT', 1000);
    expect(applySculptorHexStepDamage(s, e, cp)).toBe(0);
  });

  it('differentiates lava (burst + vuln + burn), mire (control + poison), and vein (0 dmg + +30% neighbor amp)', () => {
    const s = createSpireRunState(202, { schoolId: 'sculptor' });
    const h = { q: 5, r: 5 };
    s.terrain[hexKey(h)] = 'lava';
    const eLava = stepIntoHex(s, h, 'GRUNT');
    expect(eLava.vulnRemaining ?? 0).toBeGreaterThan(0);
    expect(eLava.burnRemaining).toBeGreaterThan(0);
    const lavaDmg = 1000 - eLava.hp;

    const sMire = createSpireRunState(202, { schoolId: 'sculptor' });
    sMire.terrain[hexKey(h)] = 'mire';
    const eMire = stepIntoHex(sMire, h, 'GRUNT');
    expect(eMire.poisonStacks.length).toBeGreaterThan(0);
    expect(eMire.chillRemaining).toBeGreaterThan(0);
    const mireDmg = 1000 - eMire.hp;
    expect(lavaDmg).toBeGreaterThan(mireDmg);

    // Vein deals 0 direct damage but amplifies adjacent lava by +30%
    const vHex = hexNeighbors(h)[0]!;
    s.terrain[hexKey(h)] = 'vein';
    const eVein = spawnEnemy(s, 'GRUNT', 1000);
    expect(applySculptorHexStepDamage(s, eVein, h)).toBe(0);

    s.terrain[hexKey(h)] = 'lava';
    const eBaseLava = spawnEnemy(s, 'GRUNT', 1000);
    const baseStepDmg = applySculptorHexStepDamage(s, eBaseLava, h);
    s.terrain[hexKey(vHex)] = 'vein';
    const eAmped = spawnEnemy(s, 'GRUNT', 1000);
    const ampedStepDmg = applySculptorHexStepDamage(s, eAmped, h);
    expect(ampedStepDmg).toBeGreaterThan(baseStepDmg);
  });

  it('applies fused terrain effects: magma_core vuln/burn, stasis_bog double poison + chill (no root), steam_vent splashes', () => {
    const h = { q: 5, r: 5 };
    const s1 = createSpireRunState(203, { schoolId: 'sculptor' });
    s1.terrain[hexKey(h)] = 'lava';
    s1.fusedTerrain = { [hexKey(h)]: 'magma_core' };
    const e1 = stepIntoHex(s1, h, 'JUGGER');
    expect(e1.vulnRemaining ?? 0).toBeGreaterThan(3.0);
    expect(e1.vulnBonus).toBe(0.3);
    expect(e1.burnRemaining).toBeGreaterThan(3.0);

    const s2 = createSpireRunState(203, { schoolId: 'sculptor' });
    s2.terrain[hexKey(h)] = 'mire';
    s2.fusedTerrain = { [hexKey(h)]: 'stasis_bog' };
    const e2 = stepIntoHex(s2, h, 'GRUNT');
    expect(e2.poisonStacks.length).toBe(2);
    expect(e2.chillRatio).toBeGreaterThanOrEqual(0.4);
    expect(e2.freezeRemaining).toBe(0);

    const s3 = createSpireRunState(203, { schoolId: 'sculptor' });
    s3.terrain[hexKey(h)] = 'lava';
    s3.fusedTerrain = { [hexKey(h)]: 'steam_vent' };
    const e3 = spawnEnemy(s3, 'GRUNT', 1000);
    const adj = spawnEnemy(s3, 'GRUNT', 1000);
    e3.currentHex = h;
    adj.currentHex = hexNeighbors(h)[0]!;
    applySculptorHexStepDamage(s3, e3, h);
    expect(adj.hp).toBeLessThan(1000);
  });

  it('slate_catalyze detonates 40% poison with 2.5s CD, echo 1.25x amp, and ring visual', () => {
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
    // 500 * 0.4 * 1.25 (echo) = 250 burst (plus tiny tick dot)
    expect(hpBefore - e.hp).toBeGreaterThanOrEqual(245);
    expect(e.slateCatalyzeCd).toBeGreaterThan(2.0);
    expect(s.visualEvents.some((v) => v.kind === 'ring' && v.color === '#f97316')).toBe(true);
    expect(s.visualEvents.some((v) => v.kind === 'float_text' && v.text?.includes('催化引爆'))).toBe(true);
  });
});
