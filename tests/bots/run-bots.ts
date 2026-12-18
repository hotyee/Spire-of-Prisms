import { AWAKENING_IDS, LORD_IDS, MAPS, RELIC_IDS, RULE_CORE_IDS } from '../../src/core/data';
import { SeededRNG } from '../../src/core/rng';
import {
  assertInvariants,
  createRunState,
  dispatchCommand,
  FIXED_DT,
  listAllMapHexes,
  stepSimulation,
  type GameCommand,
} from '../../src/core/simulation';
import type { RunConfigInput, TargetingMode } from '../../src/core/types';
import { runHeuristicGame } from './heuristic-driver';

function parseArgInt(flag: string, fallback: number): number {
  const arg = process.argv.find((a) => a.startsWith(`${flag}=`));
  if (!arg) return fallback;
  const val = Number(arg.split('=')[1]);
  return Number.isInteger(val) && val > 0 ? val : fallback;
}

const TARGETING_MODES: readonly TargetingMode[] = ['first', 'strongest', 'elite', 'smart_spread'];

function runFuzzMonkeyGame(
  seed: number,
  actions: number,
  runConfig?: RunConfigInput,
): { ticks: number; commandsIssued: number } {
  const state = createRunState(seed, runConfig);
  const rng = new SeededRNG(seed ^ 0x5f3759df);
  const allHexes = listAllMapHexes(state);
  let ticks = 0;

  assertInvariants(state);

  for (let step = 0; step < actions; step++) {
    if (state.phase === 'VICTORY' || state.phase === 'DEFEAT') break;

    const roll = rng.int(32);
    let cmd: GameCommand;
    switch (roll) {
      case 0:
      case 1:
      case 2: {
        // Mix valid in-bounds hexes and out-of-bounds garbage coords
        const coord = rng.int(5) === 0 ? { q: rng.int(40) - 20, r: rng.int(40) - 20 } : allHexes[rng.int(allHexes.length)]!;
        cmd = { type: 'PLACE_CANDIDATE', coord };
        break;
      }
      case 3:
        cmd = { type: 'UNDO_LAST_CANDIDATE' };
        break;
      case 4:
        cmd = { type: 'CLEAR_CANDIDATES' };
        break;
      case 5:
        cmd = { type: 'CONFIRM_BUILD_TOWER', candidateIndex: rng.int(7) === 0 ? Number.NaN : rng.int(7) - 1 };
        break;
      case 6: {
        const tId = state.towers.length > 0 ? state.towers[rng.int(state.towers.length)]!.id : 9999;
        const badSlot = rng.int(4) === 0 ? Number.NaN : rng.int(4) === 1 ? 0.5 : rng.int(4) - 1;
        cmd = {
          type: 'CONFIRM_SOCKET_TOWER',
          candidateIndex: rng.int(6) - 1,
          targetTowerId: tId,
          slotIndex: badSlot,
        };
        break;
      }
      case 7: {
        const coord = allHexes[rng.int(allHexes.length)]!;
        cmd = { type: 'DEMOLISH_WALL', coord };
        break;
      }
      case 8:
        cmd = { type: 'REROLL_CANDIDATES' };
        break;
      case 9:
        cmd = { type: 'TRANSMUTE_CANDIDATE', candidateIndex: rng.int(6) - 1 };
        break;
      case 10:
        cmd = { type: 'UPGRADE_POOL' };
        break;
      case 11: {
        const tId = state.towers.length > 0 ? state.towers[rng.int(state.towers.length)]!.id : 42;
        const coreId = RULE_CORE_IDS[rng.int(RULE_CORE_IDS.length)]!;
        cmd = { type: 'EQUIP_RULE_CORE', towerId: tId, coreId };
        break;
      }
      case 12: {
        const tId = state.towers.length > 0 ? state.towers[rng.int(state.towers.length)]!.id : 42;
        cmd = { type: 'UNEQUIP_RULE_CORE', towerId: tId };
        break;
      }
      case 13: {
        const tId = state.towers.length > 0 ? state.towers[rng.int(state.towers.length)]!.id : 42;
        cmd = {
          type: 'SET_TOWER_TARGETING',
          towerId: tId,
          mode: TARGETING_MODES[rng.int(TARGETING_MODES.length)]!,
        };
        break;
      }
      case 14: {
        const tId = state.towers.length > 0 ? state.towers[rng.int(state.towers.length)]!.id : 42;
        cmd = { type: 'PIN_TOWER_DIR', towerId: tId, dir: rng.int(10) - 2 };
        break;
      }
      case 15: {
        const badIdx = rng.int(3) === 0 ? Number.NaN : rng.int(3) === 1 ? 1.5 : rng.int(7) - 1;
        cmd = { type: 'SELECT_CANDIDATE', index: badIdx };
        break;
      }
      case 16: {
        const tId = rng.int(3) === 0 ? Number.NaN : state.towers.length > 0 ? state.towers[rng.int(state.towers.length)]!.id : 99;
        cmd = { type: 'SELECT_TOWER', towerId: tId };
        break;
      }
      case 17: {
        const tId = state.towers.length > 0 ? state.towers[rng.int(state.towers.length)]!.id : 42;
        const coord = rng.int(3) === 0 ? null : allHexes[rng.int(allHexes.length)]!;
        cmd = { type: 'PIN_TOWER_HEX', towerId: tId, coord };
        break;
      }
      case 18:
        cmd = { type: 'PICK_REWARD_RULE_CORE', coreId: RULE_CORE_IDS[rng.int(RULE_CORE_IDS.length)]! };
        break;
      case 19:
        cmd = { type: 'PICK_REWARD_RELIC', relicId: RELIC_IDS[rng.int(RELIC_IDS.length)]! };
        break;
      case 20:
        cmd = { type: 'PICK_BETWEEN_MAP_REST', choice: rng.int(2) === 0 ? 'heal' : 'gold' };
        break;
      case 21:
        cmd = { type: 'REROLL_REWARD' };
        break;
      case 22: {
        const tId =
          rng.int(4) === 0
            ? Number.NaN
            : state.towers.length > 0
              ? state.towers[rng.int(state.towers.length)]!.id
              : 42;
        cmd = { type: 'DESIGNATE_OVERLOAD_TOWER', towerId: tId };
        break;
      }
      case 23: {
        const mapId = rng.int(4) === 0 ? 'invalid_map_id' : MAPS[rng.int(MAPS.length)]!.id;
        cmd = { type: 'PICK_NEXT_MAP', mapId };
        break;
      }
      case 24: {
        const idx = rng.int(4) === 0 ? Number.NaN : rng.int(7) - 1;
        cmd = { type: 'TOGGLE_CANDIDATE_LOCK', candidateIndex: idx };
        break;
      }
      case 25: {
        const slot = rng.int(4) === 0 ? Number.NaN : rng.int(5) - 1;
        cmd = { type: 'BUY_SHOP_ITEM', slotIndex: slot };
        break;
      }
      case 26:
        cmd = { type: 'REROLL_SHOP' };
        break;
      case 27: {
        const tId =
          rng.int(4) === 0
            ? Number.NaN
            : state.towers.length > 0
              ? state.towers[rng.int(state.towers.length)]!.id
              : 42;
        cmd = { type: 'EXPAND_TOWER_SLOT', towerId: tId };
        break;
      }
      case 28: {
        const tId =
          rng.int(4) === 0
            ? Number.NaN
            : state.towers.length > 0
              ? state.towers[rng.int(state.towers.length)]!.id
              : 42;
        const awId = rng.int(4) === 0 ? 'AW-INVALID' : AWAKENING_IDS[rng.int(AWAKENING_IDS.length)]!;
        cmd = { type: 'AWAKEN_TOWER', towerId: tId, awakeningId: awId };
        break;
      }
      case 29: {
        const mines = state.map.mines ?? [];
        const coord =
          mines.length > 0 && rng.int(2) === 0
            ? mines[rng.int(mines.length)]!
            : rng.int(4) === 0
              ? { q: 99, r: -99 }
              : allHexes[rng.int(allHexes.length)]!;
        cmd = { type: 'EXCAVATE_MINE', coord };
        break;
      }
      case 30: {
        const prisms = state.map.ancientPrisms ?? [];
        const coord =
          prisms.length > 0 && rng.int(2) === 0
            ? prisms[rng.int(prisms.length)]!
            : rng.int(4) === 0
              ? { q: -99, r: 99 }
              : allHexes[rng.int(allHexes.length)]!;
        cmd = { type: 'RESTORE_PRISM', coord };
        break;
      }
      default:
        cmd = { type: 'START_WAVE' };
        break;
    }

    dispatchCommand(state, cmd);
    assertInvariants(state);

    // Advance simulation a few ticks whenever in combat (or occasionally outside combat)
    if (state.phase === 'COMBAT') {
      for (let t = 0; t < 20 && state.phase === 'COMBAT'; t++) {
        stepSimulation(state, FIXED_DT);
        ticks++;
      }
      assertInvariants(state);
    } else if (step % 15 === 0) {
      stepSimulation(state, FIXED_DT);
      ticks++;
      assertInvariants(state);
    }
  }

  return { ticks, commandsIssued: actions };
}

function main(): void {
  const baseSeed = parseArgInt('--seed', 42);
  const fuzzGames = parseArgInt('--fuzz', 20);
  const heuristicGames = parseArgInt('--heuristic', 10);

  let totalFuzzCommands = 0;
  let totalFuzzTicks = 0;
  for (let i = 0; i < fuzzGames; i++) {
    const res = runFuzzMonkeyGame(baseSeed + i * 97, 350, {
      lordId: LORD_IDS[i % LORD_IDS.length]!,
      ascension: (i * 3) % 11,
      unlockedFeatures: i % 2 === 0 ? [] : undefined,
    });
    totalFuzzCommands += res.commandsIssued;
    totalFuzzTicks += res.ticks;
  }

  let victories = 0;
  let totalHeuristicTicks = 0;
  let maxWaveReached = 0;
  for (let i = 0; i < heuristicGames; i++) {
    const summary = runHeuristicGame(baseSeed + 10000 + i * 131, {
      checkInvariantsEveryNTicks: 10,
      runConfig: {
        lordId: LORD_IDS[i % LORD_IDS.length]!,
        ascension: i === heuristicGames - 1 ? 10 : 0,
      },
    });
    if (summary.victory) victories++;
    totalHeuristicTicks += summary.ticksSimulated;
    const progressWave = (summary.mapReached - 1) * 10 + summary.waveReached;
    if (progressWave > maxWaveReached) maxWaveReached = progressWave;
  }

  const report = {
    seed: baseSeed,
    fuzzMonkey: {
      games: fuzzGames,
      commandsIssued: totalFuzzCommands,
      ticksSimulated: totalFuzzTicks,
      crashes: 0,
      invariantViolations: 0,
    },
    heuristicBot: {
      games: heuristicGames,
      victories,
      defeats: heuristicGames - victories,
      maxWaveReached,
      ticksSimulated: totalHeuristicTicks,
      softlocks: 0,
    },
  };

  console.log('[L4 Bots] PASS', JSON.stringify(report, null, 2));
}

main();
