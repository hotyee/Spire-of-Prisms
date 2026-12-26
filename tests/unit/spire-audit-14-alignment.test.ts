import { describe, expect, it } from 'vitest';
import {
  EMBER_MORTAR_CRUCIBLE_BONUS,
  PRISM_LENS_BOUNCE_BONUS,
  VOLT_CONDUCTOR_PYLON_BONUS,
  createSpireRunState,
  deserializeState,
  getTowerAdditiveDamageBonus,
  getTowerAttackSpeed,
  getTowerSameColorPurityBonus,
  serializeState,
} from '../../src/core/simulation';
import { hexKey } from '../../src/core/hex';
import { dealDamageToEnemy, spawnEnemy } from '../../src/core/combat';
import { SPIRE2_RELICS_BY_ID } from '../../src/core/spire2-relics';
import { SPIRE_DATA } from '../../src/core/data';
import type { Tower } from '../../src/core/types';

function makeTower(id: number, q: number, r: number, color: 'red' | 'yellow' | 'blue' = 'red'): Tower {
  return {
    id,
    coord: { q, r },
    color,
    tier: 3,
    overcharge: 0,
    elementSockets: [],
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

describe('Section 14.2 audit fixes and copy alignments', () => {
  it('applies S2R-B02 (1.4x) to all local altar slates and stacks multiplicatively with sculptor (1.3x)', () => {
    const base = createSpireRunState(20261401, { schoolId: 'sculptor' });
    const withB02 = createSpireRunState(20261401, { schoolId: 'sculptor' });
    withB02.relics.push('S2R-B02');

    const center = { q: 0, r: 0 };
    const tSolo = makeTower(1, center.q, center.r, 'red');
    const tAxis = makeTower(2, 3, 0, 'blue');
    const tAxisNeighbor = makeTower(3, 4, 0, 'yellow');
    const tPurity = makeTower(4, -3, 0, 'red');
    const tPrismAmp = makeTower(5, 0, 3, 'red');
    tPrismAmp.elementSockets.push({ color: 'yellow', tier: 1 });
    const pathHex = base.path[3]!;
    const tHaste = makeTower(6, pathHex.q, pathHex.r - 1, 'yellow');

    for (const s of [base, withB02]) {
      s.towers.push(structuredClone(tSolo), structuredClone(tAxis), structuredClone(tAxisNeighbor), structuredClone(tPurity), structuredClone(tPrismAmp), structuredClone(tHaste));
      s.tiles[hexKey(tSolo.coord)] = 'tower';
      s.tiles[hexKey(tAxis.coord)] = 'tower';
      s.tiles[hexKey(tAxisNeighbor.coord)] = 'tower';
      s.tiles[hexKey(tPurity.coord)] = 'tower';
      s.tiles[hexKey(tPrismAmp.coord)] = 'tower';
      s.tiles[hexKey(tHaste.coord)] = 'tower';
      s.slates = {
        [hexKey(tSolo.coord)]: 'slate_solo',
        [hexKey(tAxis.coord)]: 'slate_axis',
        [hexKey(tPurity.coord)]: 'slate_purity',
        [hexKey(tPrismAmp.coord)]: 'slate_prism_amp',
        [hexKey(tHaste.coord)]: 'slate_path_haste',
      };
    }

    // slate_solo: 0.45 * 1.3 * 1.4 vs 0.45 * 1.3
    expect(getTowerAdditiveDamageBonus(withB02.towers[0]!, withB02)).toBeCloseTo(
      getTowerAdditiveDamageBonus(base.towers[0]!, base) * 1.4,
      6,
    );
    // slate_axis: 0.15 * 1.3 * 1.4 vs 0.15 * 1.3
    expect(getTowerAdditiveDamageBonus(withB02.towers[1]!, withB02)).toBeCloseTo(
      getTowerAdditiveDamageBonus(base.towers[1]!, base) * 1.4,
      6,
    );
    // slate_purity: damageBonus scaled by 1.4x (count & haste unchanged)
    expect(getTowerSameColorPurityBonus(withB02.towers[3]!, withB02).damageBonus).toBeCloseTo(
      getTowerSameColorPurityBonus(base.towers[3]!, base).damageBonus * 1.4,
      6,
    );
    // slate_prism_amp: 2 * 0.18 * 1.3 * 1.4 vs 2 * 0.18 * 1.3
    expect(getTowerAdditiveDamageBonus(withB02.towers[4]!, withB02)).toBeCloseTo(
      getTowerAdditiveDamageBonus(base.towers[4]!, base) * 1.4,
      6,
    );
    // slate_path_haste: haste bonus delta scaled by 1.4x
    const noSlate = createSpireRunState(20261401, { schoolId: 'sculptor' });
    noSlate.towers.push(structuredClone(tHaste));
    const baseSpd = getTowerAttackSpeed(noSlate.towers[0]!, noSlate);
    expect(getTowerAttackSpeed(withB02.towers[5]!, withB02) - baseSpd).toBeCloseTo(
      (getTowerAttackSpeed(base.towers[5]!, base) - baseSpd) * 1.4,
      6,
    );
  });

  it('caps S2R-C11 maxHp gain strictly at +6 even at A7+ (12 HP -> 18 HP) and persists across save round-trip', () => {
    const state = createSpireRunState(20261402, { schoolId: 'tinker', ascension: 7 });
    expect(state.maxHp).toBe(12);
    state.relics.push('S2R-C11');
    state.phase = 'COMBAT';

    for (let i = 0; i < 4; i++) {
      const herald = spawnEnemy(state, 'HERALD', 10);
      dealDamageToEnemy(state, herald, 100, { sourceTower: null, isTrueDamage: true });
    }
    expect(state.maxHp).toBe(16);
    expect(state.eclipseSpecimenGained).toBe(4);

    state.enemies = state.enemies.filter((e) => e.hp > 0);
    const restored = deserializeState(serializeState(state));
    expect(restored.eclipseSpecimenGained).toBe(4);

    for (let i = 0; i < 5; i++) {
      const herald = spawnEnemy(restored, 'HERALD', 10);
      dealDamageToEnemy(restored, herald, 100, { sourceTower: null, isTrueDamage: true });
    }
    expect(restored.maxHp).toBe(18);
    expect(restored.eclipseSpecimenGained).toBe(6);
  });

  it('keeps relic and fixture copy aligned with actual runtime constants', () => {
    expect(SPIRE2_RELICS_BY_ID['S2R-L01']!.description).toContain(`+${Math.round(PRISM_LENS_BOUNCE_BONUS * 100)}%`);
    expect(SPIRE2_RELICS_BY_ID['S2R-E01']!.description).toContain(`+${Math.round(EMBER_MORTAR_CRUCIBLE_BONUS * 100)}%`);
    expect(SPIRE2_RELICS_BY_ID['S2R-V01']!.description).toContain(`+${Math.round(VOLT_CONDUCTOR_PYLON_BONUS * 100)}%`);
    expect(SPIRE_DATA.terrainCards.arc_pylon.description).toContain(`+${Math.round(VOLT_CONDUCTOR_PYLON_BONUS * 100)}%`);
    expect(SPIRE2_RELICS_BY_ID['S2R-C01']!.description).toContain('2.0s');
    expect(SPIRE2_RELICS_BY_ID['S2R-C02']!.description).not.toContain('牆／');
    expect(SPIRE2_RELICS_BY_ID['S2R-C07']!.description).not.toContain('緩速裂痕');
  });
});
