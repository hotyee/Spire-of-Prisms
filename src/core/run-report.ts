import { CONFIG_HASH, RELICS, SPIRE_DATA } from './data';
import { axialToOffset, hexKey } from './hex';
import { normalizeSchoolId, SCHOOL_DEFS } from './schools';
import { formatSeedShareCode } from './seed-code';
import { resolveRefractionForm, SPIRE2_FLOORS_PER_ACT } from './spire2';
import { SPIRE2_RELICS_BY_ID } from './spire2-relics';
import { getTowerDistinctColors } from './state';
import type { GameState, GemColor, HexCoord } from './types';

function parseHexKey(key: string): HexCoord {
  const [qStr, rStr] = key.split(',');
  return { q: Number(qStr), r: Number(rStr) };
}

const COLOR_SHORT: Record<GemColor, string> = {
  red: 'R',
  yellow: 'Y',
  blue: 'B',
  green: 'G',
  purple: 'P',
};

function countAxisReversals(start: HexCoord, checkpoints: readonly HexCoord[], goal: HexCoord): number {
  const axQ = goal.q - start.q;
  const axR = goal.r - start.r;
  const pts = [start, ...checkpoints, goal];
  const threshold = Math.max(2, Math.abs(axQ) + Math.abs(axR));
  let reversals = 0;
  let lastSign = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const delta = (b.q - a.q) * axQ + (b.r - a.r) * axR;
    if (Math.abs(delta) < threshold) continue;
    const sign = delta > 0 ? 1 : -1;
    if (lastSign !== 0 && sign !== lastSign) reversals++;
    lastSign = sign;
  }
  return reversals;
}

function fmtOff(h: HexCoord): string {
  const o = axialToOffset(h);
  return `(${o.col},${o.row})`;
}

/**
 * Pure headless formatter that converts any GameState (victory, defeat, or mid-run)
 * into a deterministic, human-readable run report + ASCII hex maze + compact `[BOARD_JSON]`.
 */
export function formatSpireRunReport(state: GameState): string {
  const schoolId = normalizeSchoolId(state.schoolId ?? state.runConfig.lordId);
  const schoolName = SCHOOL_DEFS[schoolId].name;
  const asc = state.runConfig.ascension;
  const shareCode = formatSeedShareCode(state.seed, state.runConfig.lordId, asc);
  const resultLabel =
    state.phase === 'VICTORY' ? '🏆 登頂' : state.phase === 'DEFEAT' ? '💀 失守' : '🧭 進行中';
  const progressLabel = state.spire
    ? `Act ${state.spire.act} (${state.spire.totalFloorsCleared}/${SPIRE2_FLOORS_PER_ACT * 3})`
    : `W${state.wave}/${state.map.waves.length}`;
  const reversals = countAxisReversals(state.map.start, state.map.checkpoints, state.map.goal);
  const expansionText = state.spire?.expansionHistory?.length
    ? ` | 擴張:${state.spire.expansionHistory.join('→')}`
    : '';

  const lines: string[] = [
    `=== Spire of Prisms 戰報 (${resultLabel}) ===`,
    `學派: ${schoolName} (${schoolId}) | A${asc} | ${progressLabel} | Phase: ${state.phase}`,
    `Seed: #${state.seed} (${shareCode}) | Config: ${CONFIG_HASH}`,
    `HP: ${state.hp}/${state.maxHp} | Gold: ${state.gold} | 擊殺: ${state.totalKills} | 漏怪: ${state.totalLeaks} | 合成: ${state.totalMerges} | 鑲嵌: ${state.totalSockets}`,
    `迷宮: 路徑長 ${state.path.length} | 中繼點 ${state.map.checkpoints.length} | 折返 ${reversals}${expansionText}`,
  ];

  // Relics
  const relicNames = state.relics.map((id) => {
    const def = SPIRE2_RELICS_BY_ID[id] ?? RELICS[id];
    return `${id} ${def?.name ?? id}`;
  });
  lines.push(`遺物 (${state.relics.length}): ${relicNames.length > 0 ? relicNames.join('、') : '無'}`);

  // Towers ranked by totalDamage desc, id asc
  const rankedTowers = [...state.towers].sort((a, b) => b.totalDamage - a.totalDamage || a.id - b.id);
  const totalDmg = rankedTowers.reduce((sum, t) => sum + Math.max(0, t.totalDamage), 0);
  lines.push(`--- 防禦塔 (${rankedTowers.length} 座，依總傷害排序) ---`);
  for (let i = 0; i < rankedTowers.length; i++) {
    const t = rankedTowers[i]!;
    const form = resolveRefractionForm(getTowerDistinctColors(t), t.tier);
    const oc = t.overcharge > 0 ? `+${t.overcharge}` : '';
    const sockText = t.elementSockets.map((s) => `${COLOR_SHORT[s.color]}${s.tier}`).join(',');
    const slateId = state.slates?.[hexKey(t.coord)];
    const slateName = slateId ? (SPIRE_DATA.runicSlates[slateId]?.name ?? slateId) : '';
    const pct = totalDmg > 0 ? ((Math.max(0, t.totalDamage) / totalDmg) * 100).toFixed(1) : '0.0';
    const formPart = form ? ` [${form.name}]` : '';
    const sockPart = sockText ? ` 槽:[${sockText}]` : '';
    const slatePart = slateName ? ` 板:${slateName}` : '';
    lines.push(
      `#${i + 1} ${fmtOff(t.coord)} ${COLOR_SHORT[t.color]}-T${t.tier}${oc}${formPart}${sockPart}${slatePart} 瞄:${t.targeting} 傷:${Math.round(t.totalDamage)} (${pct}%) 殺:${t.kills}`,
    );
  }

  // Checkpoints, Fixtures, Slates
  const cpText =
    state.map.checkpoints.length > 0
      ? state.map.checkpoints.map((c, idx) => `${idx + 1}:${fmtOff(c)}`).join(' → ')
      : '無';
  lines.push(`中繼點: ${cpText}`);

  const fixtures: Array<{ kind: string; col: number; row: number; dir?: number }> = [];
  const walls: Array<[number, number]> = [];
  for (const [k, tile] of Object.entries(state.tiles)) {
    const h = parseHexKey(k);
    const o = axialToOffset(h);
    if (tile === 'ember_crucible' || tile === 'arc_pylon' || tile === 'ancient_prism') {
      const dir = tile === 'ancient_prism' ? state.prismDirs?.[k] : undefined;
      fixtures.push(dir !== undefined ? { kind: tile, col: o.col, row: o.row, dir } : { kind: tile, col: o.col, row: o.row });
    } else if (tile === 'wall' || tile === 'rock') {
      walls.push([o.col, o.row]);
    }
  }
  fixtures.sort((a, b) => a.row - b.row || a.col - b.col || a.kind.localeCompare(b.kind));
  walls.sort((a, b) => a[1] - b[1] || a[0] - b[0]);

  if (fixtures.length > 0) {
    const fxLabel = (kind: string) =>
      kind === 'ember_crucible' ? '炎心爐' : kind === 'arc_pylon' ? '導雷樁' : '稜鏡';
    lines.push(
      `機關 (${fixtures.length}): ${fixtures.map((f) => `${fxLabel(f.kind)}(${f.col},${f.row})${f.dir !== undefined ? `@d${f.dir}` : ''}`).join('、')}`,
    );
  } else {
    lines.push('機關 (0): 無');
  }

  const slateEntries = Object.entries(state.slates ?? {})
    .map(([k, id]) => {
      const o = axialToOffset(parseHexKey(k));
      return { id, col: o.col, row: o.row };
    })
    .sort((a, b) => a.row - b.row || a.col - b.col || a.id.localeCompare(b.id));
  if (slateEntries.length > 0) {
    lines.push(
      `石板 (${slateEntries.length}): ${slateEntries.map((s) => `${SPIRE_DATA.runicSlates[s.id]?.name ?? s.id}(${s.col},${s.row})`).join('、')}`,
    );
  } else {
    lines.push('石板 (0): 無');
  }

  // ASCII Hex Board Map
  const startKey = hexKey(state.map.start);
  const goalKey = hexKey(state.map.goal);
  const cpMap = new Map<string, string>();
  state.map.checkpoints.forEach((c, idx) => cpMap.set(hexKey(c), String(Math.min(9, idx + 1))));
  const towerMap = new Map<string, string>();
  for (const t of state.towers) towerMap.set(hexKey(t.coord), COLOR_SHORT[t.color]);
  const pathSet = new Set(state.path.map((p) => hexKey(p)));

  let minCol = Infinity;
  let maxCol = -Infinity;
  let minRow = Infinity;
  let maxRow = -Infinity;
  const grid = new Map<string, string>();
  for (const [k, tile] of Object.entries(state.tiles)) {
    if (tile === 'void') continue;
    const o = axialToOffset(parseHexKey(k));
    if (o.col < minCol) minCol = o.col;
    if (o.col > maxCol) maxCol = o.col;
    if (o.row < minRow) minRow = o.row;
    if (o.row > maxRow) maxRow = o.row;
    let ch = '·';
    if (k === startKey) ch = 'S';
    else if (k === goalKey) ch = 'G';
    else if (cpMap.has(k)) ch = cpMap.get(k)!;
    else if (towerMap.has(k)) ch = towerMap.get(k)!;
    else if (tile === 'ember_crucible') ch = 'F';
    else if (tile === 'arc_pylon') ch = 'V';
    else if (tile === 'ancient_prism') ch = 'A';
    else if (tile === 'wall' || tile === 'rock') ch = '#';
    else if (pathSet.has(k)) ch = '.';
    grid.set(`${o.col},${o.row}`, ch);
  }

  lines.push('--- 星盤迷宮圖 ---');
  lines.push('圖例: S起 G終 1-9中繼 R/Y/B/G/P塔 F炎心爐 V導雷樁 A稜鏡 #牆 .路 ·空');
  if (Number.isFinite(minCol)) {
    for (let r = minRow; r <= maxRow; r++) {
      const cells: string[] = [];
      for (let c = minCol; c <= maxCol; c++) {
        cells.push(grid.get(`${c},${r}`) ?? ' ');
      }
      const indent = Math.abs(r) % 2 === 1 ? ' ' : '';
      lines.push(`${String(r).padStart(2, '0')}: ${indent}${cells.join(' ')}`.trimEnd());
    }
  }

  // Compact machine-readable snapshot footer
  const compact = {
    v: 1,
    cfg: CONFIG_HASH,
    seed: state.seed,
    school: schoolId,
    asc,
    act: state.spire?.act ?? state.mapIndex + 1,
    phase: state.phase,
    hp: state.hp,
    maxHp: state.maxHp,
    gold: state.gold,
    pathLen: state.path.length,
    relics: state.relics,
    cps: state.map.checkpoints.map((c) => {
      const o = axialToOffset(c);
      return [o.col, o.row];
    }),
    walls,
    fixtures: fixtures.map((f) =>
      f.dir !== undefined ? [f.kind, f.col, f.row, f.dir] : [f.kind, f.col, f.row],
    ),
    slates: slateEntries.map((s) => [s.id, s.col, s.row]),
    towers: rankedTowers.map((t) => {
      const o = axialToOffset(t.coord);
      return [
        o.col,
        o.row,
        COLOR_SHORT[t.color],
        t.tier,
        t.overcharge,
        t.elementSockets.map((s) => `${COLOR_SHORT[s.color]}${s.tier}`),
        Math.round(t.totalDamage),
      ];
    }),
  };
  lines.push(`[BOARD_JSON] ${JSON.stringify(compact)}`);
  return lines.join('\n');
}
