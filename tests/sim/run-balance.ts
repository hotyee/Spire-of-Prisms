import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { CONFIG_HASH, GEM_COLORS } from '../../src/core/data';
import type { GemColor, LordId, SchoolId } from '../../src/core/types';
import { runHeuristicGame, runMonkeyGame, type BotGameMode, type RunSummary } from '../bots/heuristic-driver';

function parseArgInt(flag: string, fallback: number): number {
  const arg = process.argv.find((a) => a.startsWith(`${flag}=`));
  if (!arg) return fallback;
  const val = Number(arg.split('=')[1]);
  return Number.isInteger(val) && val >= 0 ? val : fallback;
}

function parseArgStr(flag: string, fallback: string): string {
  const arg = process.argv.find((a) => a.startsWith(`${flag}=`));
  if (!arg) return fallback;
  return arg.split('=')[1] ?? fallback;
}

function parseArgMode(fallback: BotGameMode = 'spire'): BotGameMode {
  return parseArgStr('--mode', fallback) === 'legacy' ? 'legacy' : fallback;
}

function hasFlag(flag: string): boolean {
  return process.argv.includes(flag);
}

interface WorkerPayload {
  summaries: RunSummary[];
  monkeySummaries: RunSummary[];
}

function runShard(
  startIdx: number,
  endIdx: number,
  monkeyStart: number,
  monkeyEnd: number,
  baseSeed: number,
  lordId: LordId,
  ascension: number,
  invStride: number,
  mode: BotGameMode,
  spire2Mode: boolean,
  schoolId?: SchoolId,
): WorkerPayload {
  const runConfig = {
    lordId,
    ascension,
    ...(spire2Mode ? { spire2Mode: true } : {}),
    ...(schoolId ? { schoolId } : {}),
  };
  const summaries: RunSummary[] = [];
  for (let i = startIdx; i < endIdx; i++) {
    const seed = baseSeed + i * 7919;
    summaries.push(
      runHeuristicGame(seed, {
        mode,
        checkInvariantsEveryNTicks: invStride,
        runConfig,
      }),
    );
  }
  const monkeySummaries: RunSummary[] = [];
  for (let i = monkeyStart; i < monkeyEnd; i++) {
    const seed = baseSeed + 500000 + i * 7919;
    monkeySummaries.push(
      runMonkeyGame(seed, {
        mode,
        runConfig,
      }),
    );
  }
  return { summaries, monkeySummaries };
}

function spawnWorkerShard(
  scriptPath: string,
  args: string[],
): Promise<WorkerPayload> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [...process.execArgv, scriptPath, '--worker', ...args], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`Balance worker exited with code ${code}:\n${stderr || stdout}`));
        return;
      }
      const marker = '__WORKER_JSON__';
      const idx = stdout.lastIndexOf(marker);
      if (idx === -1) {
        reject(new Error(`Balance worker missing payload marker:\n${stdout}`));
        return;
      }
      try {
        resolve(JSON.parse(stdout.slice(idx + marker.length)) as WorkerPayload);
      } catch (err) {
        reject(err);
      }
    });
  });
}

async function main(): Promise<void> {
  const mode = parseArgMode('spire');
  const spire2Mode = hasFlag('--spire2');
  const schoolArg = parseArgStr('--school', '');
  const schoolId: SchoolId | undefined =
    schoolArg === 'tinker' ||
    schoolArg === 'ember_mortar' ||
    schoolArg === 'volt_conductor' ||
    schoolArg === 'prism_lens' ||
    schoolArg === 'prism_weaver' ||
    schoolArg === 'sculptor'
      ? schoolArg
      : undefined;
  const runs = parseArgInt('--runs', 200);
  const baseSeed = parseArgInt('--seed', 42);
  const ascension = parseArgInt('--ascension', 0);
  const lordId = parseArgStr('--lord', 'architect') as LordId;
  const monkeyRuns = parseArgInt('--monkey', Math.min(100, Math.max(20, Math.round(runs / 10))));
  const strict = hasFlag('--strict');
  const invStride = runs >= 200 ? 0 : 60;

  // Worker shard mode
  if (hasFlag('--worker')) {
    const startIdx = parseArgInt('--start', 0);
    const endIdx = parseArgInt('--end', runs);
    const mStart = parseArgInt('--mstart', 0);
    const mEnd = parseArgInt('--mend', monkeyRuns);
    const payload = runShard(
      startIdx,
      endIdx,
      mStart,
      mEnd,
      baseSeed,
      lordId,
      ascension,
      invStride,
      mode,
      spire2Mode,
      schoolId,
    );
    process.stdout.write(`__WORKER_JSON__${JSON.stringify(payload)}`);
    return;
  }

  const t0 = Date.now();
  const maxWorkers = Math.max(1, parseArgInt('--workers', availableParallelism()));
  const workerCount = runs >= 40 ? Math.min(maxWorkers, Math.ceil(runs / 20)) : 1;

  let summaries: RunSummary[] = [];
  let monkeySummaries: RunSummary[] = [];

  if (workerCount <= 1) {
    const res = runShard(
      0,
      runs,
      0,
      monkeyRuns,
      baseSeed,
      lordId,
      ascension,
      invStride,
      mode,
      spire2Mode,
      schoolId,
    );
    summaries = res.summaries;
    monkeySummaries = res.monkeySummaries;
  } else {
    const scriptPath = fileURLToPath(import.meta.url);
    const promises: Array<Promise<WorkerPayload>> = [];
    for (let w = 0; w < workerCount; w++) {
      const start = Math.floor((w * runs) / workerCount);
      const end = Math.floor(((w + 1) * runs) / workerCount);
      const mStart = Math.floor((w * monkeyRuns) / workerCount);
      const mEnd = Math.floor(((w + 1) * monkeyRuns) / workerCount);
      promises.push(
        spawnWorkerShard(scriptPath, [
          `--mode=${mode}`,
          ...(spire2Mode ? ['--spire2'] : []),
          ...(schoolId ? [`--school=${schoolId}`] : []),
          `--runs=${runs}`,
          `--seed=${baseSeed}`,
          `--ascension=${ascension}`,
          `--lord=${lordId}`,
          `--start=${start}`,
          `--end=${end}`,
          `--mstart=${mStart}`,
          `--mend=${mEnd}`,
        ]),
      );
    }
    const results = await Promise.all(promises);
    for (const r of results) {
      summaries.push(...r.summaries);
      monkeySummaries.push(...r.monkeySummaries);
    }
  }

  const victories = summaries.filter((s) => s.victory);
  const winRatePct = Number(((victories.length / summaries.length) * 100).toFixed(2));
  const avgHpOnWin =
    victories.length > 0
      ? Number((victories.reduce((acc, s) => acc + s.hpRemaining, 0) / victories.length).toFixed(2))
      : 0;
  const avgWaveReached = Number(
    (
      summaries.reduce(
        (acc, s) => acc + (mode === 'spire' ? (s.spireFloorsCleared ?? 0) : (s.mapReached - 1) * 10 + s.waveReached),
        0,
      ) / summaries.length
    ).toFixed(2),
  );
  const avgKills = Number((summaries.reduce((acc, s) => acc + s.totalKills, 0) / summaries.length).toFixed(1));
  const avgMerges = Number((summaries.reduce((acc, s) => acc + s.totalMerges, 0) / summaries.length).toFixed(2));
  const avgSockets = Number((summaries.reduce((acc, s) => acc + s.totalSockets, 0) / summaries.length).toFixed(2));

  const monkeyWins = monkeySummaries.filter((s) => s.victory).length;
  const monkeyWinRatePct =
    monkeySummaries.length > 0 ? Number(((monkeyWins / monkeySummaries.length) * 100).toFixed(2)) : 0;

  // 5-color primary chassis win rate & spread
  const colorStats = {} as Record<GemColor, { runs: number; wins: number; winRatePct: number }>;
  const colorRates: number[] = [];
  for (const c of GEM_COLORS) {
    const cRuns = summaries.filter((s) => s.primaryColor === c);
    const cWins = cRuns.filter((s) => s.victory).length;
    const rate = cRuns.length > 0 ? Number(((cWins / cRuns.length) * 100).toFixed(2)) : 0;
    colorStats[c] = { runs: cRuns.length, wins: cWins, winRatePct: rate };
    if (cRuns.length >= Math.max(5, Math.floor(runs * 0.03))) {
      colorRates.push(rate);
    }
  }
  const colorWinRateSpreadPct =
    colorRates.length > 1
      ? Number((Math.max(...colorRates) - Math.min(...colorRates)).toFixed(2))
      : 0;

  // Single Rule Core & Relic win rate cap (computed over items with meaningful sample >= 2% of runs)
  const coreCounts = new Map<string, { runs: number; wins: number }>();
  const relicCounts = new Map<string, { runs: number; wins: number }>();
  for (const s of summaries) {
    for (const cid of s.ownedRuleCores) {
      const cur = coreCounts.get(cid) ?? { runs: 0, wins: 0 };
      cur.runs++;
      if (s.victory) cur.wins++;
      coreCounts.set(cid, cur);
    }
    for (const rid of s.ownedRelics) {
      const cur = relicCounts.get(rid) ?? { runs: 0, wins: 0 };
      cur.runs++;
      if (s.victory) cur.wins++;
      relicCounts.set(rid, cur);
    }
  }

  const minSample = Math.max(8, Math.floor(runs * 0.02));
  let maxCoreWinRatePct = 0;
  let maxCoreId = '';
  for (const [id, st] of coreCounts.entries()) {
    if (st.runs < minSample) continue;
    const pct = (st.wins / st.runs) * 100;
    if (pct > maxCoreWinRatePct) {
      maxCoreWinRatePct = Number(pct.toFixed(2));
      maxCoreId = id;
    }
  }
  let maxRelicWinRatePct = 0;
  let maxRelicId = '';
  for (const [id, st] of relicCounts.entries()) {
    if (st.runs < minSample) continue;
    const pct = (st.wins / st.runs) * 100;
    if (pct > maxRelicWinRatePct) {
      maxRelicWinRatePct = Number(pct.toFixed(2));
      maxRelicId = id;
    }
  }

  const deathDistribution: Record<string, number> = {};
  for (const s of summaries) {
    if (!s.victory) {
      const key =
        mode === 'spire'
          ? `A${s.spireActReached ?? s.mapReached}-F${(s.spireFloorReached ?? 0) + 1}`
          : `M${s.mapReached}-W${s.waveReached}`;
      deathDistribution[key] = (deathDistribution[key] ?? 0) + 1;
    }
  }

  const spireTelemetry =
    mode === 'spire'
      ? {
          act1ReachRatePct: 100,
          act2ReachRatePct: Number(
            ((summaries.filter((s) => (s.spireActReached ?? 1) >= 2).length / summaries.length) * 100).toFixed(2),
          ),
          act3ReachRatePct: Number(
            ((summaries.filter((s) => (s.spireActReached ?? 1) >= 3).length / summaries.length) * 100).toFixed(2),
          ),
          act3BossClearPct: winRatePct,
          avgFloorsCleared: avgWaveReached,
          avgTerraformApplied: Number(
            (summaries.reduce((acc, s) => acc + (s.terraformCardsApplied ?? 0), 0) / summaries.length).toFixed(2),
          ),
          avgSlatesPlaced: Number(
            (summaries.reduce((acc, s) => acc + (s.slatesPlaced ?? 0), 0) / summaries.length).toFixed(2),
          ),
          avgCheckpointsPlaced: Number(
            (summaries.reduce((acc, s) => acc + (s.checkpointsPlaced ?? 0), 0) / summaries.length).toFixed(2),
          ),
          avgEventsResolved: Number(
            (summaries.reduce((acc, s) => acc + (s.eventsResolved ?? 0), 0) / summaries.length).toFixed(2),
          ),
          avgCampfiresVisited: Number(
            (summaries.reduce((acc, s) => acc + (s.campfiresVisited ?? 0), 0) / summaries.length).toFixed(2),
          ),
          avgShopsVisited: Number(
            (summaries.reduce((acc, s) => acc + (s.shopsVisited ?? 0), 0) / summaries.length).toFixed(2),
          ),
          avgShrinesVisited: Number(
            (summaries.reduce((acc, s) => acc + (s.shrinesVisited ?? 0), 0) / summaries.length).toFixed(2),
          ),
          avgAwakenings: Number(
            (summaries.reduce((acc, s) => acc + (s.awakeningsDone ?? 0), 0) / summaries.length).toFixed(2),
          ),
          avgMasteries: Number(
            (summaries.reduce((acc, s) => acc + (s.masteriesDone ?? 0), 0) / summaries.length).toFixed(2),
          ),
          avgSlotsExpanded: Number(
            (summaries.reduce((acc, s) => acc + (s.slotsExpanded ?? 0), 0) / summaries.length).toFixed(2),
          ),
          avgLocksUsed: Number(
            (summaries.reduce((acc, s) => acc + (s.locksUsed ?? 0), 0) / summaries.length).toFixed(2),
          ),
        }
      : undefined;

  const buildVariantStats = (pickId: (s: RunSummary) => string | null) => {
    const map = new Map<string, { runs: number; wins: number; hpSum: number }>();
    for (const s of summaries) {
      const id = pickId(s);
      if (!id) continue;
      const cur = map.get(id) ?? { runs: 0, wins: 0, hpSum: 0 };
      cur.runs++;
      if (s.victory) {
        cur.wins++;
        cur.hpSum += s.hpRemaining;
      }
      map.set(id, cur);
    }
    const out: Record<string, { runs: number; wins: number; winRatePct: number; avgHpOnWin: number }> = {};
    for (const [id, v] of [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      out[id] = {
        runs: v.runs,
        wins: v.wins,
        winRatePct: v.runs > 0 ? Number(((v.wins / v.runs) * 100).toFixed(2)) : 0,
        avgHpOnWin: v.wins > 0 ? Number((v.hpSum / v.wins).toFixed(2)) : 0,
      };
    }
    return out;
  };

  const map2VariantStats = buildVariantStats((s) => s.map2Id);
  const map3VariantStats = buildVariantStats((s) => s.map3Id);
  const m3Rates = Object.values(map3VariantStats)
    .filter((v) => v.runs >= 8)
    .map((v) => v.winRatePct);
  const map3VariantSpreadPct =
    m3Rates.length >= 2 ? Number((Math.max(...m3Rates) - Math.min(...m3Rates)).toFixed(2)) : 0;
  const minMap3VariantWinRatePct = m3Rates.length > 0 ? Math.min(...m3Rates) : 0;

  const totalDefeats = summaries.length - victories.length;
  let maxNonBossDeathSharePct = 0;
  let maxNonBossDeathWave = '';
  if (totalDefeats > 0) {
    for (const [wk, count] of Object.entries(deathDistribution)) {
      if (wk.endsWith('-W10') || wk.endsWith('-F9') || wk.endsWith('-F7')) continue;
      const share = Number(((count / totalDefeats) * 100).toFixed(2));
      if (share > maxNonBossDeathSharePct) {
        maxNonBossDeathSharePct = share;
        maxNonBossDeathWave = wk;
      }
    }
  }

  const elapsedSec = Number(((Date.now() - t0) / 1000).toFixed(2));

  const report = {
    mode,
    spire2Mode,
    ...(schoolId ? { schoolId } : {}),
    configHash: CONFIG_HASH,
    lordId,
    ascension,
    runs,
    monkeyRuns,
    workers: workerCount,
    baseSeed,
    elapsedSec,
    winRatePct,
    victories: victories.length,
    avgHpOnWin,
    monkeyWinRatePct,
    ...(spireTelemetry ? { spireTelemetry } : {}),
    colorWinRateSpreadPct,
    colorStats,
    map2VariantStats,
    map3VariantStats,
    map3VariantSpreadPct,
    maxNonBossDeathSharePct,
    maxNonBossDeathWave,
    maxCoreWinRatePct,
    maxCoreId,
    maxRelicWinRatePct,
    maxRelicId,
    avgWaveReached,
    avgKills,
    avgMerges,
    avgSockets,
    deathDistribution,
  };

  console.log('[L3 Balance Sim] Report:', JSON.stringify(report, null, 2));

  if (summaries.length !== runs) {
    throw new Error(`Expected ${runs} completed runs, got ${summaries.length}`);
  }
  if (avgWaveReached < 2) {
    throw new Error(`Heuristic bot stalled abnormally early: avgWaveReached=${avgWaveReached}`);
  }

  if (strict && ascension === 0) {
    const failures: string[] = [];
    const minWin = mode === 'spire' ? 45 : runs >= 1000 ? 42 : 38;
    const maxWin = mode === 'spire' ? 60 : runs >= 1000 ? 58 : 62;
    const maxSpread = mode === 'spire' ? 12 : runs >= 1000 ? 12 : 16;
    const maxItemCap = runs >= 1000 ? 78 : 82;
    const maxMap3Spread = runs >= 1000 ? 20 : 25;
    // Spire players heal +6 HP at ~4 campfires across 27 floors; Act 3 Boss either dies or deals lethal leak damage.
    const minHp = 4.0;
    const maxHp = mode === 'spire' ? 18.0 : 8.5;

    if (winRatePct < minWin || winRatePct > maxWin) {
      failures.push(`winRatePct=${winRatePct}% outside [${minWin}%, ${maxWin}%]`);
    }
    if (avgHpOnWin < minHp || avgHpOnWin > maxHp) {
      failures.push(`avgHpOnWin=${avgHpOnWin} outside [${minHp}, ${maxHp}]`);
    }
    if (monkeyWinRatePct >= 3.0) {
      failures.push(`monkeyWinRatePct=${monkeyWinRatePct}% must be < 3%`);
    }
    if (colorWinRateSpreadPct > maxSpread) {
      failures.push(`colorWinRateSpreadPct=${colorWinRateSpreadPct}% must be <= ${maxSpread}%`);
    }
    if (maxCoreWinRatePct >= maxItemCap) {
      failures.push(`maxCoreWinRatePct=${maxCoreWinRatePct}% (${maxCoreId}) must be < ${maxItemCap}%`);
    }
    if (maxRelicWinRatePct >= maxItemCap) {
      failures.push(`maxRelicWinRatePct=${maxRelicWinRatePct}% (${maxRelicId}) must be < ${maxItemCap}%`);
    }
    if (m3Rates.length >= 2 && minMap3VariantWinRatePct < 25) {
      failures.push(`minMap3VariantWinRatePct=${minMap3VariantWinRatePct}% must be >= 25%`);
    }
    if (m3Rates.length >= 2 && map3VariantSpreadPct > maxMap3Spread) {
      failures.push(`map3VariantSpreadPct=${map3VariantSpreadPct}% must be <= ${maxMap3Spread}%`);
    }
    if (totalDefeats >= 20 && maxNonBossDeathSharePct > 30) {
      failures.push(`maxNonBossDeathSharePct=${maxNonBossDeathSharePct}% (${maxNonBossDeathWave}) must be <= 30%`);
    }

    if (failures.length > 0) {
      throw new Error(`L3 Balance strict assertions FAILED:\n- ${failures.join('\n- ')}`);
    }
    console.log('[L3 Balance Sim] STRICT HEALTH CHECK PASSED ✅');
  }
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
