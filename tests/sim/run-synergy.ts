import { AWAKENINGS_BY_ID, CONFIG_HASH, MAPS_BY_ID } from '../../src/core/data';
import { findFullPath, hexKey } from '../../src/core/hex';
import {
  assertInvariants,
  buildTilesForMap,
  createRunState,
  dispatchCommand,
  FIXED_DT,
  listAllMapHexes,
  stepSimulation,
} from '../../src/core/simulation';
import type { GameState, GemColor, GemTier, HexCoord, Tower } from '../../src/core/types';

interface SynergyScenario {
  awakeningId: string;
  label: string;
  carrierColor: GemColor;
  carrierTier: GemTier;
  sockets: Array<{ color: GemColor; tier: GemTier }>;
  slotLimitBroken?: boolean;
  synergyCores: string[];
  synergyRelics: string[];
}

const SCENARIOS: readonly SynergyScenario[] = [
  {
    awakeningId: 'AW-BY',
    label: '折射稜鏡塔（藍＋黃）× 高壓導流核 RC-11 + 高壓導流 RL-10 + 極寒結晶 RL-09',
    carrierColor: 'blue',
    carrierTier: 4,
    sockets: [
      { color: 'yellow', tier: 4 },
      { color: 'blue', tier: 3 },
    ],
    synergyCores: ['RC-11'],
    synergyRelics: ['RL-10', 'RL-09'],
  },
  {
    awakeningId: 'AW-RG',
    label: '腐炎煉爐（紅＋綠）× 毒焰爆破 RC-07 + 催化毒囊 RL-11 + 獵王徽章 RL-15',
    carrierColor: 'red',
    carrierTier: 4,
    sockets: [
      { color: 'green', tier: 4 },
      { color: 'green', tier: 3 },
    ],
    synergyCores: ['RC-07'],
    synergyRelics: ['RL-11', 'RL-15'],
  },
  {
    awakeningId: 'AW-YP',
    label: '超導雷軌砲（黃＋紫）× 重砲狙擊核 RC-05 + 裂甲之刃 RL-12 + 獵王徽章 RL-15',
    carrierColor: 'purple',
    carrierTier: 4,
    sockets: [
      { color: 'yellow', tier: 4 },
      { color: 'purple', tier: 3 },
    ],
    synergyCores: ['RC-05'],
    synergyRelics: ['RL-12', 'RL-15'],
  },
  {
    awakeningId: 'AW-BP',
    label: '極寒審判官（藍＋紫）× 碎冰處決核 RC-10 + 極寒結晶 RL-09 + 裂甲之刃 RL-12',
    carrierColor: 'purple',
    carrierTier: 4,
    sockets: [
      { color: 'blue', tier: 4 },
      { color: 'purple', tier: 3 },
    ],
    synergyCores: ['RC-10'],
    synergyRelics: ['RL-09', 'RL-12'],
  },
  {
    awakeningId: 'AW-BGP',
    label: '奇點重力井（藍＋綠＋紫）× 元素共鳴核 RC-08 + 極寒結晶 RL-09 + 催化毒囊 RL-11',
    carrierColor: 'purple',
    carrierTier: 4,
    sockets: [
      { color: 'blue', tier: 4 },
      { color: 'green', tier: 4 },
    ],
    synergyCores: ['RC-08'],
    synergyRelics: ['RL-09', 'RL-11'],
  },
  {
    awakeningId: 'AW-RYGP',
    label: '天災煉星爐（紅＋黃＋綠＋紫）× 元素共鳴核 RC-08 + 催化毒囊 RL-11 + 獵王徽章 RL-15',
    carrierColor: 'red',
    carrierTier: 5,
    sockets: [
      { color: 'yellow', tier: 4 },
      { color: 'green', tier: 4 },
      { color: 'purple', tier: 4 },
    ],
    synergyCores: ['RC-08'],
    synergyRelics: ['RL-11', 'RL-15'],
  },
  {
    awakeningId: 'AW-PRISM',
    label: '原初稜鏡（全 5 色破限）× 元素共鳴核 RC-08 + 裂甲之刃 RL-12 + 獵王徽章 RL-15',
    carrierColor: 'purple',
    carrierTier: 5,
    sockets: [
      { color: 'red', tier: 4 },
      { color: 'blue', tier: 4 },
      { color: 'yellow', tier: 4 },
      { color: 'green', tier: 4 },
    ],
    slotLimitBroken: true,
    synergyCores: ['RC-08'],
    synergyRelics: ['RL-12', 'RL-15'],
  },
];

function findFreeHexNearPath(state: GameState, pathIdx: number, excludeKeys: Set<string>): HexCoord {
  const anchor = state.path[Math.min(pathIdx, state.path.length - 1)]!;
  const pathKeys = new Set(state.path.map(hexKey));
  for (const h of listAllMapHexes(state)) {
    const k = hexKey(h);
    if (state.tiles[k] === 'empty' && !pathKeys.has(k) && !excludeKeys.has(k)) {
      const dist = Math.max(
        Math.abs(h.q - anchor.q),
        Math.abs(h.r - anchor.r),
        Math.abs(h.q + h.r - anchor.q - anchor.r),
      );
      if (dist >= 1 && dist <= 2) return h;
    }
  }
  throw new Error('No free hex near path');
}

function runBenchWave(
  scenario: SynergyScenario,
  mode: 'baseline' | 'awakened_solo' | 'awakened_synergy',
  seed: number,
  waveNumber: number,
): { cleared: boolean; totalDamage: number; dps: number; kills: number; hpLeft: number } {
  const s: GameState = createRunState(seed);
  s.map = MAPS_BY_ID['map_3_prism_sanctum']!;
  s.mapId = s.map.id;
  s.mapIndex = 2;
  s.wave = waveNumber;
  s.tiles = buildTilesForMap(s.map);
  s.terrain = {};
  s.restoredPrisms = [];
  s.path = findFullPath(s.map.start, s.map.checkpoints, s.map.goal, s.tiles, s.map.cols, s.map.rows)!;
  s.phase = 'PREP';
  s.candidates = [];

  const used = new Set<string>();
  const spot1 = findFreeHexNearPath(s, Math.floor(s.path.length * 0.45), used);
  used.add(hexKey(spot1));

  // Build flagship tower + 1 light support T3 tower (simulates realistic Map 3 core pair)
  const flagship: Tower = {
    id: s.nextEntityId++,
    coord: spot1,
    color: scenario.carrierColor,
    tier: scenario.carrierTier,
    overcharge: 0,
    elementSockets: scenario.sockets.map((g) => ({ ...g })),
    slotLimitBroken: Boolean(scenario.slotLimitBroken),
    awakeningId: mode === 'baseline' ? null : scenario.awakeningId,
    awakeningAttackCounter: 0,
    ruleCoreIds: [],
    targeting: 'first',
    pinnedDir: null,
    pinnedHex: null,
    cooldown: 0,
    mergeHasteBonus: 0,
    totalDamage: 0,
    kills: 0,
    lastFireAngle: 0,
    lastFireTime: -10,
  };
  s.tiles[hexKey(spot1)] = 'tower';
  s.towers.push(flagship);

  if (mode === 'awakened_synergy') {
    for (const cid of scenario.synergyCores) {
      s.ruleCoreBag.push(cid);
      flagship.ruleCoreIds.push(cid);
    }
    for (const rid of scenario.synergyRelics) {
      s.relics.push(rid);
    }
  }

  assertInvariants(s);
  dispatchCommand(s, { type: 'START_WAVE' });
  let ticks = 0;
  const maxTicks = 60 * 90;
  const getPhase = () => s.phase;
  while (getPhase() === 'COMBAT' && ticks < maxTicks) {
    stepSimulation(s, FIXED_DT);
    ticks++;
  }
  assertInvariants(s);

  return {
    cleared: getPhase() === 'VICTORY' || (getPhase() !== 'DEFEAT' && s.hp === s.maxHp),
    totalDamage: Math.round(flagship.totalDamage),
    dps: Math.round(flagship.totalDamage / Math.max(FIXED_DT, ticks * FIXED_DT)),
    kills: flagship.kills,
    hpLeft: s.hp,
  };
}

function main(): void {
  const seeds = [42, 43, 44, 45, 46];
  const results = SCENARIOS.map((sc) => {
    const wave = sc.carrierTier >= 5 ? 10 : 8; // W8 Elite for T4 2/3-color, W10 Final Boss for T5 4/5-color
    const avg = (mode: 'baseline' | 'awakened_solo' | 'awakened_synergy') => {
      let sumDmg = 0;
      let sumDps = 0;
      let clears = 0;
      for (const sd of seeds) {
        const r = runBenchWave(sc, mode, sd, wave);
        sumDmg += r.totalDamage;
        sumDps += r.dps;
        if (r.cleared) clears++;
      }
      return {
        avgDmg: Math.round(sumDmg / seeds.length),
        avgDps: Math.round(sumDps / seeds.length),
        clearRatePct: Math.round((clears / seeds.length) * 100),
      };
    };

    const base = avg('baseline');
    const solo = avg('awakened_solo');
    const syn = avg('awakened_synergy');
    const soloMult = Number((solo.avgDmg / Math.max(1, base.avgDmg)).toFixed(2));
    const synMult = Number((syn.avgDmg / Math.max(1, base.avgDmg)).toFixed(2));
    const synDpsLift = Number((syn.avgDps / Math.max(1, solo.avgDps)).toFixed(2));

    return {
      id: sc.awakeningId,
      name: AWAKENINGS_BY_ID[sc.awakeningId]!.name,
      wave: `M3-W${wave}`,
      baselineDmg: base.avgDmg,
      awakenedSoloDmg: solo.avgDmg,
      awakenedSoloLift: `${soloMult}x`,
      synergyDmg: syn.avgDmg,
      synergyLift: `${synMult}x`,
      awakenedSoloDps: solo.avgDps,
      synergyDps: syn.avgDps,
      synergyDpsLift: `${synDpsLift}x`,
      baselineClearPct: base.clearRatePct,
      soloClearPct: solo.clearRatePct,
      synergyClearPct: syn.clearRatePct,
      combo: sc.label,
    };
  });

  console.log('[M3.5-B Emergent Synergy Benchmark] CONFIG_HASH:', CONFIG_HASH);
  console.log(JSON.stringify(results, null, 2));

  // Verify every single awakening produces genuine standalone lift (>1.15x) and stronger emergent synergy (>solo).
  // When synergy achieves 100% wave clear (saturating finite wave HP), verify effective DPS amplification (>1.15x).
  const failures: string[] = [];
  for (const r of results) {
    if (r.awakenedSoloDmg <= r.baselineDmg * 1.15) {
      failures.push(`${r.id} (${r.name}) standalone lift too low: ${r.awakenedSoloDmg} vs ${r.baselineDmg}`);
    }
    const amplifiedByDmg = r.synergyDmg > r.awakenedSoloDmg * 1.1;
    const amplifiedByClearDps = r.synergyClearPct === 100 && r.synergyDps > r.awakenedSoloDps * 1.15;
    if (!amplifiedByDmg && !amplifiedByClearDps) {
      failures.push(
        `${r.id} (${r.name}) emergent synergy did not amplify standalone: dmg ${r.synergyDmg} vs ${r.awakenedSoloDmg}, dps ${r.synergyDps} vs ${r.awakenedSoloDps}`,
      );
    }
  }
  if (failures.length > 0) {
    throw new Error(`M3.5-B Synergy Verification FAILED:\n- ${failures.join('\n- ')}`);
  }
  console.log('[M3.5-B Emergent Synergy Benchmark] ALL 7 AWAKENINGS VERIFIED PASS ✅');
}

main();
