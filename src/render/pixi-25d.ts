import type { Graphics } from 'pixi.js';
import {
  elevationOffsetPx,
  getChasmInnerFaces,
  getHexFrontFaces,
  getHexVertices2D,
  isObliqueTransform,
  VISUAL_ELEVATIONS,
} from './projection';
import type { BoardTransform } from './renderer';

function flattenPoints(pts: Array<{ x: number; y: number }>): number[] {
  const out: number[] = [];
  for (const p of pts) {
    out.push(p.x, p.y);
  }
  return out;
}

/**
 * Draws the 2 front-facing extruded side faces of a ground hex slab
 * so the board reads as a floating 3D arcane stone island.
 */
export function drawGroundSlab25D(
  g: Graphics,
  x: number,
  y: number,
  tr: BoardTransform,
  lightColor: number,
  darkColor: number,
  rimColor: number,
): void {
  if (!isObliqueTransform(tr)) return;
  const ys = tr.yScale ?? 1;
  const depthPx = Math.max(3, tr.hexSize * VISUAL_ELEVATIONS.groundSlabDepth);
  const faces = getHexFrontFaces(x, y, tr.hexSize * 0.96, ys, depthPx);
  for (const face of faces) {
    g.poly(flattenPoints(face.points), true)
      .fill({ color: face.shade === 'light' ? lightColor : darkColor, alpha: 0.96 })
      .stroke({ width: 0.9, color: rimColor, alpha: 0.35 });
  }
}

/**
 * Draws a recessed chasm pit with 2 visible inner cliff walls in 2.5D.
 */
export function drawChasm25D(g: Graphics, x: number, y: number, tr: BoardTransform): void {
  const ys = tr.yScale ?? 1;
  const r = tr.hexSize * 0.94;
  const outerPts = flattenPoints(getHexVertices2D(x, y, r, ys));
  g.poly(outerPts, true)
    .fill({ color: 0x02040a, alpha: 0.97 })
    .stroke({ width: 1.6, color: 0x4338ca, alpha: 0.68 });

  if (isObliqueTransform(tr)) {
    const depthPx = Math.max(4, Math.abs(elevationOffsetPx(tr, VISUAL_ELEVATIONS.chasmDepth)));
    const innerFaces = getChasmInnerFaces(x, y, r * 0.96, ys, depthPx);
    for (const face of innerFaces) {
      g.poly(flattenPoints(face.points), true)
        .fill({ color: face.shade === 'light' ? 0x1e1b4b : 0x0f172a, alpha: 0.92 })
        .stroke({ width: 0.9, color: 0x6366f1, alpha: 0.35 });
    }
    const abyssPts = flattenPoints(getHexVertices2D(x, y + depthPx * 0.45, tr.hexSize * 0.56, ys));
    g.poly(abyssPts, true)
      .fill({ color: 0x010206, alpha: 1 })
      .stroke({ width: 1, color: 0x6366f1, alpha: 0.3 });
  } else {
    const innerPts = flattenPoints(getHexVertices2D(x, y, tr.hexSize * 0.62, ys));
    g.poly(innerPts, true)
      .fill({ color: 0x010206, alpha: 1 })
      .stroke({ width: 1, color: 0x6366f1, alpha: 0.35 });
  }
}

/**
 * Draws an extruded 3D stone wall or map rock pillar (front bevel walls + lifted top hex).
 * Returns the vertical lift offset applied to the top face (negative = upward).
 */
export function drawWallPillar25D(
  g: Graphics,
  x: number,
  y: number,
  tr: BoardTransform,
  isNaturalRock: boolean,
  isDemolishHighlight = false,
  pulse = 1,
): number {
  const ys = tr.yScale ?? 1;
  const lift = elevationOffsetPx(tr, VISUAL_ELEVATIONS.wallHeight);
  const topY = y + lift;
  const r = tr.hexSize * 0.94;
  const pillarDepth = Math.max(4, -lift);

  // Subtle ambient occlusion shadow on the ground around base
  g.ellipse(x, y + tr.hexSize * 0.16 * ys, tr.hexSize * 0.84, tr.hexSize * 0.54 * ys).fill({
    color: 0x020617,
    alpha: 0.34,
  });

  // 2 front-facing extruded pillar faces (warm basalt stone for player walls, darker obsidian for natural rock)
  const lightSide = isNaturalRock ? 0x2f3640 : 0x45413a;
  const darkSide = isNaturalRock ? 0x1a1f26 : 0x272420;
  const sideRim = isDemolishHighlight ? 0xf59e0b : isNaturalRock ? 0x64748b : 0xc29e5a;
  const faces = getHexFrontFaces(x, topY, r, ys, pillarDepth);
  for (const face of faces) {
    g.poly(flattenPoints(face.points), true)
      .fill({ color: face.shade === 'light' ? lightSide : darkSide, alpha: 0.98 })
      .stroke({ width: 1.1, color: sideRim, alpha: isDemolishHighlight ? 0.8 : 0.48 });
  }

  // Lifted beveled stone top with antique brass frame
  const topFill = isNaturalRock ? 0x262e38 : 0x524c43;
  const topStroke = isDemolishHighlight ? 0xfbbf24 : isNaturalRock ? 0x64748b : 0xdcb973;
  const topPts = flattenPoints(getHexVertices2D(x, topY, r, ys));
  g.poly(topPts, true)
    .fill({ color: topFill, alpha: 0.98 })
    .stroke({
      width: isDemolishHighlight ? 2.4 : 1.5,
      color: topStroke,
      alpha: isDemolishHighlight ? 0.96 : 0.78,
    });

  // Inner carved hex bevel on top face
  const innerR = r * 0.68 * (isDemolishHighlight ? pulse : 1);
  const innerPts = flattenPoints(getHexVertices2D(x, topY, innerR, ys));
  g.poly(innerPts, true)
    .fill({ color: isNaturalRock ? 0x1c232b : 0x3a352e, alpha: 0.88 })
    .stroke({ width: 1.0, color: isDemolishHighlight ? 0xfde047 : isNaturalRock ? 0x475569 : 0xc9a864, alpha: 0.56 });

  // Subtle brass architectural inlay cross & crown diamond on constructed walls
  if (!isNaturalRock) {
    const arm = innerR * 0.62;
    g.moveTo(x - arm, topY)
      .lineTo(x + arm, topY)
      .moveTo(x, topY - arm * ys)
      .lineTo(x, topY + arm * ys)
      .stroke({ width: 0.85, color: isDemolishHighlight ? 0xfef08a : 0xe6c87a, alpha: 0.34 });
    g.poly([x, topY - 3.6 * ys, x + 3.6, topY, x, topY + 3.6 * ys, x - 3.6, topY], true)
      .fill({ color: isDemolishHighlight ? 0xfde047 : 0xdcb973, alpha: 0.58 });
  }

  return lift;
}

/**
 * Draws an elevated tactical high-ground plateau (elevation +1) with warm sandstone/bronze
 * terraced cliff faces in 2.5D, or a crisp double-bevel amber-rimmed terrace in 2D.
 * Returns the vertical lift offset applied to the plateau top face (negative = upward).
 */
export function drawPlateau25D(
  g: Graphics,
  x: number,
  y: number,
  tr: BoardTransform,
  occupied = false,
): number {
  const ys = tr.yScale ?? 1;
  const oblique = isObliqueTransform(tr);
  const lift = oblique ? elevationOffsetPx(tr, VISUAL_ELEVATIONS.plateauHeight) : 0;
  const topY = y + lift;
  const r = tr.hexSize * 0.95;

  if (oblique) {
    const cliffDepth = Math.max(6, -lift);
    // Ground ambient occlusion shadow around plateau cliff base
    g.ellipse(x, y + tr.hexSize * 0.2 * ys, tr.hexSize * 0.92, tr.hexSize * 0.58 * ys).fill({
      color: 0x020617,
      alpha: 0.44,
    });

    // Lower terraced cliff faces (warm sandstone/bronze-slate distinct from cool grey walls)
    const faces = getHexFrontFaces(x, topY, r, ys, cliffDepth);
    for (const face of faces) {
      g.poly(flattenPoints(face.points), true)
        .fill({ color: face.shade === 'light' ? 0x785a3a : 0x453220, alpha: 0.98 })
        .stroke({ width: 1.1, color: 0xf59e0b, alpha: 0.45 });
    }
  }

  // Elevated terrace top surface
  const topPts = flattenPoints(getHexVertices2D(x, topY, r, ys));
  g.poly(topPts, true)
    .fill({ color: occupied ? 0x4d3a27 : 0x5c4632, alpha: 0.98 })
    .stroke({ width: 1.7, color: 0xf59e0b, alpha: occupied ? 0.72 : 0.9 });

  // Inner carved tactical perch ring
  const innerPts = flattenPoints(getHexVertices2D(x, topY, r * 0.72, ys));
  g.poly(innerPts, true)
    .fill({ color: occupied ? 0x3b2c1e : 0x75593e, alpha: 0.72 })
    .stroke({ width: 1.1, color: 0xfcd34d, alpha: occupied ? 0.35 : 0.65 });

  return lift;
}

/**
 * Draws an extruded 2.5D stone+gold hex pedestal and ground contact shadow beneath a tower.
 */
export function drawTowerPedestal25D(
  g: Graphics,
  x: number,
  y: number,
  tr: BoardTransform,
  accentColor: number,
): number {
  const ys = tr.yScale ?? 1;
  const baseLift = elevationOffsetPx(tr, VISUAL_ELEVATIONS.towerBaseHeight);
  const topY = y + baseLift;
  const r = tr.hexSize * 0.82;

  // Ground contact shadow
  g.ellipse(x, y + tr.hexSize * 0.16 * ys, tr.hexSize * 0.82, tr.hexSize * 0.48 * ys).fill({
    color: 0x020617,
    alpha: 0.52,
  });

  // Extruded warm basalt + antique brass pedestal bevel
  const faces = getHexFrontFaces(x, topY, r, ys, Math.max(5, -baseLift));
  for (const face of faces) {
    g.poly(flattenPoints(face.points), true)
      .fill({ color: face.shade === 'light' ? 0x4a443b : 0x26211c, alpha: 0.98 })
      .stroke({ width: 1.15, color: 0xc9a864, alpha: 0.62 });
  }

  // Pedestal top plate with antique brass bezel & recessed arcane socket well
  const topVerts = getHexVertices2D(x, topY, r, ys);
  g.poly(flattenPoints(topVerts), true)
    .fill({ color: 0x332d26, alpha: 0.97 })
    .stroke({ width: 1.5, color: 0xdcb973, alpha: 0.85 });

  g.ellipse(x, topY, r * 0.56, r * 0.36 * ys)
    .fill({ color: 0x10131a, alpha: 0.9 })
    .stroke({ width: 1.2, color: accentColor, alpha: 0.62 });
  g.ellipse(x, topY, r * 0.38, r * 0.24 * ys)
    .fill({ color: accentColor, alpha: 0.16 });

  // 6 antique brass claw prongs cradling the gem crystal
  for (const v of topVerts) {
    const px = x + (v.x - x) * 0.84;
    const py = topY + (v.y - topY) * 0.84;
    const tx = x + (v.x - x) * 0.52;
    const ty = topY + (v.y - topY) * 0.52 - 1.5;
    g.moveTo(px, py)
      .lineTo(tx, ty)
      .stroke({ width: 1.35, color: 0xe6c87a, alpha: 0.78, cap: 'round' });
  }

  return baseLift;
}

export interface CrystalSpirePalette {
  core: number;
  highlight: number;
  mid: number;
  deep: number;
  rim: number;
}

/**
 * Draws a true 3D upright multi-faceted crystal spire / obelisk rising from (x, baseY)
 * with directional left-key / right-shadow shading, crown apex, and tier-scaled flanking shards.
 * Returns the vertical center Y of the crystal body for glow/badge alignment.
 */
export function drawCrystalSpire25D(
  g: Graphics,
  x: number,
  baseY: number,
  hexSize: number,
  ys: number,
  tier: number,
  palette: CrystalSpirePalette,
  options: { scale?: number; recoil?: number; hasHalo?: boolean; haloColor?: number } = {},
): number {
  const scale = (options.scale ?? 1) * (options.recoil ?? 1);
  const spireH = hexSize * (0.76 + Math.min(tier, 7) * 0.11) * scale;
  const halfW = hexSize * (0.34 + Math.min(tier, 7) * 0.022) * scale;
  const waistY = baseY - spireH * 0.36;
  const shoulderY = baseY - spireH * 0.72;
  const apexY = baseY - spireH;
  const footY = baseY + hexSize * 0.06 * ys;
  const centerY = baseY - spireH * 0.48;

  // Flanking side crystal shards for T3+ towers (strong 3D silhouette progression)
  if (tier >= 3 && (options.scale ?? 1) >= 0.9) {
    const shardH = spireH * (tier >= 5 ? 0.54 : 0.42);
    const shardW = halfW * 0.46;
    const spreadX = halfW * 1.18;
    for (const dir of [-1, 1] as const) {
      const sx = x + dir * spreadX;
      const sBaseY = baseY - hexSize * 0.04;
      const sTipX = sx + dir * shardW * 0.35;
      const sTipY = sBaseY - shardH;
      const outerCol = dir < 0 ? palette.highlight : palette.deep;
      const innerCol = dir < 0 ? palette.mid : palette.deep;
      g.poly([sx, sBaseY, sx - shardW * 0.55, sBaseY - shardH * 0.45, sTipX, sTipY], true)
        .fill({ color: outerCol, alpha: 0.94 })
        .stroke({ width: 0.9, color: palette.rim, alpha: 0.65 });
      g.poly([sx, sBaseY, sTipX, sTipY, sx + shardW * 0.55, sBaseY - shardH * 0.45], true)
        .fill({ color: innerCol, alpha: 0.94 })
        .stroke({ width: 0.9, color: palette.rim, alpha: 0.5 });
    }
  }

  // Soft cast shadow on pedestal under the hovering crystal tip
  g.ellipse(x, baseY + hexSize * 0.02 * ys, halfW * 0.85, halfW * 0.44 * ys).fill({
    color: 0x020617,
    alpha: 0.48,
  });

  // Main 3D faceted obelisk body:
  // 1) Left sunlit facet
  g.poly(
    [x - halfW, waistY, x - halfW * 0.74, shoulderY, x, apexY, x - halfW * 0.14, waistY + halfW * 0.22, x, footY],
    true,
  )
    .fill({ color: palette.highlight, alpha: 0.98 })
    .stroke({ width: 1, color: palette.core, alpha: 0.6 });

  // 2) Right shadowed facet
  g.poly(
    [x, footY, x + halfW * 0.14, waistY + halfW * 0.22, x, apexY, x + halfW * 0.74, shoulderY, x + halfW, waistY],
    true,
  )
    .fill({ color: palette.deep, alpha: 0.98 })
    .stroke({ width: 1, color: palette.rim, alpha: 0.5 });

  // 3) Center front diamond facet (catches rich saturated core color)
  g.poly(
    [x, apexY, x + halfW * 0.44, waistY, x, footY, x - halfW * 0.44, waistY],
    true,
  )
    .fill({ color: palette.mid, alpha: 0.96 })
    .stroke({ width: 1.1, color: palette.core, alpha: 0.78 });

  // 4) Luminous inner prism core, stained-glass waist ridge & razor-sharp left-ridge specular highlight
  g.poly(
    [x, apexY + spireH * 0.18, x + halfW * 0.22, waistY, x, footY - spireH * 0.14, x - halfW * 0.22, waistY],
    true,
  )
    .fill({ color: palette.core, alpha: 0.78 })
    .stroke({ width: 0.85, color: 0xfff8e6, alpha: 0.46 });

  g.moveTo(x - halfW * 0.44, waistY)
    .lineTo(x + halfW * 0.44, waistY)
    .stroke({ width: 0.75, color: 0xffffff, alpha: 0.32 });

  g.moveTo(x - halfW * 0.44, waistY)
    .lineTo(x, apexY)
    .stroke({ width: 1.5, color: 0xffffff, alpha: 0.9, cap: 'round' });

  // Crisp crown starlight glint near upper crystal facet
  const gx = x - halfW * 0.18;
  const gy = apexY + spireH * 0.26;
  g.poly([gx, gy - 2.6, gx + 1.8, gy, gx, gy + 2.6, gx - 1.8, gy], true)
    .fill({ color: 0xffffff, alpha: 0.92 });

  // Optional double orbiting astrolabe halo ring for awakened / overcharged / T5+ spires
  if (options.hasHalo) {
    const hCol = options.haloColor ?? palette.core;
    g.ellipse(x, centerY, halfW * 1.48, halfW * 0.58 * ys).stroke({
      width: 1.5,
      color: hCol,
      alpha: 0.88,
    });
    g.ellipse(x, centerY, halfW * 1.68, halfW * 0.66 * ys).stroke({
      width: 0.85,
      color: 0xf4d58d,
      alpha: 0.62,
    });
  }

  return centerY;
}

/**
 * Draws a soft ground contact shadow ellipse for candidates or enemies in 2.5D.
 */
export function drawContactShadow25D(
  g: Graphics,
  x: number,
  y: number,
  rx: number,
  ry: number,
  alpha = 0.42,
): void {
  g.ellipse(x, y, rx, ry).fill({ color: 0x020617, alpha });
}
