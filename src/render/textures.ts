import { Texture, VERSION as PIXI_VERSION } from 'pixi.js';
import type { GemColor, GemTier } from '../core/types';
import {
  GEM_VISUAL_SPECS,
  OBSERVATORY_THEME,
  REFRACTION_VISUAL_SPECS,
  TIER_VISUAL_PROGRESSION,
  type ActiveRefractionFormId,
  type MapBiomeTheme,
} from './theme';

export const PIXI_ENGINE_VERSION = PIXI_VERSION;

export type HexTileTextureKind =
  | 'tile_hex_empty'
  | 'tile_hex_wall'
  | 'tile_hex_rock'
  | 'tile_hex_start'
  | 'tile_hex_checkpoint'
  | 'tile_hex_goal';

export type VfxSpriteTextureKind =
  | 'vfx_glow_soft'
  | 'vfx_spark_diamond'
  | 'vfx_ring_shockwave'
  | 'vfx_hex_poison_rune'
  | 'vfx_frost_shard'
  | 'vfx_crit_starburst';

export interface PixiTextureBank {
  gems: Record<GemColor, Record<GemTier, Texture>>;
  refractionGems: Record<ActiveRefractionFormId, Record<GemTier, Texture>>;
  vfx: Record<VfxSpriteTextureKind, Texture>;
  tiles: Record<HexTileTextureKind, Texture>;
  dispose(): void;
}

const GEM_COLORS: GemColor[] = ['red', 'blue', 'yellow', 'green', 'purple'];
const REFRACTION_FORM_IDS: ActiveRefractionFormId[] = [
  'orange_flare',
  'green_blight',
  'purple_shatter',
  'white_prism',
];
const GEM_TIERS: GemTier[] = [1, 2, 3, 4, 5, 6, 7];

function createOffscreenCanvas(size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

function tracePolygon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  sides: number,
  rotationOffset = -Math.PI / 2,
): void {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const angle = rotationOffset + (i * Math.PI * 2) / sides;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const r = Number.parseInt(clean.slice(0, 2), 16) || 0;
  const g = Number.parseInt(clean.slice(2, 4), 16) || 0;
  const b = Number.parseInt(clean.slice(4, 6), 16) || 0;
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
}

interface FacetedGemSpec {
  coreHex: string;
  highlightHex: string;
  midHex: string;
  deepHex: string;
  glowHex: string;
  pedestalTrimHex: string;
  facetSides: number;
}

function drawFacetedGemCanvas(spec: FacetedGemSpec, tier: GemTier, size = 128): HTMLCanvasElement {
  const canvas = createOffscreenCanvas(size);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const prog = TIER_VISUAL_PROGRESSION[tier];
  const cx = size / 2;
  const cy = size / 2;
  const baseRadius = size * 0.42;

  // 1. Soft radial bloom halo scaled by TIER_VISUAL_PROGRESSION[tier].glowAlpha
  const halo = ctx.createRadialGradient(cx, cy, size * 0.06, cx, cy, size * 0.49);
  halo.addColorStop(0, hexToRgba(spec.glowHex, prog.glowAlpha));
  halo.addColorStop(0.55, hexToRgba(spec.midHex, prog.glowAlpha * 0.42));
  halo.addColorStop(1, hexToRgba(spec.midHex, 0));
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  // 2. Hexagonal forged obsidian pedestal with champagne-gold hairline trim
  tracePolygon(ctx, cx, cy, baseRadius, 6, Math.PI / 6);
  const pedGrad = ctx.createLinearGradient(cx, cy - baseRadius, cx, cy + baseRadius);
  pedGrad.addColorStop(0, '#1e293b');
  pedGrad.addColorStop(0.5, '#0f172a');
  pedGrad.addColorStop(1, '#050814');
  ctx.fillStyle = pedGrad;
  ctx.fill();
  ctx.lineWidth = prog.hasGoldHalo ? 3 : 2;
  ctx.strokeStyle = prog.hasGoldHalo ? OBSERVATORY_THEME.champagneBright : OBSERVATORY_THEME.champagneGold;
  ctx.stroke();

  // Inner pedestal bezel
  tracePolygon(ctx, cx, cy, baseRadius * 0.82, 6, Math.PI / 6);
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = `${spec.pedestalTrimHex}99`;
  ctx.stroke();

  // 3. T5+ orbital arcane ring
  if (prog.hasOrbitalRing) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, baseRadius * 0.91, 0, Math.PI * 2);
    ctx.setLineDash(prog.hasPrismCrown ? [7, 4] : [10, 6]);
    ctx.lineWidth = prog.hasPrismCrown ? 2.2 : 1.6;
    ctx.strokeStyle = prog.hasPrismCrown ? OBSERVATORY_THEME.champagneBright : spec.highlightHex;
    ctx.stroke();
    ctx.restore();
  }

  // 4. Faceted crystal body (progressive scale + multi-ring facets driven by prog.facetRings)
  const crystalR = baseRadius * 0.68 * prog.crystalScale;
  const sides = spec.facetSides;
  const rot = sides === 4 ? -Math.PI / 2 : -Math.PI / 2 + Math.PI / sides;

  tracePolygon(ctx, cx, cy, crystalR, sides, rot);
  const bodyGrad = ctx.createLinearGradient(cx - crystalR, cy - crystalR, cx + crystalR, cy + crystalR);
  bodyGrad.addColorStop(0, spec.highlightHex);
  bodyGrad.addColorStop(0.45, spec.midHex);
  bodyGrad.addColorStop(1, spec.deepHex);
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = spec.coreHex;
  ctx.stroke();

  // Facet spokes from inner crown to outer vertices
  const innerR = crystalR * 0.44;
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = `${spec.coreHex}bb`;
  for (let i = 0; i < sides; i++) {
    const a = rot + (i * Math.PI * 2) / sides;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * innerR, cy + Math.sin(a) * innerR);
    ctx.lineTo(cx + Math.cos(a) * crystalR, cy + Math.sin(a) * crystalR);
    ctx.stroke();
  }

  // Progressive concentric intermediate facet rings (T2..T7: facetRings = 2..4)
  for (let ringIdx = 1; ringIdx < prog.facetRings; ringIdx++) {
    const frac = ringIdx / prog.facetRings;
    const ringR = innerR + (crystalR - innerR) * frac;
    const ringRot = rot + (ringIdx % 2 === 1 ? Math.PI / sides : 0);
    tracePolygon(ctx, cx, cy, ringR, sides, ringRot);
    ctx.fillStyle = hexToRgba(spec.highlightHex, 0.08 + frac * 0.08);
    ctx.fill();
    ctx.lineWidth = 1.05;
    ctx.strokeStyle = hexToRgba(spec.coreHex, 0.42 + frac * 0.28);
    ctx.stroke();
  }

  // Inner specular crown table
  tracePolygon(ctx, cx, cy, innerR, sides, rot);
  const coreGrad = ctx.createRadialGradient(
    cx - innerR * 0.25,
    cy - innerR * 0.25,
    1,
    cx,
    cy,
    innerR,
  );
  coreGrad.addColorStop(0, '#ffffff');
  coreGrad.addColorStop(0.6, spec.coreHex);
  coreGrad.addColorStop(1, spec.midHex);
  ctx.fillStyle = coreGrad;
  ctx.fill();
  ctx.strokeStyle = '#ffffffcc';
  ctx.lineWidth = 1;
  ctx.stroke();

  // 5. T6–T7 Prism Crown star spikes
  if (prog.hasPrismCrown) {
    const spikes = tier === 7 ? 8 : 6;
    ctx.strokeStyle = OBSERVATORY_THEME.champagneBright;
    ctx.lineWidth = 1.6;
    for (let i = 0; i < spikes; i++) {
      const a = (i * Math.PI * 2) / spikes;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (crystalR * 0.92), cy + Math.sin(a) * (crystalR * 0.92));
      ctx.lineTo(cx + Math.cos(a) * (crystalR * 1.16), cy + Math.sin(a) * (crystalR * 1.16));
      ctx.stroke();
    }
  }

  // 6. Pedestal socket pips (1 socket for T1-T2, 2 sockets for T3-T7)
  const pipY = cy + baseRadius * 0.72;
  const pipOffsets = prog.hasDoubleSockets ? [-10, 10] : [0];
  for (const dx of pipOffsets) {
    ctx.beginPath();
    ctx.arc(cx + dx, pipY, 3.6, 0, Math.PI * 2);
    ctx.fillStyle = OBSERVATORY_THEME.champagneBright;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#050814';
    ctx.stroke();
  }

  return canvas;
}

/**
 * Deterministically renders one faceted A+C Hybrid gemstone tower texture (128x128).
 */
export function drawGemTextureCanvas(color: GemColor, tier: GemTier, size = 128): HTMLCanvasElement {
  return drawFacetedGemCanvas(GEM_VISUAL_SPECS[color], tier, size);
}

/**
 * Deterministically renders one faceted optical-refraction gemstone tower texture (128x128).
 */
export function drawRefractionGemTextureCanvas(
  formId: ActiveRefractionFormId,
  tier: GemTier,
  size = 128,
): HTMLCanvasElement {
  return drawFacetedGemCanvas(REFRACTION_VISUAL_SPECS[formId], tier, size);
}

/**
 * Deterministically renders one biome-themed hexagonal board tile texture (128x128).
 */
export function drawHexTileCanvas(
  kind: HexTileTextureKind,
  biome: MapBiomeTheme,
  size = 128,
): HTMLCanvasElement {
  const canvas = createOffscreenCanvas(size);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.46;

  tracePolygon(ctx, cx, cy, r, 6, Math.PI / 6);

  const isAstrolabe = biome.id.startsWith('spire_act_');

  if (kind === 'tile_hex_empty') {
    const g = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
    g.addColorStop(0, biome.hexBevelLight);
    g.addColorStop(0.5, biome.hexFill);
    g.addColorStop(1, biome.hexBevelDark);
    ctx.fillStyle = g;
    ctx.fill();

    if (isAstrolabe) {
      // M6.2: carved matte slate grain + subtle stone fissures inside hex clip
      ctx.save();
      tracePolygon(ctx, cx, cy, r * 0.96, 6, Math.PI / 6);
      ctx.clip();
      let seed = 0x51f15e;
      for (let i = 0; i < biome.id.length; i++) seed = (seed * 31 + biome.id.charCodeAt(i)) | 0;
      const rand = (): number => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      // Subtle mineral speckles
      for (let i = 0; i < 42; i++) {
        const px = cx + (rand() - 0.5) * r * 1.9;
        const py = cy + (rand() - 0.5) * r * 1.9;
        const rad = 0.8 + rand() * 2.2;
        ctx.fillStyle = rand() > 0.45 ? 'rgba(255, 244, 218, 0.045)' : 'rgba(8, 10, 14, 0.14)';
        ctx.beginPath();
        ctx.arc(px, py, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      // Subtle chiselled hairline fissure
      ctx.strokeStyle = 'rgba(10, 12, 18, 0.28)';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      const fx = cx - r * 0.34;
      const fy = cy + r * 0.12;
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx + r * 0.18, fy - r * 0.09);
      ctx.lineTo(fx + r * 0.33, fy + r * 0.04);
      ctx.stroke();
      ctx.restore();

      // Inner recessed stone bevel + antique brass hairline inlay + subtle vertex rivets
      tracePolygon(ctx, cx, cy, r * 0.89, 6, Math.PI / 6);
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(255, 236, 196, 0.11)';
      ctx.stroke();

      tracePolygon(ctx, cx, cy, r * 0.83, 6, Math.PI / 6);
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = 'rgba(8, 10, 14, 0.34)';
      ctx.stroke();

      // Subtle brass corner rivets tucked inside each hex vertex
      ctx.fillStyle = `${biome.hexBorderGold}66`;
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 + Math.PI / 6;
        const rx = cx + Math.cos(a) * r * 0.855;
        const ry = cy + Math.sin(a) * r * 0.855;
        ctx.beginPath();
        ctx.arc(rx, ry, 1.35, 0, Math.PI * 2);
        ctx.fill();
      }

      // Faint central compass tick crosshair on matte slate
      ctx.strokeStyle = 'rgba(244, 213, 141, 0.055)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.16, cy);
      ctx.lineTo(cx + r * 0.16, cy);
      ctx.moveTo(cx, cy - r * 0.16);
      ctx.lineTo(cx, cy + r * 0.16);
      ctx.stroke();

      tracePolygon(ctx, cx, cy, r, 6, Math.PI / 6);
      ctx.lineWidth = 2.0;
      ctx.strokeStyle = `${biome.hexBorderGold}99`;
      ctx.stroke();
    } else {
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = `${biome.hexBorderGold}66`;
      ctx.stroke();
    }
  } else if (kind === 'tile_hex_wall') {
    const g = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
    g.addColorStop(0, biome.wallTop);
    g.addColorStop(1, biome.wallSide);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = isAstrolabe ? `${biome.hexBorderGold}aa` : biome.wallEdge;
    ctx.stroke();

    // Raised bevel cap
    tracePolygon(ctx, cx, cy - 3, r * 0.72, 6, Math.PI / 6);
    ctx.fillStyle = isAstrolabe ? 'rgba(24, 27, 35, 0.35)' : `${biome.wallEdge}33`;
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = `${biome.hexBorderGold}99`;
    ctx.stroke();
  } else if (kind === 'tile_hex_rock') {
    ctx.fillStyle = biome.rockTop;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = `${biome.rockAccent}88`;
    ctx.stroke();
    // Natural crystal outcrop facets
    tracePolygon(ctx, cx - 8, cy + 4, r * 0.34, 5, -0.3);
    ctx.fillStyle = `${biome.rockAccent}aa`;
    ctx.fill();
    tracePolygon(ctx, cx + 10, cy - 5, r * 0.26, 5, 0.4);
    ctx.fillStyle = `${biome.rockAccent}dd`;
    ctx.fill();
  } else if (isAstrolabe) {
    const ringColor =
      kind === 'tile_hex_start'
        ? '#e07a5f'
        : kind === 'tile_hex_checkpoint'
          ? '#e6c87a'
          : '#f4d58d';
    const g = ctx.createRadialGradient(cx, cy, r * 0.06, cx, cy, r);
    g.addColorStop(0, `${ringColor}b8`);
    g.addColorStop(0.55, `${biome.hexFill}f2`);
    g.addColorStop(1, biome.hexBevelDark);
    ctx.fillStyle = g;
    ctx.fill();
    // Outer brass bezel frame + inner recessed hex ring
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = ringColor;
    ctx.stroke();
    tracePolygon(ctx, cx, cy, r * 0.87, 6, Math.PI / 6);
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = `${ringColor}88`;
    ctx.stroke();

    if (kind === 'tile_hex_start') {
      // Cracked amber Rift star-gate: concentric rift ring + 8 radial ticks + glowing fissure core
      ctx.strokeStyle = `${ringColor}aa`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.62, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        ctx.strokeStyle = i % 2 === 0 ? '#fde4a6cc' : `${ringColor}88`;
        ctx.lineWidth = i % 2 === 0 ? 1.8 : 1.0;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r * 0.56, cy + Math.sin(a) * r * 0.56);
        ctx.lineTo(cx + Math.cos(a) * r * 0.72, cy + Math.sin(a) * r * 0.72);
        ctx.stroke();
      }

      // Layered jagged rift fissure
      ctx.strokeStyle = 'rgba(224, 122, 95, 0.55)';
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.44, cy - r * 0.28);
      ctx.lineTo(cx - r * 0.1, cy - r * 0.05);
      ctx.lineTo(cx + r * 0.18, cy + r * 0.12);
      ctx.lineTo(cx + r * 0.44, cy + r * 0.3);
      ctx.stroke();

      ctx.strokeStyle = '#fff0d4';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.42, cy - r * 0.26);
      ctx.lineTo(cx - r * 0.1, cy - r * 0.05);
      ctx.lineTo(cx + r * 0.18, cy + r * 0.12);
      ctx.lineTo(cx + r * 0.42, cy + r * 0.28);
      ctx.stroke();
    } else if (kind === 'tile_hex_goal') {
      // Golden Sun-Core Sanctum Compass: double ring + 12 clock ticks + 4-point star
      ctx.strokeStyle = `${ringColor}ee`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.64, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.38, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6;
        const cardinal = i % 3 === 0;
        ctx.strokeStyle = cardinal ? '#fff4d6' : `${ringColor}99`;
        ctx.lineWidth = cardinal ? 2.0 : 1.0;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r * (cardinal ? 0.46 : 0.56), cy + Math.sin(a) * r * (cardinal ? 0.46 : 0.56));
        ctx.lineTo(cx + Math.cos(a) * r * (cardinal ? 0.75 : 0.64), cy + Math.sin(a) * r * (cardinal ? 0.75 : 0.64));
        ctx.stroke();
      }

      // 4-point sanctum compass diamond core
      ctx.fillStyle = '#fff6dc';
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.26);
      ctx.lineTo(cx + r * 0.11, cy);
      ctx.lineTo(cx, cy + r * 0.26);
      ctx.lineTo(cx - r * 0.11, cy);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.26, cy);
      ctx.lineTo(cx, cy - r * 0.11);
      ctx.lineTo(cx + r * 0.26, cy);
      ctx.lineTo(cx, cy + r * 0.11);
      ctx.closePath();
      ctx.fill();
    } else {
      // Checkpoint: hexagram astrolabe ring + central prism diamond
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.54, 0, Math.PI * 2);
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = `${ringColor}dd`;
      ctx.stroke();
      tracePolygon(ctx, cx, cy, r * 0.48, 3, -Math.PI / 2);
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = `${ringColor}aa`;
      ctx.stroke();
      tracePolygon(ctx, cx, cy, r * 0.48, 3, Math.PI / 2);
      ctx.stroke();
      ctx.fillStyle = '#fff3d1';
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.18);
      ctx.lineTo(cx + r * 0.14, cy);
      ctx.lineTo(cx, cy + r * 0.18);
      ctx.lineTo(cx - r * 0.14, cy);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    const ringColor =
      kind === 'tile_hex_start'
        ? OBSERVATORY_THEME.startPortal
        : kind === 'tile_hex_checkpoint'
          ? OBSERVATORY_THEME.checkpointGold
          : OBSERVATORY_THEME.goalSanctum;
    const g = ctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
    g.addColorStop(0, `${ringColor}aa`);
    g.addColorStop(0.6, `${biome.hexFill}ee`);
    g.addColorStop(1, biome.hexBevelDark);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = ringColor;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.46, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = `${ringColor}dd`;
    ctx.stroke();
  }

  return canvas;
}

/**
 * Deterministically renders reusable additive VFX sprite textures (64x64).
 */
export function drawVfxSpriteCanvas(kind: VfxSpriteTextureKind, size = 64): HTMLCanvasElement {
  const canvas = createOffscreenCanvas(size);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const cx = size / 2;
  const cy = size / 2;

  if (kind === 'vfx_glow_soft') {
    const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, size * 0.48);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  } else if (kind === 'vfx_spark_diamond') {
    ctx.beginPath();
    ctx.moveTo(cx, 4);
    ctx.lineTo(cx + 10, cy);
    ctx.lineTo(cx, size - 4);
    ctx.lineTo(cx - 10, cy);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  } else if (kind === 'vfx_ring_shockwave') {
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.4, 0, Math.PI * 2);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.3, 0, Math.PI * 2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.stroke();
  } else if (kind === 'vfx_hex_poison_rune') {
    tracePolygon(ctx, cx, cy, size * 0.42, 6, Math.PI / 6);
    ctx.fillStyle = 'rgba(74, 222, 128, 0.25)';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#4ade80';
    ctx.stroke();
  } else if (kind === 'vfx_frost_shard') {
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 2.4;
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * (size * 0.42), cy + Math.sin(a) * (size * 0.42));
      ctx.stroke();
    }
  } else {
    // vfx_crit_starburst
    const spikes = 8;
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? size * 0.46 : size * 0.16;
      const a = (i * Math.PI) / spikes;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  }

  return canvas;
}

const TILE_KINDS: HexTileTextureKind[] = [
  'tile_hex_empty',
  'tile_hex_wall',
  'tile_hex_rock',
  'tile_hex_start',
  'tile_hex_checkpoint',
  'tile_hex_goal',
];

const VFX_KINDS: VfxSpriteTextureKind[] = [
  'vfx_glow_soft',
  'vfx_spark_diamond',
  'vfx_ring_shockwave',
  'vfx_hex_poison_rune',
  'vfx_frost_shard',
  'vfx_crit_starburst',
];

/**
 * Builds and caches the complete PixiJS v8 TextureBank for a biome theme.
 * Used by PixiRenderer in M3-B; call dispose() when tearing down or changing biomes.
 */
export function buildPixiTextureBank(biome: MapBiomeTheme): PixiTextureBank {
  const allTextures: Texture[] = [];
  const register = (canvas: HTMLCanvasElement): Texture => {
    // skipCache = true prevents ephemeral procedural canvases from polluting Pixi's global Cache
    const tex = Texture.from(canvas, true);
    allTextures.push(tex);
    return tex;
  };

  const gems = {} as Record<GemColor, Record<GemTier, Texture>>;
  for (const color of GEM_COLORS) {
    gems[color] = {} as Record<GemTier, Texture>;
    for (const tier of GEM_TIERS) {
      gems[color][tier] = register(drawGemTextureCanvas(color, tier));
    }
  }

  const refractionGems = {} as Record<ActiveRefractionFormId, Record<GemTier, Texture>>;
  for (const formId of REFRACTION_FORM_IDS) {
    refractionGems[formId] = {} as Record<GemTier, Texture>;
    for (const tier of GEM_TIERS) {
      refractionGems[formId][tier] = register(drawRefractionGemTextureCanvas(formId, tier));
    }
  }

  const tiles = {} as Record<HexTileTextureKind, Texture>;
  for (const kind of TILE_KINDS) {
    tiles[kind] = register(drawHexTileCanvas(kind, biome));
  }

  const vfx = {} as Record<VfxSpriteTextureKind, Texture>;
  for (const kind of VFX_KINDS) {
    vfx[kind] = register(drawVfxSpriteCanvas(kind));
  }

  return {
    gems,
    refractionGems,
    tiles,
    vfx,
    dispose(): void {
      for (const tex of allTextures) {
        tex.destroy(true);
      }
      allTextures.length = 0;
    },
  };
}
