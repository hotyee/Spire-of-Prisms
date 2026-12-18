#!/usr/bin/env node
// Regenerates the AUTO "facts" block of docs/handoff/current-state.md (AGENTS.md §9).
//   npm run handoff          → rewrite the block in place
//   npm run handoff -- --check → exit 1 if the documented CONFIG_HASH is stale (used by CI)
import { execSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const FILE = 'docs/handoff/current-state.md';
const BEGIN = '<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->';
const END = '<!-- AUTO:END -->';
const check = process.argv.includes('--check');

const sh = (cmd) => {
  try {
    return execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
};

const configHash = sh(`npx tsx -e "import { CONFIG_HASH } from './src/core/data.ts'; console.log(CONFIG_HASH)"`).split('\n').pop();
if (!configHash) {
  console.error('❌ handoff: could not read CONFIG_HASH from src/core/data.ts');
  process.exit(1);
}

const doc = readFileSync(FILE, 'utf8');

if (check) {
  const block = doc.includes(BEGIN) ? doc.slice(doc.indexOf(BEGIN), doc.indexOf(END)) : '';
  const m = block.match(/CONFIG_HASH\*\*：`([0-9a-f]+)`/);
  const tracker = readFileSync('docs/handoff/milestone-tracker.md', 'utf8');
  const problems = [];
  if (!m) problems.push(`${FILE} has no AUTO block with CONFIG_HASH — run \`npm run handoff\``);
  else if (m[1] !== configHash) problems.push(`${FILE} documents CONFIG_HASH ${m[1]} but code is ${configHash} — run \`npm run handoff\``);
  if (!tracker.includes(configHash)) problems.push(`milestone-tracker.md does not mention current CONFIG_HASH ${configHash} — record the new balance lock`);
  if (problems.length) {
    console.error(`❌ handoff --check\n- ${problems.join('\n- ')}`);
    process.exit(1);
  }
  console.log(`✅ handoff --check — CONFIG_HASH ${configHash} documented`);
  process.exit(0);
}

const mainRef = sh('git rev-parse --verify --quiet origin/main') ? 'origin/main' : 'main';
const head = sh(`git log -1 --format="%h %s" ${mainRef}`);
const branch = sh('git rev-parse --abbrev-ref HEAD');
const prs = sh(`git log -12 --format=%s ${mainRef}`)
  .split('\n')
  .map((s) => {
    const n = s.match(/\(#(\d+)\)\s*$/);
    const scope = s.match(/^\w+\(([^)]+)\)/);
    return n ? `#${n[1]}${scope ? ` ${scope[1]}` : ''}` : null;
  })
  .filter(Boolean)
  .slice(0, 6);
const unitFiles = readdirSync('tests/unit').filter((f) => f.endsWith('.test.ts')).length;
const today = new Date().toLocaleDateString('sv-SE');

const block = [
  BEGIN,
  `- **快照時間**：${today}（目前分支 \`${branch}\`）`,
  `- **main 最新合併**：\`${head}\``,
  `- **CONFIG_HASH**：\`${configHash}\``,
  `- **L2 單元測試檔**：${unitFiles} 個（\`tests/unit/*.test.ts\`）`,
  `- **最近合併 PR**：${prs.join('、') || '—'}`,
  END,
].join('\n');

let next;
if (doc.includes(BEGIN) && doc.includes(END)) {
  next = doc.slice(0, doc.indexOf(BEGIN)) + block + doc.slice(doc.indexOf(END) + END.length);
} else {
  const nl = doc.indexOf('\n');
  next = `${doc.slice(0, nl + 1)}\n${block}\n${doc.slice(nl + 1)}`;
}
writeFileSync(FILE, next);
console.log(`✅ handoff — facts block updated (CONFIG_HASH ${configHash}, main ${head.split(' ')[0]})`);
