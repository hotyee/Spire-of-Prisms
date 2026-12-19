import { axialToUnitPixel, hexKey } from '../core/hex';
import { computeSpireGates, previewSpireShape } from '../core/simulation';
import type { HexCoord, SpireShapeId } from '../core/types';

const SQRT3 = Math.sqrt(3);

function hexPoints(cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 30);
    pts.push(`${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(' ');
}

/**
 * Pure SVG string showing the shape after an expansion: existing cells (slate), newly added cells (gold),
 * entry gate (green) at the top-left and exit gate (red) at the bottom-right of the resulting shape.
 */
export function renderSpireShapePreviewSvg(current: readonly HexCoord[], shapeId: SpireShapeId): string {
  const next = previewSpireShape(current, shapeId);
  const oldKeys = new Set(current.map(hexKey));
  const gates = computeSpireGates(next);
  const startKey = hexKey(gates.start);
  const goalKey = hexKey(gates.goal);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const cells = next.map((h) => {
    const p = axialToUnitPixel(h);
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
    return { h, p };
  });
  const pad = 1.2;
  const w = maxX - minX + 2 * pad * (SQRT3 / 2) * 2;
  const vbX = minX - pad * SQRT3;
  const vbY = minY - pad * 1.2;
  const vbH = maxY - minY + 2 * pad * 1.2;
  const body = cells
    .map(({ h, p }) => {
      const k = hexKey(h);
      const fill = k === startKey ? '#34d399' : k === goalKey ? '#f87171' : oldKeys.has(k) ? '#475569' : '#fbbf24';
      return `<polygon points="${hexPoints(p.x, p.y, 0.93)}" fill="${fill}" stroke="#0f172a" stroke-width="0.08"/>`;
    })
    .join('');
  return `<svg class="spire-shape-preview" viewBox="${vbX.toFixed(2)} ${vbY.toFixed(2)} ${w.toFixed(2)} ${vbH.toFixed(2)}" role="img" aria-label="擴張後形狀預覽" preserveAspectRatio="xMidYMid meet">${body}</svg>`;
}
