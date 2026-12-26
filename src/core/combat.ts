import { ECONOMY, ENEMY_META, GEM_COLORS, GEM_SPECS, LORDS_BY_ID, SOCKET_VALUES, SPIRE_DATA } from './data';
import { getAltarSlatePowerMult, getPrismWeaverRefractionProcMult, getTowerUnifiedBaseDamage } from './schools';
import { applyEclipseSpecimenOnKill, isEnemyFasterThanBaseline } from './spire2-relics';
import {
  getEmberCrucibleBonus,
  getEmberMortarMaxChains,
  getEmberMortarMaxHitsPerEnemy,
  getPrismLensBounceBonus,
  getPrismLensMaxBounces,
  getPrismLensMaxHitsPerEnemy,
  getVoltConductorMaxPylonHops,
  getVoltConductorPylonBonus,
  getVoltConductorPylonRange,
  hasAshShockwaveRelic,
  hasEmberFuseRelic,
  hasIonAftershockRelic,
  hasPrismLensBounceVuln,
  hasPrismLensEndpointPulse,
} from './spire2-school-relics';
import { getSpireActiveAffixBonuses } from './spire';
import { resolveRefractionForm } from './spire2';
import {
  axialToUnitPixel,
  castHexRay,
  castHexRayChain,
  hexDisk,
  hexDistance,
  hexEquals,
  hexKey,
  hexLineBetween,
  hexNeighbors,
} from './hex';
import {
  getMaxPoisonStacks,
  getPoisonDuration,
  getTowerDistinctColors,
  getTowerEffectiveRange,
  getTowerEffectiveness,
  getTowerSameColorCount,
  getTowerSameColorMaxTier,
  getTowerSlate,
  getTowerTotalGemTier,
  isCoordNearRestoredPrism,
  isCoordOnPlateau,
  pushSound,
  pushVisual,
  withRng,
} from './state';
import type {
  Enemy,
  EnemyArchetype,
  GameState,
  GemColor,
  GemTier,
  HazardZone,
  HexCoord,
  SocketedGem,
  TileKind,
  Tower,
} from './types';

function nonVoidHexDisk(state: GameState, center: HexCoord, radius: number): HexCoord[] {
  return hexDisk(center, radius, state.map.cols, state.map.rows).filter(
    (h) => state.tiles[hexKey(h)] !== 'void',
  );
}

export function buildPhaserPath(
  start: HexCoord,
  checkpoints: readonly HexCoord[],
  goal: HexCoord,
): HexCoord[] {
  const waypoints: HexCoord[] = [start, ...checkpoints, goal];
  const out: HexCoord[] = [];
  for (let i = 0; i < waypoints.length - 1; i++) {
    const seg = hexLineBetween(waypoints[i]!, waypoints[i + 1]!);
    if (i > 0) seg.shift();
    out.push(...seg);
  }
  return out;
}

export function isObstacleTile(kind: TileKind | undefined): boolean {
  return kind === 'wall' || kind === 'tower' || kind === 'rock' || kind === 'mine' || kind === 'ancient_prism';
}

export function spawnEnemy(
  state: GameState,
  archetype: EnemyArchetype,
  hp: number,
  overridePos?: { x: number; y: number; path: HexCoord[]; pathIndex: number; progress: number; currentHex: HexCoord },
): Enemy {
  const meta = ENEMY_META[archetype];
  const path = overridePos ? overridePos.path : state.path.slice();
  const startHex = overridePos ? overridePos.currentHex : path[0]!;
  const startPx = overridePos ? { x: overridePos.x, y: overridePos.y } : axialToUnitPixel(startHex);

  const asc = state.runConfig.ascension;
  const spireAffix = getSpireActiveAffixBonuses(state);
  const enemy: Enemy = {
    id: state.nextEntityId++,
    archetype,
    name: meta.name,
    isElite: meta.isElite,
    isBoss: meta.isBoss,
    hp,
    maxHp: hp,
    baseSpeed:
      meta.baseSpeed *
      (asc >= 6 ? SPIRE_DATA.ascensionTuning.a6SpeedMult : 1.0) *
      spireAffix.speedMult *
      (state.relics.includes('S2R-B02') ? 1.18 : 1),
    baseArmor: Math.max(
      0,
      meta.baseArmor +
        (state.map.modifier?.armorBonus ?? 0) +
        spireAffix.armorBonus +
        (meta.isBoss && asc >= 8 ? SPIRE_DATA.ascensionTuning.a8BossArmorBonus : 0) +
        (state.relics.includes('S2R-B04') ? 12 : 0),
    ),
    leakCost: meta.leakCost,
    rewardGold: meta.rewardGold,
    x: startPx.x,
    y: startPx.y,
    currentHex: startHex,
    path,
    pathIndex: overridePos ? overridePos.pathIndex : Math.min(1, path.length - 1),
    progress: overridePos ? overridePos.progress : 0,
    lastMoveDir: -1,
    straightSteps: 0,
    recentTurnTimer: 0,
    phasedWallKeys: [],
    bossThresholdTriggered: 0,
    bossStepCounter: 0,
    bossPhase: 1,
    auraDamageReduction: 0,
    auraSpeedBonus: 0,
    burnDps: 0,
    burnRemaining: 0,
    chillRatio: 0,
    chillRemaining: 0,
    frostAccum: 0,
    freezeRemaining: 0,
    freezeImmunity: 0,
    bossTenacityMax: meta.isBoss ? Math.round(250 * (asc >= 8 ? 1.4 : 1.0)) : 100,
    shockBonus: 0,
    shockRemaining: 0,
    shatterAmount: 0,
    shatterRemaining: 0,
    poisonStacks: [],
    detonateCooldown: 0,
    hazardLingerTimer: 0,
    hazardLingerDps: 0,
    ...(archetype === 'AEGIS'
      ? { shieldHp: 0, shieldMax: 0, shieldTimer: 0, shieldCooldown: 2.0 }
      : archetype === 'BOSS_PALEASTRAL'
        ? {
            shieldHp: Math.round(hp * 0.3),
            shieldMax: Math.round(hp * 0.3),
            shieldTimer: 999,
          }
        : !meta.isBoss && state.spire?.activeAffixes?.includes('shielded')
          ? {
              shieldHp: Math.round(hp * 0.2),
              shieldMax: Math.round(hp * 0.2),
              shieldTimer: 99,
            }
          : {}),
    ...(archetype === 'PHASER' ? { blinkCooldown: 3.5 } : {}),
    ...(archetype === 'HEALER' || archetype === 'BOSS_OBSERVER' ? { healCooldown: 2.8 } : {}),
    ...(archetype === 'BERSERKER' || archetype === 'BOSS_SUNDIAL' ? { aliveTime: 0 } : {}),
    ...(archetype === 'CHANTER' ? { chantCooldown: 2.5, chantCastRemaining: 0 } : {}),
    hitFlash: 0,
  };
  state.enemies.push(enemy);
  return enemy;
}

export function interruptChanter(state: GameState, enemy: Enemy): boolean {
  if (enemy.archetype !== 'CHANTER' || (enemy.chantCastRemaining ?? 0) <= 0) return false;
  enemy.chantCastRemaining = 0;
  enemy.chantCooldown = 4.0;
  enemy.stunRemaining = Math.max(enemy.stunRemaining ?? 0, 1.0);
  pushVisual(state, {
    kind: 'float_text',
    color: '#fde047',
    x1: enemy.x,
    y1: enemy.y - 0.55,
    text: '⚡ 打斷詠唱!',
    duration: 0.95,
  });
  pushSound(state, 'shock');
  return true;
}

export interface ElementalPayloadEntry {
  color: GemColor;
  tier: GemTier;
  overcharge?: number;
}

export function applyElementalPayloads(
  state: GameState,
  enemy: Enemy,
  _tower: Tower,
  effectiveness: number,
  elements: ElementalPayloadEntry[],
): { directDmgBonus: number; extraCritChance: number; triggerDetonate: boolean } {
  let directDmgBonus = 0;
  let extraCritChance = 0;
  const triggerDetonate = false;
  for (const el of elements) {
    const tIdx = el.tier - 1;
    const ocMult = Math.pow(2, el.overcharge ?? 0);

    if (el.color === 'red') {
      const burnTotal = SOCKET_VALUES.red.burnTotal[tIdx]! * effectiveness * ocMult;
      const burnDps = burnTotal / 3.0;
      if (burnDps >= enemy.burnDps || enemy.burnRemaining <= 0) {
        enemy.burnDps = burnDps;
      }
      enemy.burnRemaining = 3.0;
      directDmgBonus += SOCKET_VALUES.red.dmgBonus[tIdx]! * effectiveness * (1 + (el.overcharge ?? 0) * 0.5);
    } else if (el.color === 'blue') {
      const chill = SOCKET_VALUES.blue.chillRatio[tIdx]! * effectiveness * (1 + (el.overcharge ?? 0) * 0.25);
      const isUnstoppable = enemy.archetype === 'UNSTOPPABLE';
      const maxSlow = isUnstoppable ? 0.25 : 0.6;
      enemy.chillRatio = Math.min(maxSlow, Math.max(enemy.chillRatio, chill));
      const cursedMult = state.spire?.activeAffixes?.includes('cursed_path') ? 0.75 : 1;
      enemy.chillRemaining = 2.5 * cursedMult;

      if (!isUnstoppable && enemy.freezeRemaining <= 0 && enemy.freezeImmunity <= 0) {
        const frostGain =
          SOCKET_VALUES.blue.frostAccum[tIdx]! *
          effectiveness *
          ocMult;
        enemy.frostAccum += frostGain;
        if (enemy.frostAccum >= enemy.bossTenacityMax) {
          enemy.frostAccum = 0;
          enemy.freezeRemaining = 1.0;
          enemy.freezeImmunity = enemy.isBoss ? 5.0 : 4.0;
          if (enemy.isBoss) enemy.bossTenacityMax *= 1.4;
          pushVisual(state, {
            kind: 'float_text',
            color: '#7dd3fc',
            x1: enemy.x,
            y1: enemy.y - 0.35,
            text: '❄ 凍結!',
            duration: 0.9,
          });
          pushSound(state, 'freeze');
        }
      }
    } else if (el.color === 'yellow') {
      const shock = SOCKET_VALUES.yellow.shockBonus[tIdx]! * effectiveness * (1 + (el.overcharge ?? 0) * 0.35);
      if (shock >= enemy.shockBonus || enemy.shockRemaining <= 0) {
        enemy.shockBonus = shock;
      }
      enemy.shockRemaining = 3.0;
    } else if (el.color === 'green') {
      const maxStacks = getMaxPoisonStacks(state);
      const baseDur = getPoisonDuration(state);
      const dps = SOCKET_VALUES.green.poisonDps[tIdx]! * effectiveness * ocMult;
      if (enemy.poisonStacks.length < maxStacks) {
        enemy.poisonStacks.push({ dps, remaining: baseDur });
      } else {
        enemy.poisonStacks[0] = { dps: Math.max(enemy.poisonStacks[0]!.dps, dps), remaining: baseDur };
      }
      for (const st of enemy.poisonStacks) {
        st.remaining = Math.min(baseDur, st.remaining + 1.5);
      }
    } else if (el.color === 'purple') {
      const shred = SOCKET_VALUES.purple.shatterArmor[tIdx]! * effectiveness * ocMult;
      if (shred >= enemy.shatterAmount || enemy.shatterRemaining <= 0) {
        enemy.shatterAmount = shred;
      }
      enemy.shatterRemaining = 4.0;
      extraCritChance += SOCKET_VALUES.purple.critChance[tIdx]! * effectiveness;
    }
  }

  return { directDmgBonus, extraCritChance, triggerDetonate };
}

export function dealDamageToEnemy(
  state: GameState,
  enemy: Enemy,
  rawDamage: number,
  options: {
    sourceTower: Tower | null;
    isTrueDamage?: boolean;
    ignoreArmorRatio?: number;
    forceCrit?: boolean;
    forceNegArmor?: boolean;
    critChance?: number;
    critMult?: number;
    shapeFalloff?: number;
    extraBonusMult?: number;
    fromDeathChain?: boolean;
    isFireDamage?: boolean;
    ignoreAura?: boolean;
    allowFractional?: boolean;
    shieldDmgMult?: number;
    onCrit?: (dealtDmg: number) => void;
  },
): number {
  if (enemy.hp <= 0) return 0;

  let armorMult = 1.0;
  if (!options.isTrueDamage) {
    const armorFloor = -15;
    const prismPhaseArmor = enemy.archetype === 'BOSS_PRISMDEVOURER' && enemy.bossPhase === 1 ? 35 : 0;
    const sundialArmor = enemy.archetype === 'BOSS_SUNDIAL' && enemy.bossPhase === 2 ? 30 : 0;
    const shreddedArmor =
      enemy.baseArmor +
      prismPhaseArmor +
      sundialArmor +
      (enemy.hardenArmor ?? 0) -
      enemy.shatterAmount;
    let effArmor = options.forceNegArmor ? Math.min(-15, shreddedArmor) : shreddedArmor;
    if (options.ignoreArmorRatio && effArmor > 0) {
      effArmor *= 1 - options.ignoreArmorRatio;
    }
    effArmor = Math.max(armorFloor, effArmor);
    armorMult = effArmor >= 0 ? 100 / (100 + effArmor) : 1 + Math.abs(effArmor) / 100;
  }

  let critMult = 1.0;
  let didCrit = false;
  const totalCritChance = options.critChance ?? 0;
  if (
    options.forceCrit ||
    (totalCritChance > 0 && withRng(state, (rng) => rng.next() < totalCritChance))
  ) {
    critMult = options.critMult ?? 1.75;
    didCrit = true;
  }

  let relicBonus = 0;
  if (state.relics.includes('S2R-C11') && (enemy.isElite || enemy.isBoss)) {
    relicBonus += 0.18;
  }
  if (state.relics.includes('S2R-C16') && enemy.maxHp > 0) {
    const hpRatio = enemy.hp / enemy.maxHp;
    if (!enemy.isBoss && hpRatio < 0.3) relicBonus += 0.2;
    else if (enemy.isBoss && hpRatio < 0.2) relicBonus += 0.15;
  }
  if ((enemy.vulnRemaining ?? 0) > 0) {
    relicBonus += enemy.vulnBonus ?? 0.25;
  }
  if (options.sourceTower) {
    if (state.relics.includes('S2R-C14') && hexDistance(options.sourceTower.coord, enemy.currentHex) >= 4) {
      relicBonus += 0.16;
    }
    if (state.relics.includes('S2R-C19') && isEnemyFasterThanBaseline(enemy)) {
      relicBonus += 0.18;
    }
    if (getTowerSlate(options.sourceTower, state) === 'slate_sniper') {
      const dist = hexDistance(options.sourceTower.coord, enemy.currentHex);
      if (dist > 1) {
        relicBonus += Math.min(6, dist) * 0.1 * getAltarSlatePowerMult(state);
      }
    }
    if ((enemy.bendImbalanceRemaining ?? 0) > 0) {
      relicBonus += 0.4;
    }
    if ((enemy.spatialImbalanceRemaining ?? 0) > 0) {
      relicBonus += 0.35;
    }
  }

  const shockMult = 1 + (enemy.shockRemaining > 0 ? enemy.shockBonus : 0);
  const auraMult = options.ignoreAura ? 1.0 : 1 - enemy.auraDamageReduction;
  const fireResistMult = options.isFireDamage ? 1 - (state.map.modifier?.fireResist ?? 0) : 1.0;
  const computed =
    rawDamage *
    (options.shapeFalloff ?? 1.0) *
    armorMult *
    shockMult *
    (1 + relicBonus + (options.extraBonusMult ?? 0)) *
    critMult *
    auraMult *
    fireResistMult;
  let dmg = options.allowFractional ? Math.max(0, computed) : Math.max(1, computed);

  // PRISM_SHELL: soft single-hit cap (12% maxHp, relaxed to 25% while vulnerable); 70% excess damping. True damage bypasses.
  if (enemy.archetype === 'PRISM_SHELL' && !options.isTrueDamage && options.sourceTower) {
    const capRatio = (enemy.vulnRemaining ?? 0) > 0 ? 0.25 : 0.12;
    const softCap = Math.max(1, enemy.maxHp * capRatio);
    if (dmg > softCap) {
      dmg = softCap + (dmg - softCap) * 0.3;
    }
  }

  const prevHp = enemy.hp;
  let remainingDmg = dmg;
  let absorbedByShield = 0;
  const bypassShield = (enemy.vulnRemaining ?? 0) > 0;
  if (!bypassShield && (enemy.shieldHp ?? 0) > 0 && remainingDmg > 0) {
    const shMult = options.shieldDmgMult ?? 1;
    const shieldHit = remainingDmg * shMult;
    absorbedByShield = Math.min(enemy.shieldHp!, shieldHit);
    enemy.shieldHp! -= absorbedByShield;
    remainingDmg = Math.max(0, remainingDmg - absorbedByShield / shMult);
    if (enemy.shieldHp! <= 0) {
      enemy.shieldHp = 0;
      pushSound(state, 'shield_break');
      triggerBreakerResonatorSlow(state, enemy);
      if (enemy.archetype === 'BOSS_PALEASTRAL' && enemy.hp > 0) {
        enemy.stunRemaining = Math.max(enemy.stunRemaining ?? 0, 1.5);
        enemy.vulnRemaining = Math.max(enemy.vulnRemaining ?? 0, 3.0);
        pushVisual(state, {
          kind: 'float_text',
          color: '#fef08a',
          x1: enemy.x,
          y1: enemy.y - 0.6,
          text: '✦ 破盾硬直!',
          duration: 1.2,
        });
      }
    }
  }
  enemy.hp -= remainingDmg;
  enemy.hitFlash = 0.14;

  // JUGGER & hardened_carapace affix: accumulate bonus armor on direct non-true hits unless shattered
  if (
    enemy.hp > 0 &&
    options.sourceTower &&
    !options.fromDeathChain &&
    !options.isTrueDamage &&
    enemy.shatterRemaining <= 0
  ) {
    const isJugger = enemy.archetype === 'JUGGER';
    const hasCarapace = Boolean(state.spire?.activeAffixes?.includes('hardened_carapace'));
    if (isJugger || hasCarapace) {
      const hits = (enemy.hardenHits ?? 0) + 1;
      enemy.hardenHits = hits;
      enemy.hardenArmor =
        isJugger && hasCarapace
          ? Math.min(48, Math.floor(hits / 4) * 8)
          : isJugger
            ? Math.min(40, Math.floor(hits / 5) * 8)
            : Math.min(36, Math.floor(hits / 4) * 6);
    }
  }

  if (options.sourceTower) {
    options.sourceTower.totalDamage += absorbedByShield + Math.min(prevHp, remainingDmg);
  }
  if (didCrit && options.onCrit) {
    options.onCrit(dmg);
  }

  if (enemy.archetype === 'BOSS_STONEHIDE' && enemy.hp > 0) {
    const lostRatio = 1 - enemy.hp / enemy.maxHp;
    const expectedThresholds = Math.min(3, Math.floor(lostRatio / 0.25));
    while (enemy.bossThresholdTriggered < expectedThresholds) {
      enemy.bossThresholdTriggered++;
      for (let i = 0; i < 4; i++) {
        spawnEnemy(state, 'SWARM', Math.round(enemy.maxHp * 0.035), {
          x: enemy.x + (i - 1.5) * 0.18,
          y: enemy.y + ((i % 2) - 0.5) * 0.18,
          path: enemy.path,
          pathIndex: enemy.pathIndex,
          progress: enemy.progress,
          currentHex: enemy.currentHex,
        });
      }
      pushVisual(state, {
        kind: 'float_text',
        color: '#fb923c',
        x1: enemy.x,
        y1: enemy.y - 0.5,
        text: '岩甲喚蟲!',
        duration: 1.0,
      });
    }
  }

  if (enemy.archetype === 'BOSS_PRISMDEVOURER' && enemy.hp > 0) {
    const hpRatio = enemy.hp / enemy.maxHp;
    if (hpRatio <= 2 / 3 && enemy.bossPhase < 2) {
      enemy.bossPhase = 2;
      enemy.straightSteps = 0;
      pushVisual(state, {
        kind: 'float_text',
        color: '#f97316',
        x1: enemy.x,
        y1: enemy.y - 0.55,
        text: '⚡ 二階：高速衝鋒!',
        duration: 1.3,
      });
      pushSound(state, 'boss_horn');
    }
    if (hpRatio <= 1 / 3 && enemy.bossPhase < 3) {
      enemy.bossPhase = 3;
      enemy.bossTenacityMax = Math.round(enemy.bossTenacityMax * 1.4);
      const guardHp = Math.max(200, Math.round(enemy.maxHp * 0.04));
      for (let i = 0; i < 2; i++) {
        spawnEnemy(state, 'SPLITTER', guardHp, {
          x: enemy.x + (i === 0 ? -0.22 : 0.22),
          y: enemy.y + (i === 0 ? -0.15 : 0.15),
          path: enemy.path,
          pathIndex: enemy.pathIndex,
          progress: enemy.progress,
          currentHex: enemy.currentHex,
        });
      }
      pushVisual(state, {
        kind: 'float_text',
        color: '#e879f9',
        x1: enemy.x,
        y1: enemy.y - 0.65,
        text: '🌈 三階：稜鏡分裂!',
        duration: 1.4,
      });
      pushSound(state, 'boss_horn');
    }
  }

  if (enemy.archetype === 'BOSS_SLAGCORE' && enemy.hp > 0) {
    const lostRatio = 1 - enemy.hp / enemy.maxHp;
    const expectedThresholds = Math.min(3, Math.floor(lostRatio / 0.25));
    while (enemy.bossThresholdTriggered < expectedThresholds) {
      enemy.bossThresholdTriggered++;
      enemy.bossOverheatTimer = 4.0;
      enemy.vulnRemaining = Math.max(enemy.vulnRemaining ?? 0, 4.0);
      pushVisual(state, {
        kind: 'float_text',
        color: '#fb923c',
        x1: enemy.x,
        y1: enemy.y - 0.55,
        text: '🔥 過熱衝刺!',
        duration: 1.1,
      });
      pushSound(state, 'boss_horn');
    }
  }

  if (enemy.archetype === 'BOSS_PALEASTRAL' && enemy.hp > 0) {
    const hpRatio = enemy.hp / enemy.maxHp;
    const nextPhase = hpRatio <= 1 / 3 ? 3 : hpRatio <= 2 / 3 ? 2 : 1;
    if (nextPhase > enemy.bossPhase) {
      enemy.bossPhase = nextPhase as 1 | 2 | 3;
      const sh = Math.round(enemy.maxHp * 0.3);
      enemy.shieldHp = sh;
      enemy.shieldMax = sh;
      enemy.shieldTimer = 999;
      for (const ally of state.enemies) {
        if (ally.id !== enemy.id && ally.hp > 0 && hexDistance(ally.currentHex, enemy.currentHex) <= 3) {
          ally.rallyTimer = Math.max(ally.rallyTimer ?? 0, 3.5);
        }
      }
      pushVisual(state, {
        kind: 'float_text',
        color: '#fef08a',
        x1: enemy.x,
        y1: enemy.y - 0.65,
        text: '✦ 星骸護盾!',
        duration: 1.3,
      });
      pushSound(state, 'boss_horn');
    }
  }

  if (enemy.archetype === 'BOSS_SHARDMOTHER' && enemy.hp > 0) {
    const lostRatio = 1 - enemy.hp / enemy.maxHp;
    const expectedThresholds = Math.min(4, Math.floor(lostRatio / 0.2));
    while (enemy.bossThresholdTriggered < expectedThresholds) {
      enemy.bossThresholdTriggered++;
      const miniHp = Math.max(40, Math.round(enemy.maxHp * 0.04));
      for (let i = 0; i < 2; i++) {
        spawnEnemy(state, 'SPLITTER_MINI', miniHp, {
          x: enemy.x + (i === 0 ? -0.2 : 0.2),
          y: enemy.y + (i === 0 ? -0.14 : 0.14),
          path: enemy.path,
          pathIndex: enemy.pathIndex,
          progress: enemy.progress,
          currentHex: enemy.currentHex,
        });
      }
      const sh = Math.round(enemy.maxHp * 0.15);
      enemy.shieldHp = Math.max(enemy.shieldHp ?? 0, sh);
      enemy.shieldMax = Math.max(enemy.shieldMax ?? 0, sh);
      enemy.shieldTimer = 6.0;
      pushVisual(state, {
        kind: 'float_text',
        color: '#e879f9',
        x1: enemy.x,
        y1: enemy.y - 0.55,
        text: '◈ 裂鏡殘影!',
        duration: 1.0,
      });
    }
  }

  if (enemy.archetype === 'BOSS_KALEIDOSCOPE' && enemy.hp > 0) {
    if (enemy.hp / enemy.maxHp <= 0.5 && enemy.bossPhase < 2) {
      enemy.bossPhase = 2;
      const phantomHp = Math.max(150, Math.round(enemy.maxHp * 0.08));
      for (let i = 0; i < 2; i++) {
        spawnEnemy(state, 'PHASER', phantomHp, {
          x: enemy.x + (i === 0 ? -0.24 : 0.24),
          y: enemy.y + (i === 0 ? -0.16 : 0.16),
          path: enemy.path,
          pathIndex: enemy.pathIndex,
          progress: enemy.progress,
          currentHex: enemy.currentHex,
        });
      }
      pushVisual(state, {
        kind: 'float_text',
        color: '#22d3ee',
        x1: enemy.x,
        y1: enemy.y - 0.65,
        text: '✦ 幻影折躍!',
        duration: 1.3,
      });
      pushSound(state, 'boss_horn');
    }
  }

  if (enemy.hp <= 0) {
    const overkill = Math.abs(enemy.hp);
    onEnemyKilled(state, enemy, options.sourceTower, overkill, Boolean(options.fromDeathChain));
  }

  return dmg;
}

function onEnemyKilled(
  state: GameState,
  enemy: Enemy,
  killer: Tower | null,
  overkill: number,
  fromDeathChain: boolean,
): void {
  state.totalKills++;
  const goldMult = state.map.modifier?.goldMult ?? 1;
  state.gold += Math.round(enemy.rewardGold * goldMult);
  if (
    applyEclipseSpecimenOnKill(
      state,
      enemy.isElite || enemy.isBoss,
      state.eclipseSpecimenGained ?? 0,
    )
  ) {
    state.eclipseSpecimenGained = (state.eclipseSpecimenGained ?? 0) + 1;
  }
  if (state.slates) {
    const curKey = hexKey(enemy.currentHex);
    const alchemyHex =
      state.slates[curKey] === 'slate_alchemy'
        ? enemy.currentHex
        : hexNeighbors(enemy.currentHex).find((n) => state.slates?.[hexKey(n)] === 'slate_alchemy');
    if (alchemyHex) {
      const bonus = 1;
      state.gold += bonus;
      const slatePx = axialToUnitPixel(alchemyHex);
      pushVisual(state, {
        kind: 'ring',
        color: '#fbbf24',
        x1: slatePx.x,
        y1: slatePx.y,
        hexes: [alchemyHex],
        duration: 0.45,
      });
      pushVisual(state, {
        kind: 'float_text',
        color: '#fde047',
        x1: enemy.x,
        y1: enemy.y - 0.55,
        text: `💰 煉金+${bonus}G`,
        duration: 1.3,
      });
    }
  }
  if (killer) {
    killer.kills++;
  }

  if (enemy.archetype === 'SPLITTER') {
    const miniHp = Math.max(20, Math.round(enemy.maxHp * 0.22));
    for (let i = 0; i < 3; i++) {
      spawnEnemy(state, 'SPLITTER_MINI', miniHp, {
        x: enemy.x + (i - 1) * 0.2,
        y: enemy.y + (i === 1 ? -0.18 : 0.15),
        path: enemy.path,
        pathIndex: enemy.pathIndex,
        progress: enemy.progress,
        currentHex: enemy.currentHex,
      });
    }
  } else if (
    state.spire?.activeAffixes?.includes('toxic_wake') &&
    !enemy.isElite &&
    enemy.archetype !== 'SPLITTER_MINI'
  ) {
    const miniHp = Math.max(12, Math.round(enemy.maxHp * 0.18));
    spawnEnemy(state, 'SPLITTER_MINI', miniHp, {
      x: enemy.x,
      y: enemy.y,
      path: enemy.path,
      pathIndex: enemy.pathIndex,
      progress: enemy.progress,
      currentHex: enemy.currentHex,
    });
  }
  if (
    state.spire?.activeAffixes?.includes('rally') &&
    (enemy.isElite || (enemy.archetype !== 'SPLITTER_MINI' && enemy.id % 3 === 0))
  ) {
    for (const ally of state.enemies) {
      if (ally.hp > 0 && ally.id !== enemy.id && hexDistance(enemy.currentHex, ally.currentHex) <= 2) {
        ally.rallyTimer = Math.max(ally.rallyTimer ?? 0, 1.2);
      }
    }
  }

  // Unified iterative death-reaction queue for Purple Overkill (zero recursion)
  const isPurpleKiller = Boolean(killer && killer.color === 'purple');
  const purpleSameColor = isPurpleKiller && getTowerSameColorCount(killer!) > 0;
  const overkillRatio = purpleSameColor ? 1.0 : 0.75;
  const canOverkillSplash = isPurpleKiller && overkill > 5;
  if (!fromDeathChain && canOverkillSplash) {
    const queue: Array<{ enemy: Enemy; overkill: number }> = [{ enemy, overkill }];
    const processed = new Set<number>([enemy.id]);

    while (queue.length > 0 && processed.size <= 64) {
      const { enemy: src, overkill: srcOverkill } = queue.shift()!;

      if (isPurpleKiller && srcOverkill > 5) {
        const targets = state.enemies.filter(
          (other) => other.id !== src.id && other.hp > 0 && hexDistance(other.currentHex, src.currentHex) <= 1,
        );
        const splashDmg = srcOverkill * overkillRatio;
        if (targets.length > 0 && splashDmg >= 1) {
          pushVisual(state, {
            kind: 'ring',
            color: '#c084fc',
            x1: src.x,
            y1: src.y,
            hexes: nonVoidHexDisk(state, src.currentHex, 1),
            duration: 0.34,
          });
          pushVisual(state, {
            kind: 'float_text',
            color: '#e879f9',
            x1: src.x,
            y1: src.y - 0.45,
            text: `💥 溢出 ${Math.round(splashDmg)}`,
            duration: 0.85,
          });
          pushSound(state, 'overkill');
          for (const other of targets) {
            if (other.hp <= 0) continue;
            dealDamageToEnemy(state, other, splashDmg, {
              sourceTower: killer,
              fromDeathChain: true,
            });
            if (other.hp <= 0 && !processed.has(other.id) && processed.size < 64) {
              processed.add(other.id);
              queue.push({ enemy: other, overkill: Math.abs(other.hp) });
            }
          }
        }
      }
    }
  }
}

export function getTowerModifierBonusForEnemy(_state: GameState, _tower: Tower, _enemy: Enemy): number {
  return 0;
}

export interface TowerColorStatusValues {
  activeKey: GemColor | import('./spire2').RefractionFormId;
  totalTier: number;
  refractMult: number;
  burnTotalRatio: number;
  stunDurationSec: number;
  stunCooldownSec: number;
  chillRatio: number;
  vulnBonus: number;
  shatterAmount: number;
  poisonDpsRatio: number;
}

/** Single-source calculation of Spire 2.0 7-color status strengths scaled by total gem tier. */
export function getTowerColorStatusValues(
  tower: Tower,
  state?: GameState,
): TowerColorStatusValues {
  const form = resolveRefractionForm(getTowerDistinctColors(tower), tower.tier);
  const totalTier = getTowerTotalGemTier(tower);
  const refractMult = form && state ? getPrismWeaverRefractionProcMult(state) : 1;
  const activeKey = form ? form.id : tower.color;
  const whiteScale = activeKey === 'white_prism' ? 0.7 : 1;

  return {
    activeKey,
    totalTier,
    refractMult,
    burnTotalRatio: Math.min(0.65, Math.min(0.55, 0.14 + 0.035 * totalTier) * refractMult) * whiteScale,
    stunDurationSec: Math.min(0.5, Math.min(0.42, 0.11 + 0.022 * totalTier) * refractMult) * whiteScale,
    stunCooldownSec: 2.8,
    chillRatio: Math.min(0.55, Math.min(0.5, 0.15 + 0.022 * totalTier) * refractMult) * whiteScale,
    vulnBonus: Math.min(0.6, Math.min(0.5, 0.12 + 0.025 * totalTier) * refractMult) * whiteScale,
    shatterAmount: Math.min(90, Math.min(75, 10 + 4.5 * totalTier) * refractMult) * whiteScale,
    poisonDpsRatio: Math.min(0.18, Math.min(0.15, 0.025 + 0.009 * totalTier) * refractMult) * whiteScale,
  };
}

/** S2R-C17 破盾共鳴器: slows target and 1-ring allies by -20% for 2.0s (scaled by cursed_path) on shield break or shatter. */
function triggerBreakerResonatorSlow(state: GameState, source: Enemy): void {
  if (!state.relics.includes('S2R-C17')) return;
  const cursedMult = state.spire?.activeAffixes?.includes('cursed_path') ? 0.75 : 1;
  const dur = 2.0 * cursedMult;
  for (const e of state.enemies) {
    if (e.hp <= 0) continue;
    if (hexDistance(e.currentHex, source.currentHex) > 1) continue;
    const maxSlow = e.archetype === 'UNSTOPPABLE' ? 0.25 : 0.55;
    e.chillRatio = Math.max(e.chillRatio, Math.min(maxSlow, 0.2));
    e.chillRemaining = Math.max(e.chillRemaining, dur);
  }
}

export function applySpire2ColorStatus(
  state: GameState,
  tower: Tower,
  enemy: Enemy,
  hitDmg: number,
): void {
  const v = getTowerColorStatusValues(tower, state);
  const { activeKey } = v;
  const isWhite = activeKey === 'white_prism';

  // RED (燃燒): single-stack high-damage burn DoT proportional to tower hitDmg & total gem tier
  if (activeKey === 'red' || isWhite) {
    const burnTotal = Math.max(1, hitDmg) * v.burnTotalRatio;
    const burnDps = burnTotal / 3.0;
    if (burnDps >= enemy.burnDps || enemy.burnRemaining <= 0) {
      enemy.burnDps = burnDps;
    }
    enemy.burnRemaining = Math.max(enemy.burnRemaining, 3.0);
  }

  // YELLOW (停頓): brief stun with anti-permalock immunity cooldown
  if (activeKey === 'yellow' || isWhite) {
    const interrupted = interruptChanter(state, enemy);
    if (interrupted) {
      enemy.stunImmunity = v.stunCooldownSec;
    } else if ((enemy.stunRemaining ?? 0) <= 0 && (enemy.stunImmunity ?? 0) <= 0) {
      const isTough = enemy.isBoss || enemy.archetype === 'UNSTOPPABLE';
      enemy.stunRemaining = Math.min(0.5, isTough ? v.stunDurationSec * 0.5 : v.stunDurationSec);
      const asc = state.runConfig.ascension;
      const baseBossStunCd = asc >= 8 ? 6.0 : 4.0;
      const bossStunCd =
        enemy.archetype === 'BOSS_PRISMDEVOURER' && enemy.bossPhase >= 3
          ? asc >= 8
            ? 7.5
            : 6.0
          : baseBossStunCd;
      enemy.stunImmunity = enemy.isBoss ? bossStunCd : v.stunCooldownSec;
      if (enemy.archetype === 'PHASER') {
        enemy.blinkCooldown = Math.min(3.5, (enemy.blinkCooldown ?? 0) + 1.0);
      }
    }
  }

  // BLUE (緩速): pure chill slow (no freeze/frostAccum) + resets speed ramps
  if (activeKey === 'blue' || isWhite) {
    const isUnstoppable = enemy.archetype === 'UNSTOPPABLE';
    const maxSlow = isUnstoppable ? 0.25 : 0.55;
    const slowAmt = Math.min(maxSlow, v.chillRatio);
    enemy.chillRatio = Math.max(enemy.chillRatio, slowAmt);
    const cursedMult = state.spire?.activeAffixes?.includes('cursed_path') ? 0.75 : 1;
    enemy.chillRemaining = Math.max(enemy.chillRemaining, 2.5 * cursedMult);
    if (enemy.archetype === 'CHARGER' || (enemy.archetype === 'BOSS_PRISMDEVOURER' && enemy.bossPhase === 2)) {
      enemy.straightSteps = 0;
    }
    if (enemy.archetype === 'BERSERKER') {
      enemy.aliveTime = 0;
    }
    if ((enemy.kineticTime ?? 0) > 0) {
      enemy.kineticTime = 0;
    }
  }

  // ORANGE (易傷): bonus damage taken from all sources (bypasses shields in Spire 2.0)
  if (activeKey === 'orange_flare' || isWhite) {
    enemy.vulnBonus = Math.max(enemy.vulnBonus ?? 0, v.vulnBonus);
    enemy.vulnRemaining = Math.max(enemy.vulnRemaining ?? 0, 3.5);
  }

  // PURPLE (破甲): armor shred + clears hardening stacks
  if (activeKey === 'purple_shatter' || isWhite) {
    if (v.shatterAmount >= enemy.shatterAmount || enemy.shatterRemaining <= 0) {
      enemy.shatterAmount = v.shatterAmount;
    }
    enemy.shatterRemaining = Math.max(enemy.shatterRemaining, 4.0);
    enemy.hardenHits = 0;
    enemy.hardenArmor = 0;
    triggerBreakerResonatorSlow(state, enemy);
  }

  // GREEN (中毒): stacking true-damage poison DoT proportional to tower hitDmg & total gem tier
  if (activeKey === 'green_blight' || isWhite) {
    const maxStacks = getMaxPoisonStacks(state);
    const baseDur = getPoisonDuration(state);
    const dps = Math.max(1, hitDmg * v.poisonDpsRatio);
    if (enemy.poisonStacks.length < maxStacks) {
      enemy.poisonStacks.push({ dps, remaining: baseDur });
    } else {
      enemy.poisonStacks[0] = { dps: Math.max(enemy.poisonStacks[0]!.dps, dps), remaining: baseDur };
    }
    for (const st of enemy.poisonStacks) {
      st.remaining = Math.min(baseDur, st.remaining + 1.5);
    }
  }
}

export function triggerSupportGemProcs(
  state: GameState,
  tower: Tower,
  enemy: Enemy,
  hitDmg: number,
  sockets: readonly SocketedGem[] = tower.elementSockets,
): void {
  if (sockets.length === 0 || !Number.isFinite(hitDmg) || hitDmg <= 0) return;

  for (const gem of sockets) {
    if (gem.color === tower.color) continue;

    // RED support: 1-hex pure-damage splash ring (no status)
    if (gem.color === 'red') {
      const splashDmg = hitDmg * (0.3 + gem.tier * 0.05);
      const ringHexes = nonVoidHexDisk(state, enemy.currentHex, 1);
      const targets = state.enemies.filter(
        (other) => other.id !== enemy.id && other.hp > 0 && hexDistance(other.currentHex, enemy.currentHex) <= 1,
      );
      pushVisual(state, {
        kind: 'ring',
        color: '#fb7185',
        x1: enemy.x,
        y1: enemy.y,
        hexes: ringHexes,
        duration: 0.24,
      });
      for (const other of targets) {
        if (other.hp <= 0) continue;
        dealDamageToEnemy(state, other, splashDmg, {
          sourceTower: tower,
          isFireDamage: true,
          fromDeathChain: true,
        });
      }
      continue;
    }

    // BLUE support: 1-hex pure-damage shockwave pulse (no chill/freeze)
    if (gem.color === 'blue') {
      const pulseDmg = hitDmg * (0.3 + gem.tier * 0.05);
      const ringHexes = nonVoidHexDisk(state, enemy.currentHex, 1);
      const targets = state.enemies.filter(
        (other) => other.id !== enemy.id && other.hp > 0 && hexDistance(other.currentHex, enemy.currentHex) <= 1,
      );
      if (targets.length > 0) {
        pushVisual(state, {
          kind: 'ring',
          color: '#7dd3fc',
          x1: enemy.x,
          y1: enemy.y,
          hexes: ringHexes,
          duration: 0.22,
        });
        for (const other of targets) {
          if (other.hp <= 0) continue;
          dealDamageToEnemy(state, other, pulseDmg, {
            sourceTower: tower,
            fromDeathChain: true,
          });
        }
      }
      continue;
    }

    // YELLOW support: visible pure-damage lightning chain arc to 1..4 nearby enemies (no shock)
    if (gem.color === 'yellow') {
      const maxArcs = 1 + Math.floor(gem.tier / 2);
      const arcDmg = hitDmg * (0.35 + gem.tier * 0.05);
      const targets = state.enemies
        .filter(
          (other) => other.id !== enemy.id && other.hp > 0 && hexDistance(other.currentHex, enemy.currentHex) <= 2,
        )
        .sort((a, b) => b.progress - a.progress || a.id - b.id)
        .slice(0, maxArcs);
      if (targets.length > 0) {
        const pts = [{ x: enemy.x, y: enemy.y }, ...targets.map((t) => ({ x: t.x, y: t.y }))];
        pushVisual(state, {
          kind: 'chain',
          color: '#fde047',
          x1: enemy.x,
          y1: enemy.y,
          points: pts,
          duration: 0.2,
        });
        for (const other of targets) {
          if (other.hp <= 0) continue;
          dealDamageToEnemy(state, other, arcDmg, {
            sourceTower: tower,
            fromDeathChain: true,
          });
        }
      }
      continue;
    }

    // GREEN support: spawn a real ground poison pool at the struck enemy's hex
    if (gem.color === 'green') {
      const poolHex = enemy.currentHex;
      const key = hexKey(poolHex);
      const poolDmg = Math.max(4, GEM_SPECS.green.baseDamage[gem.tier - 1]!);
      const existing = state.hazards.filter((h) => hexKey(h.coord) === key);
      if (existing.length >= 2) {
        existing.sort((a, b) => a.remaining - b.remaining);
        existing[0]!.remaining = Math.max(existing[0]!.remaining, 3.2);
        existing[0]!.tickDamage = Math.max(existing[0]!.tickDamage, poolDmg);
      } else {
        state.hazards.push({
          id: state.nextEntityId++,
          coord: poolHex,
          sourceTowerId: tower.id,
          tickDamage: poolDmg,
          remaining: 3.2,
          tickTimer: 0.1,
          tier: gem.tier,
          overcharge: gem.overcharge ?? 0,
          socketedGems: [],
          ruleCoreIds: [],
          sameColorBonus: false,
        });
      }
    }
  }
}

function executeHit(
  state: GameState,
  tower: Tower,
  enemy: Enemy,
  baseDmg: number,
  shapeFalloff: number,
): void {
  const eff = getTowerEffectiveness(tower, state);
  const socketEntries: ElementalPayloadEntry[] = tower.elementSockets.map((s) => ({ ...s }));
  const infuseAllFive = tower.overcharge >= 2;
  const isPurePrimary = (c: GemColor) => c === 'red' || c === 'yellow' || c === 'blue';
  const keepPrimaryPayloads = infuseAllFive;
  const elements: ElementalPayloadEntry[] = infuseAllFive
    ? [...GEM_COLORS.map((c) => ({ color: c, tier: tower.tier })), ...socketEntries]
    : [{ color: tower.color, tier: tower.tier }, ...socketEntries].filter(
        (el) => keepPrimaryPayloads || !isPurePrimary(el.color),
      );
  const payload = applyElementalPayloads(state, enemy, tower, eff, elements);

  const sameColorPurple = tower.color === 'purple' && getTowerSameColorCount(tower) > 0;
  const purpleSupport = tower.color !== 'purple'
    ? tower.elementSockets.find((s) => s.color === 'purple') ?? null
    : null;
  const baseCritChance =
    (tower.color === 'purple' ? 0.15 + payload.extraCritChance : 0) +
    (purpleSupport ? 0.12 + purpleSupport.tier * 0.03 : tower.color !== 'purple' ? payload.extraCritChance : 0);
  const baseCritMult = sameColorPurple ? 2.5 : 1.75;

  const purpleExecuteBonus =
    purpleSupport && enemy.maxHp > 0 && enemy.hp / enemy.maxHp < 0.25 + purpleSupport.tier * 0.02
      ? 0.3
      : 0;

  const extraBonus =
    getTowerModifierBonusForEnemy(state, tower, enemy) +
    payload.directDmgBonus +
    purpleExecuteBonus;

  const rawDmg = baseDmg;

  applySpire2ColorStatus(state, tower, enemy, rawDmg * shapeFalloff);

  dealDamageToEnemy(state, enemy, rawDmg, {
    sourceTower: tower,
    critChance: baseCritChance,
    critMult: baseCritMult,
    shapeFalloff,
    extraBonusMult: extraBonus,
    isFireDamage: tower.color === 'red',
  });
}

/** Deterministically BFS-collects all arc_pylon chains reachable from origin (depth 1..maxPylonHops). */
function collectReachableArcPylons(
  state: GameState,
  origin: HexCoord,
  directRange: number,
  pylonRange: number,
  maxPylonHops: number,
): Array<{ coord: HexCoord; chain: HexCoord[] }> {
  if (maxPylonHops <= 0) return [];
  const allPylons: HexCoord[] = [];
  for (const [k, kind] of Object.entries(state.tiles)) {
    if (kind !== 'arc_pylon') continue;
    const [qStr, rStr] = k.split(',');
    allPylons.push({ q: Number(qStr), r: Number(rStr) });
  }
  if (allPylons.length === 0) return [];
  allPylons.sort((a, b) => a.q - b.q || a.r - b.r);

  const visited = new Set<string>();
  const reachable: Array<{ coord: HexCoord; chain: HexCoord[] }> = [];
  const queue: Array<{ coord: HexCoord; chain: HexCoord[] }> = [];

  for (const p of allPylons) {
    const d = hexDistance(origin, p);
    if (d >= 1 && d <= directRange) {
      visited.add(hexKey(p));
      const entry = { coord: p, chain: [p] };
      reachable.push(entry);
      queue.push(entry);
    }
  }

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++]!;
    if (cur.chain.length >= maxPylonHops) continue;
    for (const p of allPylons) {
      const pk = hexKey(p);
      if (visited.has(pk)) continue;
      if (hexDistance(cur.coord, p) <= pylonRange) {
        visited.add(pk);
        const entry = { coord: p, chain: [...cur.chain, p] };
        reachable.push(entry);
        queue.push(entry);
      }
    }
  }
  return reachable;
}

function findYellowPylonRelayTarget(
  state: GameState,
  tower: Tower,
  range: number,
  pylonRange: number,
  maxPylonHops: number,
): { relayPylons: HexCoord[]; firstEnemy: Enemy } | null {
  const reachable = collectReachableArcPylons(state, tower.coord, range, pylonRange, maxPylonHops);
  if (reachable.length === 0) return null;

  const bestByEnemyId = new Map<number, { chain: HexCoord[]; dist: number; enemy: Enemy }>();
  for (const r of reachable) {
    for (const e of state.enemies) {
      if (e.hp <= 0) continue;
      const d = hexDistance(r.coord, e.currentHex);
      if (d > pylonRange) continue;
      const prev = bestByEnemyId.get(e.id);
      if (
        !prev ||
        r.chain.length < prev.chain.length ||
        (r.chain.length === prev.chain.length && d < prev.dist)
      ) {
        bestByEnemyId.set(e.id, { chain: r.chain, dist: d, enemy: e });
      }
    }
  }
  if (bestByEnemyId.size === 0) return null;

  const candidates = [...bestByEnemyId.values()].map((v) => v.enemy);
  const firstEnemy = selectTarget(state, tower, candidates);
  if (!firstEnemy) return null;
  const best = bestByEnemyId.get(firstEnemy.id)!;
  return { relayPylons: best.chain, firstEnemy };
}

/** Deterministically BFS-collects ember_crucibles chained from `startCrucible` within blast radius 2. */
function collectCrucibleChainFrom(
  state: GameState,
  startCrucible: HexCoord,
  maxChains: number,
): HexCoord[] {
  if (maxChains <= 0) return [];
  const visited = new Set<string>([hexKey(startCrucible)]);
  const queue: HexCoord[] = [startCrucible];
  const out: HexCoord[] = [];
  while (queue.length > 0 && out.length < maxChains) {
    const cur = queue.shift()!;
    out.push(cur);
    for (const h of nonVoidHexDisk(state, cur, 2)) {
      const k = hexKey(h);
      if (state.tiles[k] === 'ember_crucible' && !visited.has(k)) {
        visited.add(k);
        queue.push(h);
      }
    }
  }
  return out;
}

/** Deterministically BFS-collects all ember_crucibles reachable from `origin` (direct `range`, chain radius 2). */
function collectReachableEmberCrucibles(
  state: GameState,
  origin: HexCoord,
  directRange: number,
  maxChains: number,
): HexCoord[] {
  if (maxChains <= 0) return [];
  const allCrucibles: HexCoord[] = [];
  for (const [k, kind] of Object.entries(state.tiles)) {
    if (kind !== 'ember_crucible') continue;
    const [qStr, rStr] = k.split(',');
    allCrucibles.push({ q: Number(qStr), r: Number(rStr) });
  }
  if (allCrucibles.length === 0) return [];
  allCrucibles.sort((a, b) => a.q - b.q || a.r - b.r);

  const visited = new Set<string>();
  const out: HexCoord[] = [];
  for (const c of allCrucibles) {
    const d = hexDistance(origin, c);
    if (d < 1 || d > directRange) continue;
    for (const ch of collectCrucibleChainFrom(state, c, maxChains)) {
      const ck = hexKey(ch);
      if (!visited.has(ck)) {
        visited.add(ck);
        out.push(ch);
      }
    }
  }
  return out;
}

function findRedCrucibleRelayTarget(
  state: GameState,
  tower: Tower,
  range: number,
  maxChains: number,
): { startCrucible: HexCoord; primaryEnemy: Enemy } | null {
  if (maxChains <= 0) return null;
  const starts: HexCoord[] = [];
  for (const [k, kind] of Object.entries(state.tiles)) {
    if (kind !== 'ember_crucible') continue;
    const [qStr, rStr] = k.split(',');
    const h = { q: Number(qStr), r: Number(rStr) };
    const d = hexDistance(tower.coord, h);
    if (d >= 1 && d <= range) starts.push(h);
  }
  if (starts.length === 0) return null;
  starts.sort((a, b) => a.q - b.q || a.r - b.r);

  let bestCrucible: HexCoord | null = null;
  let bestEnemies: Enemy[] = [];
  let bestScore = -1;

  for (const startCrucible of starts) {
    const chain = collectCrucibleChainFrom(state, startCrucible, maxChains);
    const seenIds = new Set<number>();
    const enemiesHit: Enemy[] = [];
    let maxProgress = 0;
    for (const ch of chain) {
      for (const e of state.enemies) {
        if (e.hp <= 0 || seenIds.has(e.id)) continue;
        if (hexDistance(e.currentHex, ch) <= 2) {
          seenIds.add(e.id);
          enemiesHit.push(e);
          if (e.progress > maxProgress) maxProgress = e.progress;
        }
      }
    }
    if (enemiesHit.length === 0) continue;
    const score = enemiesHit.length * 1000 + maxProgress;
    if (score > bestScore) {
      bestScore = score;
      bestCrucible = startCrucible;
      bestEnemies = enemiesHit;
    }
  }

  if (!bestCrucible || bestEnemies.length === 0) return null;
  const primaryEnemy = selectTarget(state, tower, bestEnemies);
  if (!primaryEnemy) return null;
  return { startCrucible: bestCrucible, primaryEnemy };
}

function resolveEmberCrucibleChain(
  state: GameState,
  tower: Tower,
  impactHex: HexCoord,
  baseDmg: number,
  directCrucibleHex?: HexCoord,
): void {
  const maxChains = getEmberMortarMaxChains(state);
  const maxHitsPerEnemy = getEmberMortarMaxHitsPerEnemy(state);
  const bonus = getEmberCrucibleBonus(state);
  const triggered = new Set<string>();
  const enemyHits = new Map<number, number>();
  const queue: HexCoord[] = [];

  if (directCrucibleHex) {
    triggered.add(hexKey(directCrucibleHex));
    queue.push(directCrucibleHex);
  } else {
    for (const h of nonVoidHexDisk(state, impactHex, 1)) {
      const k = hexKey(h);
      if (state.tiles[k] === 'ember_crucible' && !triggered.has(k)) {
        triggered.add(k);
        queue.push(h);
      }
    }
  }

  let chains = 0;
  while (queue.length > 0 && chains < maxChains) {
    const crucibleHex = queue.shift()!;
    chains++;
    const disk = nonVoidHexDisk(state, crucibleHex, 2);
    const blastBase = baseDmg * (1 + bonus);

    for (const e of state.enemies) {
      if (e.hp <= 0) continue;
      const dist = hexDistance(e.currentHex, crucibleHex);
      if (dist > 2) continue;
      const prevHits = enemyHits.get(e.id) ?? 0;
      if (prevHits >= maxHitsPerEnemy) continue;
      enemyHits.set(e.id, prevHits + 1);
      const falloff = dist === 0 ? 1.0 : dist === 1 ? 0.75 : 0.45;
      applySpire2ColorStatus(state, tower, e, blastBase * falloff);
      if (hasEmberFuseRelic(state)) {
        const fuseDps = Math.max(1, baseDmg * 0.15);
        e.burnDps = e.burnRemaining > 0 ? Math.max(e.burnDps, fuseDps) : fuseDps;
        e.burnRemaining = Math.max(e.burnRemaining, 3.0);
      }
      if (hasAshShockwaveRelic(state)) {
        const cursedMult = state.spire?.activeAffixes?.includes('cursed_path') ? 0.75 : 1;
        const slowRatio = e.isBoss ? 0.12 : 0.2;
        const maxSlow = e.archetype === 'UNSTOPPABLE' ? 0.25 : 0.55;
        e.chillRatio = Math.max(e.chillRatio, Math.min(maxSlow, slowRatio));
        e.chillRemaining = Math.max(e.chillRemaining, 1.5 * cursedMult);
      }
      dealDamageToEnemy(state, e, blastBase * falloff, {
        sourceTower: tower,
        isFireDamage: true,
        fromDeathChain: true,
      });
    }

    const crucibleForm = resolveRefractionForm(getTowerDistinctColors(tower), tower.tier);
    const cPx = axialToUnitPixel(crucibleHex);
    pushVisual(state, {
      kind: 'ring',
      color: crucibleForm ? crucibleForm.colorHex : '#f97316',
      x1: cPx.x,
      y1: cPx.y,
      hexes: disk,
      duration: 0.42,
    });
    pushSound(state, 'detonate');

    for (const h of disk) {
      const k = hexKey(h);
      if (state.tiles[k] === 'ember_crucible' && !triggered.has(k)) {
        triggered.add(k);
        queue.push(h);
      }
    }
  }
}

function selectTarget(_state: GameState, tower: Tower, candidates: Enemy[]): Enemy | null {
  if (candidates.length === 0) return null;
  const mode = tower.targeting;
  let best = candidates[0]!;
  let bestScore = -Infinity;

  for (const e of candidates) {
    let score = e.progress;
    if (mode === 'strongest') {
      score = e.hp * 10 + e.progress;
    } else if (mode === 'elite') {
      score = (e.isBoss ? 1e9 : e.isElite ? 1e6 : 0) + e.hp + e.progress;
    } else if (mode === 'smart_spread') {
      let lacksPrimary: boolean;
      if (tower.color === 'blue') lacksPrimary = e.chillRemaining <= 0.4;
      else if (tower.color === 'yellow') lacksPrimary = e.shockRemaining <= 0.4;
      else if (tower.color === 'green') lacksPrimary = e.poisonStacks.length < 2;
      else if (tower.color === 'purple') lacksPrimary = e.shatterRemaining <= 0.4;
      else lacksPrimary = e.burnRemaining <= 0.4;
      score = (lacksPrimary ? 10000 : 0) + e.progress;
    }
    if (score > bestScore) {
      bestScore = score;
      best = e;
    }
  }
  return best;
}

export function fireTower(state: GameState, tower: Tower): boolean {
  if (state.enemies.length === 0) return false;
  const spec = GEM_SPECS[tower.color];
  const refractionForm = resolveRefractionForm(getTowerDistinctColors(tower), tower.tier);
  const attackVfxColor = refractionForm ? refractionForm.colorHex : spec.hexGlow;
  const range = getTowerEffectiveRange(tower, state);
  const baseDmg = getTowerUnifiedBaseDamage(state, tower);
  const originPx = axialToUnitPixel(tower.coord);

  // BLUE: 60° Axis Pierce (prism_lens bounces across restored ancient prisms & passes through friendly towers)
  if (tower.color === 'blue') {
    if (state.schoolId === 'prism_lens') {
      const maxBounces = getPrismLensMaxBounces(state);
      const bounceBonus = getPrismLensBounceBonus(state);
      const maxHitsPerEnemy = getPrismLensMaxHitsPerEnemy(state);
      const endpointPulse = hasPrismLensEndpointPulse(state);
      const bounceVuln = hasPrismLensBounceVuln(state);
      const sameBlue = getTowerSameColorCount(tower) > 0;
      const dirsToCheck = tower.pinnedDir !== null ? [tower.pinnedDir] : [0, 1, 2, 3, 4, 5];

      let bestChain: ReturnType<typeof castHexRayChain> | null = null;
      let bestScore = -1;
      for (const dir of dirsToCheck) {
        const chain = castHexRayChain(
          tower.coord,
          dir,
          range,
          state.tiles,
          state.map.cols,
          state.map.rows,
          state.restoredPrisms,
          state.prismDirs,
          maxBounces,
          true,
        );
        let score = -1;
        let hitCount = 0;
        for (const seg of chain) {
          const segSet = new Set(seg.hexes.map(hexKey));
          const hits = state.enemies.filter((e) => e.hp > 0 && segSet.has(hexKey(e.currentHex)));
          if (hits.length > 0) {
            hitCount += hits.length;
            const bounceWeight = 1 + seg.bounceIndex * bounceBonus;
            score = Math.max(score, 0) + hits.length * 100 * bounceWeight + Math.max(...hits.map((h) => h.progress));
          }
        }
        if (hitCount > 0 && score > bestScore) {
          bestScore = score;
          bestChain = chain;
        }
      }
      if (!bestChain) return false;

      const hitCounts = new Map<number, number>();
      let lastSegDmg = baseDmg;
      let lastEndHex: HexCoord = tower.coord;

      for (const seg of bestChain) {
        const segSet = new Set(seg.hexes.map(hexKey));
        const segHits = state.enemies
          .filter((e) => e.hp > 0 && segSet.has(hexKey(e.currentHex)))
          .sort((a, b) => hexDistance(seg.origin, a.currentHex) - hexDistance(seg.origin, b.currentHex));
        const chasmFocusMult = seg.piercedChasm ? 1.15 : 1.0;
        const bounceMult = 1 + seg.bounceIndex * bounceBonus;
        const segBaseDmg = baseDmg * chasmFocusMult * bounceMult;
        lastSegDmg = segBaseDmg;

        for (let i = 0; i < segHits.length; i++) {
          const target = segHits[i]!;
          if (target.hp <= 0) continue;
          const prevHits = hitCounts.get(target.id) ?? 0;
          if (prevHits >= maxHitsPerEnemy) continue;
          hitCounts.set(target.id, prevHits + 1);
          if (bounceVuln && seg.bounceIndex >= 1 && (target.isElite || target.isBoss)) {
            target.vulnRemaining = Math.max(target.vulnRemaining ?? 0, 2.0);
          }
          const falloff = sameBlue ? 1.0 : Math.max(0.4, 1 - i * 0.15);
          executeHit(state, tower, target, segBaseDmg, falloff);
        }

        const segOriginPx = axialToUnitPixel(seg.origin);
        const segEndHex =
          seg.hitPrismHex && state.restoredPrisms.includes(hexKey(seg.hitPrismHex))
            ? seg.hitPrismHex
            : seg.hexes[seg.hexes.length - 1] ?? seg.origin;
        lastEndHex = segEndHex;
        const segEndPx = axialToUnitPixel(segEndHex);
        pushVisual(state, {
          kind: 'beam',
          color: seg.bounceIndex >= 1 ? '#e0f2fe' : attackVfxColor,
          x1: segOriginPx.x,
          y1: segOriginPx.y,
          x2: segEndPx.x,
          y2: segEndPx.y,
          hexes: seg.hexes,
          duration: 0.24 + Math.min(0.18, seg.bounceIndex * 0.04),
        });
      }

      if (endpointPulse && !hexEquals(lastEndHex, tower.coord)) {
        const endPx = axialToUnitPixel(lastEndHex);
        const ring = nonVoidHexDisk(state, lastEndHex, 1);
        pushVisual(state, {
          kind: 'ring',
          color: '#38bdf8',
          x1: endPx.x,
          y1: endPx.y,
          hexes: ring,
          duration: 0.26,
        });
        for (const e of state.enemies) {
          if (e.hp > 0 && hexDistance(e.currentHex, lastEndHex) <= 1) {
            dealDamageToEnemy(state, e, lastSegDmg * 0.65, { sourceTower: tower, isTrueDamage: true });
          }
        }
      }

      pushSound(state, 'beam');
      tower.lastFireTime = state.simTime;
      return true;
    }

    const prefilterRange = range + (state.restoredPrisms.length > 0 ? 3 : 2);
    let anyInRange = false;
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i]!;
      if (e.hp > 0 && hexDistance(tower.coord, e.currentHex) <= prefilterRange) {
        anyInRange = true;
        break;
      }
    }
    if (!anyInRange) return false;

    let chosenDir = tower.pinnedDir;
    let bestRay: {
      hexes: HexCoord[];
      hitWallHex: HexCoord | null;
      hitPrismHex: HexCoord | null;
      piercedChasm: boolean;
    } | null = null;
    let bestHits: Enemy[] = [];
    let bestPrismTargets: Enemy[] = [];

    const dirsToCheck = chosenDir !== null ? [chosenDir] : [0, 1, 2, 3, 4, 5];
    let bestDirScore = -1;

    for (const dir of dirsToCheck) {
      const ray = castHexRay(tower.coord, dir, range, state.tiles, state.map.cols, state.map.rows);
      const prismActive =
        ray.hitPrismHex !== null && state.restoredPrisms.includes(hexKey(ray.hitPrismHex));
      if (ray.hexes.length === 0 && !prismActive) continue;

      const raySet = new Set(ray.hexes.map(hexKey));
      const hits = state.enemies.filter((e) => e.hp > 0 && raySet.has(hexKey(e.currentHex)));
      const prismTargets = prismActive
        ? state.enemies.filter((e) => e.hp > 0 && hexDistance(e.currentHex, ray.hitPrismHex!) <= 1)
        : [];
      if (hits.length === 0 && prismTargets.length === 0) continue;

      const allCombined = hits.length > 0 ? hits : prismTargets;
      const dirScore =
        hits.length * (ray.piercedChasm ? 115 : 100) +
        prismTargets.length * 45 +
        Math.max(...allCombined.map((h) => h.progress));
      if (dirScore > bestDirScore) {
        bestDirScore = dirScore;
        chosenDir = dir;
        bestRay = ray;
        bestHits = hits;
        bestPrismTargets = prismTargets;
      }
    }

    if (!bestRay || (bestHits.length === 0 && bestPrismTargets.length === 0) || chosenDir === null) return false;

    bestHits.sort(
      (a, b) => hexDistance(tower.coord, a.currentHex) - hexDistance(tower.coord, b.currentHex),
    );
    const sameBlue = getTowerSameColorCount(tower) > 0;
    const chasmFocusMult = bestRay.piercedChasm ? 1.15 : 1.0;
    const beamBaseDmg = baseDmg * chasmFocusMult;
    for (let i = 0; i < bestHits.length; i++) {
      const mult = sameBlue ? 1.0 : Math.max(0.4, 1 - i * 0.15);
      executeHit(state, tower, bestHits[i]!, beamBaseDmg, mult);
    }
    const endHex =
      bestRay.hitPrismHex && state.restoredPrisms.includes(hexKey(bestRay.hitPrismHex))
        ? bestRay.hitPrismHex
        : bestRay.hexes[bestRay.hexes.length - 1]!;
    const endPx = axialToUnitPixel(endHex);
    pushVisual(state, {
      kind: 'beam',
      color: attackVfxColor,
      x1: originPx.x,
      y1: originPx.y,
      x2: endPx.x,
      y2: endPx.y,
      hexes: bestRay.hexes,
      duration: 0.24,
    });

    // Restored Ancient Prism refraction: 1-hex 35% prismatic burst around the struck prism
    if (bestRay.hitPrismHex && state.restoredPrisms.includes(hexKey(bestRay.hitPrismHex))) {
      const prismPx = axialToUnitPixel(bestRay.hitPrismHex);
      const ring = nonVoidHexDisk(state, bestRay.hitPrismHex, 1);
      pushVisual(state, {
        kind: 'ring',
        color: '#e879f9',
        x1: prismPx.x,
        y1: prismPx.y,
        hexes: ring,
        duration: 0.32,
      });
      const refractTargets = state.enemies.filter(
        (e) => e.hp > 0 && hexDistance(e.currentHex, bestRay.hitPrismHex!) <= 1,
      );
      for (const e of refractTargets) {
        if (e.hp > 0) {
          dealDamageToEnemy(state, e, baseDmg * 0.35, { sourceTower: tower });
        }
      }
    }

    pushSound(state, 'beam');
    tower.lastFireTime = state.simTime;
    return true;
  }

  // GREEN: Ground Hazard Zone
  if (tower.color === 'green') {
    let targetHex = tower.pinnedHex;
    if (targetHex) {
      const nearby = state.enemies.filter((e) => e.hp > 0 && hexDistance(e.currentHex, targetHex!) <= 2);
      if (nearby.length === 0) return false;
    } else {
      const inRange = state.enemies.filter((e) => e.hp > 0 && hexDistance(tower.coord, e.currentHex) <= range);
      const primary = selectTarget(state, tower, inRange);
      if (!primary) return false;
      targetHex = primary.currentHex;
    }

    const sameGreen = getTowerSameColorCount(tower) > 0;
    const stackCap = 2 + (sameGreen ? 1 : 0);
    const duration = sameGreen ? 6.0 : 4.0;
    const key = hexKey(targetHex);
    const existing = state.hazards.filter((h) => hexKey(h.coord) === key);

    if (existing.length >= stackCap) {
      existing.sort((a, b) => a.remaining - b.remaining);
      existing[0]!.remaining = duration;
      existing[0]!.tickDamage = Math.max(existing[0]!.tickDamage, baseDmg);
    } else {
      const hz: HazardZone = {
        id: state.nextEntityId++,
        coord: targetHex,
        sourceTowerId: tower.id,
        tickDamage: baseDmg,
        remaining: duration,
        tickTimer: 0.05,
        tier: tower.tier,
        overcharge: tower.overcharge,
        socketedGems: tower.elementSockets.slice(),
        ruleCoreIds: tower.ruleCoreIds.slice(),
        sameColorBonus: sameGreen,
      };
      state.hazards.push(hz);
    }
    const targetPx = axialToUnitPixel(targetHex);
    pushVisual(state, {
      kind: 'sniper',
      color: '#4ade80',
      x1: originPx.x,
      y1: originPx.y,
      x2: targetPx.x,
      y2: targetPx.y,
      duration: 0.2,
    });
    pushSound(state, 'poison');
    tower.lastFireTime = state.simTime;
    return true;
  }

  const inRange = state.enemies.filter((e) => e.hp > 0 && hexDistance(tower.coord, e.currentHex) <= range);
  const directPrimary = selectTarget(state, tower, inRange);
  const canRelayPylon = tower.color === 'yellow' && state.schoolId === 'volt_conductor';
  const canRelayCrucible = tower.color === 'red' && state.schoolId === 'ember_mortar';
  if (!directPrimary && !canRelayPylon && !canRelayCrucible) return false;

  // RED: Hex Ring Splash (with proactive ember_mortar crucible detonation)
  if (tower.color === 'red') {
    if (!directPrimary) {
      const relay = findRedCrucibleRelayTarget(state, tower, range, getEmberMortarMaxChains(state));
      if (!relay) return false;
      const cPx = axialToUnitPixel(relay.startCrucible);
      pushVisual(state, {
        kind: 'sniper',
        color: attackVfxColor,
        x1: originPx.x,
        y1: originPx.y,
        x2: cPx.x,
        y2: cPx.y,
        duration: 0.22,
      });
      resolveEmberCrucibleChain(state, tower, relay.startCrucible, baseDmg, relay.startCrucible);
      pushSound(state, 'splash');
      tower.lastFireTime = state.simTime;
      return true;
    }
    const primary = directPrimary;
    const sameRedTier = getTowerSameColorMaxTier(tower);
    const outerFalloff = sameRedTier >= 3 ? 0.85 : sameRedTier >= 1 ? 0.75 : 0.6;
    const centerHex = primary.currentHex;
    const ringHexes = nonVoidHexDisk(state, centerHex, 1);
    const affected = state.enemies.filter(
      (e) => e.hp > 0 && hexDistance(e.currentHex, centerHex) <= 1,
    );

    for (const e of affected) {
      const mult = hexEquals(e.currentHex, centerHex) ? 1.0 : outerFalloff;
      executeHit(state, tower, e, baseDmg, mult);
    }

    const cPx = axialToUnitPixel(centerHex);
    pushVisual(state, {
      kind: 'ring',
      color: attackVfxColor,
      x1: cPx.x,
      y1: cPx.y,
      hexes: ringHexes,
      duration: 0.3,
    });

    // M3.15 Same-color Red+Red: Double Aftershock ring
    if (sameRedTier > 0) {
      const aftershockDmg = baseDmg * (0.32 + sameRedTier * 0.04);
      for (const e of affected) {
        if (e.hp > 0) {
          dealDamageToEnemy(state, e, aftershockDmg, {
            sourceTower: tower,
            isFireDamage: true,
            fromDeathChain: true,
          });
        }
      }
      pushVisual(state, {
        kind: 'ring',
        color: '#fb7185',
        x1: cPx.x,
        y1: cPx.y,
        hexes: ringHexes,
        duration: 0.38,
      });
    }

    // ember_mortar: chained ember_crucible resonance (radius 2, +30%/+50% pure dmg)
    if (state.schoolId === 'ember_mortar') {
      resolveEmberCrucibleChain(state, tower, centerHex, baseDmg);
    }

    pushSound(state, 'splash');
    tower.lastFireTime = state.simTime;
    return true;
  }

  // YELLOW: Cross-wall Chain Lightning (with proactive volt_conductor arc_pylon relay)
  if (tower.color === 'yellow') {
    const sameYellowTier = getTowerSameColorMaxTier(tower);
    let maxBounces = SOCKET_VALUES.yellow.bounces[tower.tier - 1]!;
    if (sameYellowTier >= 1) maxBounces += 3;
    const jumpDist = sameYellowTier >= 1 ? 3 : 2;
    const bounceDecay = sameYellowTier >= 1 ? 0.92 : 0.85;
    const allowPingPong = false;

    const usePylons = state.schoolId === 'volt_conductor';
    const maxPylonHops = usePylons ? getVoltConductorMaxPylonHops(state) : 0;
    const pylonRange = usePylons ? getVoltConductorPylonRange(state) : jumpDist;
    const pylonBonus = usePylons ? getVoltConductorPylonBonus(state) : 0;

    let primary: Enemy;
    let hits: Array<{ enemy: Enemy; mult: number; relayed: boolean }>;
    let visited: Set<number>;
    let visitedPylons: Set<string>;
    let pts: Array<{ x: number; y: number }>;
    let curHex: HexCoord;
    let curEnemyId: number | null;
    let curJumpDist: number;
    let stepsSincePylon: number;
    let pylonMult: number;
    let pylonHops: number;
    let enemyHits: number;

    if (directPrimary) {
      primary = directPrimary;
      hits = [{ enemy: primary, mult: 1.0, relayed: false }];
      visited = new Set<number>([primary.id]);
      visitedPylons = new Set<string>();
      pts = [
        { x: originPx.x, y: originPx.y },
        { x: primary.x, y: primary.y },
      ];
      curHex = primary.currentHex;
      curEnemyId = primary.id;
      curJumpDist = jumpDist;
      stepsSincePylon = 0;
      pylonMult = 1.0;
      pylonHops = 0;
      enemyHits = 1;
    } else {
      const relay = findYellowPylonRelayTarget(state, tower, range, pylonRange, maxPylonHops);
      if (!relay) return false;
      primary = relay.firstEnemy;
      visitedPylons = new Set<string>(relay.relayPylons.map(hexKey));
      pylonHops = relay.relayPylons.length;
      pylonMult = Math.pow(1 + pylonBonus, pylonHops);
      pts = [
        { x: originPx.x, y: originPx.y },
        ...relay.relayPylons.map((p) => {
          const px = axialToUnitPixel(p);
          return { x: px.x, y: px.y };
        }),
        { x: primary.x, y: primary.y },
      ];
      hits = [{ enemy: primary, mult: pylonMult * Math.max(0.35, Math.pow(bounceDecay, 1)), relayed: true }];
      visited = new Set<number>([primary.id]);
      curHex = primary.currentHex;
      curEnemyId = primary.id;
      curJumpDist = pylonRange;
      stepsSincePylon = 1;
      enemyHits = 1;
    }

    const maxSteps = maxBounces + maxPylonHops + 2;

    for (let step = 0; step < maxSteps && enemyHits < maxBounces; step++) {
      let nextEnemy: Enemy | null = null;
      let bestEnemyD = Infinity;
      for (const e of state.enemies) {
        if (e.hp <= 0 || (curEnemyId !== null && e.id === curEnemyId)) continue;
        if (!allowPingPong && visited.has(e.id)) continue;
        const d = hexDistance(curHex, e.currentHex);
        if (d <= curJumpDist && d < bestEnemyD) {
          bestEnemyD = d;
          nextEnemy = e;
        }
      }

      let nextPylon: HexCoord | null = null;
      let bestPylonD = Infinity;
      if (usePylons && pylonHops < maxPylonHops) {
        for (const h of nonVoidHexDisk(state, curHex, curJumpDist)) {
          const hk = hexKey(h);
          if (state.tiles[hk] !== 'arc_pylon' || visitedPylons.has(hk)) continue;
          const d = hexDistance(curHex, h);
          if (d >= 1 && d < bestPylonD) {
            bestPylonD = d;
            nextPylon = h;
          }
        }
      }

      // Prefer pylon if it's closer than the next enemy, or if no enemy is in range
      if (nextPylon && (!nextEnemy || bestPylonD < bestEnemyD)) {
        visitedPylons.add(hexKey(nextPylon));
        pylonHops++;
        stepsSincePylon = 0;
        pylonMult *= 1 + pylonBonus;
        curJumpDist = pylonRange;
        curHex = nextPylon;
        curEnemyId = null;
        const pPx = axialToUnitPixel(nextPylon);
        pts.push({ x: pPx.x, y: pPx.y });
        continue;
      }

      if (!nextEnemy) break;
      stepsSincePylon++;
      enemyHits++;
      const mult = pylonMult * Math.max(0.35, Math.pow(bounceDecay, stepsSincePylon));
      hits.push({ enemy: nextEnemy, mult, relayed: pylonHops > 0 });
      visited.add(nextEnemy.id);
      curHex = nextEnemy.currentHex;
      curEnemyId = nextEnemy.id;
      pts.push({ x: nextEnemy.x, y: nextEnemy.y });
    }

    const ionAftershock = hasIonAftershockRelic(state);
    for (const h of hits) {
      executeHit(state, tower, h.enemy, baseDmg, h.mult);
      if (ionAftershock && h.relayed && h.enemy.hp > 0) {
        const extraStun = (h.enemy.isBoss ? 0.05 : 0.12) * (h.enemy.archetype === 'UNSTOPPABLE' ? 0.5 : 1.0);
        if ((h.enemy.stunRemaining ?? 0) > 0) {
          h.enemy.stunRemaining = h.enemy.stunRemaining! + extraStun;
        } else if ((h.enemy.stunImmunity ?? 0) <= 0) {
          h.enemy.stunRemaining = extraStun;
          h.enemy.stunImmunity = h.enemy.isBoss ? 2.5 : 1.0;
        }
      }
    }
    pushVisual(state, {
      kind: 'chain',
      color: attackVfxColor,
      x1: originPx.x,
      y1: originPx.y,
      points: pts,
      duration: 0.24,
    });
    pushSound(state, 'chain');
    tower.lastFireTime = state.simTime;
    return true;
  }

  // PURPLE: High-Crit Single Sniper
  const primary = directPrimary!;
  executeHit(state, tower, primary, baseDmg, 1.0);
  pushVisual(state, {
    kind: 'sniper',
    color: attackVfxColor,
    x1: originPx.x,
    y1: originPx.y,
    x2: primary.x,
    y2: primary.y,
    duration: 0.18,
  });
  pushSound(state, 'sniper');
  tower.lastFireTime = state.simTime;
  return true;
}

export function getTowerCoveragePreview(
  state: GameState,
  coord: HexCoord,
  color: GemColor,
  tier: GemTier,
  pinnedDir: number | null,
  pinnedHex: HexCoord | null,
  ruleCoreIds: readonly string[],
  sameColorCount: number,
  _awakeningId?: string | null,
): { hexes: HexCoord[]; accentHexes?: HexCoord[] } {
  void ruleCoreIds;
  void _awakeningId;
  let range = GEM_SPECS[color].range[tier - 1]!;
  if (isCoordNearRestoredPrism(coord, state)) range += 1;
  if (isCoordOnPlateau(coord, state)) range += ECONOMY.plateauRangeBonus;
  if (sameColorCount > 0 && (color === 'blue' || color === 'purple')) range += 1;
  if (color === 'blue') {
    const lord = LORDS_BY_ID[state.runConfig.lordId];
    if (lord && lord.bluePierceRangeBonus > 0) range += lord.bluePierceRangeBonus;
  }

  if (color === 'blue') {
    const dirs = pinnedDir !== null ? [pinnedDir] : [0, 1, 2, 3, 4, 5];
    const all: HexCoord[] = [];
    const accent: HexCoord[] = [];
    const seen = new Set<string>();
    const seenAccent = new Set<string>();
    if (state.schoolId === 'prism_lens') {
      const maxBounces = getPrismLensMaxBounces(state);
      for (const d of dirs) {
        const chain = castHexRayChain(
          coord,
          d,
          range,
          state.tiles,
          state.map.cols,
          state.map.rows,
          state.restoredPrisms,
          state.prismDirs,
          maxBounces,
          true,
        );
        for (const seg of chain) {
          for (const h of seg.hexes) {
            const k = hexKey(h);
            if (!seen.has(k)) {
              seen.add(k);
              all.push(h);
            }
            if (seg.bounceIndex >= 1 && !seenAccent.has(k)) {
              seenAccent.add(k);
              accent.push(h);
            }
          }
        }
      }
      return accent.length > 0 ? { hexes: all, accentHexes: accent } : { hexes: all };
    }
    for (const d of dirs) {
      const ray = castHexRay(coord, d, range, state.tiles, state.map.cols, state.map.rows);
      for (const h of ray.hexes) {
        const k = hexKey(h);
        if (!seen.has(k)) {
          seen.add(k);
          all.push(h);
        }
      }
    }
    return { hexes: all };
  }

  const disk = nonVoidHexDisk(state, coord, range);
  if (color === 'yellow' && state.schoolId === 'volt_conductor') {
    const pylonRange = getVoltConductorPylonRange(state);
    const maxPylonHops = getVoltConductorMaxPylonHops(state);
    const reachable = collectReachableArcPylons(state, coord, range, pylonRange, maxPylonHops);
    if (reachable.length > 0) {
      const seen = new Set(disk.map(hexKey));
      const accentSeen = new Set<string>();
      const accent: HexCoord[] = [];
      for (const r of reachable) {
        for (const h of nonVoidHexDisk(state, r.coord, pylonRange)) {
          const hk = hexKey(h);
          if (!seen.has(hk)) {
            seen.add(hk);
            disk.push(h);
          }
          if (!accentSeen.has(hk)) {
            accentSeen.add(hk);
            accent.push(h);
          }
        }
      }
      return { hexes: disk, accentHexes: accent };
    }
  }
  if (color === 'red' && state.schoolId === 'ember_mortar') {
    const crucibles = collectReachableEmberCrucibles(state, coord, range, getEmberMortarMaxChains(state));
    if (crucibles.length > 0) {
      const seen = new Set(disk.map(hexKey));
      const accentSeen = new Set<string>();
      const accent: HexCoord[] = [];
      for (const c of crucibles) {
        for (const h of nonVoidHexDisk(state, c, 2)) {
          const hk = hexKey(h);
          if (!seen.has(hk)) {
            seen.add(hk);
            disk.push(h);
          }
          if (!accentSeen.has(hk)) {
            accentSeen.add(hk);
            accent.push(h);
          }
        }
      }
      return { hexes: disk, accentHexes: accent };
    }
  }
  if (color === 'green' && pinnedHex) {
    return { hexes: disk, accentHexes: [pinnedHex] };
  }
  return { hexes: disk };
}
