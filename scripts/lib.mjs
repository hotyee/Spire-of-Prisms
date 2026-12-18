// Shared helpers for the token-saving verification scripts (AGENTS.md §6.1).
import { execSync, spawnSync } from 'node:child_process';

/** Run a shell command; capture output. Returns { ok, out, sec }. */
export function run(cmd) {
  const t0 = Date.now();
  const r = spawnSync(cmd, { shell: true, encoding: 'utf8', env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' } });
  // eslint-disable-next-line no-control-regex
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`.replace(/\x1b\[[0-9;]*m/g, '');
  return { ok: r.status === 0, out, sec: ((Date.now() - t0) / 1000).toFixed(1) };
}

function git(args) {
  try {
    return execSync(`git ${args}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

/** Resolve the comparison base: --base=<ref>, else origin/main, else main. */
export function resolveBase(argv = process.argv) {
  const flag = argv.find((a) => a.startsWith('--base='));
  if (flag) return flag.slice('--base='.length);
  if (git('rev-parse --verify --quiet origin/main')) return 'origin/main';
  return 'main';
}

/** Files changed vs base (committed on branch + staged + unstaged + untracked). */
export function changedFiles(base) {
  const lists = [
    git(`diff --name-only ${base}...HEAD`),
    git('diff --name-only HEAD'),
    git('ls-files --others --exclude-standard'),
  ];
  return [...new Set(lists.join('\n').split('\n').map((s) => s.trim()).filter(Boolean))];
}

/** Classify changed paths into verification scopes. */
export function classify(files) {
  const has = (re) => files.some((f) => re.test(f));
  return {
    core: has(/^src\/(core|data)\//) || has(/^tests\/(sim|bots)\//),
    ui: has(/^(index\.html|src\/(ui|render|platform)\/|src\/[^/]+\.(ts|css)$|public\/|tests\/visual\/|playwright\.config\.ts)/),
    code: has(/\.(ts|mjs|js|json|css|html)$/) || has(/^(package(-lock)?\.json|tsconfig\.json|vite\.config\.ts|vitest\.config\.ts|eslint\.config\.mjs)$/),
    tests: has(/^tests\/unit\//),
  };
}

/** Print a one-line result; dump captured output only on failure. */
export function report(label, res, summarize = () => '') {
  if (res.ok) {
    const extra = summarize(res.out);
    console.log(`✅ ${label} (${res.sec}s)${extra ? ` — ${extra}` : ''}`);
  } else {
    console.log(`❌ ${label} (${res.sec}s)\n${res.out.trim().split('\n').slice(-80).join('\n')}`);
  }
  return res.ok;
}

/** Extract "Tests  N passed" style summary from vitest output. */
export function vitestSummary(out) {
  const m = out.match(/Tests\s+([^\n]*passed[^\n]*)/);
  return m ? m[1].replace(/\s+/g, ' ').trim() : '';
}
