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
  const t = Math.max(1, Math.min(7, tier));
  const scale = (options.scale ?? 1) * (options.recoil ?? 1);
  const fullDetail = (options.scale ?? 1) >= 0.9;

  // Distinct proportions per tier so silhouette changes unmistakably from T1 -> T7
  const heightMult = [0.68, 0.88, 1.0, 1.12, 1.24, 1.36, 1.48][t - 1]!;
  const widthMult = [0.36, 0.35, 0.38, 0.44, 0.39, 0.43, 0.46][t - 1]!;
  const spireH = hexSize * heightMult * scale;
  const halfW = hexSize * widthMult * scale;
  const waistFrac = t === 1 ? 0.34 : t === 4 ? 0.46 : t >= 5 ? 0.32 : 0.38;
  const shoulderFrac = t === 1 ? 0.78 : t === 4 ? 0.76 : 0.72;
  const waistY = baseY - spireH * waistFrac;
  const shoulderY = baseY - spireH * shoulderFrac;
  const apexY = baseY - spireH;
  const footY = baseY + hexSize * 0.06 * ys;
  const centerY = baseY - spireH * 0.48;

  // Soft cast shadow on pedestal under the hovering crystal tip
  g.ellipse(x, baseY + hexSize * 0.02 * ys, halfW * 0.88, halfW * 0.44 * ys).fill({
    color: 0x020617,
    alpha: 0.48,
  });

  // T4+: Brass lotus collar cradle sitting around the lower base of the gem
  if (t >= 4 && fullDetail) {
    g.ellipse(x, baseY - spireH * 0.14, halfW * 1.12, halfW * 0.4 * ys).stroke({
      width: 1.4,
      color: 0xe6c87a,
      alpha: 0.78,
    });
  }

  // T3+: Flanking side crystal shards (second wider outer pair at T6+)
  if (t >= 3 && fullDetail) {
    const drawWingPair = (spread: number, hFrac: number, wFrac: number, tilt: number): void => {
      const shardH = spireH * hFrac;
      const shardW = halfW * wFrac;
      for (const dir of [-1, 1] as const) {
        const sx = x + dir * halfW * spread;
        const sBaseY = baseY - hexSize * 0.04;
        const sTipX = sx + dir * shardW * tilt;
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
    };
    drawWingPair(1.16, t >= 5 ? 0.54 : 0.42, 0.46, 0.35);
    if (t >= 6) {
      drawWingPair(1.56, 0.36, 0.36, 0.62);
    }
  }

  if (t === 1) {
    // T1: Rough slanted uncut crystal shard (flat beveled top, modest asymmetric facets)
    const bevelL = x - halfW * 0.38;
    const bevelR = x + halfW * 0.32;
    const bevelLY = apexY + spireH * 0.14;
    const bevelRY = apexY;
    g.poly([x - halfW * 0.88, waistY, bevelL, bevelLY, x - halfW * 0.06, waistY + halfW * 0.18, x, footY], true)
      .fill({ color: palette.highlight, alpha: 0.98 })
      .stroke({ width: 1, color: palette.core, alpha: 0.55 });
    g.poly([x, footY, x - halfW * 0.06, waistY + halfW * 0.18, bevelR, bevelRY, x + halfW * 0.82, waistY], true)
      .fill({ color: palette.deep, alpha: 0.98 })
      .stroke({ width: 1, color: palette.rim, alpha: 0.5 });
    g.poly([bevelL, bevelLY, bevelR, bevelRY, x + halfW * 0.36, waistY, x, footY, x - halfW * 0.38, waistY], true)
      .fill({ color: palette.mid, alpha: 0.96 })
      .stroke({ width: 1.05, color: palette.core, alpha: 0.72 });
    g.moveTo(x - halfW * 0.38, waistY)
      .lineTo(bevelL, bevelLY)
      .lineTo(bevelR, bevelRY)
      .stroke({ width: 1.3, color: 0xffffff, alpha: 0.82, cap: 'round', join: 'round' });
  } else {
    // T2–T7: Multi-faceted spire (T4 widens into a broad diamond chalice; T5+ elongates into an obelisk)
    const shoulderW = t === 4 ? halfW * 0.96 : t >= 5 ? halfW * 0.62 : halfW * 0.74;
    const centerW = t === 4 ? halfW * 0.56 : halfW * 0.44;

    // 1) Left sunlit facet
    g.poly(
      [x - halfW, waistY, x - shoulderW, shoulderY, x, apexY, x - halfW * 0.14, waistY + halfW * 0.22, x, footY],
      true,
    )
      .fill({ color: palette.highlight, alpha: 0.98 })
      .stroke({ width: 1, color: palette.core, alpha: 0.6 });

    // 2) Right shadowed facet
    g.poly(
      [x, footY, x + halfW * 0.14, waistY + halfW * 0.22, x, apexY, x + shoulderW, shoulderY, x + halfW, waistY],
      true,
    )
      .fill({ color: palette.deep, alpha: 0.98 })
      .stroke({ width: 1, color: palette.rim, alpha: 0.5 });

    // 3) Center front diamond facet
    g.poly(
      [x, apexY, x + centerW, waistY, x, footY, x - centerW, waistY],
      true,
    )
      .fill({ color: palette.mid, alpha: 0.96 })
      .stroke({ width: 1.1, color: palette.core, alpha: 0.78 });

    // 4) Luminous inner prism core, stained-glass waist ridge & left-ridge specular highlight
    g.poly(
      [x, apexY + spireH * 0.18, x + halfW * 0.22, waistY, x, footY - spireH * 0.14, x - halfW * 0.22, waistY],
      true,
    )
      .fill({ color: palette.core, alpha: 0.78 })
      .stroke({ width: 0.85, color: 0xfff8e6, alpha: 0.46 });

    g.moveTo(x - centerW, waistY)
      .lineTo(x + centerW, waistY)
      .stroke({ width: 0.75, color: 0xffffff, alpha: 0.34 });

    g.moveTo(x - centerW, waistY)
      .lineTo(x, apexY)
      .stroke({ width: 1.5, color: 0xffffff, alpha: 0.9, cap: 'round' });
  }

  // Crisp crown starlight glint near upper crystal facet
  const gx = x - halfW * 0.18;
  const gy = apexY + spireH * 0.26;
  g.poly([gx, gy - 2.6, gx + 1.8, gy, gx, gy + 2.6, gx - 1.8, gy], true)
    .fill({ color: 0xffffff, alpha: 0.92 });

  // T5+: Permanent golden astrolabe collar band around obelisk waist
  if (t >= 5 && fullDetail) {
    g.ellipse(x, waistY, halfW * 1.18, halfW * 0.4 * ys).stroke({
      width: 1.35,
      color: 0xf4d58d,
      alpha: 0.85,
    });
  }

  // T6+: Floating apex star-diamond crown & radiating brass spikes
  if (t >= 6 && fullDetail) {
    const crownY = apexY - hexSize * 0.26;
    const crownR = hexSize * (t >= 7 ? 0.16 : 0.13);
    const spikes = t >= 7 ? 5 : 3;
    for (let i = 0; i < spikes; i++) {
      const frac = i / (spikes - 1) - 0.5;
      const a = -Math.PI / 2 + frac * Math.PI * 0.92;
      g.moveTo(x + Math.cos(a) * crownR * 1.1, crownY + Math.sin(a) * crownR * 1.1)
        .lineTo(x + Math.cos(a) * crownR * 2.25, crownY + Math.sin(a) * crownR * 2.25)
        .stroke({ width: 1.2, color: 0xfff3d1, alpha: 0.86, cap: 'round' });
    }
    g.poly([x, crownY - crownR, x + crownR * 0.72, crownY, x, crownY + crownR, x - crownR * 0.72, crownY], true)
      .fill({ color: 0xfffbeb, alpha: 0.96 })
      .stroke({ width: 1.1, color: 0xf4d58d, alpha: 0.96 });
  }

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

export type Terrain25DKind =
  | 'lava'
  | 'mire'
  | 'vein'
  | 'ice_slide'
  | 'magma_core'
  | 'stasis_bog'
  | 'steam_vent';

/**
 * Draws a raised, beveled 2.5D carved runic slate plaque inlaid into a hex tile
 * with drop shadow, 2 visible stone bevel walls, antique brass rim, and inner rune frame.
 */
export function drawExtrudedSlate25D(
  g: Graphics,
  x: number,
  y: number,
  tr: BoardTransform,
  runeColor: number,
  isActive = false,
  pulse = 0.7,
): void {
  const ys = tr.yScale ?? 1;
  const oblique = isObliqueTransform(tr);
  const r = tr.hexSize * 0.78;
  const depth = oblique ? Math.max(3.5, tr.hexSize * 0.14) : 2;
  const topY = oblique ? y - depth : y;

  // Active enemy-trigger halo radiating outward around the plaque
  if (isActive) {
    g.poly(flattenPoints(getHexVertices2D(x, y, r * (1.14 + pulse * 0.08), ys)), true)
      .fill({ color: runeColor, alpha: 0.22 + pulse * 0.16 })
      .stroke({ width: 2.0, color: runeColor, alpha: 0.72 + pulse * 0.25 });
  }

  // Ground drop shadow under the raised plaque
  g.poly(flattenPoints(getHexVertices2D(x, y + (oblique ? 2.0 : 1.5), r * 1.03, ys)), true).fill({
    color: 0x020617,
    alpha: 0.46,
  });

  // Extruded front stone bevel faces
  if (oblique) {
    const faces = getHexFrontFaces(x, topY, r, ys, depth);
    for (const face of faces) {
      g.poly(flattenPoints(face.points), true)
        .fill({ color: face.shade === 'light' ? 0x4b4338 : 0x26211a, alpha: 0.96 })
        .stroke({ width: 0.9, color: isActive ? runeColor : 0xdcb973, alpha: isActive ? 0.92 : 0.55 });
    }
  }

  // Carved top surface with antique brass outer border + glowing rune recess
  g.poly(flattenPoints(getHexVertices2D(x, topY, r, ys)), true)
    .fill({ color: isActive ? 0x3b3328 : 0x2f2922, alpha: 0.96 })
    .stroke({ width: isActive ? 1.8 : 1.3, color: isActive ? 0xfff3d1 : 0xdcb973, alpha: isActive ? 0.96 : 0.85 });

  g.poly(flattenPoints(getHexVertices2D(x, topY, r * 0.86, ys)), true)
    .fill({ color: runeColor, alpha: isActive ? 0.44 + pulse * 0.18 : 0.22 })
    .stroke({ width: isActive ? 2.3 : 1.85, color: isActive ? 0xfff8e6 : runeColor, alpha: 0.96 });

  // Inner ivory hairline bevel
  const innerVerts = getHexVertices2D(x, topY, r * 0.7, ys);
  g.poly(flattenPoints(innerVerts), true).stroke({
    width: isActive ? 1.2 : 0.85,
    color: 0xfff3d1,
    alpha: isActive ? 0.78 : 0.36,
  });

  // 6 tiny antique brass rivet pips at the plaque vertices
  for (const v of innerVerts) {
    g.circle(v.x, v.y, Math.max(0.9, tr.hexSize * (isActive ? 0.042 : 0.032))).fill({
      color: isActive ? 0xffffff : 0xf4d58d,
      alpha: isActive ? 0.95 : 0.72,
    });
  }
}

/**
 * Draws 2.5D sculpted ground terrains and fused reaction terrains with recessed basin walls
 * (lava, mire, magma_core, stasis_bog, steam_vent) or extruded crystal outcrops (vein, ice_slide).
 */
export function drawTerrain25D(
  g: Graphics,
  x: number,
  y: number,
  tr: BoardTransform,
  kind: Terrain25DKind,
  simTime: number,
  seedOffset = 0,
  showCenterFeature = true,
): void {
  const ys = tr.yScale ?? 1;
  const oblique = isObliqueTransform(tr);
  const r = tr.hexSize * 0.92;
  const basinDepth = oblique ? Math.max(3.5, tr.hexSize * 0.16) : 0;

  if (kind === 'lava' || kind === 'magma_core') {
    const isCore = kind === 'magma_core';
    const pulse = 0.55 + 0.3 * Math.sin(simTime * (isCore ? 4.8 : 3.2) + seedOffset);
    // Outer scorched obsidian rim
    g.poly(flattenPoints(getHexVertices2D(x, y, r, ys)), true)
      .fill({ color: isCore ? 0x3b0c06 : 0x2c1108, alpha: 0.92 })
      .stroke({ width: isCore ? 2.1 : 1.5, color: isCore ? 0xfbbf24 : 0xd97706, alpha: isCore ? 0.94 : 0.74 });

    // Recessed inner cliff walls
    if (oblique) {
      const innerFaces = getChasmInnerFaces(x, y, r * 0.88, ys, basinDepth);
      for (const face of innerFaces) {
        g.poly(flattenPoints(face.points), true)
          .fill({ color: face.shade === 'light' ? 0x5c190c : 0x270a05, alpha: 0.95 })
          .stroke({ width: 0.8, color: 0xf97316, alpha: 0.42 });
      }
    }

    // Molten pool floor lowered inside the basin
    const poolY = y + basinDepth * 0.55;
    g.poly(flattenPoints(getHexVertices2D(x, poolY, r * 0.78, ys)), true).fill({
      color: isCore ? 0x991b1b : 0x7c2d12,
      alpha: 0.88,
    });
    g.poly(flattenPoints(getHexVertices2D(x, poolY, r * (isCore ? 0.58 : 0.5), ys)), true)
      .fill({ color: isCore ? 0xf97316 : 0xea580c, alpha: 0.52 + pulse * 0.28 })
      .stroke({ width: 1.1, color: 0xfef08a, alpha: 0.65 + pulse * 0.2 });

    // Magma fissures radiating across the basin
    g.moveTo(x - r * 0.52, poolY - r * 0.1 * ys)
      .lineTo(x - r * 0.08, poolY + r * 0.08 * ys)
      .lineTo(x + r * 0.48, poolY - r * 0.16 * ys)
      .moveTo(x - r * 0.08, poolY + r * 0.08 * ys)
      .lineTo(x + r * 0.16, poolY + r * 0.36 * ys)
      .stroke({ width: isCore ? 1.8 : 1.2, color: 0xfef3c7, alpha: 0.72 });

    if (isCore) {
      g.ellipse(x, poolY, r * 0.24, r * 0.24 * ys).fill({ color: 0xfffbeb, alpha: 0.45 + pulse * 0.28 });
    }
    return;
  }

  if (kind === 'mire' || kind === 'stasis_bog') {
    const isBog = kind === 'stasis_bog';
    const pulse = 0.5 + 0.3 * Math.sin(simTime * 2.6 + seedOffset);
    g.poly(flattenPoints(getHexVertices2D(x, y, r, ys)), true)
      .fill({ color: isBog ? 0x24073f : 0x1e0e38, alpha: 0.9 })
      .stroke({ width: isBog ? 2.0 : 1.4, color: isBog ? 0xe879f9 : 0x8b5cf6, alpha: isBog ? 0.9 : 0.68 });

    if (oblique) {
      const innerFaces = getChasmInnerFaces(x, y, r * 0.88, ys, basinDepth * 0.85);
      for (const face of innerFaces) {
        g.poly(flattenPoints(face.points), true)
          .fill({ color: face.shade === 'light' ? 0x3b0764 : 0x170626, alpha: 0.92 })
          .stroke({ width: 0.8, color: 0xc084fc, alpha: 0.35 });
      }
    }

    const poolY = y + basinDepth * 0.42;
    g.ellipse(x, poolY, r * 0.72, r * 0.64 * ys)
      .fill({ color: isBog ? 0x581c87 : 0x4c1d95, alpha: 0.78 })
      .stroke({ width: 1.2, color: isBog ? 0xe879f9 : 0xa78bfa, alpha: 0.72 });
    g.ellipse(x, poolY, r * 0.44, r * 0.38 * ys).stroke({
      width: 1.15,
      color: isBog ? 0x67e8f9 : 0xd8b4fe,
      alpha: 0.5 + pulse * 0.25,
    });
    g.ellipse(x, poolY, r * 0.2, r * 0.16 * ys).fill({
      color: isBog ? 0xf0abfc : 0xc4b5fd,
      alpha: 0.42 + pulse * 0.22,
    });
    return;
  }

  if (kind === 'steam_vent') {
    g.poly(flattenPoints(getHexVertices2D(x, y, r, ys)), true)
      .fill({ color: 0x0f3d3e, alpha: 0.92 })
      .stroke({ width: 2.0, color: 0xdcb973, alpha: 0.88 });
    if (oblique) {
      const innerFaces = getChasmInnerFaces(x, y, r * 0.84, ys, basinDepth * 0.85);
      for (const face of innerFaces) {
        g.poly(flattenPoints(face.points), true)
          .fill({ color: face.shade === 'light' ? 0x155e75 : 0x083344, alpha: 0.92 })
          .stroke({ width: 0.8, color: 0x67e8f9, alpha: 0.45 });
      }
    }
    const ventY = y + basinDepth * 0.35;
    g.ellipse(x, ventY, r * 0.58, r * 0.52 * ys)
      .fill({ color: 0x115e59, alpha: 0.82 })
      .stroke({ width: 1.5, color: 0xfdba74, alpha: 0.82 });
    g.ellipse(x, ventY, r * 0.28, r * 0.24 * ys).fill({ color: 0xecfeff, alpha: 0.62 });
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      g.circle(x + Math.cos(a) * r * 0.66, ventY + Math.sin(a) * r * 0.58 * ys, 1.5).fill({
        color: 0xfde68a,
        alpha: 0.85,
      });
    }
    return;
  }

  if (kind === 'ice_slide') {
    const iceDepth = oblique ? Math.max(2.5, tr.hexSize * 0.08) : 0;
    const topY = y - iceDepth;
    if (oblique) {
      const faces = getHexFrontFaces(x, topY, r * 0.94, ys, iceDepth);
      for (const face of faces) {
        g.poly(flattenPoints(face.points), true)
          .fill({ color: face.shade === 'light' ? 0x0284c7 : 0x0c4a6e, alpha: 0.9 })
          .stroke({ width: 0.9, color: 0xbae6fd, alpha: 0.55 });
      }
    }
    g.poly(flattenPoints(getHexVertices2D(x, topY, r * 0.94, ys)), true)
      .fill({ color: 0x075985, alpha: 0.72 })
      .stroke({ width: 1.4, color: 0x7dd3fc, alpha: 0.82 });
    // Diagonal polished glass specular streak
    g.moveTo(x - r * 0.45, topY - r * 0.22 * ys)
      .lineTo(x + r * 0.12, topY + r * 0.34 * ys)
      .moveTo(x - r * 0.12, topY - r * 0.42 * ys)
      .lineTo(x + r * 0.48, topY + r * 0.18 * ys)
      .stroke({ width: 1.5, color: 0xe0f2fe, alpha: 0.52, cap: 'round' });
    return;
  }

  // kind === 'vein': raised antique brass + emerald mineral vein with 3D mini crystal shards
  const veinDepth = oblique ? Math.max(2.5, tr.hexSize * 0.09) : 0;
  const topY = y - veinDepth;
  if (oblique) {
    const faces = getHexFrontFaces(x, topY, r * 0.94, ys, veinDepth);
    for (const face of faces) {
      g.poly(flattenPoints(face.points), true)
        .fill({ color: face.shade === 'light' ? 0x065f46 : 0x022c22, alpha: 0.9 })
        .stroke({ width: 0.9, color: 0x34d399, alpha: 0.5 });
    }
  }
  g.poly(flattenPoints(getHexVertices2D(x, topY, r * 0.94, ys)), true)
    .fill({ color: 0x064e3b, alpha: 0.46 })
    .stroke({ width: 1.4, color: 0x34d399, alpha: 0.74 });
  g.poly(flattenPoints(getHexVertices2D(x, topY, r * 0.74, ys)), true).stroke({
    width: 0.9,
    color: 0xdcb973,
    alpha: 0.46,
  });

  if (showCenterFeature) {
    const hs = tr.hexSize;
    // Cluster of 3 upright mini emerald crystal spires
    const shards = [
      { dx: -hs * 0.18, dy: hs * 0.04, h: hs * 0.34, w: hs * 0.11 },
      { dx: hs * 0.16, dy: hs * 0.06, h: hs * 0.28, w: hs * 0.1 },
      { dx: 0, dy: hs * 0.1, h: hs * 0.42, w: hs * 0.14 },
    ];
    for (const s of shards) {
      const bx = x + s.dx;
      const by = topY + s.dy * ys;
      const ty = by - s.h;
      g.poly([bx - s.w, by, bx, ty, bx, by + s.w * 0.35 * ys], true).fill({ color: 0x6ee7b7, alpha: 0.9 });
      g.poly([bx, by + s.w * 0.35 * ys, bx, ty, bx + s.w, by], true).fill({ color: 0x059669, alpha: 0.92 });
      g.poly([bx - s.w, by, bx, ty, bx + s.w, by, bx, by + s.w * 0.35 * ys], true).stroke({
        width: 0.8,
        color: 0xd1fae5,
        alpha: 0.65,
      });
    }
  }
}

/**
 * Draws a true 2.5D extruded forged-bronze Ember Crucible (炎心爐) cauldron
 * with ground shadow, riveted iron-bronze body walls, thick rim lip, molten pool,
 * and a rising pulsing flame core.
 */
export function drawEmberCrucible25D(
  g: Graphics,
  x: number,
  y: number,
  tr: BoardTransform,
  simTime: number,
): void {
  const ys = tr.yScale ?? 1;
  const oblique = isObliqueTransform(tr);
  const r = tr.hexSize * 0.88;
  const depth = oblique ? Math.max(7, tr.hexSize * 0.3) : 2;
  const topY = oblique ? y - depth : y;
  const pulse = 0.5 + 0.35 * Math.sin(simTime * 5.2);

  // Ground contact shadow
  g.ellipse(x, y + tr.hexSize * 0.16 * ys, r * 0.98, r * 0.58 * ys).fill({
    color: 0x020617,
    alpha: 0.54,
  });

  // Extruded forged bronze-iron cauldron walls
  if (oblique) {
    const faces = getHexFrontFaces(x, topY, r, ys, depth);
    for (const face of faces) {
      g.poly(flattenPoints(face.points), true)
        .fill({ color: face.shade === 'light' ? 0x5c2614 : 0x2f1108, alpha: 0.98 })
        .stroke({ width: 1.2, color: 0xd97706, alpha: 0.72 });
    }
  }

  // Thick bronze cauldron lip
  const outerVerts = getHexVertices2D(x, topY, r, ys);
  g.poly(flattenPoints(outerVerts), true)
    .fill({ color: 0x451a0a, alpha: 0.98 })
    .stroke({ width: 1.9, color: 0xe6a145, alpha: 0.95 });

  // Inner brass rivets on cauldron lip
  for (const v of outerVerts) {
    g.circle(x + (v.x - x) * 0.86, topY + (v.y - topY) * 0.86, Math.max(1.1, tr.hexSize * 0.04)).fill({
      color: 0xfde68a,
      alpha: 0.85,
    });
  }

  // Recessed molten iron basin inside the rim
  g.poly(flattenPoints(getHexVertices2D(x, topY, r * 0.72, ys)), true)
    .fill({ color: 0x7c2d12, alpha: 0.96 })
    .stroke({ width: 1.3, color: 0xfb923c, alpha: 0.92 });
  g.ellipse(x, topY, r * 0.52, r * 0.36 * ys)
    .fill({ color: 0xf97316, alpha: 0.72 + pulse * 0.22 })
    .stroke({ width: 1.2, color: 0xfef08a, alpha: 0.88 });

  // Rising 3D flame core hovering out of the crucible mouth
  const flameH = tr.hexSize * (0.58 + pulse * 0.14);
  const fw = r * 0.34;
  const fBaseY = topY + r * 0.06 * ys;
  const fTipY = topY - flameH;
  g.poly([x - fw, fBaseY - flameH * 0.28, x, fTipY, x, fBaseY], true)
    .fill({ color: 0xfb923c, alpha: 0.95 });
  g.poly([x, fBaseY, x, fTipY, x + fw, fBaseY - flameH * 0.28], true)
    .fill({ color: 0xea580c, alpha: 0.95 });
  g.poly([x, fBaseY - flameH * 0.06, x - fw * 0.52, fBaseY - flameH * 0.34, x, fTipY + flameH * 0.24, x + fw * 0.52, fBaseY - flameH * 0.34], true)
    .fill({ color: 0xfffbeb, alpha: 0.96 });
}

/**
 * Draws a true 2.5D extruded brass Arc Pylon (伏特導樞) spire
 * with ground shadow, stepped hexagonal base, tapered coil tower, induction rings,
 * and a floating charged volt diamond crystal.
 */
export function drawArcPylon25D(
  g: Graphics,
  x: number,
  y: number,
  tr: BoardTransform,
  simTime: number,
): void {
  const ys = tr.yScale ?? 1;
  const oblique = isObliqueTransform(tr);
  const r = tr.hexSize * 0.84;
  const baseDepth = oblique ? Math.max(5.5, tr.hexSize * 0.22) : 2;
  const topY = oblique ? y - baseDepth : y;
  const pulse = 0.5 + 0.35 * Math.sin(simTime * 6.0);

  // Ground contact shadow
  g.ellipse(x, y + tr.hexSize * 0.15 * ys, r * 0.94, r * 0.54 * ys).fill({
    color: 0x020617,
    alpha: 0.52,
  });

  // Extruded stepped brass-basalt base
  if (oblique) {
    const faces = getHexFrontFaces(x, topY, r, ys, baseDepth);
    for (const face of faces) {
      g.poly(flattenPoints(face.points), true)
        .fill({ color: face.shade === 'light' ? 0x524022 : 0x261d0f, alpha: 0.98 })
        .stroke({ width: 1.1, color: 0xdcb973, alpha: 0.72 });
    }
  }
  g.poly(flattenPoints(getHexVertices2D(x, topY, r, ys)), true)
    .fill({ color: 0x332712, alpha: 0.96 })
    .stroke({ width: 1.7, color: 0xfacc15, alpha: 0.88 });

  // Rising brass coil spire
  const spireH = tr.hexSize * 0.64;
  const sTopY = topY - spireH;
  g.poly([x - r * 0.26, topY, x - r * 0.1, sTopY, x, sTopY, x, topY + r * 0.08 * ys], true)
    .fill({ color: 0xb48a3e, alpha: 0.96 });
  g.poly([x, topY + r * 0.08 * ys, x, sTopY, x + r * 0.1, sTopY, x + r * 0.26, topY], true)
    .fill({ color: 0x5c4318, alpha: 0.96 });

  // 2 glowing induction rings around the spire
  for (const frac of [0.32, 0.64]) {
    const ry = topY - spireH * frac;
    const rw = r * (0.48 - frac * 0.18);
    g.ellipse(x, ry, rw, rw * 0.36 * ys).stroke({
      width: 1.4,
      color: 0xfde047,
      alpha: 0.68 + pulse * 0.26,
    });
  }

  // Floating charged volt crystal diamond above spire tip
  const cy = sTopY - tr.hexSize * 0.18;
  const cr = tr.hexSize * 0.2;
  g.poly([x, cy - cr * 1.15, x + cr * 0.72, cy, x, cy + cr * 1.15, x - cr * 0.72, cy], true)
    .fill({ color: 0xfef9c3, alpha: 0.98 })
    .stroke({ width: 1.3, color: 0xfacc15, alpha: 0.96 });
}


