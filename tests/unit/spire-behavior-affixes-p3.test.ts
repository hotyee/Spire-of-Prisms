import { describe, expect, it } from 'vitest';
import { dealDamageToEnemy, spawnEnemy } from '../../src/core/combat';
import { createSpireRunState, generateSpireActGraph } from '../../src/core/simulation';
import { SPIRE_ENCOUNTERS } from '../../src/data/spire-encounters-schema';
import type { SpireAffixId } from '../../src/core/types';

describe('Spire behavior affixes PR-3', () => {
  it('loads all 14 affixes in spire-encounters.json and gates behavior affixes to Act 1 F3+ / Act 2+', () => {
    const ids = Object.keys(SPIRE_ENCOUNTERS.affixes);
    expect(ids.length).toBe(14);
    const behavior = new Set<SpireAffixId>([
      'shielded',
      'haste_turn',
      'toxic_wake',
      'rally',
      'fortified_boss',
      'cursed_path',
      'hardened_carapace',
      'kinetic_rush',
      'synchronized',
      'heavy_leak',
    ]);
    for (let seed = 1; seed <= 12; seed++) {
      const g1 = generateSpireActGraph(seed, 1, 0, 7);
      for (const n of g1.filter((x) => x.floor < 3)) {
        for (const a of n.affixes ?? []) {
          expect(behavior.has(a)).toBe(false);
        }
      }
    }
    const seen = new Set<SpireAffixId>();
    for (let seed = 1; seed <= 30; seed++) {
      const g2 = generateSpireActGraph(seed, 2, 0, 7);
      for (const n of g2) {
        for (const a of n.affixes ?? []) seen.add(a);
      }
    }
    for (const b of behavior) {
      expect(seen.has(b)).toBe(true);
    }
  });

  it('spawns non-boss enemies with 20% maxHp shield under shielded affix', () => {
    const state = createSpireRunState(101, { schoolId: 'tinker' });
    state.spire!.activeAffixes = ['shielded'];
    const grunt = spawnEnemy(state, 'GRUNT', 200);
    expect(grunt.shieldHp).toBe(40);
    expect(grunt.shieldMax).toBe(40);
    const boss = spawnEnemy(state, 'BOSS_STONEHIDE', 1000);
    expect(boss.shieldHp ?? 0).toBe(0);
  });

  it('spawns 1 SPLITTER_MINI on non-elite death under toxic_wake affix', () => {
    const state = createSpireRunState(202, { schoolId: 'tinker' });
    state.spire!.activeAffixes = ['toxic_wake'];
    const grunt = spawnEnemy(state, 'GRUNT', 100);
    dealDamageToEnemy(state, grunt, 500, { sourceTower: null, isTrueDamage: true });
    expect(state.enemies.some((e) => e.archetype === 'SPLITTER_MINI')).toBe(true);
  });

  it('grants rallyTimer to nearby allies when an elite dies under rally affix', () => {
    const state = createSpireRunState(303, { schoolId: 'tinker' });
    state.spire!.activeAffixes = ['rally'];
    const herald = spawnEnemy(state, 'HERALD', 100);
    const ally = spawnEnemy(state, 'GRUNT', 100);
    ally.currentHex = { ...herald.currentHex };
    dealDamageToEnemy(state, herald, 500, { sourceTower: null, isTrueDamage: true });
    expect(ally.rallyTimer).toBeCloseTo(1.2, 4);
  });

  it('adds a HERALD group to waves with fortified_boss affix', () => {
    let found = false;
    for (let seed = 1; seed <= 30 && !found; seed++) {
      const g = generateSpireActGraph(seed, 2, 0, 7);
      const node = g.find((n) => n.affixes?.includes('fortified_boss') && n.waveDef);
      if (node) {
        expect(node.waveDef!.groups.some((gr) => gr.archetype === 'HERALD')).toBe(true);
        found = true;
      }
    }
    expect(found).toBe(true);
  });
});
