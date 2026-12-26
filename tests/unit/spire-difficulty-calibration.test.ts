import { describe, expect, it } from 'vitest';
import { ASCENSIONS, CONFIG_HASH, SPIRE_DATA } from '../../src/core/data';
import { createSpireRunState, SPIRE2_FLAWLESS_GOLD, SPIRE2_POOL_LEVELS } from '../../src/core/simulation';
import { validateGameConfig } from '../../src/data/schema';
import awakeningsRaw from '../../src/data/awakenings.json';
import economyRaw from '../../src/data/economy.json';
import enemiesRaw from '../../src/data/enemies.json';
import gemsRaw from '../../src/data/gems.json';
import mapsRaw from '../../src/data/maps.json';
import metaRaw from '../../src/data/meta.json';
import relicsRaw from '../../src/data/relics.json';
import ruleCoresRaw from '../../src/data/rule-cores.json';
import { Spire2PoolLevelSchema } from '../../src/data/spire-schema';

describe('Spire 2.0 difficulty calibration & data-driven config (Step 3B)', () => {
  it('loads data-driven pool levels, wave scaling, economy, and Ascension tuning from spire.json', () => {
    expect(SPIRE2_POOL_LEVELS).toEqual(SPIRE_DATA.spire2PoolLevels);
    expect(SPIRE2_FLAWLESS_GOLD).toBe(SPIRE_DATA.spire2Economy.flawlessGold);

    for (const lvl of SPIRE_DATA.spire2PoolLevels) {
      expect(lvl.odds.reduce((a, b) => a + b, 0)).toBe(100);
    }

    // Invalid pool odds (sum !== 100) must be rejected by Zod
    expect(() =>
      Spire2PoolLevelSchema.parse({ level: 1, upgradeCost: 0, odds: [50, 20, 0, 0, 0] }),
    ).toThrow();
  });

  it('folds spire and spireEncounters data into CONFIG_HASH', () => {
    const base = validateGameConfig({
      gems: gemsRaw,
      ruleCores: ruleCoresRaw,
      relics: relicsRaw,
      enemies: enemiesRaw,
      maps: mapsRaw,
      economy: economyRaw,
      meta: metaRaw,
      awakenings: awakeningsRaw,
    });
    expect(base.configHash).toBe(CONFIG_HASH);

    const changedSpire = validateGameConfig({
      gems: gemsRaw,
      ruleCores: ruleCoresRaw,
      relics: relicsRaw,
      enemies: enemiesRaw,
      maps: mapsRaw,
      economy: economyRaw,
      meta: metaRaw,
      awakenings: awakeningsRaw,
      spire: { ...SPIRE_DATA, spire2Economy: { ...SPIRE_DATA.spire2Economy, flawlessGold: 999 } },
    });
    expect(changedSpire.configHash).not.toBe(base.configHash);

    const changedEncounters = validateGameConfig({
      gems: gemsRaw,
      ruleCores: ruleCoresRaw,
      relics: relicsRaw,
      enemies: enemiesRaw,
      maps: mapsRaw,
      economy: economyRaw,
      meta: metaRaw,
      awakenings: awakeningsRaw,
      spireEncounters: { testDelta: true },
    });
    expect(changedEncounters.configHash).not.toBe(base.configHash);

    const changedSpire2Relics = validateGameConfig({
      gems: gemsRaw,
      ruleCores: ruleCoresRaw,
      relics: relicsRaw,
      enemies: enemiesRaw,
      maps: mapsRaw,
      economy: economyRaw,
      meta: metaRaw,
      awakenings: awakeningsRaw,
      spire2Relics: { testDelta: true },
    });
    expect(changedSpire2Relics.configHash).not.toBe(base.configHash);
  });

  it('keeps A9 clearGold positive and aligned with a9ClearGoldMult', () => {
    const s8 = createSpireRunState(42, { schoolId: 'tinker', ascension: 8 });
    const s9 = createSpireRunState(42, { schoolId: 'tinker', ascension: 9 });
    const c8 = s8.spire!.graph.find((n) => n.floor === 0 && n.kind === 'combat')!;
    const c9 = s9.spire!.graph.find((n) => n.floor === 0 && n.kind === 'combat')!;
    expect(c9.waveDef!.clearGold).toBeGreaterThanOrEqual(1);
    expect(c9.waveDef!.clearGold).toBe(
      Math.max(1, Math.round(c8.waveDef!.clearGold * SPIRE_DATA.ascensionTuning.a9ClearGoldMult)),
    );
  });

  it('keeps meta.json A1/A6/A8/A9/A10 descriptions synced with ascensionTuning', () => {
    const at = SPIRE_DATA.ascensionTuning;
    expect(ASCENSIONS[0]!.description).toContain(`+${Math.round((at.a1HpMult - 1) * 100)}%`);
    expect(ASCENSIONS[5]!.description).toContain(`+${Math.round((at.a6SpeedMult - 1) * 100)}%`);
    expect(ASCENSIONS[7]!.description).toContain(`+${at.a8BossArmorBonus}`);
    expect(ASCENSIONS[8]!.description).toContain(`-${Math.round((1 - at.a9ClearGoldMult) * 100)}%`);
    expect(ASCENSIONS[9]!.description).toContain(`+${Math.round((at.a10HpMult - 1) * 100)}%`);
  });
});
