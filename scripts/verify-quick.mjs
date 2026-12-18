#!/usr/bin/env node
// Inner-loop verification (AGENTS.md §6.1): incremental typecheck, cached lint,
// and only the Vitest files related to what changed. Never runs L3/L4/L5.
import { mkdirSync } from 'node:fs';
import { changedFiles, report, resolveBase, run, vitestSummary } from './lib.mjs';

mkdirSync('node_modules/.cache', { recursive: true });
const base = resolveBase();
const files = changedFiles(base);
const tsFiles = files.filter((f) => /^(src|tests)\/.*\.ts$/.test(f));
const lintable = files.filter((f) => /\.(ts|mjs)$/.test(f) && !f.startsWith('node_modules/'));
const configChanged = files.some((f) => /^(eslint\.config\.mjs|tsconfig\.json|package\.json)$/.test(f));

console.log(`verify:quick vs ${base} — ${files.length} changed file(s), ${tsFiles.length} TS`);
let ok = true;

ok = report('tsc (incremental)', run('npx tsc --noEmit --incremental --tsBuildInfoFile node_modules/.cache/tsc.tsbuildinfo')) && ok;

const lintTargets = configChanged || lintable.length === 0 ? '.' : lintable.map((f) => `"${f}"`).join(' ');
if (lintable.length === 0 && !configChanged) {
  console.log('⏭  eslint — no lintable changes');
} else {
  ok = report(`eslint (cached, ${configChanged ? 'all' : `${lintable.length} file(s)`})`,
    run(`npx eslint --cache --cache-location node_modules/.cache/eslint ${lintTargets}`)) && ok;
}

if (tsFiles.length === 0) {
  console.log('⏭  vitest — no TS changes');
} else {
  const targets = tsFiles.map((f) => `"${f}"`).join(' ');
  ok = report('vitest related', run(`npx vitest related ${targets} --run --reporter=dot --passWithNoTests`), vitestSummary) && ok;
}

process.exit(ok ? 0 : 1);
