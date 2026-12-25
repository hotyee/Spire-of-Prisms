import { AWAKENINGS_BY_ID, ENEMY_META, GEM_SPECS } from '../core/data';
import {
  axialToUnitPixel,
  HEX_DIRS,
  hexDisk,
  hexDistance,
  hexEquals,
  hexKey,
  SQRT3,
  unitPixelToAxial,
} from '../core/hex';
import {
  EXCAVATE_MINE_COST,
  getMergeOutcome,
  getTowerCoveragePreview,
  getTowerEffectiveRange,
  getTowerMaxElementSockets,
  getTowerSameColorCount,
  listAllMapHexes,
  previewCandidatePlacement,
  canMoveSchoolFixture,
  canMoveSlate,
  previewDemolishWall,
  RESTORE_PRISM_COST,
  RUNIC_SLATE_META,
  WALL_DEMOLISH_COST,
  type PlacementPreview,
} from '../core/simulation';
import type { Enemy, GameState, GemColor, GemTier, HexCoord, Tower } from '../core/types';
import {
  getMapBiomeTheme,
  getTowerRefractionTintHex,
  getTowerRefractionVisualSpec,
  OBSERVATORY_THEME,
  type RefractionVisualSpec,
} from './theme';
import {
  applyCameraToTransform,
  clampCamera,
  DEFAULT_CAMERA,
  getTileHoverHint,
  type BoardTransform,
  type CameraState,
  type GameRenderer,
  type RenderInteraction,
} from './renderer';

import { ENEMY_SPRITE_FRAMES, getCachedEnemyAtlasImage } from './enemy-sprites';
import {
  elevationOffsetPx,
  getChasmInnerFaces,
  getHexFrontFaces,
  getTransformYScale,
  getYScaleForViewMode,
  isObliqueTransform,
  VISUAL_ELEVATIONS,
  type ExtrudedQuad,
  type ViewMode,
} from './projection';

export type { BoardTransform, CameraState, GameRenderer, RenderInteraction, ViewMode } from './renderer';

export function computeBoardTransform(
  state: GameState,
  canvasWidth: number,
  canvasHeight: number,
  viewMode: ViewMode = '2d',
): BoardTransform {
  const yScale = getYScaleForViewMode(viewMode);
  const compact = canvasWidth < 520 || canvasHeight < 420;
  const padX = compact ? 10 : 28;
  const padY = compact ? 12 : 26;
  // Non-rectangular boards (Spire hexagon) fit the camera to their playable bounding box
  const view = state.map.view;
  const viewCols = view ? view.maxCol - view.minCol + 1 : state.map.cols;
  const viewRows = view ? view.maxRow - view.minRow + 1 : state.map.rows;
  const unitW = (viewCols + 0.5) * SQRT3;
  // Reserve slight vertical headroom in 2.5D for extruded towers/walls and bottom slab depth
  const extraH = yScale < 0.99 ? 0.6 : 0;
  const unitH = (viewRows * 1.5 + 0.5) * yScale + extraH;
  const hexSize = Math.max(
    6,
    Math.min((canvasWidth - padX * 2) / unitW, (canvasHeight - padY * 2) / unitH),
  );

  const boardPxW = unitW * hexSize;
  const boardPxH = unitH * hexSize;
  const originX =
    (canvasWidth - boardPxW) / 2 + (SQRT3 / 2) * hexSize - (view ? view.minCol * SQRT3 * hexSize : 0);
  const originY =
    (canvasHeight - boardPxH) / 2 +
    hexSize * yScale +
    (yScale < 0.99 ? hexSize * 0.25 : 0) -
    (view ? view.minRow * 1.5 * hexSize * yScale : 0);

  return { hexSize, originX, originY, width: canvasWidth, height: canvasHeight, yScale };
}

export function hexToScreen(h: HexCoord, tr: BoardTransform): { x: number; y: number } {
  const u = axialToUnitPixel(h);
  const ys = getTransformYScale(tr);
  return {
    x: tr.originX + u.x * tr.hexSize,
    y: tr.originY + u.y * tr.hexSize * ys,
  };
}

export function unitToScreen(ux: number, uy: number, tr: BoardTransform): { x: number; y: number } {
  const ys = getTransformYScale(tr);
  return {
    x: tr.originX + ux * tr.hexSize,
    y: tr.originY + uy * tr.hexSize * ys,
  };
}

export function screenToUnit(sx: number, sy: number, tr: BoardTransform): { x: number; y: number } {
  const ys = getTransformYScale(tr);
  return {
    x: (sx - tr.originX) / tr.hexSize,
    y: (sy - tr.originY) / (tr.hexSize * ys),
  };
}

export function screenToHex(sx: number, sy: number, tr: BoardTransform): HexCoord {
  const u = screenToUnit(sx, sy, tr);
  return unitPixelToAxial(u.x, u.y);
}

function drawHexPolygon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  yScale = 1,
): void {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i - 30); // pointy-top
    const px = cx + radius * Math.cos(angle);
    const py = cy + radius * Math.sin(angle) * yScale;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawQuadFaces2D(
  ctx: CanvasRenderingContext2D,
  faces: ExtrudedQuad[],
  lightColor: string,
  darkColor: string,
  strokeColor: string,
): void {
  for (const face of faces) {
    ctx.beginPath();
    ctx.moveTo(face.points[0].x, face.points[0].y);
    ctx.lineTo(face.points[1].x, face.points[1].y);
    ctx.lineTo(face.points[2].x, face.points[2].y);
    ctx.lineTo(face.points[3].x, face.points[3].y);
    ctx.closePath();
    ctx.fillStyle = face.shade === 'light' ? lightColor : darkColor;
    ctx.fill();
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }
}

function drawCrystalSpireCanvas2D(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  hexSize: number,
  ys: number,
  color: GemColor,
  tier: GemTier,
  scale = 1,
  refractSpec?: RefractionVisualSpec | null,
): void {
  const spec = GEM_SPECS[color];
  const spireH = hexSize * (0.76 + Math.min(tier, 7) * 0.11) * scale;
  const halfW = hexSize * (0.34 + Math.min(tier, 7) * 0.022) * scale;
  const waistY = baseY - spireH * 0.36;
  const shoulderY = baseY - spireH * 0.72;
  const apexY = baseY - spireH;
  const footY = baseY + hexSize * 0.06 * ys;

  ctx.save();
  // Cast shadow on pedestal/tile
  ctx.beginPath();
  ctx.ellipse(x, baseY + hexSize * 0.02 * ys, halfW * 0.85, halfW * 0.44 * ys, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
  ctx.fill();

  // Left lit facet
  ctx.beginPath();
  ctx.moveTo(x - halfW, waistY);
  ctx.lineTo(x - halfW * 0.74, shoulderY);
  ctx.lineTo(x, apexY);
  ctx.lineTo(x, footY);
  ctx.closePath();
  ctx.fillStyle = refractSpec ? refractSpec.highlightHex : spec.hexGlow;
  ctx.fill();

  // Right shadow facet
  ctx.beginPath();
  ctx.moveTo(x, footY);
  ctx.lineTo(x, apexY);
  ctx.lineTo(x + halfW * 0.74, shoulderY);
  ctx.lineTo(x + halfW, waistY);
  ctx.closePath();
  if (refractSpec) {
    ctx.fillStyle = refractSpec.deepHex;
    ctx.fill();
  } else {
    ctx.fillStyle = spec.hexFill;
    ctx.fill();
    ctx.fillStyle = 'rgba(2, 6, 23, 0.42)';
    ctx.fill();
  }

  // Front diamond facet
  ctx.beginPath();
  ctx.moveTo(x, apexY);
  ctx.lineTo(x + halfW * 0.44, waistY);
  ctx.lineTo(x, footY);
  ctx.lineTo(x - halfW * 0.44, waistY);
  ctx.closePath();
  ctx.fillStyle = refractSpec ? refractSpec.midHex : spec.hexFill;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Tier label near pedestal front
  ctx.fillStyle = '#f8fafc';
  ctx.font = `800 ${Math.max(9, Math.round(hexSize * 0.32))}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`T${tier}`, x, baseY + hexSize * 0.24 * ys);
  ctx.restore();
}

function drawGemCrystal(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color: GemColor,
  tier: GemTier,
  alpha = 1,
  overcharge = 0,
  refractSpec?: RefractionVisualSpec | null,
): void {
  const spec = GEM_SPECS[color];
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);

  // Glow aura (T5 Mythic golden, T6 Prismatic magenta-gold, T7 Genesis radiant white-gold, Overcharge rainbow/gold)
  ctx.shadowColor =
    overcharge >= 2
      ? '#38bdf8'
      : overcharge >= 1
        ? '#facc15'
        : tier >= 7
          ? '#ffffff'
          : tier >= 6
            ? '#f472b6'
            : tier >= 5
              ? '#fde047'
              : refractSpec
                ? refractSpec.glowHex
                : spec.hexGlow;
  ctx.shadowBlur = 8 + (tier + overcharge) * 3.8;
  ctx.fillStyle = refractSpec ? refractSpec.midHex : spec.hexFill;
  ctx.strokeStyle =
    overcharge >= 2
      ? '#f0abfc'
      : overcharge >= 1
        ? '#fde047'
        : tier >= 7
          ? '#ffffff'
          : tier >= 6
            ? '#fde047'
            : tier >= 5
              ? '#fef08a'
              : '#ffffff';
  ctx.lineWidth = overcharge > 0 ? 3.5 : tier >= 7 ? 3.2 : tier >= 6 ? 2.6 : tier >= 5 ? 2.1 : 1.4;

  ctx.beginPath();
  if (color === 'red') {
    // Hexagon ruby
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i;
      const px = Math.cos(a) * r * 0.72;
      const py = Math.sin(a) * r * 0.72;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
  } else if (color === 'blue') {
    // Sharp prism diamond
    ctx.moveTo(0, -r * 0.82);
    ctx.lineTo(r * 0.56, 0);
    ctx.lineTo(0, r * 0.82);
    ctx.lineTo(-r * 0.56, 0);
  } else if (color === 'yellow') {
    // 4-point star topaz
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI / 4) * i - Math.PI / 2;
      const rad = i % 2 === 0 ? r * 0.82 : r * 0.36;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
  } else if (color === 'green') {
    // Rounded octagon emerald
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI / 4) * i + Math.PI / 8;
      const px = Math.cos(a) * r * 0.68;
      const py = Math.sin(a) * r * 0.68;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
  } else {
    // Purple tall spire sniper crystal
    ctx.moveTo(0, -r * 0.88);
    ctx.lineTo(r * 0.44, -r * 0.12);
    ctx.lineTo(r * 0.28, r * 0.72);
    ctx.lineTo(-r * 0.28, r * 0.72);
    ctx.lineTo(-r * 0.44, -r * 0.12);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Inner specular facet
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(255,255,255,0.34)';
  ctx.beginPath();
  ctx.arc(-r * 0.16, -r * 0.2, r * 0.18, 0, Math.PI * 2);
  ctx.fill();

  // Tier badge text
  ctx.fillStyle = '#0f172a';
  const label = overcharge > 0 ? `T${tier}+${overcharge}` : `T${tier}`;
  const fontScale = overcharge > 0 ? 0.32 : 0.42;
  ctx.font = `800 ${Math.max(8, Math.round(r * fontScale))}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, 1);

  ctx.restore();
}

function drawTowerExtras(
  ctx: CanvasRenderingContext2D,
  tower: Tower,
  cx: number,
  cy: number,
  r: number,
  simTime: number,
  yScale = 1,
): void {
  // Blended refraction halo when different primary colors are socketed
  const blend = getTowerRefractionTintHex(
    tower.color,
    tower.elementSockets.map((s) => s.color),
    tower.tier,
  );
  if (blend) {
    ctx.save();
    ctx.strokeStyle = blend;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = Math.max(2.2, r * 0.14);
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * 0.78, r * 0.78 * yScale, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Element socket dots around bottom rim
  if (tower.elementSockets.length > 0) {
    const spacing = tower.elementSockets.length >= 4 ? r * 0.36 : r * 0.44;
    for (let i = 0; i < tower.elementSockets.length; i++) {
      const s = tower.elementSockets[i]!;
      const offset = (i - (tower.elementSockets.length - 1) / 2) * spacing;
      const sx = cx + offset;
      const sy = cy + r * 0.62 * yScale;
      ctx.save();
      ctx.fillStyle = GEM_SPECS[s.color].hexFill;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(3.6, r * 0.2), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  // Awakening prismatic outer halo & badge (zero diff for non-awakened towers)
  const awDef = tower.awakeningId ? AWAKENINGS_BY_ID[tower.awakeningId] : undefined;
  if (awDef) {
    ctx.save();
    const hue = (simTime * 160) % 360;
    ctx.strokeStyle = awDef.id === 'AW-PRISM' ? `hsl(${hue}, 95%, 68%)` : awDef.primaryColor;
    ctx.lineWidth = 2.8;
    drawHexPolygon(ctx, cx, cy, r * 1.08, yScale);
    ctx.stroke();
    ctx.strokeStyle = awDef.secondaryColor;
    ctx.lineWidth = 1.5;
    drawHexPolygon(ctx, cx, cy, r * 0.94, yScale);
    ctx.stroke();
    ctx.font = `700 ${Math.max(10, Math.round(r * 0.44))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = awDef.secondaryColor;
    ctx.fillText(awDef.badge, cx + r * 0.56, cy - r * 0.56 * yScale);
    ctx.restore();
  }

  // Overcharge outer halo (golden for +1, prismatic cycling hue for +2!)
  if (tower.overcharge > 0) {
    ctx.save();
    const hue = (simTime * 140) % 360;
    ctx.strokeStyle = tower.overcharge >= 2 ? `hsl(${hue}, 95%, 68%)` : '#facc15';
    ctx.lineWidth = tower.overcharge >= 2 ? 3.2 : 2.5;
    drawHexPolygon(ctx, cx, cy, r * 1.02, yScale);
    ctx.stroke();
    ctx.restore();
  }

  // Golden crown ring if Rule Core(s) equipped
  if (tower.ruleCoreIds.length > 0) {
    ctx.save();
    ctx.strokeStyle = tower.ruleCoreIds.length >= 2 ? '#f472b6' : '#facc15';
    ctx.lineWidth = tower.ruleCoreIds.length >= 2 ? 2.6 : 2.2;
    ctx.setLineDash([4, 3]);
    drawHexPolygon(ctx, cx, cy, r * 0.88, yScale);
    ctx.stroke();
    ctx.restore();
  }
}

function drawEnemy(ctx: CanvasRenderingContext2D, e: Enemy, tr: BoardTransform, simTime: number): void {
  const groundPos = unitToScreen(e.x, e.y, tr);
  const ys = getTransformYScale(tr);
  const oblique = isObliqueTransform(tr);
  const meta = ENEMY_META[e.archetype];
  const baseR = e.isBoss ? tr.hexSize * 0.58 : e.isElite ? tr.hexSize * 0.44 : e.archetype === 'SWARM' || e.archetype === 'SPLITTER_MINI' ? tr.hexSize * 0.24 : tr.hexSize * 0.34;
  // M3.16: PHASER is now a maze-following Blinker (grounded, no airborne lift)
  const pos = { x: groundPos.x, y: groundPos.y };

  ctx.save();
  // Ground contact shadow in 2.5D mode
  if (oblique) {
    ctx.beginPath();
    ctx.ellipse(
      groundPos.x,
      groundPos.y + baseR * 0.28 * ys,
      baseR * 0.92,
      baseR * 0.48 * ys,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fillStyle = 'rgba(2, 6, 23, 0.52)';
    ctx.fill();
  }

  // Herald / Jammer 2-hex aura ring
  if (e.archetype === 'HERALD' || e.archetype === 'JAMMER') {
    const isJammer = e.archetype === 'JAMMER';
    ctx.strokeStyle = isJammer ? 'rgba(192, 132, 252, 0.48)' : 'rgba(244, 114, 182, 0.38)';
    ctx.fillStyle = isJammer ? 'rgba(168, 85, 247, 0.10)' : 'rgba(244, 114, 182, 0.08)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(
      groundPos.x,
      groundPos.y,
      tr.hexSize * 2.0 * SQRT3 * 0.55,
      tr.hexSize * 2.0 * SQRT3 * 0.55 * ys,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.stroke();
  }
  if (e.archetype === 'UNSTOPPABLE') {
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, baseR * 1.18, 0, Math.PI * 2);
    ctx.stroke();
  }
  if ((e.shieldHp ?? 0) > 0) {
    ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.92)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, baseR * 1.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  const atlas = getCachedEnemyAtlasImage();
  const frame = ENEMY_SPRITE_FRAMES[e.archetype];
  let hpBarY = pos.y - baseR - 9;

  if (atlas && atlas.complete && atlas.naturalWidth > 0 && frame) {
    const displayH = tr.hexSize * frame.scaleHex;
    const displayW = displayH * (frame.w / frame.h);
    const breath = Math.sin(simTime * (e.isBoss ? 3.2 : 5.4) + e.id * 1.7) * 0.045;
    const hitPop = e.hitFlash > 0 ? 1.07 : 1;
    const sign = e.lastMoveDir >= 2 && e.lastMoveDir <= 4 ? -1 : 1;
    const feetY = oblique ? pos.y + baseR * 0.38 * ys : pos.y + displayH * (frame.anchorY - 0.5);

    ctx.save();
    ctx.translate(pos.x, feetY);
    ctx.scale(sign * (1 - breath * 0.6) * hitPop, (1 + breath) * hitPop);
    ctx.globalAlpha = e.archetype === 'PHASER' ? 0.88 : 1;
    ctx.drawImage(
      atlas,
      frame.x,
      frame.y,
      frame.w,
      frame.h,
      -displayW / 2,
      -displayH * frame.anchorY,
      displayW,
      displayH,
    );
    ctx.restore();

    if (e.hitFlash > 0 || e.freezeRemaining > 0) {
      ctx.beginPath();
      ctx.arc(pos.x, feetY - displayH * 0.42, baseR * 0.95, 0, Math.PI * 2);
      ctx.fillStyle = e.hitFlash > 0 ? 'rgba(255, 255, 255, 0.35)' : 'rgba(125, 211, 252, 0.28)';
      ctx.fill();
    }
    hpBarY = feetY - displayH * frame.anchorY - 6;
  } else {
    // Vector fallback before atlas finishes loading
    ctx.globalAlpha = e.archetype === 'PHASER' ? 0.72 : 1.0;
    ctx.fillStyle = e.hitFlash > 0 ? '#ffffff' : e.freezeRemaining > 0 ? '#7dd3fc' : meta.color;
    ctx.strokeStyle =
      e.archetype === 'BOSS_PRISMDEVOURER'
        ? e.bossPhase === 1
          ? '#94a3b8'
          : e.bossPhase === 2
            ? '#f97316'
            : '#f0abfc'
        : e.isBoss
          ? '#fde047'
          : e.isElite
            ? '#fbcfe8'
            : '#0f172a';
    ctx.lineWidth = e.isBoss ? 2.5 : 1.6;

    ctx.beginPath();
    if (e.archetype === 'JUGGER' || e.archetype === 'BOSS_STONEHIDE' || e.archetype === 'BOSS_PRISMDEVOURER') {
      drawHexPolygon(ctx, pos.x, pos.y, baseR);
    } else if (e.archetype === 'CHARGER') {
      ctx.moveTo(pos.x + baseR, pos.y);
      ctx.lineTo(pos.x - baseR * 0.8, pos.y - baseR * 0.75);
      ctx.lineTo(pos.x - baseR * 0.4, pos.y);
      ctx.lineTo(pos.x - baseR * 0.8, pos.y + baseR * 0.75);
      ctx.closePath();
    } else {
      ctx.arc(pos.x, pos.y, baseR, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.stroke();

    if (baseR >= 10) {
      ctx.fillStyle = '#0f172a';
      const badgeText = e.archetype === 'BOSS_PRISMDEVOURER' ? `P${e.bossPhase}` : meta.badge;
      ctx.font = `700 ${Math.max(9, Math.round(baseR * 0.9))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText, pos.x, pos.y + 0.5);
    }
    ctx.globalAlpha = 1;
  }

  // Golden stun halo & electric micro-arc overlay
  if ((e.stunRemaining ?? 0) > 0) {
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, baseR * 1.18, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(250, 204, 21, 0.18)';
    ctx.fill();
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2;
    ctx.stroke();

    const a = e.id * 1.7 + (e.stunRemaining ?? 0) * 18;
    ctx.beginPath();
    ctx.moveTo(pos.x + Math.cos(a) * baseR * 0.95, pos.y + Math.sin(a) * baseR * 0.95);
    ctx.lineTo(pos.x + Math.cos(a + 1.1) * baseR * 0.35, pos.y + Math.sin(a + 1.1) * baseR * 0.35);
    ctx.lineTo(pos.x + Math.cos(a + 2.2) * baseR * 0.95, pos.y + Math.sin(a + 2.2) * baseR * 0.95);
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // CHANTER active channeling ring & progress arc
  if (e.archetype === 'CHANTER' && (e.chantCastRemaining ?? 0) > 0) {
    const chantProg = Math.max(0, Math.min(1, 1 - (e.chantCastRemaining ?? 0) / 1.5));
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.lineDashOffset = -simTime * 22;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, baseR * 1.42, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.78)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, baseR * 1.42, -Math.PI / 2, -Math.PI / 2 + chantProg * Math.PI * 2);
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.restore();
  }

  // PRISM_SHELL faceted crystal aura (cyan normally, fractured amber when vulnerable)
  if (e.archetype === 'PRISM_SHELL') {
    const isVuln = (e.vulnRemaining ?? 0) > 0;
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(simTime * (isVuln ? 2.2 : 0.75));
    if (isVuln) ctx.setLineDash([4, 3]);
    ctx.beginPath();
    drawHexPolygon(ctx, 0, 0, baseR * (isVuln ? 1.2 : 1.16));
    ctx.strokeStyle = isVuln ? 'rgba(251, 146, 60, 0.92)' : 'rgba(34, 211, 238, 0.75)';
    ctx.lineWidth = isVuln ? 2.2 : 1.6;
    ctx.stroke();
    ctx.restore();
  }

  // HP Bar
  const barW = e.isBoss ? tr.hexSize * 1.45 : Math.max(18, baseR * 2.2);
  const barH = e.isBoss ? 6 : 4;
  const bx = pos.x - barW / 2;
  const by = hpBarY;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
  const hpRatio = Math.max(0, Math.min(1, e.hp / e.maxHp));
  ctx.fillStyle = e.isBoss ? '#fb7185' : hpRatio > 0.45 ? '#4ade80' : '#f97316';
  ctx.fillRect(bx, by, barW * hpRatio, barH);

  // Hardening armor pips below HP bar (JUGGER / hardened_carapace)
  if ((e.hardenArmor ?? 0) > 0) {
    const pips = Math.min(5, Math.ceil((e.hardenArmor ?? 0) / 8));
    const pipY = by + barH + 3.5;
    for (let i = 0; i < pips; i++) {
      const px = pos.x + (i - (pips - 1) / 2) * 5.8;
      ctx.beginPath();
      ctx.moveTo(px, pipY - 2.3);
      ctx.lineTo(px + 2.3, pipY);
      ctx.lineTo(px, pipY + 2.3);
      ctx.lineTo(px - 2.3, pipY);
      ctx.closePath();
      ctx.fillStyle = '#cbd5e1';
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
  }

  // M3.16: AEGIS active cyan Shield Bar above HP bar (orange outline when pierced by vulnerable)
  const hasShield = (e.shieldHp ?? 0) > 0 && (e.shieldMax ?? 0) > 0;
  if (hasShield) {
    const shRatio = Math.max(0, Math.min(1, (e.shieldHp ?? 0) / Math.max(1, e.shieldMax ?? 1)));
    const sby = by - 4;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.fillRect(bx - 1, sby - 1, barW + 2, 4);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(bx, sby, barW * shRatio, 2.5);
    if ((e.vulnRemaining ?? 0) > 0) {
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(bx - 1, sby - 1, barW + 2, 4.5);
    }
  }

  // Status micro dots above HP/Shield bar
  const dots: string[] = [];
  if (e.freezeRemaining > 0 || e.chillRemaining > 0) dots.push('#38bdf8');
  if (e.poisonStacks.length > 0) dots.push('#22c55e');
  if (e.shockRemaining > 0 || (e.stunRemaining ?? 0) > 0) dots.push('#facc15');
  if ((e.vulnRemaining ?? 0) > 0) dots.push('#fb923c');
  if (e.shatterRemaining > 0) dots.push('#a855f7');
  if (e.burnRemaining > 0) dots.push('#f43f5e');
  if (dots.length > 0) {
    const dotsY = hasShield ? by - 8 : by - 4;
    for (let i = 0; i < dots.length; i++) {
      const dx = pos.x + (i - (dots.length - 1) / 2) * 6;
      ctx.fillStyle = dots[i]!;
      ctx.beginPath();
      ctx.arc(dx, dotsY, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function renderGame(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  tr: BoardTransform,
  interaction: RenderInteraction,
  minimalVisual = false,
): void {
  const { width, height, hexSize } = tr;
  const ys = getTransformYScale(tr);
  const oblique = isObliqueTransform(tr);
  ctx.clearRect(0, 0, width, height);

  const biome = getMapBiomeTheme(state.mapId);
  const isAstrolabe = biome.id.startsWith('spire_act_');

  // Background gradient
  if (isAstrolabe) {
    // Soft vignette only — real twilight cloud-sea image lives on .board-stage behind the canvas
    const vig = ctx.createRadialGradient(width * 0.5, height * 0.48, Math.min(width, height) * 0.28, width * 0.5, height * 0.5, Math.max(width, height) * 0.72);
    vig.addColorStop(0, 'rgba(18, 22, 30, 0.06)');
    vig.addColorStop(1, 'rgba(14, 17, 25, 0.46)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);

    // Crisp antique brass astrolabe rings framing the floating board
    const cx = width * 0.5;
    const cy = height * 0.48;
    const base = Math.min(width, height);
    const r1 = base * 0.41;
    const r2 = base * 0.455;
    const r3 = base * 0.505;
    ctx.save();
    ctx.strokeStyle = `${biome.hexBorderGold}75`;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.arc(cx, cy, r1, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = `${biome.hexBorderGold}38`;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(cx, cy, r1 * 0.965, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = `${biome.hexBorderGold}5c`;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(cx, cy, r2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([7, 9]);
    ctx.strokeStyle = `${biome.hexBorderGold}46`;
    ctx.beginPath();
    ctx.arc(cx, cy, r3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    for (let i = 0; i < 72; i++) {
      const a = (i * Math.PI) / 36;
      const major = i % 6 === 0;
      const mid = i % 3 === 0;
      const inner = major ? r1 * 0.945 : mid ? r1 * 0.972 : r1 * 0.985;
      const outer = major ? r2 * 1.01 : mid ? r1 * 1.032 : r1 * 1.018;
      ctx.strokeStyle = major
        ? `${biome.hexBorderGold}75`
        : mid
          ? `${biome.hexBorderGold}48`
          : `${biome.hexBorderGold}28`;
      ctx.lineWidth = major ? 1.5 : mid ? 1.0 : 0.75;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
      ctx.stroke();
    }
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const px = -sa;
      const py = ca;
      const tipR = r2 * 1.045;
      const baseR = r1 * 0.98;
      const midR = (tipR + baseR) * 0.52;
      const halfW = 4.2;
      ctx.beginPath();
      ctx.moveTo(cx + ca * tipR, cy + sa * tipR);
      ctx.lineTo(cx + ca * midR + px * halfW, cy + sa * midR + py * halfW);
      ctx.lineTo(cx + ca * baseR, cy + sa * baseR);
      ctx.lineTo(cx + ca * midR - px * halfW, cy + sa * midR - py * halfW);
      ctx.closePath();
      ctx.fillStyle = `${biome.hexBorderGold}6b`;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 243, 209, 0.35)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
    ctx.restore();
  } else {
    const bg = ctx.createRadialGradient(width * 0.5, height * 0.45, 40, width * 0.5, height * 0.5, Math.max(width, height) * 0.7);
    bg.addColorStop(0, '#131c31');
    bg.addColorStop(1, '#090d18');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);
  }

  const allHexes = listAllMapHexes(state);
  const orderedHexes = oblique
    ? [...allHexes].sort((a, b) => hexToScreen(a, tr).y - hexToScreen(b, tr).y)
    : allHexes;
  const candidateByKey = new Map(state.candidates.map((c) => [hexKey(c.coord), c]));
  const towerByKey = new Map(state.towers.map((t) => [hexKey(t.coord), t]));

  // Compute placement preview if hovering empty/wall hex during PLACE_5
  let placementPreview: PlacementPreview | null = null;
  if (
    state.phase === 'PLACE_5' &&
    interaction.mode === 'normal' &&
    interaction.hoverHex &&
    state.candidates.length < 5
  ) {
    placementPreview = previewCandidatePlacement(state, interaction.hoverHex);
  }

  // Compute wall demolish preview if in demolish_wall mode
  let demolishPreview: PlacementPreview | null = null;
  if (interaction.mode === 'demolish_wall' && interaction.hoverHex) {
    demolishPreview = previewDemolishWall(state, interaction.hoverHex);
  }

  // Compute attack footprint overlay for selected tower or selected/hovered candidate
  const coverageKeys = new Set<string>();
  const accentKeys = new Set<string>();
  let coverageColor = 'rgba(56, 189, 248, 0.22)';

  const selectedTower = state.towers.find((t) => t.id === state.selectedTowerId) ?? null;
  if (selectedTower) {
    const dirOverride =
      interaction.mode === 'pin_dir' && interaction.hoverDirPreview !== null
        ? interaction.hoverDirPreview
        : selectedTower.pinnedDir;
    const cov = getTowerCoveragePreview(
      state,
      selectedTower.coord,
      selectedTower.color,
      selectedTower.tier,
      dirOverride,
      selectedTower.pinnedHex,
      selectedTower.ruleCoreIds,
      getTowerSameColorCount(selectedTower),
      selectedTower.awakeningId,
    );
    for (const h of cov.hexes) coverageKeys.add(hexKey(h));
    if (cov.accentHexes) for (const h of cov.accentHexes) accentKeys.add(hexKey(h));
    coverageColor = `${GEM_SPECS[selectedTower.color].hexFill}33`;
  } else if (state.selectedCandidateIndex !== null) {
    const cand = state.candidates[state.selectedCandidateIndex];
    if (cand) {
      const merge = getMergeOutcome(state, cand.index);
      const cov = getTowerCoveragePreview(state, cand.coord, cand.color, merge.mergedTier, null, null, [], 0);
      for (const h of cov.hexes) coverageKeys.add(hexKey(h));
      coverageColor = `${GEM_SPECS[cand.color].hexFill}2e`;
    }
  }

  // Compute restored ancient prism 2-hex aura keys
  const prismAuraKeys = new Set<string>();
  for (const pr of state.map.ancientPrisms ?? []) {
    if (state.restoredPrisms.includes(hexKey(pr))) {
      for (const h of hexDisk(pr, 2, state.map.cols, state.map.rows)) {
        if (state.tiles[hexKey(h)] !== 'void') {
          prismAuraKeys.add(hexKey(h));
        }
      }
    }
  }

  // 1. Draw base hex tiles + interactive terrains & landmarks
  const canInteractLandmark = state.phase === 'PLACE_5' || state.phase === 'PREP';
  const slabDepth = oblique ? Math.max(3, hexSize * VISUAL_ELEVATIONS.groundSlabDepth) : 0;
  const wallLift = oblique ? elevationOffsetPx(tr, VISUAL_ELEVATIONS.wallHeight) : 0;
  const plateauLiftPx = oblique ? elevationOffsetPx(tr, VISUAL_ELEVATIONS.plateauHeight) : 0;
  const enemyHexKeys = new Set<string>();
  for (const e of state.enemies) {
    enemyHexKeys.add(hexKey(e.currentHex));
  }
  const checkpointOrderByKey = new Map<string, number>();
  state.map.checkpoints.forEach((cp, idx) => checkpointOrderByKey.set(hexKey(cp), idx + 1));

  for (const h of orderedHexes) {
    const k = hexKey(h);
    const kind = state.tiles[k] ?? 'empty';
    const tKind = state.terrain[k];
    const { x, y } = hexToScreen(h, tr);
    const isPlateau = (state.elevation?.[k] ?? 0) >= 1;

    if (oblique && kind !== 'chasm') {
      drawQuadFaces2D(
        ctx,
        getHexFrontFaces(x, y, hexSize * 0.96, ys, slabDepth),
        '#1e293b',
        '#0f172a',
        'rgba(148, 163, 184, 0.24)',
      );
    }

    const isExtrudedBlock =
      oblique && (kind === 'wall' || kind === 'rock' || kind === 'ember_crucible' || kind === 'arc_pylon');
    const topY = isPlateau ? y + plateauLiftPx : isExtrudedBlock ? y + wallLift : y;

    if (isPlateau && oblique) {
      const cliffDepth = Math.max(6, -plateauLiftPx);
      drawQuadFaces2D(
        ctx,
        getHexFrontFaces(x, topY, hexSize * 0.95, ys, cliffDepth),
        '#785a3a',
        '#453220',
        'rgba(245, 158, 11, 0.48)',
      );
    } else if (isExtrudedBlock) {
      const wallDepth = Math.max(4, -wallLift);
      drawQuadFaces2D(
        ctx,
        getHexFrontFaces(x, topY, hexSize * 0.95, ys, wallDepth),
        kind === 'ember_crucible'
          ? '#5c2614'
          : kind === 'arc_pylon'
            ? '#524022'
            : kind === 'rock'
              ? '#334155'
              : '#4a443b',
        kind === 'ember_crucible'
          ? '#2f1108'
          : kind === 'arc_pylon'
            ? '#261d0f'
            : kind === 'rock'
              ? '#0f172a'
              : '#26211c',
        kind === 'ember_crucible'
          ? 'rgba(217, 119, 6, 0.72)'
          : kind === 'arc_pylon'
            ? 'rgba(220, 185, 115, 0.72)'
            : 'rgba(201, 168, 100, 0.42)',
      );
    }

    drawHexPolygon(ctx, x, topY, hexSize * 0.96, ys);
    if (isPlateau) {
      ctx.fillStyle = kind === 'tower' ? '#4d3a27' : '#5c4632';
      ctx.strokeStyle = '#f59e0b';
    } else if (kind === 'chasm') {
      ctx.fillStyle = '#030712';
      ctx.strokeStyle = '#4338ca';
    } else if (kind === 'mine') {
      ctx.fillStyle = '#064e3b';
      ctx.strokeStyle = canInteractLandmark && state.gold >= EXCAVATE_MINE_COST ? '#34d399' : '#059669';
    } else if (kind === 'ancient_prism') {
      const restored = state.restoredPrisms.includes(k);
      ctx.fillStyle = restored ? '#3b0764' : '#1e1b4b';
      ctx.strokeStyle = restored
        ? '#e879f9'
        : canInteractLandmark && state.gold >= RESTORE_PRISM_COST
          ? '#d946ef'
          : '#6366f1';
    } else if (kind === 'ember_crucible') {
      ctx.fillStyle = '#3b0f0a';
      ctx.strokeStyle = '#d97706';
    } else if (kind === 'arc_pylon') {
      ctx.fillStyle = '#2b1d07';
      ctx.strokeStyle = '#dcb973';
    } else if (kind === 'rock') {
      ctx.fillStyle = isAstrolabe ? biome.rockTop : '#1e293b';
      ctx.strokeStyle = isAstrolabe ? biome.wallEdge : '#334155';
    } else if (kind === 'wall') {
      ctx.fillStyle = isAstrolabe ? '#524c43' : '#334155';
      ctx.strokeStyle = isAstrolabe ? '#dcb973' : '#64748b';
    } else if (kind === 'start') {
      ctx.fillStyle = isAstrolabe ? '#3f261f' : '#064e3b';
      ctx.strokeStyle = isAstrolabe ? '#e07a5f' : '#34d399';
    } else if (kind === 'checkpoint') {
      ctx.fillStyle = isAstrolabe ? '#3b2e16' : '#422006';
      ctx.strokeStyle = isAstrolabe ? '#e6c87a' : '#f59e0b';
    } else if (kind === 'goal') {
      ctx.fillStyle = isAstrolabe ? '#3e3015' : '#4c0519';
      ctx.strokeStyle = isAstrolabe ? '#f4d58d' : '#f43f5e';
    } else if (kind === 'tower') {
      ctx.fillStyle = isAstrolabe ? biome.hexBevelDark : '#172554';
      ctx.strokeStyle = isAstrolabe ? biome.hexBorderGold : '#3b82f6';
    } else if (tKind === 'lava') {
      ctx.fillStyle = '#451a03';
      ctx.strokeStyle = '#f97316';
    } else if (tKind === 'mire') {
      ctx.fillStyle = '#2e1065';
      ctx.strokeStyle = '#8b5cf6';
    } else if (tKind === 'ice_slide') {
      ctx.fillStyle = '#0c4a6e';
      ctx.strokeStyle = '#38bdf8';
    } else if (tKind === 'warp_a') {
      ctx.fillStyle = '#083344';
      ctx.strokeStyle = '#22d3ee';
    } else if (tKind === 'warp_b') {
      ctx.fillStyle = '#3b0764';
      ctx.strokeStyle = '#c084fc';
    } else if (tKind === 'vein') {
      ctx.fillStyle = '#06332c';
      ctx.strokeStyle = '#10b981';
    } else {
      ctx.fillStyle = isAstrolabe ? biome.hexFill : '#0f172a';
      ctx.strokeStyle = isAstrolabe ? `${biome.hexBorderGold}4d` : '#1e293b';
    }
    ctx.lineWidth =
      kind === 'start' ||
      kind === 'checkpoint' ||
      kind === 'goal' ||
      kind === 'mine' ||
      kind === 'ancient_prism'
        ? 2.1
        : tKind
          ? 1.5
          : 1.1;
    ctx.fill();
    ctx.stroke();

    // Inner bevel for plateaus, walls & natural rocks
    if (isPlateau) {
      drawHexPolygon(ctx, x, topY, hexSize * 0.72, ys);
      ctx.fillStyle = kind === 'tower' ? '#3b2c1e' : '#75593e';
      ctx.fill();
      ctx.strokeStyle = kind === 'tower' ? 'rgba(252, 211, 77, 0.25)' : 'rgba(252, 211, 77, 0.45)';
      ctx.lineWidth = 1.0;
      ctx.stroke();
    } else if (kind === 'wall' || kind === 'rock') {
      drawHexPolygon(ctx, x, topY, hexSize * 0.66, ys);
      ctx.fillStyle = kind === 'rock' ? '#0f172a' : '#475569';
      ctx.fill();
    } else if (kind === 'chasm') {
      if (oblique) {
        const chasmDepth = Math.max(4, hexSize * Math.abs(VISUAL_ELEVATIONS.chasmDepth));
        drawQuadFaces2D(
          ctx,
          getChasmInnerFaces(x, y, hexSize * 0.94, ys, chasmDepth),
          '#1e1b4b',
          '#0f172a',
          'rgba(99, 102, 241, 0.35)',
        );
      }
      drawHexPolygon(ctx, x, y, hexSize * 0.62, ys);
      ctx.fillStyle = '#02040a';
      ctx.fill();
      ctx.strokeStyle = 'rgba(99, 102, 241, 0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();
    } else if (kind === 'mine') {
      drawHexPolygon(ctx, x, y, hexSize * 0.54, ys);
      ctx.fillStyle = 'rgba(52, 211, 153, 0.26)';
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.font = `700 ${Math.max(9, Math.round(hexSize * 0.34))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`⛏${EXCAVATE_MINE_COST}`, x, y);
    } else if (kind === 'ancient_prism') {
      const restored = state.restoredPrisms.includes(k);
      drawHexPolygon(ctx, x, y, hexSize * 0.54, ys);
      ctx.fillStyle = restored ? 'rgba(232, 121, 249, 0.36)' : 'rgba(129, 140, 248, 0.18)';
      ctx.fill();
      ctx.fillStyle = restored ? '#fdf4ff' : '#e0e7ff';
      ctx.font = `700 ${Math.max(9, Math.round(hexSize * 0.36))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(restored ? '✦' : `◇${RESTORE_PRISM_COST}`, x, y);
      if (restored && state.schoolId === 'prism_lens') {
        const dIdx = state.prismDirs?.[k];
        const isExplicit = dIdx !== undefined;
        const dirVec = HEX_DIRS[isExplicit ? dIdx : 0]!;
        const target = hexToScreen({ q: h.q + dirVec.q, r: h.r + dirVec.r }, tr);
        const angle = Math.atan2(target.y - y, target.x - x);
        const tipDist = hexSize * 0.86;
        const baseDist = hexSize * 0.56;
        const side = hexSize * 0.2;
        const tx = x + Math.cos(angle) * tipDist;
        const ty = y + Math.sin(angle) * tipDist;
        const bx = x + Math.cos(angle) * baseDist;
        const by = y + Math.sin(angle) * baseDist;
        const nx = -Math.sin(angle);
        const ny = Math.cos(angle);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(bx + nx * side, by + ny * side);
        ctx.lineTo(bx - nx * side, by - ny * side);
        ctx.closePath();
        ctx.fillStyle = isExplicit ? '#38bdf8' : 'rgba(125, 211, 252, 0.45)';
        ctx.fill();
        ctx.strokeStyle = isExplicit ? '#e0f2fe' : 'rgba(224, 242, 254, 0.45)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.restore();
      }
    }

    // Terrain ground overlays (classic maps: restrained so towers & enemies stay foreground)
    if (tKind === 'vein') {
      drawHexPolygon(ctx, x, y, hexSize * 0.86, ys);
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.42)';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      if (kind === 'empty') {
        const r = hexSize * 0.18;
        ctx.fillStyle = 'rgba(52, 211, 153, 0.38)';
        ctx.beginPath();
        ctx.moveTo(x, y - r * ys);
        ctx.lineTo(x + r, y);
        ctx.lineTo(x, y + r * ys);
        ctx.lineTo(x - r, y);
        ctx.closePath();
        ctx.fill();
      }
    } else if (tKind === 'lava') {
      const glow = 0.55 + 0.25 * Math.sin(state.simTime * 4 + h.q);
      drawHexPolygon(ctx, x, y, hexSize * 0.62, ys);
      ctx.fillStyle = `rgba(249, 115, 22, ${glow * 0.48})`;
      ctx.fill();
    } else if (tKind === 'mire') {
      ctx.beginPath();
      ctx.ellipse(x, y, hexSize * 0.46, hexSize * 0.46 * ys, 0, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(167, 139, 250, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    } else if (tKind === 'ice_slide') {
      ctx.beginPath();
      ctx.moveTo(x - hexSize * 0.35, y - hexSize * 0.2 * ys);
      ctx.lineTo(x + hexSize * 0.35, y + hexSize * 0.2 * ys);
      ctx.moveTo(x - hexSize * 0.2, y - hexSize * 0.35 * ys);
      ctx.lineTo(x + hexSize * 0.2, y + hexSize * 0.35 * ys);
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.55)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    } else if (tKind === 'warp_a' || tKind === 'warp_b') {
      const col = tKind === 'warp_a' ? '#22d3ee' : '#c084fc';
      ctx.beginPath();
      ctx.ellipse(x, y, hexSize * 0.58, hexSize * 0.58 * ys, 0, 0, Math.PI * 2);
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.font = `700 ${Math.max(9, Math.round(hexSize * 0.38))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tKind === 'warp_a' ? '🌀A' : '🌀B', x, y);
    }

    // Restored Ancient Prism 2-hex aura tint
    if (prismAuraKeys.has(k) && kind !== 'ancient_prism') {
      drawHexPolygon(ctx, x, topY, hexSize * 0.88, ys);
      ctx.fillStyle = 'rgba(232, 121, 249, 0.08)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(232, 121, 249, 0.26)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Pulse player-built walls when in demolish_wall mode
    if (interaction.mode === 'demolish_wall' && kind === 'wall' && !candidateByKey.has(k)) {
      const pulse = 0.85 + 0.08 * Math.sin(state.simTime * 8);
      drawHexPolygon(ctx, x, topY, hexSize * pulse, ys);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }

    // Coverage highlight
    if (coverageKeys.has(k)) {
      drawHexPolygon(ctx, x, topY, hexSize * 0.9, ys);
      ctx.fillStyle = coverageColor;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    if (accentKeys.has(k)) {
      drawHexPolygon(ctx, x, topY, hexSize * 0.88, ys);
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }

    // Runic Floor Slate raised 2.5D carved brass plaque & rune badge (glows when stepped on or pulse-ready!)
    const slateId = state.slates?.[k];
    if (slateId) {
      const sMeta = RUNIC_SLATE_META[slateId];
      const sr = hexSize * 0.78;
      const sDepth = oblique ? Math.max(3.5, hexSize * 0.14) : 2;
      const sTopY = oblique ? topY - sDepth : topY;
      const pulseReady =
        (slateId === 'slate_repulse' || slateId === 'slate_vortex') &&
        state.phase === 'COMBAT' &&
        (state.slatePulseTimers?.[k] ?? 0) <= 0.15;
      const slateActive = enemyHexKeys.has(k) || pulseReady;
      const slatePulse = 0.55 + 0.45 * Math.sin(state.simTime * 8.5);

      if (slateActive) {
        drawHexPolygon(ctx, x, topY, sr * (1.14 + slatePulse * 0.08), ys);
        ctx.fillStyle = sMeta.color;
        ctx.globalAlpha = 0.22 + slatePulse * 0.16;
        ctx.fill();
        ctx.globalAlpha = 0.72 + slatePulse * 0.25;
        ctx.strokeStyle = sMeta.color;
        ctx.lineWidth = 2.0;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      drawHexPolygon(ctx, x, topY + (oblique ? 2.0 : 1.5), sr * 1.03, ys);
      ctx.fillStyle = 'rgba(2, 6, 23, 0.46)';
      ctx.fill();

      if (oblique) {
        drawQuadFaces2D(
          ctx,
          getHexFrontFaces(x, sTopY, sr, ys, sDepth),
          '#4b4338',
          '#26211a',
          slateActive ? sMeta.color : 'rgba(220, 185, 115, 0.55)',
        );
      }

      drawHexPolygon(ctx, x, sTopY, sr, ys);
      ctx.fillStyle = slateActive ? 'rgba(59, 51, 40, 0.96)' : 'rgba(47, 41, 34, 0.95)';
      ctx.fill();
      ctx.strokeStyle = slateActive ? '#fff3d1' : 'rgba(220, 185, 115, 0.85)';
      ctx.lineWidth = slateActive ? 1.8 : 1.3;
      ctx.stroke();

      drawHexPolygon(ctx, x, sTopY, sr * 0.86, ys);
      ctx.fillStyle = sMeta.color;
      ctx.globalAlpha = slateActive ? 0.44 + slatePulse * 0.18 : 0.22;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = slateActive ? '#fff8e6' : sMeta.color;
      ctx.lineWidth = slateActive ? 2.3 : 1.85;
      ctx.stroke();

      drawHexPolygon(ctx, x, sTopY, sr * 0.7, ys);
      ctx.strokeStyle = slateActive ? 'rgba(255, 243, 209, 0.78)' : 'rgba(255, 243, 209, 0.36)';
      ctx.lineWidth = slateActive ? 1.2 : 0.85;
      ctx.stroke();
      if (sMeta.category === 'altar' && kind === 'tower') {
        drawHexPolygon(ctx, x, sTopY, sr * 1.12, ys);
        ctx.strokeStyle = sMeta.color;
        ctx.globalAlpha = 0.88;
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (kind !== 'tower') {
        ctx.fillStyle = slateActive ? '#ffffff' : '#fff8e6';
        ctx.font = `700 ${Math.max(10, Math.round(hexSize * (slateActive ? 0.46 : 0.42)))}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(sMeta.badge, x, sTopY);
      }
    }

    // Portal labels (compact lower-edge brass pill so enemies & star-gate art stay clear)
    if (kind === 'start' || kind === 'checkpoint' || kind === 'goal') {
      const ringCol =
        kind === 'start'
          ? OBSERVATORY_THEME.startPortal
          : kind === 'checkpoint'
            ? OBSERVATORY_THEME.checkpointGold
            : OBSERVATORY_THEME.goalSanctum;
      drawHexPolygon(ctx, x, y, hexSize * 0.84, ys);
      ctx.strokeStyle = `${ringCol}8c`;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      const spireGates = Boolean(state.spire);
      const cpNum = kind === 'checkpoint' ? checkpointOrderByKey.get(k) : undefined;
      const textVal =
        kind === 'start'
          ? spireGates ? '入口' : '起點'
          : kind === 'goal'
            ? spireGates ? '出口' : '終點'
            : cpNum !== undefined
              ? `★${cpNum}`
              : '★';
      const pillY = y + hexSize * 0.52 * ys;
      const pillW = kind === 'checkpoint' ? Math.max(22, hexSize * 0.54) : Math.max(28, hexSize * 0.72);
      const pillH = Math.max(13, hexSize * 0.34);
      ctx.beginPath();
      ctx.roundRect(x - pillW * 0.5, pillY - pillH * 0.5, pillW, pillH, pillH * 0.5);
      ctx.fillStyle = 'rgba(15, 20, 30, 0.84)';
      ctx.fill();
      ctx.strokeStyle = `${ringCol}d1`;
      ctx.lineWidth = 1.0;
      ctx.stroke();

      ctx.fillStyle = '#fff3d1';
      ctx.font = `700 ${Math.max(8, Math.round(hexSize * 0.27))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(textVal, x, pillY);
    }
  }

  // Subtle dashed tether connecting bidirectional warp portals
  const activeWarp = state.runConfig.unlockedFeatures.includes('ancient_leylines')
    ? state.map.warpPair
    : undefined;
  if (activeWarp) {
    const pa = hexToScreen(activeWarp.a, tr);
    const pb = hexToScreen(activeWarp.b, tr);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.strokeStyle = 'rgba(103, 232, 249, 0.22)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 6]);
    ctx.stroke();
    ctx.restore();
  }

  // 2. Draw active ground hazard zones (Green)
  for (const hz of state.hazards) {
    const { x, y } = hexToScreen(hz.coord, tr);
    const pulse = 0.72 + 0.16 * Math.sin(state.simTime * 8 + hz.id);
    drawHexPolygon(ctx, x, y, hexSize * 0.82 * pulse, ys);
    ctx.fillStyle = 'rgba(34, 197, 94, 0.34)';
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 1.6;
    ctx.fill();
    ctx.stroke();
  }

  // 3. Draw current path (and hovered preview path!), breaking cleanly across warp jumps
  const pathToDraw =
    demolishPreview?.valid && demolishPreview.newPath
      ? demolishPreview.newPath
      : placementPreview?.valid && placementPreview.newPath
        ? placementPreview.newPath
        : state.path;
  if (pathToDraw.length > 1) {
    ctx.save();
    const isPreviewingDemolish = Boolean(demolishPreview?.valid && demolishPreview.deltaSteps !== 0);
    const isPreviewingExtension = Boolean(placementPreview?.valid && placementPreview.deltaSteps > 0);
    const warpJumps: Array<{ a: { x: number; y: number }; b: { x: number; y: number } }> = [];
    ctx.beginPath();
    for (let i = 0; i < pathToDraw.length; i++) {
      const p = hexToScreen(pathToDraw[i]!, tr);
      if (i === 0) {
        ctx.moveTo(p.x, p.y);
      } else if (hexDistance(pathToDraw[i - 1]!, pathToDraw[i]!) > 1) {
        warpJumps.push({ a: hexToScreen(pathToDraw[i - 1]!, tr), b: p });
        ctx.moveTo(p.x, p.y);
      } else {
        ctx.lineTo(p.x, p.y);
      }
    }
    if (isAstrolabe && !isPreviewingDemolish && !isPreviewingExtension) {
      ctx.strokeStyle = `${biome.pathGlow}44`;
      ctx.lineWidth = 9.0;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
    ctx.strokeStyle = isPreviewingDemolish
      ? 'rgba(251, 191, 36, 0.9)'
      : isPreviewingExtension
        ? 'rgba(52, 211, 153, 0.88)'
        : isAstrolabe
          ? `${biome.pathEnd}dc`
          : 'rgba(250, 204, 21, 0.42)';
    ctx.lineWidth = isPreviewingExtension || isPreviewingDemolish ? 3.2 : isAstrolabe ? 2.6 : 2.2;
    ctx.setLineDash([7, 6]);
    ctx.lineDashOffset = -state.simTime * 22;
    ctx.stroke();

    for (const jump of warpJumps) {
      ctx.beginPath();
      ctx.moveTo(jump.a.x, jump.a.y);
      ctx.lineTo(jump.b.x, jump.b.y);
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.85)';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([5, 5]);
      ctx.lineDashOffset = -state.simTime * 36;
      ctx.stroke();
    }
    if (isAstrolabe && !isPreviewingDemolish && !isPreviewingExtension) {
      ctx.setLineDash([]);
      for (let i = 1; i < pathToDraw.length - 1; i++) {
        const prev = pathToDraw[i - 1]!;
        const curr = pathToDraw[i]!;
        const next = pathToDraw[i + 1]!;
        if (hexDistance(prev, curr) > 1 || hexDistance(curr, next) > 1) continue;
        if (curr.q - prev.q === next.q - curr.q && curr.r - prev.r === next.r - curr.r) continue;
        const pt = hexToScreen(curr, tr);
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y - 4.2);
        ctx.lineTo(pt.x + 3.4, pt.y);
        ctx.lineTo(pt.x, pt.y + 4.2);
        ctx.lineTo(pt.x - 3.4, pt.y);
        ctx.closePath();
        ctx.fillStyle = 'rgba(255, 243, 209, 0.85)';
        ctx.fill();
        ctx.strokeStyle = `${biome.pathGlow}e6`;
        ctx.lineWidth = 0.9;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 4. Draw Towers (Y-sorted in 2.5D)
  const orderedTowers = oblique
    ? [...state.towers].sort((a, b) => hexToScreen(a.coord, tr).y - hexToScreen(b.coord, tr).y)
    : state.towers;
  const towerLift = oblique ? elevationOffsetPx(tr, VISUAL_ELEVATIONS.towerBaseHeight) : 0;

  for (const tower of orderedTowers) {
    const { x, y: groundY } = hexToScreen(tower.coord, tr);
    const y = groundY + ((state.elevation?.[hexKey(tower.coord)] ?? 0) >= 1 ? plateauLiftPx : 0);
    const topY = y + towerLift;
    const isSelected = tower.id === state.selectedTowerId;

    ctx.save();
    if (tower.isMirrorEcho) {
      ctx.globalAlpha = 0.68;
    }

    if (oblique) {
      // Ground contact shadow
      ctx.beginPath();
      ctx.ellipse(x, y + hexSize * 0.14 * ys, hexSize * 0.86, hexSize * 0.44 * ys, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(2, 6, 23, 0.5)';
      ctx.fill();

      // Extruded warm basalt + antique brass pedestal
      const pedDepth = Math.max(4, -towerLift);
      drawQuadFaces2D(
        ctx,
        getHexFrontFaces(x, topY, hexSize * 0.78, ys, pedDepth),
        '#4a443b',
        '#26211c',
        'rgba(201, 168, 100, 0.62)',
      );
      drawHexPolygon(ctx, x, topY, hexSize * 0.78, ys);
      ctx.fillStyle = '#332d26';
      ctx.strokeStyle = '#dcb973';
      ctx.lineWidth = 1.4;
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(230, 200, 122, 0.75)';
      ctx.lineWidth = 1.25;
      ctx.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 + Math.PI / 6;
        const dx = Math.cos(a) * hexSize * 0.78;
        const dy = Math.sin(a) * hexSize * 0.78 * ys;
        ctx.beginPath();
        ctx.moveTo(x + dx * 0.84, topY + dy * 0.84);
        ctx.lineTo(x + dx * 0.52, topY + dy * 0.52 - 1.5);
        ctx.stroke();
      }
    }

    if (tower.isMirrorEcho) {
      drawHexPolygon(ctx, x, topY, hexSize * 0.94, ys);
      ctx.strokeStyle = 'rgba(107, 184, 245, 0.85)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    if (interaction.mode === 'socket_target' && getTowerMaxElementSockets(tower, state) > 0) {
      // Pulse valid socket targets!
      const pulse = 0.88 + 0.1 * Math.sin(state.simTime * 10);
      drawHexPolygon(ctx, x, topY, hexSize * pulse, ys);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      ctx.stroke();
    } else if (isSelected) {
      drawHexPolygon(ctx, x, topY, hexSize * 0.97, ys);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }

    const refractSpec = getTowerRefractionVisualSpec(
      tower.color,
      tower.elementSockets.map((s) => s.color),
      tower.tier,
    );
    if (oblique) {
      drawCrystalSpireCanvas2D(ctx, x, topY, hexSize, ys, tower.color, tower.tier, 1, refractSpec);
    } else {
      drawGemCrystal(ctx, x, y, hexSize * 0.78, tower.color, tower.tier, 1, tower.overcharge, refractSpec);
    }
    drawTowerExtras(ctx, tower, x, topY, hexSize * 0.82, state.simTime, ys);
    ctx.restore();
  }

  // 5. Draw Candidate Gems (5-pick-1, Y-sorted in 2.5D)
  const selectedMerge =
    state.selectedCandidateIndex !== null ? getMergeOutcome(state, state.selectedCandidateIndex) : null;
  const orderedCandidates = oblique
    ? [...state.candidates].sort((a, b) => hexToScreen(a.coord, tr).y - hexToScreen(b.coord, tr).y)
    : state.candidates;

  for (const cand of orderedCandidates) {
    const { x, y: groundY } = hexToScreen(cand.coord, tr);
    const y = groundY + ((state.elevation?.[hexKey(cand.coord)] ?? 0) >= 1 ? plateauLiftPx : 0);
    const isSelected = cand.index === state.selectedCandidateIndex;
    const isLocked = Boolean(cand.locked);
    const isMergePartner = Boolean(
      selectedMerge && selectedMerge.didUpgrade && selectedMerge.matchedIndices.includes(cand.index),
    );

    drawHexPolygon(ctx, x, y, hexSize * 0.92, ys);
    ctx.fillStyle = isSelected
      ? 'rgba(250, 204, 21, 0.25)'
      : isLocked
        ? 'rgba(245, 158, 11, 0.22)'
        : 'rgba(148, 163, 184, 0.18)';
    ctx.strokeStyle = isMergePartner ? '#facc15' : isLocked ? '#fbbf24' : isSelected ? '#ffffff' : '#94a3b8';
    ctx.lineWidth = isMergePartner || isSelected || isLocked ? 2.6 : 1.5;
    ctx.fill();
    ctx.stroke();

    if (oblique) {
      drawCrystalSpireCanvas2D(ctx, x, y, hexSize, ys, cand.color, cand.tier, 0.84);
    } else {
      drawGemCrystal(ctx, x, y, hexSize * 0.76, cand.color, cand.tier, 1);
    }

    // Candidate index badge
    ctx.fillStyle = isLocked ? '#fde047' : '#f8fafc';
    ctx.font = `700 10px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(
      isLocked ? `🔒#${cand.index + 1}` : `#${cand.index + 1}`,
      x,
      oblique ? y - hexSize * 0.98 : y - hexSize * 0.62,
    );
  }

  // 6. Draw Hover indicator & Path Delta Badge
  if (interaction.hoverHex) {
    const hk = hexKey(interaction.hoverHex);
    const { x, y } = hexToScreen(interaction.hoverHex, tr);

    if (demolishPreview) {
      if (demolishPreview.valid) {
        drawHexPolygon(ctx, x, y, hexSize * 0.92, ys);
        ctx.fillStyle = 'rgba(245, 158, 11, 0.32)';
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2.6;
        ctx.fill();
        ctx.stroke();

        const deltaTxt =
          demolishPreview.deltaSteps !== 0
            ? ` (${demolishPreview.deltaSteps > 0 ? '+' : ''}${demolishPreview.deltaSteps}格)`
            : '';
        const label = `⛏️ 拆牆 -${WALL_DEMOLISH_COST}G${deltaTxt}`;
        ctx.fillStyle = 'rgba(69, 26, 3, 0.95)';
        ctx.fillRect(x - 56, y - hexSize - 18, 112, 18);
        ctx.fillStyle = '#fde047';
        ctx.font = '700 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, x, y - hexSize - 9);
      }
    } else if (placementPreview) {
      const hoverY = placementPreview.onPlateau ? y + plateauLiftPx : y;
      drawHexPolygon(ctx, x, hoverY, hexSize * 0.92, ys);
      if (placementPreview.valid) {
        if (placementPreview.onExistingWall) {
          ctx.fillStyle = 'rgba(250, 204, 21, 0.24)';
          ctx.strokeStyle = '#facc15';
          ctx.lineWidth = 2.4;
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = 'rgba(66, 32, 6, 0.94)';
          ctx.fillRect(x - 46, y - hexSize - 18, 92, 18);
          ctx.fillStyle = '#fde047';
          ctx.font = '700 11px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('💎 點石成寶', x, y - hexSize - 9);
        } else if (placementPreview.onPlateau) {
          ctx.fillStyle = 'rgba(245, 158, 11, 0.28)';
          ctx.strokeStyle = '#fcd34d';
          ctx.lineWidth = 2.4;
          ctx.fill();
          ctx.stroke();

          const label = '⛰ 高台建塔 (+1射程 +10%傷)';
          ctx.font = '700 11px system-ui, sans-serif';
          const tw = Math.max(150, ctx.measureText(label).width + 16);
          const bx = Math.max(6, Math.min(width - tw - 6, x - tw / 2));
          ctx.fillStyle = 'rgba(69, 26, 3, 0.95)';
          ctx.fillRect(bx, hoverY - hexSize - 18, tw, 18);
          ctx.fillStyle = '#fcd34d';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, bx + tw / 2, hoverY - hexSize - 9);
        } else {
          ctx.fillStyle = 'rgba(52, 211, 153, 0.22)';
          ctx.strokeStyle = '#34d399';
          ctx.lineWidth = 2.2;
          ctx.fill();
          ctx.stroke();

          // Delta badge (synced with PixiRenderer: includes Vein suffix & horizontal clamping)
          const veinSuffix = state.terrain[hk] === 'vein' ? ' · ✨靈脈' : '';
          const label =
            placementPreview.deltaSteps > 0
              ? `+${placementPreview.deltaSteps}格 (+${placementPreview.deltaSeconds.toFixed(1)}s)${veinSuffix}`
              : `+0格${veinSuffix}`;
          ctx.font = '700 11px system-ui, sans-serif';
          const tw = Math.max(92, ctx.measureText(label).width + 16);
          const bx = Math.max(6, Math.min(width - tw - 6, x - tw / 2));
          ctx.fillStyle = 'rgba(6, 78, 59, 0.92)';
          ctx.fillRect(bx, y - hexSize - 18, tw, 18);
          ctx.fillStyle = '#6ee7b7';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, bx + tw / 2, y - hexSize - 9);
        }
      } else if (!candidateByKey.has(hk) && !towerByKey.has(hk)) {
        if (placementPreview.reason === '會封死怪物路徑！') {
          ctx.fillStyle = 'rgba(244, 63, 94, 0.28)';
          ctx.strokeStyle = '#f43f5e';
          ctx.lineWidth = 2.2;
          ctx.fill();
          ctx.stroke();
          ctx.font = '700 11px system-ui, sans-serif';
          const tw = 92;
          const bx = Math.max(6, Math.min(width - tw - 6, x - tw / 2));
          ctx.fillStyle = 'rgba(136, 19, 55, 0.95)';
          ctx.fillRect(bx, y - hexSize - 18, tw, 18);
          ctx.fillStyle = '#fda4af';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('⛔ 封死路徑', bx + tw / 2, y - hexSize - 9);
        } else {
          const tileHint = getTileHoverHint(state, interaction.hoverHex);
          if (tileHint) {
            drawHexPolygon(ctx, x, y, hexSize * 0.92, ys);
            ctx.strokeStyle = tileHint.strokeHex;
            ctx.lineWidth = 2.4;
            ctx.stroke();
            ctx.font = '700 11px system-ui, sans-serif';
            const tw = Math.max(110, ctx.measureText(tileHint.label).width + 16);
            const bx = Math.max(6, Math.min(width - tw - 6, x - tw / 2));
            ctx.fillStyle = tileHint.bgHex;
            ctx.fillRect(bx, y - hexSize - 20, tw, 20);
            ctx.strokeStyle = tileHint.strokeHex;
            ctx.lineWidth = 1.1;
            ctx.strokeRect(bx, y - hexSize - 20, tw, 20);
            ctx.fillStyle = tileHint.textHex;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(tileHint.label, bx + tw / 2, y - hexSize - 10);
          } else {
            ctx.fillStyle = 'rgba(244, 63, 94, 0.28)';
            ctx.strokeStyle = '#f43f5e';
            ctx.lineWidth = 2.2;
            ctx.fill();
            ctx.stroke();
          }
        }
      }
    } else if (interaction.mode === 'pin_hex') {
      const selectedTower = state.towers.find((t) => t.id === state.selectedTowerId);
      const inRange = selectedTower
        ? hexDistance(selectedTower.coord, interaction.hoverHex) <= getTowerEffectiveRange(selectedTower, state)
        : false;
      drawHexPolygon(ctx, x, y, hexSize * 0.92, ys);
      ctx.strokeStyle = inRange ? '#4ade80' : '#f43f5e';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    } else if (interaction.mode === 'move_fixture' && interaction.movingFixtureFrom) {
      const fp = hexToScreen(interaction.movingFixtureFrom, tr);
      drawHexPolygon(ctx, fp.x, fp.y, hexSize * 0.94, ys);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.8;
      ctx.stroke();
      if (!hexEquals(interaction.hoverHex, interaction.movingFixtureFrom)) {
        const prev = canMoveSchoolFixture(state, interaction.movingFixtureFrom, interaction.hoverHex);
        drawHexPolygon(ctx, x, y, hexSize * 0.92, ys);
        ctx.fillStyle = prev.valid ? 'rgba(34, 197, 94, 0.24)' : 'rgba(244, 63, 94, 0.28)';
        ctx.strokeStyle = prev.valid ? '#4ade80' : '#f43f5e';
        ctx.lineWidth = 2.4;
        ctx.fill();
        ctx.stroke();
      }
    } else if (interaction.mode === 'move_slate') {
      if (!interaction.movingSlateFrom) {
        for (const sk of Object.keys(state.slates ?? {})) {
          const [sq, sr] = sk.split(',').map(Number);
          const sp = hexToScreen({ q: sq!, r: sr! }, tr);
          drawHexPolygon(ctx, sp.x, sp.y, hexSize * 0.92, ys);
          ctx.strokeStyle = sk === hk ? '#facc15' : 'rgba(56, 189, 248, 0.78)';
          ctx.lineWidth = sk === hk ? 2.8 : 1.8;
          ctx.stroke();
        }
        if (state.slates?.[hk]) {
          const tip = '點擊選取此石板';
          ctx.font = '700 11px system-ui, sans-serif';
          const tw = Math.max(100, ctx.measureText(tip).width + 16);
          const bx = Math.max(6, Math.min(width - tw - 6, x - tw / 2));
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(bx, y - hexSize - 20, tw, 20);
          ctx.strokeStyle = '#facc15';
          ctx.lineWidth = 1.1;
          ctx.strokeRect(bx, y - hexSize - 20, tw, 20);
          ctx.fillStyle = '#fef08a';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(tip, bx + tw / 2, y - hexSize - 10);
        }
      } else {
        const fp = hexToScreen(interaction.movingSlateFrom, tr);
        drawHexPolygon(ctx, fp.x, fp.y, hexSize * 0.94, ys);
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 2.8;
        ctx.stroke();
        if (!hexEquals(interaction.hoverHex, interaction.movingSlateFrom)) {
          const prev = canMoveSlate(state, interaction.movingSlateFrom, interaction.hoverHex);
          drawHexPolygon(ctx, x, y, hexSize * 0.92, ys);
          ctx.fillStyle = prev.valid ? 'rgba(34, 197, 94, 0.24)' : 'rgba(244, 63, 94, 0.28)';
          ctx.strokeStyle = prev.valid ? '#4ade80' : '#f43f5e';
          ctx.lineWidth = 2.4;
          ctx.fill();
          ctx.stroke();
          const tip = prev.valid ? '免費搬移石板' : (prev.reason ?? '不可搬移至此');
          ctx.font = '700 11px system-ui, sans-serif';
          const tw = Math.max(100, ctx.measureText(tip).width + 16);
          const bx = Math.max(6, Math.min(width - tw - 6, x - tw / 2));
          ctx.fillStyle = prev.valid ? '#064e3b' : '#4c0519';
          ctx.fillRect(bx, y - hexSize - 20, tw, 20);
          ctx.strokeStyle = prev.valid ? '#4ade80' : '#f43f5e';
          ctx.lineWidth = 1.1;
          ctx.strokeRect(bx, y - hexSize - 20, tw, 20);
          ctx.fillStyle = prev.valid ? '#a7f3d0' : '#fecdd3';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(tip, bx + tw / 2, y - hexSize - 10);
        }
      }
    } else if (interaction.mode === 'normal' && !candidateByKey.has(hk) && !towerByKey.has(hk)) {
      const tileHint = getTileHoverHint(state, interaction.hoverHex);
      if (tileHint) {
        drawHexPolygon(ctx, x, y, hexSize * 0.92, ys);
        ctx.strokeStyle = tileHint.strokeHex;
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.font = '700 11px system-ui, sans-serif';
        const tw = Math.max(110, ctx.measureText(tileHint.label).width + 16);
        const bx = Math.max(6, Math.min(width - tw - 6, x - tw / 2));
        ctx.fillStyle = tileHint.bgHex;
        ctx.fillRect(bx, y - hexSize - 20, tw, 20);
        ctx.strokeStyle = tileHint.strokeHex;
        ctx.lineWidth = 1.1;
        ctx.strokeRect(bx, y - hexSize - 20, tw, 20);
        ctx.fillStyle = tileHint.textHex;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tileHint.label, bx + tw / 2, y - hexSize - 10);
      }
    }
  }

  // 7. Draw Enemies (Y-sorted in 2.5D)
  const orderedEnemies = oblique
    ? [...state.enemies].sort((a, b) => a.y - b.y)
    : state.enemies;
  for (const e of orderedEnemies) {
    drawEnemy(ctx, e, tr, state.simTime);
  }

  // 8. Draw Combat VFX
  for (const ev of state.visualEvents) {
    const t = Math.max(0, 1 - ev.age / ev.duration);
    ctx.save();
    ctx.globalAlpha = t;
    if (ev.kind === 'beam' && ev.x2 !== undefined && ev.y2 !== undefined) {
      const p1 = unitToScreen(ev.x1, ev.y1, tr);
      const p2 = unitToScreen(ev.x2, ev.y2, tr);
      if (ev.hexes) {
        for (const h of ev.hexes) {
          const hp = hexToScreen(h, tr);
          drawHexPolygon(ctx, hp.x, hp.y, hexSize * 0.78, ys);
          ctx.fillStyle = ev.color;
          ctx.globalAlpha = t * 0.26;
          ctx.fill();
        }
      }
      ctx.globalAlpha = t;
      ctx.strokeStyle = ev.color;
      ctx.lineWidth = 6 * t + 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2 * t;
      ctx.stroke();
    } else if (ev.kind === 'ring' && ev.hexes) {
      for (const h of ev.hexes) {
        const hp = hexToScreen(h, tr);
        drawHexPolygon(ctx, hp.x, hp.y, hexSize * (0.95 - t * 0.18), ys);
        ctx.fillStyle = ev.color;
        ctx.globalAlpha = t * 0.38;
        ctx.fill();
        ctx.globalAlpha = t * 0.85;
        ctx.strokeStyle = ev.color;
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }
    } else if (ev.kind === 'chain' && ev.points && ev.points.length >= 2) {
      ctx.strokeStyle = ev.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let i = 0; i < ev.points.length; i++) {
        const sp = unitToScreen(ev.points[i]!.x, ev.points[i]!.y, tr);
        if (i === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      }
      ctx.stroke();
    } else if (ev.kind === 'sniper' && ev.x2 !== undefined && ev.y2 !== undefined) {
      const p1 = unitToScreen(ev.x1, ev.y1, tr);
      const p2 = unitToScreen(ev.x2, ev.y2, tr);
      ctx.strokeStyle = ev.color;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    } else if (ev.kind === 'burst') {
      const p1 = unitToScreen(ev.x1, ev.y1, tr);
      ctx.strokeStyle = ev.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(p1.x, p1.y, hexSize * (1.8 - t * 1.3), hexSize * (1.8 - t * 1.3) * ys, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if ((ev.kind === 'float_text' || ev.kind === 'phase_dmg') && ev.text && !minimalVisual) {
      const p1 = unitToScreen(ev.x1, ev.y1, tr);
      ctx.fillStyle = ev.color;
      ctx.font = '800 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(ev.text, p1.x, p1.y - (1 - t) * 24);
    }
    ctx.restore();
  }
}

export class Canvas2DRenderer implements GameRenderer {
  readonly kind = 'canvas2d' as const;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private baseTransform: BoardTransform;
  private camera: CameraState = { ...DEFAULT_CAMERA };
  private viewMode: ViewMode = '2.5d';
  private minimalVisual = false;
  private transform: BoardTransform;

  constructor(canvas: HTMLCanvasElement, initialState: GameState) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to acquire 2D rendering context');
    }
    this.ctx = ctx;
    this.baseTransform = computeBoardTransform(initialState, 800, 600, this.viewMode);
    this.transform = this.baseTransform;
  }

  resize(state: GameState): BoardTransform {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    this.canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.baseTransform = computeBoardTransform(state, rect.width, rect.height, this.viewMode);
    this.camera = clampCamera(this.baseTransform, this.camera);
    this.transform = applyCameraToTransform(this.baseTransform, this.camera);
    return this.transform;
  }

  getTransform(): BoardTransform {
    return this.transform;
  }

  getBaseTransform(): BoardTransform {
    return this.baseTransform;
  }

  getCamera(): CameraState {
    return { ...this.camera };
  }

  setCamera(camera: CameraState): BoardTransform {
    this.camera = clampCamera(this.baseTransform, camera);
    this.transform = applyCameraToTransform(this.baseTransform, this.camera);
    return this.transform;
  }

  getViewMode(): ViewMode {
    return this.viewMode;
  }

  setViewMode(mode: ViewMode, state: GameState): BoardTransform {
    if (this.viewMode === mode) return this.transform;
    this.viewMode = mode;
    const w = this.baseTransform.width || 800;
    const h = this.baseTransform.height || 600;
    this.baseTransform = computeBoardTransform(state, w, h, this.viewMode);
    this.camera = clampCamera(this.baseTransform, this.camera);
    this.transform = applyCameraToTransform(this.baseTransform, this.camera);
    return this.transform;
  }

  setScreenShakeEnabled(_enabled: boolean): void {
    // Canvas2D fallback keeps static framing
  }

  setMinimalVisual(enabled: boolean): void {
    this.minimalVisual = enabled;
  }

  getLastShakeOffset(): { x: number; y: number } {
    return { x: 0, y: 0 };
  }

  render(state: GameState, interaction: RenderInteraction): void {
    renderGame(this.ctx, state, this.transform, interaction, this.minimalVisual);
  }

  dispose(): void {
    // Canvas2D requires no explicit GPU teardown
  }
}

