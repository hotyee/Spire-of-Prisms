#!/usr/bin/env node
// Closing verification (AGENTS.md §6.1 / §9): pick L1–L5 by changed paths vs origin/main.
//   core/data/sim/bots changed → L1 + L2 + L3 + L4
//   UI/render/style changed    → L1 + L2 + L5 (if Playwright browsers are installed locally)
//   other code/config          → L1 + L2
//   docs only                  → eslint only
// Flags: --all (force every layer), --base=<ref>
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { changedFiles, classify, report, resolveBase, run, vitestSummary } from './lib.mjs';

const all = process.argv.includes('--all');
const base = resolveBase();
const files = changedFiles(base);
const scope = all ? { core: true, ui: true, code: true, tests: true } : classify(files);

const layers = [];
if (!scope.code && !scope.core && !scope.ui) {
  layers.push(['lint (docs-only change)', 'npm run -s lint']);
} else {
  layers.push(['L1 typecheck+lint+build', 'npm run -s verify:l1']);
  layers.push(['L2 unit', 'npx vitest run --reporter=dot', vitestSummary]);
  if (scope.core) {
    layers.push(['L3 balance (N=200 strict)', 'npm run -s test:balance', (o) => {
      const h = o.match(/"configHash":\s*"([^"]+)"/);
      const w = o.match(/"winRatePct":\s*([\d.]+)/);
      return [h && `configHash ${h[1]}`, w && `win ${w[1]}%`].filter(Boolean).join(', ');
    }]);
    layers.push(['L4 bots', 'npm run -s test:bot', (o) => (/PASS/.test(o) ? 'PASS' : '')]);
  }
  if (scope.ui) {
    const browsers = process.env.PLAYWRIGHT_BROWSERS_PATH || join(homedir(), '.cache', 'ms-playwright');
    if (existsSync(browsers)) {
      layers.push(['L5 visual (desktop+deck+mobile)', 'npx vite build && npm run -s test:visual']);
    } else {
      console.log('⏭  L5 visual — Playwright browsers not installed locally; CI visual job is authoritative');
    }
  }
}

const picked = Object.entries(scope).filter(([, v]) => v).map(([k]) => k).join('+') || 'docs';
console.log(`verify:smart vs ${base} — ${files.length} changed file(s); scope: ${picked}${all ? ' (--all)' : ''}`);

let ok = true;
for (const [label, cmd, summarize] of layers) {
  ok = report(label, run(cmd), summarize) && ok;
  if (!ok) break; // stop at first failure to avoid wasting time/tokens
}
process.exit(ok ? 0 : 1);
