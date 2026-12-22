import type { HexCoord, TileKind } from './types';

export const SQRT3 = Math.sqrt(3);

/**
 * Six pointy-top axial directions in counter-clockwise order (60° increments):
 * 0: E (+1, 0), 1: NE (+1, -1), 2: NW (0, -1), 3: W (-1, 0), 4: SW (-1, +1), 5: SE (0, +1)
 */
export const HEX_DIRS: readonly HexCoord[] = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

export const HEX_DIR_LABELS = ['東 (0°)', '東北 (60°)', '西北 (120°)', '西 (180°)', '西南 (240°)', '東南 (300°)'] as const;

export function hexKey(h: HexCoord): string {
  return `${h.q},${h.r}`;
}

export function hexEquals(a: HexCoord, b: HexCoord): boolean {
  return a.q === b.q && a.r === b.r;
}

/** Convert odd-r offset (col, row) to axial (q, r). */
export function offsetToAxial(col: number, row: number): HexCoord {
  return {
    q: col - ((row - (row & 1)) >> 1),
    r: row,
  };
}

/** Convert axial (q, r) to odd-r offset (col, row). */
export function axialToOffset(h: HexCoord): { col: number; row: number } {
  return {
    col: h.q + ((h.r - (h.r & 1)) >> 1),
    row: h.r,
  };
}

export function isInBounds(h: HexCoord, cols: number, rows: number): boolean {
  const { col, row } = axialToOffset(h);
  return col >= 0 && col < cols && row >= 0 && row < rows;
}

export function hexDistance(a: HexCoord, b: HexCoord): number {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  return (Math.abs(dq) + Math.abs(dq + dr) + Math.abs(dr)) / 2;
}

export function hexNeighbors(h: HexCoord): HexCoord[] {
  return HEX_DIRS.map((d) => ({ q: h.q + d.q, r: h.r + d.r }));
}

export function hexDirectionIndex(from: HexCoord, to: HexCoord): number {
  const dq = to.q - from.q;
  const dr = to.r - from.r;
  for (let i = 0; i < 6; i++) {
    if (HEX_DIRS[i]!.q === dq && HEX_DIRS[i]!.r === dr) return i;
  }
  return -1;
}

/** Normalized pixel position (hex size = 1) for pointy-top hexes. */
export function axialToUnitPixel(h: HexCoord): { x: number; y: number } {
  return {
    x: SQRT3 * (h.q + h.r / 2),
    y: 1.5 * h.r,
  };
}

/** Convert normalized pixel position (hex size = 1) to nearest axial hex via cube rounding. */
export function unitPixelToAxial(x: number, y: number): HexCoord {
  const fq = (SQRT3 / 3) * x - (1 / 3) * y;
  const fr = (2 / 3) * y;
  const fs = -fq - fr;

  let rq = Math.round(fq);
  let rr = Math.round(fr);
  const rs = Math.round(fs);

  const dq = Math.abs(rq - fq);
  const dr = Math.abs(rr - fr);
  const ds = Math.abs(rs - fs);

  if (dq > dr && dq > ds) {
    rq = -rr - rs;
  } else if (dr > ds) {
    rr = -rq - rs;
  }
  return { q: rq, r: rr };
}

/** Returns all hexes in a radius (inclusive of center). */
export function hexDisk(center: HexCoord, radius: number, cols: number, rows: number): HexCoord[] {
  const out: HexCoord[] = [];
  for (let dq = -radius; dq <= radius; dq++) {
    const rMin = Math.max(-radius, -dq - radius);
    const rMax = Math.min(radius, -dq + radius);
    for (let dr = rMin; dr <= rMax; dr++) {
      const h = { q: center.q + dq, r: center.r + dr };
      if (isInBounds(h, cols, rows)) out.push(h);
    }
  }
  return out;
}

/**
 * Casts a 60° axial ray from `origin` in direction `dirIdx` up to `range` steps.
 * Pierces 'chasm' tiles (light crosses abyssal pits!). Stops upon hitting blocking tiles
 * ('wall' | 'rock' | 'tower' | 'mine' | 'ancient_prism') or 'void' / out-of-bounds.
 * Returns traversed hexes, optional `hitWallHex` (for RL-02), and optional `hitPrismHex` (for restored prisms).
 */
export function castHexRay(
  origin: HexCoord,
  dirIdx: number,
  range: number,
  tiles: Record<string, TileKind>,
  cols: number,
  rows: number,
  passThroughTowers = false,
): { hexes: HexCoord[]; hitWallHex: HexCoord | null; hitPrismHex: HexCoord | null; piercedChasm: boolean } {
  const dir = HEX_DIRS[((dirIdx % 6) + 6) % 6]!;
  const hexes: HexCoord[] = [];
  let hitWallHex: HexCoord | null = null;
  let hitPrismHex: HexCoord | null = null;
  let piercedChasm = false;
  let normalSteps = 0;
  let chasmBonus = 0;

  for (let step = 1; normalSteps < range && step <= range + 2; step++) {
    const h = { q: origin.q + dir.q * step, r: origin.r + dir.r * step };
    if (!isInBounds(h, cols, rows)) break;
    const kind = tiles[hexKey(h)] ?? 'empty';
    if (kind === 'void') {
      break;
    }
    if (kind === 'ancient_prism') {
      hitPrismHex = h;
      hitWallHex = h;
      break;
    }
    if (kind === 'wall' || kind === 'rock' || kind === 'mine' || (!passThroughTowers && kind === 'tower')) {
      hitWallHex = h;
      break;
    }
    hexes.push(h);
    if (kind === 'chasm') {
      piercedChasm = true;
      if (chasmBonus < 2) {
        chasmBonus++;
      } else {
        normalSteps++;
      }
    } else {
      normalSteps++;
    }
  }
  return { hexes, hitWallHex, hitPrismHex, piercedChasm };
}

export interface HexRaySegment {
  origin: HexCoord;
  dirIdx: number;
  hexes: HexCoord[];
  hitWallHex: HexCoord | null;
  hitPrismHex: HexCoord | null;
  piercedChasm: boolean;
  bounceIndex: number;
}

/**
 * Casts a multi-bounce 60° axial beam chain across restored ancient prisms (used by `prism_lens`).
 * Resets segment range on each bounce and prevents infinite loops via a local `(prismKey, outDir)` Set.
 */
export function castHexRayChain(
  origin: HexCoord,
  dirIdx: number,
  range: number,
  tiles: Record<string, TileKind>,
  cols: number,
  rows: number,
  restoredPrisms: readonly string[],
  prismDirs: Record<string, number> | undefined,
  maxBounces: number,
  passThroughTowers = true,
): HexRaySegment[] {
  const segments: HexRaySegment[] = [];
  const visited = new Set<string>();
  let curOrigin = origin;
  let curDir = ((dirIdx % 6) + 6) % 6;

  for (let bounce = 0; bounce <= maxBounces; bounce++) {
    const ray = castHexRay(curOrigin, curDir, range, tiles, cols, rows, passThroughTowers);
    segments.push({
      origin: curOrigin,
      dirIdx: curDir,
      hexes: ray.hexes,
      hitWallHex: ray.hitWallHex,
      hitPrismHex: ray.hitPrismHex,
      piercedChasm: ray.piercedChasm,
      bounceIndex: bounce,
    });

    if (!ray.hitPrismHex || bounce >= maxBounces) break;
    const pk = hexKey(ray.hitPrismHex);
    if (!restoredPrisms.includes(pk)) break;

    const rawOut = prismDirs?.[pk];
    const outDir = rawOut !== undefined && Number.isInteger(rawOut) ? ((rawOut % 6) + 6) % 6 : (curDir + 1) % 6;
    const visitKey = `${pk}:${outDir}`;
    if (visited.has(visitKey)) break;
    visited.add(visitKey);

    curOrigin = ray.hitPrismHex;
    curDir = outDir;
  }

  return segments;
}

/** Cube linear interpolation for Phaser straight-line path through walls. */
export function hexLineBetween(a: HexCoord, b: HexCoord): HexCoord[] {
  const N = hexDistance(a, b);
  if (N === 0) return [a];
  const out: HexCoord[] = [];
  const aS = -a.q - a.r;
  const bS = -b.q - b.r;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    // Slight epsilon nudges ties deterministically
    const fq = a.q + (b.q - a.q) * t + 1e-6;
    const fr = a.r + (b.r - a.r) * t + 1e-6;
    const fs = aS + (bS - aS) * t - 2e-6;
    let rq = Math.round(fq);
    let rr = Math.round(fr);
    const rs = Math.round(fs);
    const dq = Math.abs(rq - fq);
    const dr = Math.abs(rr - fr);
    const ds = Math.abs(rs - fs);
    if (dq > dr && dq > ds) rq = -rr - rs;
    else if (dr > ds) rr = -rq - rs;
    out.push({ q: rq, r: rr });
  }
  return out;
}

export function isPassableTile(kind: TileKind | undefined): boolean {
  return kind === 'empty' || kind === 'start' || kind === 'checkpoint' || kind === 'goal';
}

function fastHexDist(q1: number, r1: number, q2: number, r2: number): number {
  const dq = q1 - q2;
  const dr = r1 - r2;
  return (Math.abs(dq) + Math.abs(dq + dr) + Math.abs(dr)) >> 1;
}

/**
 * A* hex pathfinding between two points. `extraBlocked` allows testing hypothetical placements.
 * Supports an optional bidirectional A<->B `warpPair` portal edge (cost = 1) using an admissible
 * 3-term heuristic so exact shortest paths are guaranteed without loops.
 */
export function findHexSegment(
  start: HexCoord,
  end: HexCoord,
  tiles: Record<string, TileKind>,
  cols: number,
  rows: number,
  extraBlocked?: ReadonlySet<string>,
  warpPair?: { a: HexCoord; b: HexCoord } | null,
): HexCoord[] | null {
  const startCol = start.q + ((start.r - (start.r & 1)) >> 1);
  const startIdx = start.r * cols + startCol;
  const endCol = end.q + ((end.r - (end.r & 1)) >> 1);
  const endIdx = end.r * cols + endCol;
  if (startIdx === endIdx) return [start];

  let warpAIdx = -1;
  let warpBIdx = -1;
  let warpADistToEnd = 0;
  let warpBDistToEnd = 0;
  if (warpPair) {
    const aKey = hexKey(warpPair.a);
    const bKey = hexKey(warpPair.b);
    const aPass = !extraBlocked?.has(aKey) && isPassableTile(tiles[aKey]);
    const bPass = !extraBlocked?.has(bKey) && isPassableTile(tiles[bKey]);
    if (aPass && bPass) {
      const aCol = warpPair.a.q + ((warpPair.a.r - (warpPair.a.r & 1)) >> 1);
      const bCol = warpPair.b.q + ((warpPair.b.r - (warpPair.b.r & 1)) >> 1);
      if (
        warpPair.a.r >= 0 &&
        warpPair.a.r < rows &&
        aCol >= 0 &&
        aCol < cols &&
        warpPair.b.r >= 0 &&
        warpPair.b.r < rows &&
        bCol >= 0 &&
        bCol < cols
      ) {
        warpAIdx = warpPair.a.r * cols + aCol;
        warpBIdx = warpPair.b.r * cols + bCol;
        warpADistToEnd = fastHexDist(warpPair.a.q, warpPair.a.r, end.q, end.r);
        warpBDistToEnd = fastHexDist(warpPair.b.q, warpPair.b.r, end.q, end.r);
      }
    }
  }

  const heuristic = (q: number, r: number): number => {
    const direct = fastHexDist(q, r, end.q, end.r);
    if (warpAIdx === -1 || !warpPair) return direct;
    const viaAB = fastHexDist(q, r, warpPair.a.q, warpPair.a.r) + 1 + warpBDistToEnd;
    const viaBA = fastHexDist(q, r, warpPair.b.q, warpPair.b.r) + 1 + warpADistToEnd;
    return Math.min(direct, viaAB, viaBA);
  };

  const total = cols * rows;
  const gScore = new Int32Array(total);
  gScore.fill(0x3fffffff);
  const fScore = new Int32Array(total);
  const cameFrom = new Int32Array(total);
  cameFrom.fill(-1);
  const closed = new Uint8Array(total);
  const inOpen = new Uint8Array(total);

  gScore[startIdx] = 0;
  fScore[startIdx] = heuristic(start.q, start.r);
  inOpen[startIdx] = 1;
  const open: number[] = [startIdx];

  while (open.length > 0) {
    // Pop lowest f (exact same left-to-right tie-breaking as original)
    let bestPos = 0;
    let bestIdx = open[0]!;
    let bestF = fScore[bestIdx]!;
    for (let i = 1; i < open.length; i++) {
      const idx = open[i]!;
      const f = fScore[idx]!;
      if (f < bestF) {
        bestF = f;
        bestIdx = idx;
        bestPos = i;
      }
    }
    open.splice(bestPos, 1);
    inOpen[bestIdx] = 0;

    if (bestIdx === endIdx) {
      const path: HexCoord[] = [];
      let cur = endIdx;
      while (cur !== -1) {
        const r = (cur / cols) | 0;
        const c = cur - r * cols;
        path.push({ q: c - ((r - (r & 1)) >> 1), r });
        cur = cameFrom[cur]!;
      }
      path.reverse();
      return path;
    }

    closed[bestIdx] = 1;
    const curR = (bestIdx / cols) | 0;
    const curC = bestIdx - curR * cols;
    const curQ = curC - ((curR - (curR & 1)) >> 1);
    const tentativeG = gScore[bestIdx]! + 1;

    for (let d = 0; d < 6; d++) {
      const dir = HEX_DIRS[d]!;
      const nq = curQ + dir.q;
      const nr = curR + dir.r;
      if (nr < 0 || nr >= rows) continue;
      const nc = nq + ((nr - (nr & 1)) >> 1);
      if (nc < 0 || nc >= cols) continue;
      const nIdx = nr * cols + nc;
      if (closed[nIdx]) continue;

      if (nIdx !== endIdx) {
        const nKey = `${nq},${nr}`;
        if (extraBlocked?.has(nKey)) continue;
        if (!isPassableTile(tiles[nKey])) continue;
      }

      if (tentativeG < gScore[nIdx]!) {
        cameFrom[nIdx] = bestIdx;
        gScore[nIdx] = tentativeG;
        fScore[nIdx] = tentativeG + heuristic(nq, nr);
        if (!inOpen[nIdx]) {
          inOpen[nIdx] = 1;
          open.push(nIdx);
        }
      }
    }

    // Optional bidirectional A<->B warp portal neighbor (cost = 1)
    if (warpAIdx !== -1 && (bestIdx === warpAIdx || bestIdx === warpBIdx) && warpPair) {
      const destIdx = bestIdx === warpAIdx ? warpBIdx : warpAIdx;
      const destHex = bestIdx === warpAIdx ? warpPair.b : warpPair.a;
      if (!closed[destIdx] && tentativeG < gScore[destIdx]!) {
        cameFrom[destIdx] = bestIdx;
        gScore[destIdx] = tentativeG;
        fScore[destIdx] = tentativeG + heuristic(destHex.q, destHex.r);
        if (!inOpen[destIdx]) {
          inOpen[destIdx] = 1;
          open.push(destIdx);
        }
      }
    }
  }

  return null;
}

/**
 * Finds the complete multi-waypoint ground path: Start -> Checkpoints... -> Goal.
 */
export function findFullPath(
  start: HexCoord,
  checkpoints: readonly HexCoord[],
  goal: HexCoord,
  tiles: Record<string, TileKind>,
  cols: number,
  rows: number,
  extraBlocked?: ReadonlySet<string>,
  warpPair?: { a: HexCoord; b: HexCoord } | null,
): HexCoord[] | null {
  const waypoints: HexCoord[] = [start, ...checkpoints, goal];
  const full: HexCoord[] = [];
  for (let i = 0; i < waypoints.length - 1; i++) {
    const seg = findHexSegment(waypoints[i]!, waypoints[i + 1]!, tiles, cols, rows, extraBlocked, warpPair);
    if (!seg) return null;
    if (i > 0) seg.shift();
    full.push(...seg);
  }
  return full;
}

/** Choose best 60° direction index (0..5) from origin toward a target hex/point. */
export function nearestAxialDirIndex(from: HexCoord, targetX: number, targetY: number): number {
  const origin = axialToUnitPixel(from);
  const dx = targetX - origin.x;
  const dy = targetY - origin.y;
  let bestDir = 0;
  let bestDot = -Infinity;
  for (let i = 0; i < 6; i++) {
    const dPos = axialToUnitPixel(HEX_DIRS[i]!);
    const dot = dx * dPos.x + dy * dPos.y;
    if (dot > bestDot) {
      bestDot = dot;
      bestDir = i;
    }
  }
  return bestDir;
}
