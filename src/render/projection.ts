import type { BoardTransform } from './renderer';

export type ViewMode = '2.5d' | '2d';

/** Vertical foreshortening ratio for Oblique 2.5D (~50° pitch). */
export const OBLIQUE_Y_SCALE = 0.76;

/** Pixel lift per elevation unit relative to hexSize in 2.5D mode. */
export const ELEVATION_UNIT_RATIO = 0.36;

/** Standard visual elevation layers (shared by PixiJS v8 and Canvas2D). */
export const VISUAL_ELEVATIONS = {
  chasmDepth: -0.55,
  groundSlabDepth: 0.24,
  wallHeight: 0.55,
  plateauHeight: 1.0,
  towerBaseHeight: 0.36,
  flyingUnitHeight: 1.35,
} as const;

export interface Point2D {
  x: number;
  y: number;
}

export interface ExtrudedQuad {
  points: [Point2D, Point2D, Point2D, Point2D];
  shade: 'light' | 'dark';
}

export function getYScaleForViewMode(mode: ViewMode): number {
  return mode === '2.5d' ? OBLIQUE_Y_SCALE : 1;
}

export function getTransformYScale(tr: Pick<BoardTransform, 'yScale'>): number {
  return typeof tr.yScale === 'number' && Number.isFinite(tr.yScale) && tr.yScale > 0 ? tr.yScale : 1;
}

export function isObliqueTransform(tr: Pick<BoardTransform, 'yScale'>): boolean {
  return getTransformYScale(tr) < 0.99;
}

/**
 * Vertical screen offset (negative = upward) for a given logical elevation.
 * Always returns 0 in classic top-down 2D mode.
 */
export function elevationOffsetPx(tr: Pick<BoardTransform, 'hexSize' | 'yScale'>, elevation: number): number {
  if (!isObliqueTransform(tr) || elevation === 0) return 0;
  return -elevation * tr.hexSize * ELEVATION_UNIT_RATIO;
}

/**
 * Computes the 6 pointy-top hex vertices with optional vertical foreshortening.
 * Vertex indices:
 *   0: upper-right (-30°), 1: lower-right (+30°), 2: bottom (+90°),
 *   3: lower-left (+150°), 4: upper-left (+210°), 5: top (+270°).
 */
export function getHexVertices2D(cx: number, cy: number, radius: number, yScale = 1): Point2D[] {
  const verts: Point2D[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    verts.push({
      x: cx + radius * Math.cos(angle),
      y: cy + radius * Math.sin(angle) * yScale,
    });
  }
  return verts;
}

/**
 * Returns the 2 visible front-facing extruded side quads of a pointy-top hex prism
 * (front-left edge v3→v2 and front-right edge v2→v1) extruded downward by depthPx.
 */
export function getHexFrontFaces(
  cx: number,
  cy: number,
  radius: number,
  yScale: number,
  depthPx: number,
): ExtrudedQuad[] {
  if (depthPx <= 0.5 || yScale >= 0.99) return [];
  const v = getHexVertices2D(cx, cy, radius, yScale);
  const v1 = v[1]!;
  const v2 = v[2]!;
  const v3 = v[3]!;
  return [
    {
      // Front-left face (catches top-left key light)
      shade: 'light',
      points: [
        { x: v3.x, y: v3.y },
        { x: v2.x, y: v2.y },
        { x: v2.x, y: v2.y + depthPx },
        { x: v3.x, y: v3.y + depthPx },
      ],
    },
    {
      // Front-right face (in deeper shadow)
      shade: 'dark',
      points: [
        { x: v2.x, y: v2.y },
        { x: v1.x, y: v1.y },
        { x: v1.x, y: v1.y + depthPx },
        { x: v2.x, y: v2.y + depthPx },
      ],
    },
  ];
}

/**
 * Returns the 2 visible recessed inner cliff walls of a pointy-top chasm tile
 * (upper-left edge v4→v5 and upper-right edge v5→v0) extruded downward into the pit.
 */
export function getChasmInnerFaces(
  cx: number,
  cy: number,
  radius: number,
  yScale: number,
  depthPx: number,
): ExtrudedQuad[] {
  if (depthPx <= 0.5 || yScale >= 0.99) return [];
  const v = getHexVertices2D(cx, cy, radius, yScale);
  const v4 = v[4]!;
  const v5 = v[5]!;
  const v0 = v[0]!;
  return [
    {
      shade: 'dark',
      points: [
        { x: v4.x, y: v4.y },
        { x: v5.x, y: v5.y },
        { x: v5.x, y: v5.y + depthPx },
        { x: v4.x, y: v4.y + depthPx },
      ],
    },
    {
      shade: 'light',
      points: [
        { x: v5.x, y: v5.y },
        { x: v0.x, y: v0.y },
        { x: v0.x, y: v0.y + depthPx },
        { x: v5.x, y: v5.y + depthPx },
      ],
    },
  ];
}
