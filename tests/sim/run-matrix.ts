import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { CONFIG_HASH } from '../../src/core/data';
import { SCHOOL_IDS } from '../../src/core/schools';
import type { SchoolId } from '../../src/core/types';
import { runHeuristicGame, type RunSummary } from '../bots/heuristic-driver';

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

function hasFlag(flag: string): boolean {
  return process.argv.includes(flag);
}

interface CellMetrics {
  schoolId: SchoolId;
  ascension: number;
  runs: number;
  wins: number;
  winRatePct: number;
  avgHpOnWin: number;
  avgLeaksOnWin: number;
  nonBossDeathPct: number;
  act2ReachPct: number;
  act3ReachPct: number;
  avgPathLen: number;
  avgRefractions: number;
  topDeathFloor: string;
}

function summarizeCell(schoolId: SchoolId, ascension: number, summaries: RunSummary[]): CellMetrics {
  const wins = summaries.filter((s) => s.victory);
  const defeats = summaries.filter((s) => !s.victory);
  const deathCounts = new Map<string, number>();
  let nonBossDeaths = 0;

  for (const s of defeats) {
    const fl = (s.spireFloorReached ?? 0) + 1;
    const key = `A${s.spireActReached ?? 1}-F${fl}`;
    deathCounts.set(key, (deathCounts.get(key) ?? 0) + 1);
    if (fl !== 7) nonBossDeaths++;
  }

  let topDeathFloor = '-';
  let topDeathCount = 0;
  for (const [k, v] of deathCounts.entries()) {
    if (v > topDeathCount) {
      topDeathCount = v;
      topDeathFloor = `${k}:${v}`;
    }
  }

  const n = Math.max(1, summaries.length);
  const w = wins.length;
  return {
    schoolId,
    ascension,
    runs: summaries.length,
    wins: w,
    winRatePct: Number(((w / n) * 100).toFixed(1)),
    avgHpOnWin: w > 0 ? Number((wins.reduce((a, s) => a + s.hpRemaining, 0) / w).toFixed(1)) : 0,
    avgLeaksOnWin: w > 0 ? Number((wins.reduce((a, s) => a + s.totalLeaks, 0) / w).toFixed(1)) : 0,
    nonBossDeathPct: defeats.length > 0 ? Number(((nonBossDeaths / defeats.length) * 100).toFixed(1)) : 0,
    act2ReachPct: Number(((summaries.filter((s) => (s.spireActReached ?? 1) >= 2).length / n) * 100).toFixed(1)),
    act3ReachPct: Number(((summaries.filter((s) => (s.spireActReached ?? 1) >= 3).length / n) * 100).toFixed(1)),
    avgPathLen: Number((summaries.reduce((a, s) => a + (s.finalPathLength ?? 0), 0) / n).toFixed(1)),
    avgRefractions: Number((summaries.reduce((a, s) => a + (s.refractionTowers ?? 0), 0) / n).toFixed(1)),
    topDeathFloor,
  };
}

const activeChildren = new Set<ReturnType<typeof spawn>>();
for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    for (const child of activeChildren) {
      child.kill('SIGTERM');
    }
    process.exit(1);
  });
}

function runCellWorker(scriptPath: string, args: string[]): Promise<CellMetrics> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [...process.execArgv, scriptPath, '--worker', ...args], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    activeChildren.add(child);
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => {
      activeChildren.delete(child);
      reject(err);
    });
    child.on('close', (code) => {
      activeChildren.delete(child);
      if (code !== 0) {
        reject(new Error(`Matrix worker exited with code ${code}:\n${stderr || stdout}`));
        return;
      }
      const marker = '__MATRIX_JSON__';
      const idx = stdout.lastIndexOf(marker);
      if (idx === -1) {
        reject(new Error(`Matrix worker missing payload marker:\n${stdout}`));
        return;
      }
      try {
        resolve(JSON.parse(stdout.slice(idx + marker.length)) as CellMetrics);
      } catch (err) {
        reject(err);
      }
    });
  });
}

async function runPool<T>(tasks: Array<() => Promise<T>>, concurrency: number): Promise<T[]> {
  const results = new Array<T>(tasks.length);
  let nextIdx = 0;
  const workers = Array.from({ length: Math.min(concurrency, tasks.length) }, async () => {
    while (true) {
      const idx = nextIdx++;
      if (idx >= tasks.length) break;
      results[idx] = await tasks[idx]!();
    }
  });
  await Promise.all(workers);
  return results;
}

async function main(): Promise<void> {
  const runs = parseArgInt('--runs', 30);
  const baseSeed = parseArgInt('--seed', 42);

  if (hasFlag('--worker')) {
    const schoolId = parseArgStr('--school', 'tinker') as SchoolId;
    const ascension = parseArgInt('--ascension', 0);
    const summaries: RunSummary[] = [];
    for (let i = 0; i < runs; i++) {
      summaries.push(
        runHeuristicGame(baseSeed + i * 7919, {
          mode: 'spire',
          checkInvariantsEveryNTicks: 0,
          runConfig: { lordId: 'architect', ascension, schoolId },
        }),
      );
    }
    const metrics = summarizeCell(schoolId, ascension, summaries);
    process.stdout.write(`__MATRIX_JSON__${JSON.stringify(metrics)}`);
    return;
  }

  const ascensions = parseArgStr('--ascensions', '0,5,10')
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n >= 0 && n <= 10);
  const workers = Math.max(1, parseArgInt('--workers', availableParallelism()));
  const scriptPath = fileURLToPath(import.meta.url);
  const t0 = Date.now();

  const cellSpecs: Array<{ schoolId: SchoolId; ascension: number }> = [];
  for (const asc of ascensions) {
    for (const schoolId of SCHOOL_IDS) {
      cellSpecs.push({ schoolId, ascension: asc });
    }
  }

  let doneCount = 0;
  const cells = await runPool(
    cellSpecs.map((spec) => async () => {
      const m = await runCellWorker(scriptPath, [
        `--school=${spec.schoolId}`,
        `--ascension=${spec.ascension}`,
        `--runs=${runs}`,
        `--seed=${baseSeed}`,
      ]);
      doneCount++;
      process.stderr.write(
        `[${doneCount}/${cellSpecs.length}] A${m.ascension} ${m.schoolId.padEnd(15)} win=${m.winRatePct.toFixed(1)}% (${((Date.now() - t0) / 1000).toFixed(1)}s)\n`,
      );
      return m;
    }),
    workers,
  );

  console.log(`\n[L3 Matrix] CONFIG_HASH=${CONFIG_HASH} runs=${runs}/cell seed=${baseSeed} workers=${workers} elapsed=${((Date.now() - t0) / 1000).toFixed(1)}s`);
  console.log('Asc | School          | Win%   | HpWin | LkWin | NBoss% | A2%   | A3%   | Path  | Refr | TopDeath');
  console.log('----+-----------------+--------+-------+-------+--------+-------+-------+-------+------+---------');
  const averages: Record<string, { avgWinRatePct: number; avgLeaksOnWin: number; avgNonBossDeathPct: number }> = {};

  for (const asc of ascensions) {
    const group = cells.filter((c) => c.ascension === asc);
    for (const c of group) {
      console.log(
        `A${String(c.ascension).padEnd(2)} | ${c.schoolId.padEnd(15)} | ${(c.winRatePct.toFixed(1) + '%').padStart(6)} | ${c.avgHpOnWin.toFixed(1).padStart(5)} | ${c.avgLeaksOnWin.toFixed(1).padStart(5)} | ${(c.nonBossDeathPct.toFixed(1) + '%').padStart(6)} | ${(c.act2ReachPct.toFixed(0) + '%').padStart(5)} | ${(c.act3ReachPct.toFixed(0) + '%').padStart(5)} | ${c.avgPathLen.toFixed(1).padStart(5)} | ${c.avgRefractions.toFixed(1).padStart(4)} | ${c.topDeathFloor}`,
      );
    }
    const avgWin = Number((group.reduce((a, c) => a + c.winRatePct, 0) / group.length).toFixed(1));
    const avgLk = Number((group.reduce((a, c) => a + c.avgLeaksOnWin, 0) / group.length).toFixed(1));
    const avgNb = Number((group.reduce((a, c) => a + c.nonBossDeathPct, 0) / group.length).toFixed(1));
    averages[`A${asc}`] = { avgWinRatePct: avgWin, avgLeaksOnWin: avgLk, avgNonBossDeathPct: avgNb };
    console.log(
      `A${String(asc).padEnd(2)} | ${'AVERAGE (6)'.padEnd(15)} | ${(avgWin.toFixed(1) + '%').padStart(6)} |       | ${avgLk.toFixed(1).padStart(5)} | ${(avgNb.toFixed(1) + '%').padStart(6)} |       |       |       |      |`,
    );
    console.log('----+-----------------+--------+-------+-------+--------+-------+-------+-------+------+---------');
  }

  console.log('[L3 Matrix] Summary JSON:', JSON.stringify({ configHash: CONFIG_HASH, runsPerCell: runs, baseSeed, ascensions, averages, cells }, null, 2));
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
