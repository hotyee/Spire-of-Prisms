import { describe, expect, it } from 'vitest';
import { applySpire2ColorStatus, dealDamageToEnemy, spawnEnemy } from '../../src/core/combat';
import { hexKey } from '../../src/core/hex';
import { createSpireRunState, generateSpireActGraph, SPIRE2_FLOORS_PER_ACT } from '../../src/core/simulation';
import { stepCombatTick } from '../../src/core/waves';
import { ENEMY_SPRITE_FRAMES } from '../../src/render/enemy-sprites';
import type { GemColor, Tower } from '../../src/core/types';

function makeColorTower(id: number, color: GemColor, supportColors: GemColor[] = []): Tower {
  return {
    id,
    coord: { q: 0, r: 0 },
    color,
    tier: 3,
    overcharge: 0,
    elementSockets: supportColors.map((c) => ({ color: c, tier: 1 })),
    ruleCoreIds: [],
    targeting: 'first',
    cooldown: 0,
    totalDamage: 0,
    kills: 0,
    socketLocked: false,
    pinnedDir: null,
    pinnedHex: null,
    masteryCount: 0,
  } as unknown as Tower;
}

describe('#3 Enemy color-counter mechanics, CHANTER, PRISM_SHELL & new affixes', () => {
  it('melts shields at 2x speed with red burn DoT and bypasses shields completely while orange-vulnerable', () => {
    const state = createSpireRunState(501, { schoolId: 'tinker' });
    state.phase = 'COMBAT';

    // Red burn DoT deals 2x damage to shield
    const burner = spawnEnemy(state, 'AEGIS', 1000);
    burner.baseArmor = 0;
    burner.shieldMax = 300;
    burner.shieldHp = 300;
    burner.shieldTimer = 10;
    burner.burnDps = 50;
    burner.burnRemaining = 3;
    stepCombatTick(state, 1.0);
    expect(burner.shieldHp).toBeCloseTo(200, 3);
    expect(burner.hp).toBe(1000);

    // Orange vulnerable bypasses shield directly to HP
    const vulnTarget = spawnEnemy(state, 'AEGIS', 1000);
    vulnTarget.baseArmor = 0;
    vulnTarget.shieldMax = 300;
    vulnTarget.shieldHp = 300;
    vulnTarget.shieldTimer = 10;
    vulnTarget.vulnRemaining = 3.0;
    vulnTarget.vulnBonus = 0.25;
    dealDamageToEnemy(state, vulnTarget, 100, { sourceTower: null, isTrueDamage: true });
    expect(vulnTarget.shieldHp).toBe(300);
    expect(vulnTarget.hp).toBeCloseTo(875, 3);
  });

  it('resets CHARGER, BERSERKER, and kinetic_rush speed ramps under blue chill', () => {
    const state = createSpireRunState(502, { schoolId: 'tinker' });
    state.phase = 'COMBAT';
    state.spire!.activeAffixes = ['kinetic_rush'];
    const blueTower = makeColorTower(1, 'blue');

    const charger = spawnEnemy(state, 'CHARGER', 2000);
    charger.straightSteps = 5;
    charger.kineticTime = 8;
    applySpire2ColorStatus(state, blueTower, charger, 20);
    expect(charger.straightSteps).toBe(0);
    expect(charger.kineticTime).toBe(0);

    const berserker = spawnEnemy(state, 'BERSERKER', 2000);
    berserker.aliveTime = 12;
    berserker.kineticTime = 6;
    applySpire2ColorStatus(state, blueTower, berserker, 20);
    expect(berserker.aliveTime).toBe(0);
    expect(berserker.kineticTime).toBe(0);

    // Stays reset during chill tick
    stepCombatTick(state, 0.5);
    expect(berserker.aliveTime).toBe(0);
    expect(berserker.kineticTime).toBe(0);
  });

  it('stacks hardenArmor on JUGGER and hardened_carapace affix, and clears + blocks while purple-shattered', () => {
    const state = createSpireRunState(503, { schoolId: 'tinker' });
    state.phase = 'COMBAT';
    const redTower = makeColorTower(1, 'red');
    const purpleTower = makeColorTower(2, 'red', ['blue']);

    // JUGGER: +8 armor per 5 direct hits, cap +40
    const jugger = spawnEnemy(state, 'JUGGER', 50000);
    for (let i = 0; i < 30; i++) {
      dealDamageToEnemy(state, jugger, 10, { sourceTower: redTower });
    }
    expect(jugger.hardenArmor).toBe(40);

    // Purple shatter clears hardening immediately and prevents re-stacking while active
    applySpire2ColorStatus(state, purpleTower, jugger, 50);
    expect(jugger.hardenArmor).toBe(0);
    expect(jugger.hardenHits).toBe(0);
    for (let i = 0; i < 10; i++) {
      dealDamageToEnemy(state, jugger, 10, { sourceTower: redTower });
    }
    expect(jugger.hardenArmor).toBe(0);

    // hardened_carapace affix: +6 armor per 4 direct hits, cap +36
    state.spire!.activeAffixes = ['hardened_carapace'];
    const grunt = spawnEnemy(state, 'GRUNT', 50000);
    for (let i = 0; i < 28; i++) {
      dealDamageToEnemy(state, grunt, 10, { sourceTower: redTower });
    }
    expect(grunt.hardenArmor).toBe(36);
  });

  it('CHANTER completes 1.5s channel to shield+rally allies, and is interrupted by yellow stun or slate_repulse', () => {
    const state = createSpireRunState(504, { schoolId: 'tinker' });
    state.phase = 'COMBAT';
    const yellowTower = makeColorTower(1, 'yellow');

    const chanter = spawnEnemy(state, 'CHANTER', 2000);
    const ally = spawnEnemy(state, 'GRUNT', 1000);
    ally.currentHex = { ...chanter.currentHex };
    chanter.chantCooldown = 0.05;
    chanter.chantCastRemaining = 0;

    // Begin chant
    stepCombatTick(state, 0.1);
    expect(chanter.chantCastRemaining).toBeGreaterThan(0);

    // Complete channel -> 20% shield + rallyTimer 3.0s
    stepCombatTick(state, 1.6);
    expect(chanter.chantCastRemaining).toBe(0);
    expect(ally.shieldHp).toBe(200);
    expect(ally.rallyTimer).toBeGreaterThanOrEqual(2.5);

    // Interrupt by yellow stun (even if stunImmunity > 0)
    chanter.chantCastRemaining = 1.2;
    chanter.stunImmunity = 5.0;
    applySpire2ColorStatus(state, yellowTower, chanter, 30);
    expect(chanter.chantCastRemaining).toBe(0);
    expect(chanter.chantCooldown).toBe(4.0);
    expect(chanter.stunRemaining).toBeGreaterThanOrEqual(1.0);

    // Interrupt by slate_repulse spatial displacement
    const chanter2 = spawnEnemy(state, 'CHANTER', 2000);
    chanter2.pathIndex = Math.min(chanter2.path.length - 1, 2);
    chanter2.currentHex = chanter2.path[1]!;
    chanter2.chantCastRemaining = 1.1;
    chanter2.stunRemaining = 0;
    chanter2.stunImmunity = 0;
    state.slates = { ...(state.slates ?? {}), [hexKey(chanter2.currentHex)]: 'slate_repulse' };
    state.slatePulseTimers = { [hexKey(chanter2.currentHex)]: 0 };
    stepCombatTick(state, 0.05);
    expect(chanter2.chantCastRemaining).toBe(0);
    expect(chanter2.chantCooldown).toBe(4.0);
    expect(chanter2.stunRemaining).toBeGreaterThanOrEqual(0.9);
  });

  it('PRISM_SHELL caps direct hits above 12% maxHp, relaxes to 25% when vulnerable, and lets green poison bypass cap', () => {
    const state = createSpireRunState(505, { schoolId: 'tinker' });
    state.phase = 'COMBAT';
    const redTower = makeColorTower(1, 'red');

    // Direct hit 500 on 1000 maxHp (0 armor): cap 120 + 0.3 * (500 - 120) = 234
    const shell = spawnEnemy(state, 'PRISM_SHELL', 1000);
    shell.baseArmor = 0;
    dealDamageToEnemy(state, shell, 500, { sourceTower: redTower });
    expect(1000 - shell.hp).toBeCloseTo(234, 2);

    // Vulnerable relaxes cap to 25% maxHp (250) and multiplies raw damage (+25% -> 625)
    // 250 + 0.3 * (625 - 250) = 362.5
    const vulnShell = spawnEnemy(state, 'PRISM_SHELL', 1000);
    vulnShell.baseArmor = 0;
    vulnShell.vulnRemaining = 3.0;
    vulnShell.vulnBonus = 0.25;
    dealDamageToEnemy(state, vulnShell, 500, { sourceTower: redTower });
    expect(1000 - vulnShell.hp).toBeCloseTo(362.5, 2);

    // True damage poison DoT bypasses soft cap & armor completely
    const poisonShell = spawnEnemy(state, 'PRISM_SHELL', 1000);
    poisonShell.poisonStacks.push({ dps: 300, remaining: 3.0 });
    stepCombatTick(state, 1.0);
    expect(1000 - poisonShell.hp).toBeCloseTo(300, 1);
  });

  it('keeps CHANTER and PRISM_SHELL out of Act 1 floor 0 across seeds', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const g1 = generateSpireActGraph(seed, 1, 0, SPIRE2_FLOORS_PER_ACT);
      for (const n of g1.filter((x) => x.floor === 0)) {
        for (const arch of n.enemyArchetypes ?? []) {
          expect(arch).not.toBe('CHANTER');
          expect(arch).not.toBe('PRISM_SHELL');
        }
      }
    }
  });

  it('assigns unique non-overlapping packed sprite atlas frames for CHANTER and PRISM_SHELL', () => {
    expect(ENEMY_SPRITE_FRAMES.CHANTER).toMatchObject({ x: 256, y: 384, w: 128, h: 128 });
    expect(ENEMY_SPRITE_FRAMES.PRISM_SHELL).toMatchObject({ x: 384, y: 384, w: 128, h: 128 });
    const seen = new Set<string>();
    for (const [arch, f] of Object.entries(ENEMY_SPRITE_FRAMES)) {
      const key = `${f.x},${f.y},${f.w},${f.h}`;
      expect(seen.has(key), `Duplicate frame ${key} for ${arch}`).toBe(false);
      seen.add(key);
    }
    expect(seen.size).toBe(25);
  });
});
