import { Application, Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import { AWAKENINGS_BY_ID, GEM_SPECS } from '../core/data';
import { axialToUnitPixel, HEX_DIRS, hexDisk, hexDistance, hexEquals, hexKey, SQRT3 } from '../core/hex';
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
import type { Enemy, EnemyArchetype, GameState, Tower } from '../core/types';
import {
  Canvas2DRenderer,
  computeBoardTransform,
  hexToScreen,
  unitToScreen,
} from './canvas2d';
import {
  ENEMY_SPRITE_FRAMES,
  loadEnemyAtlasImage,
  loadPixiEnemyTextures,
} from './enemy-sprites';
import {
  deterministicUnitHash,
  GameFeelController,
  MAX_VFX_PARTICLES,
  MAX_VFX_SHOCKWAVES,
} from './game-feel';
import {
  drawArcPylon25D,
  drawChasm25D,
  drawContactShadow25D,
  drawCrystalSpire25D,
  drawEmberCrucible25D,
  drawExtrudedSlate25D,
  drawGroundSlab25D,
  drawPlateau25D,
  drawTerrain25D,
  drawTowerPedestal25D,
  drawWallPillar25D,
} from './pixi-25d';
import {
  elevationOffsetPx,
  getTransformYScale,
  isObliqueTransform,
  VISUAL_ELEVATIONS,
} from './projection';
import {
  applyCameraToTransform,
  clampCamera,
  DEFAULT_CAMERA,
  getTileHoverHint,
  type BoardTransform,
  type CameraState,
  type GameRenderer,
  type RenderInteraction,
  type ViewMode,
} from './renderer';
import {
  buildPixiTextureBank,
  type HexTileTextureKind,
  type PixiTextureBank,
} from './textures';
import {
  ENEMY_VISUAL_SPECS,
  GEM_VISUAL_SPECS,
  getMapBiomeTheme,
  getTowerRefractionVisualSpec,
  hexToPixiColor,
  OBSERVATORY_THEME,
  TIER_VISUAL_PROGRESSION,
  VFX_PALETTE,
  type MapBiomeTheme,
} from './theme';

export interface CreateRendererOptions {
  forceCanvas2D?: boolean;
  testMode?: boolean;
  screenShakeEnabled?: boolean;
}

const FONT_FAMILY = "'Noto Sans CJK TC', 'Noto Sans TC', 'DejaVu Sans', system-ui, sans-serif";

function buildHexPoints(cx: number, cy: number, radius: number, yScale = 1): number[] {
  const pts: number[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i - 30); // pointy-top
    pts.push(cx + radius * Math.cos(angle), cy + radius * Math.sin(angle) * yScale);
  }
  return pts;
}

function buildPolygonPoints(
  cx: number,
  cy: number,
  radius: number,
  sides: number,
  rotation = -Math.PI / 2,
): number[] {
  const pts: number[] = [];
  for (let i = 0; i < sides; i++) {
    const a = rotation + (i * Math.PI * 2) / sides;
    pts.push(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
  }
  return pts;
}

function hslToPixiColor(hDeg: number, sPct: number, lPct: number): number {
  const h = (((hDeg % 360) + 360) % 360) / 360;
  const s = sPct / 100;
  const l = lPct / 100;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t: number): number => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const r = Math.round(hue2rgb(h + 1 / 3) * 255);
  const g = Math.round(hue2rgb(h) * 255);
  const b = Math.round(hue2rgb(h - 1 / 3) * 255);
  return (r << 16) | (g << 8) | b;
}

function mapTileKindToTexture(kind: string): HexTileTextureKind {
  if (kind === 'wall') return 'tile_hex_wall';
  if (kind === 'rock') return 'tile_hex_rock';
  if (kind === 'start') return 'tile_hex_start';
  if (kind === 'checkpoint') return 'tile_hex_checkpoint';
  if (kind === 'goal') return 'tile_hex_goal';
  return 'tile_hex_empty';
}

function drawDashedPoly(
  g: Graphics,
  cx: number,
  cy: number,
  radius: number,
  sides: number,
  color: number,
  width: number,
  alpha: number,
  rotationOffset = Math.PI / 6,
  yScale = 1,
): void {
  for (let i = 0; i < sides; i++) {
    const a1 = rotationOffset + (i * Math.PI * 2) / sides;
    const a2 = rotationOffset + ((i + 1) * Math.PI * 2) / sides;
    const x1 = cx + Math.cos(a1) * radius;
    const y1 = cy + Math.sin(a1) * radius * yScale;
    const x2 = cx + Math.cos(a2) * radius;
    const y2 = cy + Math.sin(a2) * radius * yScale;
    g.moveTo(x1, y1).lineTo(x1 + (x2 - x1) * 0.42, y1 + (y2 - y1) * 0.42);
    g.moveTo(x1 + (x2 - x1) * 0.58, y1 + (y2 - y1) * 0.58).lineTo(x2, y2);
  }
  g.stroke({ width, color, alpha, cap: 'round' });
}

function drawDashedCircle(
  g: Graphics,
  cx: number,
  cy: number,
  radius: number,
  segments: number,
  color: number,
  width: number,
  alpha: number,
  angleOffset = 0,
  yScale = 1,
): void {
  const step = (Math.PI * 2) / segments;
  for (let i = 0; i < segments; i++) {
    const a1 = angleOffset + i * step;
    const a2 = a1 + step * 0.55;
    g.moveTo(cx + Math.cos(a1) * radius, cy + Math.sin(a1) * radius * yScale).lineTo(
      cx + Math.cos(a2) * radius,
      cy + Math.sin(a2) * radius * yScale,
    );
  }
  g.stroke({ width, color, alpha, cap: 'round' });
}

/**
 * Probes WebGL2/WebGL support on a detached canvas so the primary game canvas
 * is never tainted if WebGL is unavailable and Canvas2D fallback is needed.
 */
export function probeWebGLSupport(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const probe = document.createElement('canvas');
    probe.width = 2;
    probe.height = 2;
    const gl = probe.getContext('webgl2') ?? probe.getContext('webgl');
    if (!gl) return false;
    const loseExt = gl.getExtension('WEBGL_lose_context');
    loseExt?.loseContext();
    return true;
  } catch {
    return false;
  }
}

/**
 * PixiJS v8 WebGL2 Renderer implementing the 6-layer A+C Hybrid
 * "Arcane Neon Prism Observatory" Art Bible & Commercial 5-Piece Game Feel.
 */
export class PixiRenderer implements GameRenderer {
  readonly kind = 'pixi' as const;

  private readonly canvas: HTMLCanvasElement;
  private readonly app: Application;
  private readonly feel: GameFeelController;
  private textureBank: PixiTextureBank;
  private readonly enemyTextures: Record<EnemyArchetype, Texture> | null;
  private biome: MapBiomeTheme;
  private baseTransform: BoardTransform;
  private camera: CameraState = { ...DEFAULT_CAMERA };
  private transform: BoardTransform;
  private disposed = false;

  // 6-layer scene graph
  private readonly stageRoot: Container;
  private readonly bgLayer: Container;
  private readonly boardLayer: Container;
  private readonly boardTileLayer: Container;
  private readonly boardLabelLayer: Container;
  private readonly hazardLayer: Container;
  private readonly entityLayer: Container;
  private readonly entityGlowLayer: Container;
  private readonly entitySpriteLayer: Container;
  private readonly entityLabelLayer: Container;
  private readonly vfxLayer: Container;
  private readonly overlayLayer: Container;

  // Reusable Graphics instances (zero per-frame allocations)
  private readonly bgGraphics: Graphics;
  private readonly ambientGraphics: Graphics;
  private readonly boardSlabGraphics: Graphics;
  private readonly boardOverlayGraphics: Graphics;
  private readonly boardWallGraphics: Graphics;
  private readonly pathGlowGraphics: Graphics;
  private readonly pathCoreGraphics: Graphics;
  private readonly entityShadowGraphics: Graphics;
  private readonly entityGraphics: Graphics;
  private readonly vfxAdditiveGraphics: Graphics;
  private readonly vfxCoreGraphics: Graphics;
  private readonly overlayGraphics: Graphics;

  // Reusable Sprite & Text pools
  private readonly tileSpritePool: Sprite[] = [];
  private readonly portalTextPool: Text[] = [];
  private readonly hazardSpritePool: Sprite[] = [];
  private readonly towerGlowPool: Sprite[] = [];
  private readonly towerSpritePool: Sprite[] = [];
  private readonly towerBadgePool: Text[] = [];
  private readonly candSpritePool: Sprite[] = [];
  private readonly candBadgePool: Text[] = [];
  private readonly enemyAuraPool: Sprite[] = [];
  private readonly enemySpritePool: Sprite[] = [];
  private readonly enemyBadgePool: Text[] = [];
  private readonly particleSpritePool: Sprite[] = [];
  private readonly shockwaveSpritePool: Sprite[] = [];
  private readonly floatTextPool: Text[] = [];
  private readonly hoverBadgeText: Text;

  private lastBgWidth = 0;
  private lastBgHeight = 0;
  private lastBgBiomeId = '';
  private viewMode: ViewMode = '2.5d';

  private constructor(
    canvas: HTMLCanvasElement,
    app: Application,
    initialState: GameState,
    enemyTextures: Record<EnemyArchetype, Texture> | null,
    options: { testMode: boolean; screenShakeEnabled: boolean },
  ) {
    this.canvas = canvas;
    this.app = app;
    this.enemyTextures = enemyTextures;
    this.biome = getMapBiomeTheme(initialState.mapId);
    this.textureBank = buildPixiTextureBank(this.biome);
    this.feel = new GameFeelController({
      testMode: options.testMode,
      screenShakeEnabled: options.screenShakeEnabled,
    });
    this.feel.reset(initialState);

    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width || 800));
    const h = Math.max(1, Math.floor(rect.height || 600));
    this.baseTransform = computeBoardTransform(initialState, w, h, this.viewMode);
    this.transform = this.baseTransform;

    // 6-layer hierarchy mounted under stageRoot (for clean screen-shake displacement)
    this.stageRoot = new Container();
    this.bgLayer = new Container();
    this.boardLayer = new Container();
    this.boardTileLayer = new Container();
    this.boardLabelLayer = new Container();
    this.hazardLayer = new Container();
    this.entityLayer = new Container();
    this.entityGlowLayer = new Container();
    this.entitySpriteLayer = new Container();
    this.entitySpriteLayer.sortableChildren = true;
    this.entityLabelLayer = new Container();
    this.vfxLayer = new Container();
    this.overlayLayer = new Container();

    this.stageRoot.addChild(
      this.bgLayer,
      this.boardLayer,
      this.hazardLayer,
      this.entityLayer,
      this.vfxLayer,
      this.overlayLayer,
    );
    this.app.stage.addChild(this.stageRoot);

    // Layer 0: Background starfield + astrolabe arcs + drifting ambient stardust motes
    this.bgGraphics = new Graphics();
    this.ambientGraphics = new Graphics();
    this.ambientGraphics.blendMode = 'add';
    this.bgLayer.addChild(this.bgGraphics, this.ambientGraphics);

    // Layer 1: Floating slab -> tiles -> overlays -> path ribbon -> extruded 3D walls -> portal labels
    this.boardSlabGraphics = new Graphics();
    this.boardOverlayGraphics = new Graphics();
    this.boardWallGraphics = new Graphics();
    this.pathGlowGraphics = new Graphics();
    this.pathGlowGraphics.blendMode = 'add';
    this.pathCoreGraphics = new Graphics();
    this.boardLayer.addChild(
      this.boardSlabGraphics,
      this.boardTileLayer,
      this.boardOverlayGraphics,
      this.pathGlowGraphics,
      this.pathCoreGraphics,
      this.boardWallGraphics,
      this.boardLabelLayer,
    );

    // Layer 3: Ground contact shadows -> under-glow -> Y-sorted gem & enemy sprites -> vector overlays/bars -> crisp text labels
    this.entityShadowGraphics = new Graphics();
    this.entityGraphics = new Graphics();
    this.entityLayer.addChild(
      this.entityShadowGraphics,
      this.entityGlowLayer,
      this.entitySpriteLayer,
      this.entityGraphics,
      this.entityLabelLayer,
    );

    // Layer 4: VFX (additive glow beams + crisp core + pooled particles/shockwaves)
    this.vfxAdditiveGraphics = new Graphics();
    this.vfxAdditiveGraphics.blendMode = 'add';
    this.vfxCoreGraphics = new Graphics();
    this.vfxLayer.addChild(this.vfxAdditiveGraphics, this.vfxCoreGraphics);

    for (let i = 0; i < MAX_VFX_SHOCKWAVES; i++) {
      const sp = new Sprite(this.textureBank.vfx.vfx_ring_shockwave);
      sp.anchor.set(0.5);
      sp.blendMode = 'add';
      sp.visible = false;
      this.vfxLayer.addChild(sp);
      this.shockwaveSpritePool.push(sp);
    }

    for (let i = 0; i < MAX_VFX_PARTICLES; i++) {
      const sp = new Sprite(this.textureBank.vfx.vfx_spark_diamond);
      sp.anchor.set(0.5);
      sp.blendMode = 'add';
      sp.visible = false;
      this.vfxLayer.addChild(sp);
      this.particleSpritePool.push(sp);
    }

    // Layer 5: Hover badges & floating damage numbers
    this.overlayGraphics = new Graphics();
    this.hoverBadgeText = new Text({
      text: '',
      style: {
        fontFamily: FONT_FAMILY,
        fontSize: 11,
        fontWeight: '700',
        fill: '#fde047',
      },
    });
    this.hoverBadgeText.anchor.set(0.5);
    this.hoverBadgeText.visible = false;
    this.overlayLayer.addChild(this.overlayGraphics, this.hoverBadgeText);

    this.rebuildBackground(w, h);
  }

  static async create(
    canvas: HTMLCanvasElement,
    initialState: GameState,
    options: { testMode?: boolean; screenShakeEnabled?: boolean } = {},
  ): Promise<PixiRenderer> {
    const testMode = Boolean(options.testMode);
    const screenShakeEnabled = options.screenShakeEnabled ?? true;
    const biome = getMapBiomeTheme(initialState.mapId);
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width || 800));
    const height = Math.max(1, Math.floor(rect.height || 600));
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    const app = new Application();
    try {
      await app.init({
        canvas,
        width,
        height,
        preference: ['webgl'],
        antialias: true,
        autoDensity: false,
        resolution: dpr,
        backgroundColor: hexToPixiColor(biome.voidTop),
        backgroundAlpha: biome.id.startsWith('spire_act_') ? 0 : 1,
        preserveDrawingBuffer: testMode,
        autoStart: false,
      });
    } catch (err) {
      try {
        app.destroy({ removeView: false });
      } catch {
        // Ignore cleanup failure after unsuccessful init
      }
      throw err;
    }

    const enemyTextures = await loadPixiEnemyTextures();
    return new PixiRenderer(canvas, app, initialState, enemyTextures, {
      testMode,
      screenShakeEnabled,
    });
  }

  private minimalVisual = false;

  setScreenShakeEnabled(enabled: boolean): void {
    this.feel.setScreenShakeEnabled(enabled);
  }

  setMinimalVisual(enabled: boolean): void {
    this.minimalVisual = enabled;
  }

  getLastShakeOffset(): { x: number; y: number } {
    return this.feel.getLastShakeOffset();
  }

  getGameFeelController(): GameFeelController {
    return this.feel;
  }

  resize(state: GameState): BoardTransform {
    if (this.disposed) return this.transform;
    // Ensure CSS flex/100% sizing drives layout dimensions rather than stale inline pixel sizes
    this.canvas.style.width = '';
    this.canvas.style.height = '';
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width || 800));
    const h = Math.max(1, Math.floor(rect.height || 600));
    this.app.renderer.resize(w, h);
    this.baseTransform = computeBoardTransform(state, w, h, this.viewMode);
    this.camera = clampCamera(this.baseTransform, this.camera);
    this.transform = applyCameraToTransform(this.baseTransform, this.camera);
    this.rebuildBackground(w, h);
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

  private ensureBiome(mapId: string): void {
    if (this.biome.id === mapId) return;
    const nextBiome = getMapBiomeTheme(mapId);
    if (nextBiome.id === this.biome.id) return;

    this.biome = nextBiome;
    const oldBank = this.textureBank;
    this.textureBank = buildPixiTextureBank(this.biome);
    this.app.renderer.background.color = hexToPixiColor(this.biome.voidTop);
    this.app.renderer.background.alpha = this.biome.id.startsWith('spire_act_') ? 0 : 1;

    // Rebind pooled sprites to fresh texture bank BEFORE destroying old textures
    for (const sp of this.shockwaveSpritePool) {
      sp.texture = this.textureBank.vfx.vfx_ring_shockwave;
    }
    for (const sp of this.particleSpritePool) {
      sp.texture = this.textureBank.vfx.vfx_spark_diamond;
    }
    for (const sp of this.tileSpritePool) {
      sp.texture = this.textureBank.tiles.tile_hex_empty;
    }
    for (const sp of this.hazardSpritePool) {
      sp.texture = this.textureBank.vfx.vfx_hex_poison_rune;
    }
    for (const sp of this.towerGlowPool) {
      sp.texture = this.textureBank.vfx.vfx_glow_soft;
    }
    for (const sp of this.enemyAuraPool) {
      sp.texture = this.textureBank.vfx.vfx_glow_soft;
    }
    for (const sp of this.towerSpritePool) {
      sp.texture = this.textureBank.gems.red[1];
    }
    for (const sp of this.candSpritePool) {
      sp.texture = this.textureBank.gems.red[1];
    }
    oldBank.dispose();
    this.rebuildBackground(this.transform.width, this.transform.height);
  }

  private rebuildBackground(width: number, height: number): void {
    if (
      this.lastBgWidth === width &&
      this.lastBgHeight === height &&
      this.lastBgBiomeId === this.biome.id
    ) {
      return;
    }
    this.lastBgWidth = width;
    this.lastBgHeight = height;
    this.lastBgBiomeId = this.biome.id;

    const g = this.bgGraphics;
    g.clear();

    const isAstrolabe = this.biome.id.startsWith('spire_act_');
    const cx = width * 0.5;
    const cy = height * 0.48;
    const maxR = Math.max(width, height) * 0.65;

    if (isAstrolabe) {
      // M6.1: keep canvas transparent so real twilight cloud-sea image on .board-stage shows through
      const goldColor = hexToPixiColor(this.biome.hexBorderGold);
      const base = Math.min(width, height);
      const r1 = base * 0.41;
      const r2 = base * 0.455;
      const r3 = base * 0.505;
      g.circle(cx, cy, r1).stroke({ width: 2.0, color: goldColor, alpha: 0.46 });
      g.circle(cx, cy, r1 * 0.965).stroke({ width: 0.9, color: goldColor, alpha: 0.22 });
      g.circle(cx, cy, r2).stroke({ width: 1.3, color: goldColor, alpha: 0.36 });
      drawDashedCircle(g, cx, cy, r3, 60, goldColor, 1.0, 0.28, 0.1);

      // Etched vernier degree ticks (72 fine ticks, 12 major ticks extending to r2)
      for (let i = 0; i < 72; i++) {
        const a = (i * Math.PI) / 36;
        const major = i % 6 === 0;
        const mid = i % 3 === 0;
        const inner = major ? r1 * 0.945 : mid ? r1 * 0.972 : r1 * 0.985;
        const outer = major ? r2 * 1.01 : mid ? r1 * 1.032 : r1 * 1.018;
        g.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner)
          .lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer)
          .stroke({
            width: major ? 1.5 : mid ? 1.0 : 0.75,
            color: goldColor,
            alpha: major ? 0.46 : mid ? 0.28 : 0.16,
          });
      }

      // 4 cardinal brass diamond pointers (N / E / S / W)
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
        g.poly([
          cx + ca * tipR, cy + sa * tipR,
          cx + ca * midR + px * halfW, cy + sa * midR + py * halfW,
          cx + ca * baseR, cy + sa * baseR,
          cx + ca * midR - px * halfW, cy + sa * midR - py * halfW,
        ], true)
          .fill({ color: goldColor, alpha: 0.42 })
          .stroke({ width: 0.8, color: 0xfff3d1, alpha: 0.35 });
      }
      return;
    } else {
      // Deep-space void backdrop (legacy maps)
      g.rect(0, 0, width, height).fill({ color: hexToPixiColor(this.biome.voidTop), alpha: 1 });

      // Layered observatory nebula bloom behind hex board
      g.circle(cx, cy, maxR * 0.85).fill({ color: hexToPixiColor(this.biome.voidBottom), alpha: 0.72 });
      g.circle(cx, cy, maxR * 0.56).fill({ color: hexToPixiColor(this.biome.nebulaTint), alpha: 0.22 });
      g.circle(cx, cy, maxR * 0.34).fill({ color: hexToPixiColor(this.biome.accentPrimary), alpha: 0.07 });

      // Subtle astrolabe geometry rings (champagne gold hairline, never competing with foreground)
      const goldColor = hexToPixiColor(this.biome.hexBorderGold);
      const astrolabeR1 = Math.min(width, height) * 0.42;
      const astrolabeR2 = Math.min(width, height) * 0.52;
      g.circle(cx, cy, astrolabeR1).stroke({ width: 1, color: goldColor, alpha: 0.06 });
      drawDashedCircle(g, cx, cy, astrolabeR2, 36, goldColor, 1, 0.05, 0.15);

      // Cardinal starlight crosshairs
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        g.moveTo(cx + Math.cos(a) * (astrolabeR1 * 0.92), cy + Math.sin(a) * (astrolabeR1 * 0.92))
          .lineTo(cx + Math.cos(a) * (astrolabeR2 * 1.04), cy + Math.sin(a) * (astrolabeR2 * 1.04))
          .stroke({ width: 1, color: goldColor, alpha: 0.05 });
      }
    }

    // Deterministic biome starfield
    const starColor = hexToPixiColor(this.biome.starColor);
    const accentColor = hexToPixiColor(this.biome.accentPrimary);
    let biomeSeed = 1337;
    for (let i = 0; i < this.biome.id.length; i++) {
      biomeSeed = (biomeSeed * 31 + this.biome.id.charCodeAt(i)) | 0;
    }
    const starCount = 40;
    for (let i = 0; i < starCount; i++) {
      const sx = deterministicUnitHash(biomeSeed, i * 4 + 1) * width;
      const sy = deterministicUnitHash(biomeSeed, i * 4 + 2) * height;
      const sr = 0.65 + deterministicUnitHash(biomeSeed, i * 4 + 3) * 1.45;
      const sa = 0.16 + deterministicUnitHash(biomeSeed, i * 4 + 4) * 0.42;
      g.circle(sx, sy, sr).fill({ color: i % 5 === 0 ? accentColor : starColor, alpha: sa });
    }
  }

  private acquireSprite(pool: Sprite[], index: number, parent: Container, texture: Texture): Sprite {
    let sp = pool[index];
    if (!sp) {
      sp = new Sprite(texture);
      sp.anchor.set(0.5);
      parent.addChild(sp);
      pool.push(sp);
    } else if (sp.texture !== texture) {
      sp.texture = texture;
    }
    sp.visible = true;
    return sp;
  }

  private acquireText(
    pool: Text[],
    index: number,
    parent: Container,
    fontSize: number,
    fill = '#f8fafc',
  ): Text {
    let txt = pool[index];
    if (!txt) {
      txt = new Text({
        text: '',
        style: {
          fontFamily: FONT_FAMILY,
          fontSize,
          fontWeight: '800',
          fill,
          stroke: { color: '#050814', width: 2.5 },
        },
      });
      txt.anchor.set(0.5);
      parent.addChild(txt);
      pool.push(txt);
    } else {
      if (txt.style.fontSize !== fontSize) txt.style.fontSize = fontSize;
      if (txt.style.fill !== fill) txt.style.fill = fill;
    }
    txt.visible = true;
    return txt;
  }

  private hideUnused<T extends { visible: boolean }>(pool: T[], usedCount: number): void {
    for (let i = usedCount; i < pool.length; i++) {
      pool[i]!.visible = false;
    }
  }

  private computeEnemyHeading(e: Enemy): number {
    const nextHex = e.path[e.pathIndex];
    if (nextHex) {
      const target = axialToUnitPixel(nextHex);
      const dx = target.x - e.x;
      const dy = target.y - e.y;
      if (dx * dx + dy * dy > 1e-6) {
        return Math.atan2(dy, dx);
      }
    }
    if (e.lastMoveDir >= 0) {
      return (e.lastMoveDir * Math.PI) / 3;
    }
    return 0;
  }

  private drawEnemySilhouette(
    g: Graphics,
    e: Enemy,
    pos: { x: number; y: number },
    baseR: number,
    simTime: number,
    hasSprite = false,
    hpBarYOverride?: number,
  ): void {
    const spec = ENEMY_VISUAL_SPECS[e.archetype];
    const isPrismBoss = e.archetype === 'BOSS_PRISMDEVOURER';
    const baseBodyHex =
      isPrismBoss && spec.phaseColors
        ? spec.phaseColors[e.bossPhase - 1] ?? spec.bodyHex
        : spec.bodyHex;

    const fillHex = e.hitFlash > 0 ? '#ffffff' : e.freezeRemaining > 0 ? VFX_PALETTE.freeze : baseBodyHex;
    const fillColor = hexToPixiColor(fillHex);
    const rimColor = hexToPixiColor(e.hitFlash > 0 ? '#ffffff' : spec.rimHex);
    const coreColor = hexToPixiColor(e.hitFlash > 0 ? '#ffffff' : spec.coreHex);
    const alpha = spec.isTranslucent ? 0.78 : 1;
    const heading = this.computeEnemyHeading(e);
    const cosH = Math.cos(heading);
    const sinH = Math.sin(heading);

    // Herald 2-hex cross-wall aura ring
    if (e.archetype === 'HERALD') {
      const auraR = this.transform.hexSize * 2.0 * SQRT3 * 0.55;
      const auraCol = hexToPixiColor(spec.glowHex);
      if (!this.minimalVisual) {
        g.circle(pos.x, pos.y, auraR).fill({ color: auraCol, alpha: 0.04 });
      }
      drawDashedCircle(g, pos.x, pos.y, auraR, 24, auraCol, 1.2, 0.28, simTime * 0.4);
    }

    // M3.16: JAMMER 2-hex purple tower-slowing jamming field
    if (e.archetype === 'JAMMER') {
      const auraR = this.transform.hexSize * 2.0 * SQRT3 * 0.55;
      if (!this.minimalVisual) {
        g.circle(pos.x, pos.y, auraR).fill({ color: 0xa855f7, alpha: 0.05 });
      }
      drawDashedCircle(g, pos.x, pos.y, auraR, 20, 0xc084fc, 1.3, 0.34, -simTime * 0.6);
    }

    // M3.16: UNSTOPPABLE golden CC-immune rim (single crisp ring)
    if (e.archetype === 'UNSTOPPABLE') {
      g.circle(pos.x, pos.y, baseR * 1.15).stroke({ width: 1.5, color: 0xfacc15, alpha: 0.58 });
    }

    // M3.16: BERSERKER fiery rage glow scaling with aliveTime
    if (e.archetype === 'BERSERKER' && !this.minimalVisual) {
      const rage = Math.min(1, (e.aliveTime ?? 0) / 14);
      if (rage > 0.1) {
        g.circle(pos.x, pos.y, baseR * (1.06 + rage * 0.2)).stroke({
          width: 1.2,
          color: 0xf97316,
          alpha: 0.22 + rage * 0.35,
        });
      }
    }

    // M3.16: HEALER & REGEN emerald-white vitality rim
    if (e.archetype === 'HEALER') {
      g.circle(pos.x, pos.y, baseR * 1.12).stroke({ width: 1.2, color: 0x86efac, alpha: 0.45 });
    } else if (e.archetype === 'REGEN' && e.hp < e.maxHp) {
      g.circle(pos.x, pos.y, baseR * 1.08).stroke({
        width: 1.2,
        color: e.burnRemaining > 0 ? 0xf97316 : 0x34d399,
        alpha: 0.42,
      });
    }

    // M3.16: AEGIS active cyan energy shield dome
    if ((e.shieldHp ?? 0) > 0) {
      g.circle(pos.x, pos.y, baseR * 1.22)
        .fill({ color: 0x38bdf8, alpha: 0.1 })
        .stroke({ width: 1.6, color: 0x7dd3fc, alpha: 0.68 });
    }

    // Charger straight-line speed trail oriented opposite movement heading
    if (e.archetype === 'CHARGER' && e.straightSteps >= 2) {
      const trailCol = hexToPixiColor(spec.glowHex);
      for (let t = 1; t <= 3; t++) {
        const dist = t * baseR * 0.55;
        g.circle(pos.x - cosH * dist, pos.y - sinH * dist, baseR * (0.72 - t * 0.16)).fill({
          color: trailCol,
          alpha: 0.28 - t * 0.07,
        });
      }
    }

    // Swarm deterministic micro-vibration
    let px = pos.x;
    let py = pos.y;
    if (e.archetype === 'SWARM') {
      px += Math.sin(simTime * 22 + e.id * 1.9) * 1.4;
      py += Math.cos(simTime * 19 + e.id * 2.3) * 1.4;
    }

    const rotPt = (lx: number, ly: number): [number, number] => [
      px + lx * cosH - ly * sinH,
      py + lx * sinH + ly * cosH,
    ];

    if (hasSprite) {
      if (e.archetype === 'BOSS_PHASEWEAVER') {
        drawDashedCircle(g, px, py, baseR * 1.25, 12, coreColor, 1.8, 0.78, -simTime * 1.8);
      } else if (e.archetype === 'BOSS_PRISMDEVOURER') {
        const phaseCol = hexToPixiColor(baseBodyHex);
        drawDashedCircle(g, px, py, baseR * 1.32, 18, phaseCol, 2.0, 0.84, simTime * 1.5);
        drawDashedCircle(g, px, py, baseR * 1.52, 12, hexToPixiColor(OBSERVATORY_THEME.champagneBright), 1.4, 0.65, -simTime * 1.1);
      }
      if (e.hitFlash > 0) {
        g.circle(px, py - baseR * 0.15, baseR * 1.05).fill({ color: 0xffffff, alpha: 0.34 });
      }
    } else switch (spec.silhouette) {
      case 'diamond_golem': {
        const pts = buildPolygonPoints(px, py, baseR, 4, -Math.PI / 2);
        g.poly(pts, true).fill({ color: fillColor, alpha }).stroke({ width: 1.8, color: rimColor, alpha });
        const inner = buildPolygonPoints(px, py, baseR * 0.48, 4, -Math.PI / 2);
        g.poly(inner, true).fill({ color: coreColor, alpha: 0.45 });
        break;
      }
      case 'crystal_mite': {
        const [x0, y0] = rotPt(baseR * 1.12, 0);
        const [x1, y1] = rotPt(-baseR * 0.85, -baseR * 0.78);
        const [x2, y2] = rotPt(-baseR * 0.85, baseR * 0.78);
        const [cx, cy] = rotPt(baseR * 0.15, 0);
        g.poly([x0, y0, x1, y1, x2, y2], true)
          .fill({ color: fillColor, alpha })
          .stroke({ width: 1.4, color: rimColor, alpha });
        g.circle(cx, cy, baseR * 0.28).fill({ color: coreColor, alpha: 0.9 });
        break;
      }
      case 'arrow_striker': {
        const [x0, y0] = rotPt(baseR * 1.15, 0);
        const [x1, y1] = rotPt(-baseR * 0.75, -baseR * 0.85);
        const [x2, y2] = rotPt(-baseR * 0.32, 0);
        const [x3, y3] = rotPt(-baseR * 0.75, baseR * 0.85);
        const [cx, cy] = rotPt(baseR * 0.18, 0);
        g.poly([x0, y0, x1, y1, x2, y2, x3, y3], true)
          .fill({ color: fillColor, alpha })
          .stroke({ width: 1.8, color: rimColor, alpha });
        g.circle(cx, cy, baseR * 0.25).fill({ color: coreColor, alpha: 0.92 });
        break;
      }
      case 'hex_bastion': {
        const outer = buildHexPoints(px, py, baseR);
        const inner = buildHexPoints(px, py, baseR * 0.62);
        g.poly(outer, true).fill({ color: fillColor, alpha }).stroke({ width: 2.3, color: rimColor, alpha });
        g.poly(inner, true).fill({ color: 0x0f172a, alpha: 0.65 }).stroke({ width: 1.3, color: coreColor, alpha: 0.9 });
        break;
      }
      case 'spectral_wraith': {
        const outer = buildPolygonPoints(px, py, baseR * 1.05, 4, 0);
        g.poly(outer, true).fill({ color: fillColor, alpha: 0.72 }).stroke({ width: 1.8, color: rimColor, alpha: 0.92 });
        g.circle(px, py, baseR * 0.36).fill({ color: coreColor, alpha: 0.85 });
        break;
      }
      case 'dual_core_slime': {
        const pts = buildPolygonPoints(px, py, baseR, 8, Math.PI / 8);
        g.poly(pts, true).fill({ color: fillColor, alpha: 0.88 }).stroke({ width: 1.8, color: rimColor, alpha });
        const orbitA = simTime * 3.2 + e.id;
        const off = baseR * 0.34;
        g.circle(px + Math.cos(orbitA) * off, py + Math.sin(orbitA) * off, baseR * 0.24).fill({ color: coreColor, alpha: 0.95 });
        g.circle(px - Math.cos(orbitA) * off, py - Math.sin(orbitA) * off, baseR * 0.24).fill({ color: coreColor, alpha: 0.95 });
        break;
      }
      case 'shard_droplet': {
        const pts = buildPolygonPoints(px, py, baseR, 5, -Math.PI / 2);
        g.poly(pts, true).fill({ color: fillColor, alpha }).stroke({ width: 1.4, color: rimColor, alpha });
        break;
      }
      case 'crowned_aura_warden': {
        const outer = buildPolygonPoints(px, py, baseR, 6, -Math.PI / 2);
        g.poly(outer, true).fill({ color: fillColor, alpha }).stroke({ width: 2.2, color: rimColor, alpha });
        // Crown star points
        const star: number[] = [];
        for (let i = 0; i < 10; i++) {
          const a = -Math.PI / 2 + (i * Math.PI) / 5;
          const rad = i % 2 === 0 ? baseR * 0.62 : baseR * 0.28;
          star.push(px + Math.cos(a) * rad, py + Math.sin(a) * rad);
        }
        g.poly(star, true).fill({ color: coreColor, alpha: 0.9 });
        break;
      }
      case 'titan_colossus': {
        const oct = buildPolygonPoints(px, py, baseR, 8, Math.PI / 8);
        g.poly(oct, true).fill({ color: fillColor, alpha }).stroke({ width: 3, color: hexToPixiColor(OBSERVATORY_THEME.champagneBright), alpha: 0.95 });
        const plate = buildPolygonPoints(px, py, baseR * 0.68, 8, Math.PI / 8);
        g.poly(plate, true).stroke({ width: 1.6, color: rimColor, alpha: 0.85 });
        g.circle(px, py, baseR * 0.28).fill({ color: coreColor, alpha: 0.9 });
        break;
      }
      case 'prism_weaver': {
        const wings = [
          px, py - baseR * 1.08,
          px + baseR * 0.98, py - baseR * 0.15,
          px + baseR * 0.42, py + baseR * 0.96,
          px, py + baseR * 0.55,
          px - baseR * 0.42, py + baseR * 0.96,
          px - baseR * 0.98, py - baseR * 0.15,
        ];
        g.poly(wings, true).fill({ color: fillColor, alpha: 0.84 }).stroke({ width: 2.4, color: rimColor, alpha: 0.96 });
        drawDashedCircle(g, px, py, baseR * 1.2, 12, coreColor, 1.8, 0.85, -simTime * 1.8);
        g.circle(px, py, baseR * 0.32).fill({ color: coreColor, alpha: 0.95 });
        break;
      }
      case 'tri_phase_devourer': {
        const phaseCol = hexToPixiColor(baseBodyHex);
        const outer = buildHexPoints(px, py, baseR);
        g.poly(outer, true).fill({ color: fillColor, alpha: 0.96 }).stroke({ width: 3.2, color: rimColor, alpha: 1 });
        // Counter-rotating astral geometric rings
        drawDashedCircle(g, px, py, baseR * 1.24, 18, phaseCol, 2.2, 0.92, simTime * 1.5);
        drawDashedCircle(g, px, py, baseR * 1.44, 12, hexToPixiColor(OBSERVATORY_THEME.champagneBright), 1.5, 0.72, -simTime * 1.1);
        const innerStar = buildPolygonPoints(px, py, baseR * 0.56, 6, simTime * 0.8);
        g.poly(innerStar, true).fill({ color: coreColor, alpha: 0.92 });
        break;
      }
    }

    // Frozen crystal cage overlay
    if (e.freezeRemaining > 0) {
      const cage = buildHexPoints(px, py, baseR * 1.15);
      g.poly(cage, true)
        .fill({ color: hexToPixiColor(VFX_PALETTE.freeze), alpha: 0.24 })
        .stroke({ width: 2, color: 0xe0f2fe, alpha: 0.92 });
    }

    // Golden stun halo overlay
    if ((e.stunRemaining ?? 0) > 0) {
      g.circle(px, py, baseR * 1.18)
        .fill({ color: 0xfacc15, alpha: 0.18 })
        .stroke({ width: 2, color: 0xfde047, alpha: 0.95 });
    }

    // Shock / Stun electric micro-arc overlay
    if (e.shockRemaining > 0 || (e.stunRemaining ?? 0) > 0) {
      const a = simTime * 12 + e.id;
      const sx1 = px + Math.cos(a) * baseR * 0.95;
      const sy1 = py + Math.sin(a) * baseR * 0.95;
      const sx2 = px + Math.cos(a + 2.2) * baseR * 0.95;
      const sy2 = py + Math.sin(a + 2.2) * baseR * 0.95;
      g.moveTo(sx1, sy1)
        .lineTo(px + Math.cos(a + 1.1) * baseR * 0.35, py + Math.sin(a + 1.1) * baseR * 0.35)
        .lineTo(sx2, sy2)
        .stroke({ width: 1.5, color: hexToPixiColor(VFX_PALETTE.shock), alpha: 0.9 });
    }

    // CHANTER active channeling ring & bright progress arc
    if (e.archetype === 'CHANTER' && (e.chantCastRemaining ?? 0) > 0) {
      const chantProg = Math.max(0, Math.min(1, 1 - (e.chantCastRemaining ?? 0) / 1.5));
      drawDashedCircle(g, px, py, baseR * 1.42, 16, 0xfbbf24, 1.6, 0.82, simTime * 1.8);
      const segs = Math.max(2, Math.ceil(chantProg * 24));
      const arcR = baseR * 1.42;
      const startA = -Math.PI / 2;
      const sweep = chantProg * Math.PI * 2;
      g.moveTo(px + Math.cos(startA) * arcR, py + Math.sin(startA) * arcR);
      for (let i = 1; i <= segs; i++) {
        const ang = startA + (sweep * i) / segs;
        g.lineTo(px + Math.cos(ang) * arcR, py + Math.sin(ang) * arcR);
      }
      g.stroke({ width: 2.6, color: 0xfef08a, alpha: 0.98, cap: 'round' });
    }

    // PRISM_SHELL faceted crystal aura (cyan normally, fractured amber when vulnerable)
    if (e.archetype === 'PRISM_SHELL') {
      const isVuln = (e.vulnRemaining ?? 0) > 0;
      const auraR = baseR * (isVuln ? 1.2 : 1.16);
      const rot = simTime * (isVuln ? 2.2 : 0.75);
      if (isVuln) {
        drawDashedCircle(g, px, py, auraR, 12, 0xfb923c, 2.2, 0.92, rot);
      } else {
        const shellPts = buildPolygonPoints(px, py, auraR, 6, rot);
        g.poly(shellPts, true).stroke({ width: 1.7, color: 0x22d3ee, alpha: 0.78 });
      }
    }

    // HP Bar
    const barW = e.isBoss ? this.transform.hexSize * 1.55 : Math.max(18, baseR * 2.2);
    const barH = e.isBoss ? 6.5 : 4;
    const bx = px - barW / 2;
    const by = hpBarYOverride ?? py - baseR - 10;
    g.rect(bx - 1, by - 1, barW + 2, barH + 2).fill({ color: 0x050814, alpha: 0.92 });

    const hpRatio = Math.max(0, Math.min(1, e.hp / Math.max(1, e.maxHp)));
    const hpColor = e.isBoss
      ? hexToPixiColor(isPrismBoss && spec.phaseColors ? spec.phaseColors[e.bossPhase - 1] ?? '#fb7185' : '#fb7185')
      : hpRatio > 0.45
        ? 0x4ade80
        : 0xf97316;
    if (hpRatio > 0) {
      g.rect(bx, by, barW * hpRatio, barH).fill({ color: hpColor, alpha: 1 });
    }

    // Hardening armor pips below HP bar (JUGGER / hardened_carapace)
    if ((e.hardenArmor ?? 0) > 0) {
      const pips = Math.min(5, Math.ceil((e.hardenArmor ?? 0) / 8));
      const pipY = by + barH + 3.5;
      for (let i = 0; i < pips; i++) {
        const dx = px + (i - (pips - 1) / 2) * 5.8;
        g.poly([dx, pipY - 2.3, dx + 2.3, pipY, dx, pipY + 2.3, dx - 2.3, pipY], true)
          .fill({ color: 0xcbd5e1, alpha: 1 })
          .stroke({ width: 0.8, color: 0x0f172a, alpha: 0.95 });
      }
    }

    // Boss HP phase notches
    if (e.archetype === 'BOSS_STONEHIDE') {
      for (const frac of [0.25, 0.5, 0.75]) {
        g.moveTo(bx + barW * frac, by).lineTo(bx + barW * frac, by + barH).stroke({ width: 1.2, color: 0x050814, alpha: 0.9 });
      }
    } else if (e.archetype === 'BOSS_PRISMDEVOURER') {
      for (const frac of [1 / 3, 2 / 3]) {
        g.moveTo(bx + barW * frac, by).lineTo(bx + barW * frac, by + barH).stroke({ width: 1.5, color: 0xfef08a, alpha: 0.95 });
      }
    }

    // M3.16: AEGIS active cyan-gold Shield Bar above HP bar (orange highlight when pierced by vulnerable)
    const hasShield = (e.shieldHp ?? 0) > 0 && (e.shieldMax ?? 0) > 0;
    if (hasShield) {
      const shRatio = Math.max(0, Math.min(1, (e.shieldHp ?? 0) / Math.max(1, e.shieldMax ?? 1)));
      const sby = by - 4;
      g.rect(bx - 1, sby - 1, barW + 2, 4).fill({ color: 0x050814, alpha: 0.9 });
      g.rect(bx, sby, barW * shRatio, 2.5).fill({ color: 0x38bdf8, alpha: 1 });
      if ((e.vulnRemaining ?? 0) > 0) {
        g.rect(bx - 1, sby - 1, barW + 2, 4.5).stroke({ width: 1.2, color: 0xfb923c, alpha: 0.95 });
      }
    }

    // 5 Status micro-badges above HP/Shield bar (Burn / Chill-Freeze / Shock / Poison / Shatter)
    const statusDots: number[] = [];
    if (e.burnRemaining > 0) statusDots.push(hexToPixiColor(VFX_PALETTE.burn));
    if (e.freezeRemaining > 0 || e.chillRemaining > 0) statusDots.push(hexToPixiColor(VFX_PALETTE.chill));
    if (e.shockRemaining > 0 || (e.stunRemaining ?? 0) > 0) statusDots.push(hexToPixiColor(VFX_PALETTE.shock));
    if ((e.vulnRemaining ?? 0) > 0) statusDots.push(0xfb923c);
    if (e.poisonStacks.length > 0) statusDots.push(hexToPixiColor(VFX_PALETTE.poison));
    if (e.shatterRemaining > 0) statusDots.push(hexToPixiColor(VFX_PALETTE.shatter));

    const dotsY = hasShield ? by - 8.5 : by - 4.5;
    for (let i = 0; i < statusDots.length; i++) {
      const dx = px + (i - (statusDots.length - 1) / 2) * 6.5;
      g.circle(dx, dotsY, 2.5)
        .fill({ color: statusDots[i]!, alpha: 1 })
        .stroke({ width: 0.8, color: 0x050814, alpha: 0.95 });
    }
  }

  render(state: GameState, interaction: RenderInteraction): void {
    if (this.disposed) return;

    this.ensureBiome(state.mapId);

    // Update Commercial Game Feel (particles, shockwaves, boss transitions, shake)
    const shake = this.feel.update(state);
    this.stageRoot.position.set(shake.x, shake.y);

    const tr = this.transform;
    const { hexSize } = tr;
    const allHexes = listAllMapHexes(state);
    const candidateByKey = new Map(state.candidates.map((c) => [hexKey(c.coord), c]));
    const towerByKey = new Map(state.towers.map((t) => [hexKey(t.coord), t]));

    let placementPreview: PlacementPreview | null = null;
    if (
      state.phase === 'PLACE_5' &&
      interaction.mode === 'normal' &&
      interaction.hoverHex &&
      state.candidates.length < 5
    ) {
      placementPreview = previewCandidatePlacement(state, interaction.hoverHex);
    }

    let demolishPreview: PlacementPreview | null = null;
    if (interaction.mode === 'demolish_wall' && interaction.hoverHex) {
      demolishPreview = previewDemolishWall(state, interaction.hoverHex);
    }

    // Attack coverage footprint
    const coverageKeys = new Set<string>();
    const accentKeys = new Set<string>();
    let coverageColor = hexToPixiColor('#38bdf8');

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
      coverageColor = hexToPixiColor(GEM_SPECS[selectedTower.color].hexFill);
    } else if (state.selectedCandidateIndex !== null) {
      const cand = state.candidates[state.selectedCandidateIndex];
      if (cand) {
        const merge = getMergeOutcome(state, cand.index);
        const cov = getTowerCoveragePreview(state, cand.coord, cand.color, merge.mergedTier, null, null, [], 0);
        for (const h of cov.hexes) coverageKeys.add(hexKey(h));
        coverageColor = hexToPixiColor(GEM_SPECS[cand.color].hexFill);
      }
    }

    // --- LAYER 1: Biome Hex Board + Interactive Terrains + Landmarks + Energy Path Ribbon ---
    const ys = getTransformYScale(tr);
    const oblique = isObliqueTransform(tr);
    const slabG = this.boardSlabGraphics;
    const bgOverlay = this.boardOverlayGraphics;
    const wallG = this.boardWallGraphics;
    slabG.clear();
    bgOverlay.clear();
    wallG.clear();
    let tileIdx = 0;
    let portalTextIdx = 0;
    const tileSpriteSize = hexSize * 2.12;
    const canInteractLandmark = state.phase === 'PLACE_5' || state.phase === 'PREP';
    const slabLight = hexToPixiColor(this.biome.hexBevelLight);
    const slabDark = hexToPixiColor(this.biome.hexBevelDark);
    const slabRim = hexToPixiColor(this.biome.hexBorderGold);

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
    const enemyHexKeys = new Set<string>();
    for (const e of state.enemies) {
      enemyHexKeys.add(hexKey(e.currentHex));
    }
    const checkpointOrderByKey = new Map<string, number>();
    state.map.checkpoints.forEach((cp, idx) => checkpointOrderByKey.set(hexKey(cp), idx + 1));

    const sortedHexes = oblique
      ? [...allHexes].sort((a, b) => hexToScreen(a, tr).y - hexToScreen(b, tr).y)
      : allHexes;

    for (const h of sortedHexes) {
      const k = hexKey(h);
      const kind = state.tiles[k] ?? 'empty';
      const tKind = state.terrain[k];
      const { x, y } = hexToScreen(h, tr);
      const isPlateau = (state.elevation?.[k] ?? 0) >= 1;
      const isExtrudedWall = oblique && (kind === 'wall' || kind === 'rock');

      if (oblique && kind !== 'chasm') {
        drawGroundSlab25D(slabG, x, y, tr, slabLight, slabDark, slabRim);
      }

      if (kind !== 'chasm' && !isExtrudedWall && !isPlateau) {
        const texKind = mapTileKindToTexture(kind);
        const tileSp = this.acquireSprite(
          this.tileSpritePool,
          tileIdx++,
          this.boardTileLayer,
          this.textureBank.tiles[texKind],
        );
        tileSp.position.set(x, y);
        tileSp.width = tileSpriteSize;
        tileSp.height = tileSpriteSize * ys;
      }

      if (isPlateau) {
        drawPlateau25D(wallG, x, y, tr, kind === 'tower');
      } else if (isExtrudedWall) {
        const isDemolish = interaction.mode === 'demolish_wall' && kind === 'wall' && !candidateByKey.has(k);
        const pulse = isDemolish ? 0.86 + 0.08 * Math.sin(state.simTime * 8) : 1;
        drawWallPillar25D(wallG, x, y, tr, kind === 'rock', isDemolish, pulse);
      }

      // Sculpted Chasm / Interactive Landmarks
      if (kind === 'chasm') {
        drawChasm25D(bgOverlay, x, y, tr);
      } else if (kind === 'mine') {
        const affordable = canInteractLandmark && state.gold >= EXCAVATE_MINE_COST;
        bgOverlay
          .poly(buildHexPoints(x, y, hexSize * 0.9, ys), true)
          .fill({ color: 0x064e3b, alpha: 0.55 })
          .stroke({ width: affordable ? 1.8 : 1.2, color: affordable ? 0x34d399 : 0x059669, alpha: 0.72 });
        const lbl = this.acquireText(
          this.portalTextPool,
          portalTextIdx++,
          this.boardLabelLayer,
          Math.max(9, Math.round(hexSize * 0.34)),
          affordable ? '#fef08a' : '#a7f3d0',
        );
        const textVal = `⛏${EXCAVATE_MINE_COST}`;
        if (lbl.text !== textVal) lbl.text = textVal;
        lbl.position.set(x, y);
      } else if (kind === 'ember_crucible') {
        drawEmberCrucible25D(wallG, x, y, tr, state.simTime);
      } else if (kind === 'arc_pylon') {
        drawArcPylon25D(wallG, x, y, tr, state.simTime);
      } else if (kind === 'ancient_prism') {
        const restored = state.restoredPrisms.includes(k);
        const affordable = !restored && canInteractLandmark && state.gold >= RESTORE_PRISM_COST;
        bgOverlay
          .poly(buildHexPoints(x, y, hexSize * 0.9, ys), true)
          .fill({ color: restored ? 0x3b0764 : 0x1e1b4b, alpha: 0.65 })
          .stroke({
            width: restored || affordable ? 1.8 : 1.2,
            color: restored ? 0xe879f9 : affordable ? 0xd946ef : 0x6366f1,
            alpha: 0.75,
          });
        if (restored && !this.minimalVisual) {
          drawDashedCircle(bgOverlay, x, y, hexSize * 0.68, 8, 0xf0abfc, 1.2, 0.48, state.simTime * 0.9, ys);
        }
        const lbl = this.acquireText(
          this.portalTextPool,
          portalTextIdx++,
          this.boardLabelLayer,
          Math.max(9, Math.round(hexSize * (restored ? 0.44 : 0.34))),
          restored ? '#fdf4ff' : affordable ? '#f0abfc' : '#c7d2fe',
        );
        const textVal = restored ? '✦' : `◇${RESTORE_PRISM_COST}`;
        if (lbl.text !== textVal) lbl.text = textVal;
        lbl.position.set(x, y);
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
          bgOverlay
            .poly([tx, ty, bx + nx * side, by + ny * side, bx - nx * side, by - ny * side], true)
            .fill({ color: isExplicit ? 0x38bdf8 : 0x7dd3fc, alpha: isExplicit ? 0.95 : 0.45 })
            .stroke({ width: 1.1, color: 0xe0f2fe, alpha: isExplicit ? 0.95 : 0.45 });
        }
      }

      // Interactive Ground Terrains (classic maps: 2.5D sculpted basins and raised outcrops)
      if (tKind === 'vein') {
        drawTerrain25D(bgOverlay, x, y, tr, 'vein', state.simTime, h.q, kind === 'empty');
      } else if (tKind === 'lava' || tKind === 'mire' || tKind === 'ice_slide') {
        drawTerrain25D(bgOverlay, x, y, tr, tKind, state.simTime, h.q + h.r * 0.5);
      } else if (tKind === 'warp_a' || tKind === 'warp_b') {
        const wCol = tKind === 'warp_a' ? 0x22d3ee : 0xc084fc;
        bgOverlay
          .poly(buildHexPoints(x, y, hexSize * 0.9, ys), true)
          .fill({ color: tKind === 'warp_a' ? 0x083344 : 0x3b0764, alpha: 0.58 })
          .stroke({ width: 1.5, color: wCol, alpha: 0.72 });
        if (!this.minimalVisual) {
          drawDashedCircle(bgOverlay, x, y, hexSize * 0.58, 8, wCol, 1.3, 0.52, state.simTime * (tKind === 'warp_a' ? 1.2 : -1.2), ys);
        }
        const lbl = this.acquireText(
          this.portalTextPool,
          portalTextIdx++,
          this.boardLabelLayer,
          Math.max(9, Math.round(hexSize * 0.35)),
          '#f8fafc',
        );
        const textVal = tKind === 'warp_a' ? '🌀A' : '🌀B';
        if (lbl.text !== textVal) lbl.text = textVal;
        lbl.position.set(x, y);
      }

      // Restored Ancient Prism 2-hex aura tint (whisper-quiet so it doesn't dye the whole map)
      if (prismAuraKeys.has(k) && kind !== 'ancient_prism') {
        bgOverlay
          .poly(buildHexPoints(x, y, hexSize * 0.88, ys), true)
          .fill({ color: 0xe879f9, alpha: 0.045 });
      }

      // Demolish pulse highlight (2D mode; 2.5D renders highlight directly on extruded wall pillar)
      if (!oblique && interaction.mode === 'demolish_wall' && kind === 'wall' && !candidateByKey.has(k)) {
        const pulse = 0.86 + 0.08 * Math.sin(state.simTime * 8);
        bgOverlay
          .poly(buildHexPoints(x, y, hexSize * pulse, ys), true)
          .stroke({ width: 2.2, color: 0xf59e0b, alpha: 0.9 });
      }

      if (coverageKeys.has(k)) {
        bgOverlay
          .poly(buildHexPoints(x, y, hexSize * 0.9, ys), true)
          .fill({ color: coverageColor, alpha: 0.18 })
          .stroke({ width: 1.0, color: 0xffffff, alpha: 0.22 });
      }
      if (accentKeys.has(k)) {
        bgOverlay
          .poly(buildHexPoints(x, y, hexSize * 0.88, ys), true)
          .stroke({ width: 2.2, color: 0x4ade80, alpha: 0.9 });
      }

      // Runic Floor Slate raised 2.5D carved brass plaque & rune badge (glows when stepped on or pulse-ready!)
      const slateId = state.slates?.[k];
      if (slateId) {
        const sMeta = RUNIC_SLATE_META[slateId];
        const sCol = hexToPixiColor(sMeta.color);
        const pulseReady =
          (slateId === 'slate_repulse' || slateId === 'slate_vortex') &&
          state.phase === 'COMBAT' &&
          (state.slatePulseTimers?.[k] ?? 0) <= 0.15;
        const slateActive = enemyHexKeys.has(k) || pulseReady;
        const slatePulse = 0.55 + 0.45 * Math.sin(state.simTime * 8.5);
        drawExtrudedSlate25D(bgOverlay, x, y, tr, sCol, slateActive, slatePulse);
        if (sMeta.category === 'altar' && kind === 'tower') {
          const sTopY = oblique ? y - Math.max(3.5, hexSize * 0.14) : y;
          bgOverlay
            .poly(buildHexPoints(x, sTopY, hexSize * 0.87, ys), true)
            .stroke({ width: 2.4, color: sCol, alpha: 0.88 });
        } else if (kind !== 'tower') {
          const sLbl = this.acquireText(
            this.portalTextPool,
            portalTextIdx++,
            this.boardLabelLayer,
            Math.max(10, Math.round(hexSize * (slateActive ? 0.46 : 0.42))),
            slateActive ? '#ffffff' : '#fff8e6',
          );
          if (sLbl.text !== sMeta.badge) sLbl.text = sMeta.badge;
          sLbl.position.set(x, oblique ? y - Math.max(3.5, hexSize * 0.14) : y);
        }
      }

      if (kind === 'start' || kind === 'checkpoint' || kind === 'goal') {
        const ringCol =
          kind === 'start'
            ? hexToPixiColor(OBSERVATORY_THEME.startPortal)
            : kind === 'checkpoint'
              ? hexToPixiColor(OBSERVATORY_THEME.checkpointGold)
              : hexToPixiColor(OBSERVATORY_THEME.goalSanctum);
        // Subtle inner brass bezel ring (always visible, crisp in both normal and minimalVisual modes)
        bgOverlay
          .poly(buildHexPoints(x, y, hexSize * 0.84, ys), true)
          .stroke({ width: 1.2, color: ringCol, alpha: 0.55 });
        if (!this.minimalVisual) {
          drawDashedCircle(bgOverlay, x, y, hexSize * 0.62, 12, ringCol, 1.3, 0.5, state.simTime * (kind === 'goal' ? -0.65 : 0.65), ys);
        }

        const cpNum = kind === 'checkpoint' ? checkpointOrderByKey.get(k) : undefined;
        const textVal =
          kind === 'start'
            ? state.spire ? '入口' : '起點'
            : kind === 'goal'
              ? state.spire ? '出口' : '終點'
              : cpNum !== undefined
                ? `★${cpNum}`
                : '★';
        const pillY = y + hexSize * 0.52 * ys;
        const pillW = kind === 'checkpoint' ? Math.max(22, hexSize * 0.54) : Math.max(28, hexSize * 0.72);
        const pillH = Math.max(13, hexSize * 0.34);
        bgOverlay
          .roundRect(x - pillW * 0.5, pillY - pillH * 0.5, pillW, pillH, pillH * 0.5)
          .fill({ color: 0x0f141e, alpha: 0.84 })
          .stroke({ width: 1.0, color: ringCol, alpha: 0.82 });

        const lbl = this.acquireText(
          this.portalTextPool,
          portalTextIdx++,
          this.boardLabelLayer,
          Math.max(8, Math.round(hexSize * 0.27)),
          '#fff3d1',
        );
        if (lbl.text !== textVal) lbl.text = textVal;
        lbl.position.set(x, pillY);
      }
    }

    // Subtle dashed tether connecting warp portal pair
    const activeWarp = state.runConfig.unlockedFeatures.includes('ancient_leylines')
      ? state.map.warpPair
      : undefined;
    if (activeWarp) {
      const pa = hexToScreen(activeWarp.a, tr);
      const pb = hexToScreen(activeWarp.b, tr);
      const steps = 14;
      for (let s = 0; s < steps; s += 2) {
        const f1 = s / steps;
        const f2 = Math.min(1, (s + 1) / steps);
        bgOverlay
          .moveTo(pa.x + (pb.x - pa.x) * f1, pa.y + (pb.y - pa.y) * f1)
          .lineTo(pa.x + (pb.x - pa.x) * f2, pa.y + (pb.y - pa.y) * f2);
      }
      bgOverlay.stroke({ width: 1.4, color: 0x67e8f9, alpha: 0.24, cap: 'round' });
    }

    this.hideUnused(this.tileSpritePool, tileIdx);
    this.hideUnused(this.portalTextPool, portalTextIdx);

    // High-contrast A+C Energy Path Ribbon + Directional Chevrons (warp-aware!)
    const pGlow = this.pathGlowGraphics;
    const pCore = this.pathCoreGraphics;
    pGlow.clear();
    pCore.clear();

    const pathToDraw =
      demolishPreview?.valid && demolishPreview.newPath
        ? demolishPreview.newPath
        : placementPreview?.valid && placementPreview.newPath
          ? placementPreview.newPath
          : state.path;

    if (pathToDraw.length > 1) {
      const isPreviewDemolish = Boolean(demolishPreview?.valid && demolishPreview.deltaSteps !== 0);
      const isPreviewExtend = Boolean(placementPreview?.valid && placementPreview.deltaSteps > 0);
      const ribbonOuterColor = isPreviewDemolish
        ? 0xfbbf24
        : isPreviewExtend
          ? 0x34d399
          : hexToPixiColor(this.biome.pathGlow);
      const ribbonCoreColor = isPreviewDemolish
        ? 0xfef08a
        : isPreviewExtend
          ? 0xa7f3d0
          : hexToPixiColor(this.biome.pathStart);
      const chevronColor = isPreviewDemolish
        ? 0xfde047
        : isPreviewExtend
          ? 0x6ee7b7
          : hexToPixiColor(this.biome.pathEnd);

      const screenPts = pathToDraw.map((h) => hexToScreen(h, tr));
      const warpJumpIndices: number[] = [];

      // Soft additive outer glow ribbon (breaking cleanly across warp jumps)
      pGlow.moveTo(screenPts[0]!.x, screenPts[0]!.y);
      pCore.moveTo(screenPts[0]!.x, screenPts[0]!.y);
      for (let i = 1; i < screenPts.length; i++) {
        if (hexDistance(pathToDraw[i - 1]!, pathToDraw[i]!) > 1) {
          warpJumpIndices.push(i - 1);
          pGlow.moveTo(screenPts[i]!.x, screenPts[i]!.y);
          pCore.moveTo(screenPts[i]!.x, screenPts[i]!.y);
        } else {
          pGlow.lineTo(screenPts[i]!.x, screenPts[i]!.y);
          pCore.lineTo(screenPts[i]!.x, screenPts[i]!.y);
        }
      }
      const isAstrolabePath = this.biome.id.startsWith('spire_act_') && !isPreviewExtend && !isPreviewDemolish;
      if (!this.minimalVisual) {
        pGlow.stroke({
          width: isPreviewExtend || isPreviewDemolish ? 7 : isAstrolabePath ? 9.5 : 4.5,
          color: ribbonOuterColor,
          alpha: isPreviewExtend || isPreviewDemolish ? 0.3 : isAstrolabePath ? 0.24 : 0.13,
          cap: 'round',
          join: 'round',
        });
      }
      pCore.stroke({
        width: isPreviewExtend || isPreviewDemolish ? 2.4 : isAstrolabePath ? 2.8 : 1.6,
        color: ribbonCoreColor,
        alpha: isPreviewExtend || isPreviewDemolish ? 0.88 : isAstrolabePath ? 0.84 : 0.52,
        cap: 'round',
        join: 'round',
      });

      // Highlight active portal jump edges with cyan-violet dashed energy lines
      for (const ji of warpJumpIndices) {
        const a = screenPts[ji]!;
        const b = screenPts[ji + 1]!;
        const segs = 12;
        for (let s = 0; s < segs; s += 2) {
          const f1 = s / segs;
          const f2 = Math.min(1, (s + 1) / segs);
          pCore
            .moveTo(a.x + (b.x - a.x) * f1, a.y + (b.y - a.y) * f1)
            .lineTo(a.x + (b.x - a.x) * f2, a.y + (b.y - a.y) * f2);
        }
        pCore.stroke({ width: 1.8, color: 0x22d3ee, alpha: 0.65, cap: 'round' });
      }

      // Constellation star nodes at astrolabe path turn corners
      if (isAstrolabePath) {
        for (let i = 1; i < screenPts.length - 1; i++) {
          const prev = pathToDraw[i - 1]!;
          const curr = pathToDraw[i]!;
          const next = pathToDraw[i + 1]!;
          if (hexDistance(prev, curr) > 1 || hexDistance(curr, next) > 1) continue;
          const dq1 = curr.q - prev.q;
          const dr1 = curr.r - prev.r;
          const dq2 = next.q - curr.q;
          const dr2 = next.r - curr.r;
          if (dq1 === dq2 && dr1 === dr2) continue;
          const pt = screenPts[i]!;
          pCore
            .poly([pt.x, pt.y - 4.2, pt.x + 3.4, pt.y, pt.x, pt.y + 4.2, pt.x - 3.4, pt.y], true)
            .fill({ color: 0xfff3d1, alpha: 0.85 })
            .stroke({ width: 0.9, color: ribbonOuterColor, alpha: 0.9 });
        }
      }

      // Sparse, calm directional chevrons (hidden in minimalVisual mode for static crisp path)
      if (!this.minimalVisual) {
        const chevronStep = screenPts.length > 24 ? 5 : 4;
        const chevronPhase = state.simTime * 0.65;
        const chevronOffset = chevronPhase % 1;
        for (let i = 0; i < screenPts.length - 1; i++) {
          if (hexDistance(pathToDraw[i]!, pathToDraw[i + 1]!) > 1) continue;
          if ((i + Math.floor(chevronPhase)) % chevronStep !== 0) {
            continue;
          }
          const a = screenPts[i]!;
          const b = screenPts[i + 1]!;
          const t = chevronOffset;
          const cx = a.x + (b.x - a.x) * t;
          const cy = a.y + (b.y - a.y) * t;
          const ang = Math.atan2(b.y - a.y, b.x - a.x);
          const sz = Math.max(3.5, hexSize * 0.18);
          pCore
            .moveTo(cx - Math.cos(ang - 0.6) * sz, cy - Math.sin(ang - 0.6) * sz)
            .lineTo(cx, cy)
            .lineTo(cx - Math.cos(ang + 0.6) * sz, cy - Math.sin(ang + 0.6) * sz)
            .stroke({ width: 1.6, color: chevronColor, alpha: 0.6, cap: 'round', join: 'round' });
        }
      }
    }

    // --- LAYER 2: Ground Hazards (Green Poison Zones) ---
    let hazardIdx = 0;
    for (const hz of state.hazards) {
      const { x, y } = hexToScreen(hz.coord, tr);
      const pulse = this.minimalVisual ? 1 : 0.92 + 0.06 * Math.sin(state.simTime * 4 + hz.id);
      const sp = this.acquireSprite(
        this.hazardSpritePool,
        hazardIdx++,
        this.hazardLayer,
        this.textureBank.vfx.vfx_hex_poison_rune,
      );
      sp.position.set(x, y);
      sp.width = hexSize * 1.45 * pulse;
      sp.height = hexSize * 1.45 * pulse * ys;
      sp.alpha = this.minimalVisual ? 0.26 : 0.48;
      sp.blendMode = this.minimalVisual ? 'normal' : 'add';
    }
    this.hideUnused(this.hazardSpritePool, hazardIdx);

    // --- LAYER 3: Towers, Candidates, Enemies & Bosses ---
    const shadowG = this.entityShadowGraphics;
    const eg = this.entityGraphics;
    shadowG.clear();
    eg.clear();

    const sortedTowers = oblique
      ? [...state.towers].sort((a, b) => hexToScreen(a.coord, tr).y - hexToScreen(b.coord, tr).y)
      : state.towers;
    let towerIdx = 0;
    let towerSpriteIdx = 0;
    for (const tower of sortedTowers) {
      this.renderTower(tower, towerIdx++, oblique ? -1 : towerSpriteIdx++, state, interaction, eg, shadowG);
    }
    this.hideUnused(this.towerGlowPool, towerIdx);
    this.hideUnused(this.towerSpritePool, towerSpriteIdx);
    this.hideUnused(this.towerBadgePool, towerIdx);

    // 5-Pick-1 Candidates
    const selectedMerge =
      state.selectedCandidateIndex !== null ? getMergeOutcome(state, state.selectedCandidateIndex) : null;
    const sortedCandidates = oblique
      ? [...state.candidates].sort((a, b) => hexToScreen(a.coord, tr).y - hexToScreen(b.coord, tr).y)
      : state.candidates;
    let candIdx = 0;
    let candSpriteIdx = 0;
    for (const cand of sortedCandidates) {
      const { x, y: groundY } = hexToScreen(cand.coord, tr);
      const candPlateauLift =
        oblique && (state.elevation?.[hexKey(cand.coord)] ?? 0) >= 1
          ? elevationOffsetPx(tr, VISUAL_ELEVATIONS.plateauHeight)
          : 0;
      const y = groundY + candPlateauLift;
      const isSelected = cand.index === state.selectedCandidateIndex;
      const isLocked = Boolean(cand.locked);
      const isMergePartner = Boolean(
        selectedMerge && selectedMerge.didUpgrade && selectedMerge.matchedIndices.includes(cand.index),
      );
      const candBob = oblique && !this.minimalVisual ? Math.sin(state.simTime * 3.5 + cand.index) * hexSize * 0.04 : 0;

      if (oblique) {
        drawContactShadow25D(shadowG, x, y + hexSize * 0.1 * ys, hexSize * 0.54, hexSize * 0.32 * ys, 0.44);
      }

      eg.poly(buildHexPoints(x, y, hexSize * 0.93, ys), true)
        .fill({ color: isSelected ? 0xfacc15 : isLocked ? 0xf59e0b : 0x94a3b8, alpha: isSelected ? 0.22 : isLocked ? 0.2 : 0.14 })
        .stroke({
          width: isMergePartner || isSelected || isLocked ? 2.6 : 1.5,
          color: isMergePartner ? 0xfde047 : isLocked ? 0xfbbf24 : isSelected ? 0xffffff : 0x94a3b8,
          alpha: 0.95,
        });

      if (isMergePartner) {
        const pulseR = hexSize * (1.02 + 0.08 * Math.sin(state.simTime * 9 + cand.index));
        drawDashedPoly(eg, x, y, pulseR, 6, 0xfde047, 2.2, 0.9, Math.PI / 6, ys);
      } else if (isLocked) {
        drawDashedPoly(eg, x, y, hexSize * 1.03, 6, 0xfbbf24, 2.0, 0.9, Math.PI / 6, ys);
      }

      let labelY = y - hexSize * 0.66;
      if (oblique) {
        const cVis = GEM_VISUAL_SPECS[cand.color];
        const centerY = drawCrystalSpire25D(
          eg,
          x,
          y - hexSize * 0.08 + candBob,
          hexSize,
          ys,
          cand.tier,
          {
            core: hexToPixiColor(cVis.coreHex),
            highlight: hexToPixiColor(cVis.highlightHex),
            mid: hexToPixiColor(cVis.midHex),
            deep: hexToPixiColor(cVis.deepHex),
            rim: hexToPixiColor(cVis.glowHex),
          },
          { scale: 0.84 },
        );
        labelY = centerY - hexSize * 0.62;
      } else {
        const sp = this.acquireSprite(
          this.candSpritePool,
          candSpriteIdx++,
          this.entitySpriteLayer,
          this.textureBank.gems[cand.color][cand.tier],
        );
        sp.position.set(x, y);
        const sz = hexSize * 1.72;
        sp.width = sz;
        sp.height = sz;
      }

      const lbl = this.acquireText(this.candBadgePool, candIdx, this.entityLabelLayer, 10, isLocked ? '#fde047' : '#f8fafc');
      const candText = isLocked ? `🔒#${cand.index + 1} T${cand.tier}` : `#${cand.index + 1} T${cand.tier}`;
      if (lbl.text !== candText) lbl.text = candText;
      lbl.position.set(x, labelY);
      candIdx++;
    }
    this.hideUnused(this.candSpritePool, candSpriteIdx);
    this.hideUnused(this.candBadgePool, candIdx);

    // Layer 0b: Subtle deterministic drifting stardust motes in deep-space void (hidden in minimalVisual)
    const ambG = this.ambientGraphics;
    ambG.clear();
    if (!this.minimalVisual) {
      const ambW = this.lastBgWidth || tr.width;
      const ambH = this.lastBgHeight || tr.height;
      const moteColors = [
        0xe0f2fe,
        hexToPixiColor(OBSERVATORY_THEME.champagneBright),
        hexToPixiColor(this.biome.pathGlow),
      ];
      for (let i = 0; i < 12; i++) {
        const seedX = deterministicUnitHash(i * 31 + 7, 13);
        const seedY = deterministicUnitHash(i * 19 + 3, 29);
        const speed = 6 + deterministicUnitHash(i * 11, 5) * 10;
        const mx = ((seedX * ambW + Math.sin(state.simTime * 0.45 + i) * 14) % ambW + ambW) % ambW;
        const my = (((seedY * ambH - state.simTime * speed) % ambH) + ambH) % ambH;
        const pulse = 0.35 + 0.65 * Math.abs(Math.sin(state.simTime * 0.9 + i * 1.7));
        const r = 1.0 + deterministicUnitHash(i * 7, 41) * 1.2;
        ambG.circle(mx, my, r).fill({ color: moteColors[i % moteColors.length]!, alpha: 0.08 * pulse });
      }
    }

    // Enemies & Bosses (Y-sorted back-to-front in 2.5D with ground contact shadows, 2.5D sprites & airborne altitude)
    const sortedEnemies = oblique
      ? [...state.enemies].sort((a, b) => unitToScreen(a.x, a.y, tr).y - unitToScreen(b.x, b.y, tr).y)
      : state.enemies;
    let enemyAuraIdx = 0;
    let enemySpriteIdx = 0;
    let enemyBadgeIdx = 0;
    for (const e of sortedEnemies) {
      const groundPos = unitToScreen(e.x, e.y, tr);
      const spec = ENEMY_VISUAL_SPECS[e.archetype];
      const baseR = hexSize * 0.35 * spec.radiusScale;
      // M3.16: PHASER is now a maze-following Blinker (grounded, no airborne lift)
      const altLift = oblique ? -baseR * 0.24 : 0;
      const pos = { x: groundPos.x, y: groundPos.y + altLift };

      if (oblique) {
        drawContactShadow25D(
          shadowG,
          groundPos.x,
          groundPos.y + baseR * 0.42 * ys,
          baseR * 0.96,
          baseR * 0.56 * ys,
          0.46,
        );
      }

      if (e.isBoss || e.isElite) {
        const aura = this.acquireSprite(
          this.enemyAuraPool,
          enemyAuraIdx++,
          this.entityGlowLayer,
          this.textureBank.vfx.vfx_glow_soft,
        );
        aura.position.set(pos.x, pos.y);
        aura.blendMode = 'add';
        const auraCol =
          e.archetype === 'BOSS_PRISMDEVOURER' && spec.phaseColors
            ? spec.phaseColors[e.bossPhase - 1] ?? spec.glowHex
            : spec.glowHex;
        aura.tint = hexToPixiColor(auraCol);
        const auraSize = baseR * (e.isBoss ? 4.4 : 3.2);
        aura.width = auraSize;
        aura.height = auraSize;
        aura.alpha = e.isBoss ? 0.45 : 0.28;
      }

      const spriteTex = this.enemyTextures?.[e.archetype] ?? null;
      const frame = ENEMY_SPRITE_FRAMES[e.archetype];
      let hpBarYOverride: number | undefined;
      if (spriteTex && frame) {
        const sp = this.acquireSprite(this.enemySpritePool, enemySpriteIdx++, this.entitySpriteLayer, spriteTex);
        const heading = this.computeEnemyHeading(e);
        const sign = Math.cos(heading) < -0.15 ? -1 : 1;
        const breath = Math.sin(state.simTime * (e.isBoss ? 3.2 : 5.4) + e.id * 1.7) * 0.045;
        const hitPop = e.hitFlash > 0 ? 1.08 : 1;
        const displayH = hexSize * frame.scaleHex;
        const baseScale = displayH / frame.h;
        const feetY = oblique
          ? groundPos.y + baseR * 0.44 * ys
          : pos.y + displayH * (frame.anchorY - 0.5);
        const vibX = e.archetype === 'SWARM' ? Math.sin(state.simTime * 22 + e.id * 1.9) * 1.4 : 0;
        const vibY = e.archetype === 'SWARM' ? Math.cos(state.simTime * 19 + e.id * 2.3) * 1.4 : 0;

        sp.anchor.set(0.5, frame.anchorY);
        sp.position.set(pos.x + vibX, feetY + vibY);
        sp.scale.set(sign * baseScale * (1 - breath * 0.6) * hitPop, baseScale * (1 + breath) * hitPop);
        const isCharging = e.archetype === 'CHARGER' && e.straightSteps >= 2;
        sp.rotation =
          Math.sin(state.simTime * (isCharging ? 12 : 7.5) + e.id * 2.1) * (isCharging ? 0.085 : 0.04) * sign;
        sp.zIndex = groundPos.y + 0.5;
        sp.alpha = e.archetype === 'PHASER' ? 0.9 : 1;
        const archetypeTint =
          e.archetype === 'BERSERKER'
            ? 0xfca5a5
            : e.archetype === 'AEGIS'
              ? 0x7dd3fc
              : e.archetype === 'REGEN'
                ? 0x6ee7b7
                : e.archetype === 'HEALER'
                  ? 0xfef9c3
                  : e.archetype === 'UNSTOPPABLE'
                    ? 0xfde047
                    : e.archetype === 'JAMMER'
                      ? 0xd8b4fe
                      : 0xffffff;
        sp.tint =
          e.freezeRemaining > 0
            ? 0x93c5fd
            : e.poisonStacks.length > 0
              ? 0xa7f3d0
              : e.shatterRemaining > 0
                ? 0xe9d5ff
                : archetypeTint;
        hpBarYOverride = feetY - displayH * frame.anchorY - 6;
      }

      this.drawEnemySilhouette(eg, e, pos, baseR, state.simTime, Boolean(spriteTex), hpBarYOverride);

      if (e.isBoss) {
        const lbl = this.acquireText(
          this.enemyBadgePool,
          enemyBadgeIdx++,
          this.entityLabelLayer,
          Math.max(10, Math.round(baseR * 0.56)),
          '#fef08a',
        );
        const txt = e.archetype === 'BOSS_PRISMDEVOURER' ? `P${e.bossPhase}` : 'BOSS';
        if (lbl.text !== txt) lbl.text = txt;
        lbl.position.set(pos.x, hpBarYOverride !== undefined ? hpBarYOverride - 8 : pos.y + 0.5);
      }
    }
    this.hideUnused(this.enemyAuraPool, enemyAuraIdx);
    this.hideUnused(this.enemySpritePool, enemySpriteIdx);
    this.hideUnused(this.enemyBadgePool, enemyBadgeIdx);

    // --- LAYER 4: Combat VFX (Restrained Additive Beams, Chains, Rings & Pooled Particles) ---
    const vfxAdd = this.vfxAdditiveGraphics;
    const vfxCore = this.vfxCoreGraphics;
    vfxAdd.clear();
    vfxCore.clear();

    const MAX_VISIBLE_FLOAT_TEXTS = this.minimalVisual ? 0 : 8;
    const floatTextCandidates: typeof state.visualEvents = [];

    for (const ev of state.visualEvents) {
      const t = Math.max(0, 1 - ev.age / Math.max(0.001, ev.duration));
      const col = hexToPixiColor(ev.color);

      if (ev.kind === 'beam' && ev.x2 !== undefined && ev.y2 !== undefined) {
        const p1 = unitToScreen(ev.x1, ev.y1, tr);
        const p2 = unitToScreen(ev.x2, ev.y2, tr);
        if (ev.hexes && !this.minimalVisual) {
          for (const h of ev.hexes) {
            const hp = hexToScreen(h, tr);
            vfxAdd
              .poly(buildHexPoints(hp.x, hp.y, hexSize * 0.78, ys), true)
              .fill({ color: col, alpha: t * 0.14 });
          }
        }
        if (!this.minimalVisual) {
          vfxAdd
            .moveTo(p1.x, p1.y)
            .lineTo(p2.x, p2.y)
            .stroke({ width: 7 * t + 2, color: col, alpha: t * 0.32, cap: 'round' });
          vfxAdd
            .moveTo(p1.x, p1.y)
            .lineTo(p2.x, p2.y)
            .stroke({ width: 3.2 * t + 1, color: col, alpha: t * 0.72, cap: 'round' });
        }
        vfxCore
          .moveTo(p1.x, p1.y)
          .lineTo(p2.x, p2.y)
          .stroke({ width: Math.max(1.1, 1.8 * t), color: this.minimalVisual ? col : 0xffffff, alpha: t * 0.9, cap: 'round' });
      } else if (ev.kind === 'ring' && ev.hexes) {
        for (const h of ev.hexes) {
          const hp = hexToScreen(h, tr);
          const pts = buildHexPoints(hp.x, hp.y, hexSize * (0.94 - t * 0.14), ys);
          if (this.minimalVisual) {
            vfxCore.poly(pts, true).stroke({ width: 1.2, color: col, alpha: t * 0.42 });
          } else {
            vfxAdd
              .poly(pts, true)
              .fill({ color: col, alpha: t * 0.16 })
              .stroke({ width: 1.5, color: col, alpha: t * 0.55 });
          }
        }
      } else if (ev.kind === 'chain' && ev.points && ev.points.length >= 2) {
        const pts = ev.points.map((p) => unitToScreen(p.x, p.y, tr));
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i]!;
          const b = pts[i + 1]!;
          if (this.minimalVisual) {
            vfxCore
              .moveTo(a.x, a.y)
              .lineTo(b.x, b.y)
              .stroke({ width: 1.4, color: col, alpha: t * 0.78, cap: 'round' });
            continue;
          }
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy) || 1;
          const nx = -dy / dist;
          const ny = dx / dist;
          const segs = 4;
          const jagPts: Array<{ x: number; y: number }> = [a];
          for (let s = 1; s < segs; s++) {
            const f = s / segs;
            const jitter = (deterministicUnitHash(ev.id * 17 + i * 7, s + Math.floor(ev.age * 30)) - 0.5) * 10;
            jagPts.push({ x: a.x + dx * f + nx * jitter, y: a.y + dy * f + ny * jitter });
          }
          jagPts.push(b);

          vfxAdd.moveTo(jagPts[0]!.x, jagPts[0]!.y);
          vfxCore.moveTo(jagPts[0]!.x, jagPts[0]!.y);
          for (let j = 1; j < jagPts.length; j++) {
            vfxAdd.lineTo(jagPts[j]!.x, jagPts[j]!.y);
            vfxCore.lineTo(jagPts[j]!.x, jagPts[j]!.y);
          }
          vfxAdd.stroke({ width: 4 * t + 1.5, color: col, alpha: t * 0.36, cap: 'round', join: 'round' });
          vfxCore.stroke({ width: 1.5 * t + 0.6, color: 0xffffff, alpha: t * 0.85, cap: 'round', join: 'round' });
        }
      } else if (ev.kind === 'sniper' && ev.x2 !== undefined && ev.y2 !== undefined) {
        const p1 = unitToScreen(ev.x1, ev.y1, tr);
        const p2 = unitToScreen(ev.x2, ev.y2, tr);
        if (!this.minimalVisual) {
          vfxAdd
            .moveTo(p1.x, p1.y)
            .lineTo(p2.x, p2.y)
            .stroke({ width: 4 * t + 1, color: col, alpha: t * 0.34, cap: 'round' });
        }
        vfxCore
          .moveTo(p1.x, p1.y)
          .lineTo(p2.x, p2.y)
          .stroke({ width: 1.4, color: this.minimalVisual ? col : 0xffffff, alpha: t * 0.85, cap: 'round' });
        if (!this.minimalVisual) {
          const cs = 5 * t + 2.5;
          vfxCore
            .moveTo(p2.x - cs, p2.y)
            .lineTo(p2.x + cs, p2.y)
            .moveTo(p2.x, p2.y - cs)
            .lineTo(p2.x, p2.y + cs)
            .stroke({ width: 1.3, color: col, alpha: t * 0.8 });
        }
      } else if (ev.kind === 'burst' && !this.minimalVisual) {
        const p1 = unitToScreen(ev.x1, ev.y1, tr);
        const r = hexSize * (1.55 - t * 1.1);
        vfxAdd.circle(p1.x, p1.y, r).stroke({ width: 2.2 * t + 0.8, color: col, alpha: t * 0.6 });
      } else if ((ev.kind === 'float_text' || ev.kind === 'phase_dmg') && ev.text && MAX_VISIBLE_FLOAT_TEXTS > 0) {
        floatTextCandidates.push(ev);
      }
    }

    // Keep only the newest MAX_VISIBLE_FLOAT_TEXTS to prevent overlapping text soup
    let floatIdx = 0;
    const startFloat = Math.max(0, floatTextCandidates.length - MAX_VISIBLE_FLOAT_TEXTS);
    for (let i = startFloat; i < floatTextCandidates.length; i++) {
      const ev = floatTextCandidates[i]!;
      const t = Math.max(0, 1 - ev.age / Math.max(0.001, ev.duration));
      const p1 = unitToScreen(ev.x1, ev.y1, tr);
      const isCrit =
        ev.text!.includes('!') ||
        ev.text!.includes('！') ||
        ev.text!.includes('暴擊') ||
        ev.text!.includes('毒焰爆破') ||
        ev.text!.includes('稜鏡化') ||
        ev.text!.includes('稜鏡大滿貫');
      const desiredSize = isCrit ? 12 : 10;
      const txt = this.acquireText(
        this.floatTextPool,
        floatIdx++,
        this.overlayLayer,
        desiredSize,
        ev.color,
      );
      if (txt.text !== ev.text) txt.text = ev.text!;
      txt.position.set(p1.x, p1.y - (1 - t) * 24);
      txt.alpha = t * 0.9;
      txt.scale.set(isCrit ? 1.08 - (1 - t) * 0.1 : 1);
    }
    this.hideUnused(this.floatTextPool, floatIdx);

    // Pooled Shockwaves (hidden in minimalVisual, softened in standard mode)
    for (let i = 0; i < MAX_VFX_SHOCKWAVES; i++) {
      const sw = this.feel.shockwaves[i]!;
      const sp = this.shockwaveSpritePool[i]!;
      if (!sw.active || this.minimalVisual) {
        sp.visible = false;
        continue;
      }
      const p = Math.max(0, Math.min(1, sw.age / Math.max(0.001, sw.duration)));
      const easeOut = 1 - (1 - p) * (1 - p);
      const radiusPx = (sw.startRadiusUnits + (sw.endRadiusUnits - sw.startRadiusUnits) * easeOut) * hexSize;
      const pos = unitToScreen(sw.ux, sw.uy, tr);
      sp.visible = true;
      sp.position.set(pos.x, pos.y);
      sp.tint = sw.color;
      sp.width = radiusPx * 2;
      sp.height = radiusPx * 2;
      sp.alpha = (1 - p) * sw.lineAlpha * 0.55;
    }

    // Pooled Particles (hidden in minimalVisual, softened in standard mode)
    for (let i = 0; i < MAX_VFX_PARTICLES; i++) {
      const pt = this.feel.particles[i]!;
      const sp = this.particleSpritePool[i]!;
      if (!pt.active || this.minimalVisual) {
        sp.visible = false;
        continue;
      }
      const p = Math.max(0, Math.min(1, pt.age / Math.max(0.001, pt.duration)));
      const tex = this.textureBank.vfx[pt.kind];
      if (sp.texture !== tex) sp.texture = tex;
      const pos = unitToScreen(pt.ux, pt.uy, tr);
      const pxSize = hexSize * pt.sizeScale * (1 - p * 0.45);
      sp.visible = true;
      sp.position.set(pos.x, pos.y);
      sp.tint = pt.color;
      sp.width = pxSize;
      sp.height = pxSize;
      sp.rotation = pt.rotation;
      sp.alpha = (1 - p) * 0.65;
    }

    // --- LAYER 5: Hover Reticle & Path Delta Badges ---
    this.renderHoverOverlay(state, interaction, placementPreview, demolishPreview, candidateByKey, towerByKey);

    // Synchronously render single deterministic WebGL2 frame
    this.app.renderer.render(this.app.stage);
  }

  private renderTower(
    tower: Tower,
    index: number,
    spriteIndex: number,
    state: GameState,
    interaction: RenderInteraction,
    eg: Graphics,
    shadowG: Graphics,
  ): void {
    const tr = this.transform;
    const { hexSize } = tr;
    const ys = getTransformYScale(tr);
    const oblique = isObliqueTransform(tr);
    const { x, y } = hexToScreen(tower.coord, tr);
    const isSelected = tower.id === state.selectedTowerId;
    const gemVis = GEM_VISUAL_SPECS[tower.color];
    const refractSpec = getTowerRefractionVisualSpec(
      tower.color,
      tower.elementSockets.map((s) => s.color),
      tower.tier,
    );
    const crystalSpec = refractSpec ?? gemVis;
    const tierProg = TIER_VISUAL_PROGRESSION[tower.tier];
    const awDef = tower.awakeningId ? AWAKENINGS_BY_ID[tower.awakeningId] : undefined;

    // Recoil pulse right after firing (deterministic from simTime - lastFireTime)
    const sinceFire = state.simTime - tower.lastFireTime;
    const recoil = sinceFire >= 0 && sinceFire < 0.14 ? 1 + 0.13 * (1 - sinceFire / 0.14) : 1;

    // 0. 2.5D extruded stone+gold hex pedestal & ground contact shadow (elevated on plateau if applicable)
    const plateauLift =
      oblique && (state.elevation?.[hexKey(tower.coord)] ?? 0) >= 1
        ? elevationOffsetPx(tr, VISUAL_ELEVATIONS.plateauHeight)
        : 0;
    const pedBaseY = y + plateauLift;
    const accentColor = awDef
      ? hexToPixiColor(awDef.primaryColor)
      : hexToPixiColor(crystalSpec.glowHex);
    const baseLift = oblique ? drawTowerPedestal25D(shadowG, x, pedBaseY, tr, accentColor) : 0;
    const ringY = pedBaseY + baseLift;
    const hoverBob = oblique && !this.minimalVisual ? Math.sin(state.simTime * 3.2 + tower.id * 1.3) * hexSize * 0.035 : 0;

    // 1. Selection / socket_target / Mirror Echo / Rule Core / Overcharge / Awakening rings on pedestal top
    if (tower.isMirrorEcho) {
      eg.poly(buildHexPoints(x, ringY, hexSize * 0.94, ys), true).stroke({ width: 2.0, color: 0x6bb8f5, alpha: 0.85 });
    }
    if (interaction.mode === 'socket_target' && getTowerMaxElementSockets(tower, state) > 0) {
      const pulse = 0.88 + 0.1 * Math.sin(state.simTime * 10);
      eg.poly(buildHexPoints(x, ringY, hexSize * pulse, ys), true).stroke({ width: 2.8, color: 0x38bdf8, alpha: 0.94 });
    } else if (isSelected) {
      eg.poly(buildHexPoints(x, ringY, hexSize * 0.98, ys), true).stroke({ width: 2.4, color: 0xffffff, alpha: 0.94 });
    }

    if (awDef) {
      const awCol =
        awDef.id === 'AW-PRISM'
          ? hslToPixiColor((state.simTime * 160) % 360, 95, 68)
          : hexToPixiColor(awDef.primaryColor);
      eg.poly(buildHexPoints(x, ringY, hexSize * 1.02, ys), true).stroke({ width: 2.2, color: awCol, alpha: 0.88 });
    }

    if (tower.overcharge > 0) {
      const ocCol =
        tower.overcharge >= 2
          ? hslToPixiColor((state.simTime * 140) % 360, 95, 68)
          : 0xfacc15;
      eg.poly(buildHexPoints(x, ringY, hexSize * 1.03, ys), true).stroke({
        width: tower.overcharge >= 2 ? 2.6 : 2.0,
        color: ocCol,
        alpha: 0.88,
      });
    }

    if (tower.ruleCoreIds.length > 0) {
      const coreCol = tower.ruleCoreIds.length >= 2 ? 0xf472b6 : 0xfacc15;
      drawDashedPoly(eg, x, ringY, hexSize * 0.89, 6, coreCol, tower.ruleCoreIds.length >= 2 ? 2.2 : 1.7, 0.8, Math.PI / 6, ys);
    }

    // 2. Tower crystal body: 3D upright faceted crystal spire in 2.5D, or flat top-down sprite in 2D
    const glowTint =
      tower.overcharge >= 2 || tower.awakeningId === 'AW-PRISM'
        ? hslToPixiColor((state.simTime * 140) % 360, 95, 65)
        : awDef
          ? hexToPixiColor(awDef.primaryColor)
          : hexToPixiColor(crystalSpec.glowHex);

    let gemCenterY = y;
    let badgeY = y + 1;
    if (oblique) {
      gemCenterY = drawCrystalSpire25D(
        eg,
        x,
        ringY - hexSize * 0.02 + hoverBob,
        hexSize,
        ys,
        tower.tier,
        {
          core: hexToPixiColor(crystalSpec.coreHex),
          highlight: hexToPixiColor(crystalSpec.highlightHex),
          mid: hexToPixiColor(crystalSpec.midHex),
          deep: hexToPixiColor(crystalSpec.deepHex),
          rim: accentColor,
        },
        {
          recoil,
          hasHalo: !this.minimalVisual && Boolean(refractSpec || awDef || tower.overcharge > 0 || tower.tier >= 5),
          haloColor: glowTint,
        },
      );
      badgeY = ringY + hexSize * 0.28 * ys;
    } else if (spriteIndex >= 0) {
      const gemTex = refractSpec
        ? this.textureBank.refractionGems[refractSpec.id][tower.tier]
        : this.textureBank.gems[tower.color][tower.tier];
      const gemSp = this.acquireSprite(
        this.towerSpritePool,
        spriteIndex,
        this.entitySpriteLayer,
        gemTex,
      );
      gemSp.position.set(x, y);
      gemSp.zIndex = Math.round(y * 10);
      const spriteSz = hexSize * 1.82 * recoil;
      gemSp.width = spriteSz;
      gemSp.height = spriteSz;
      gemSp.tint = 0xffffff;
    }

    // 3. Restrained additive bloom aura (hidden in minimalVisual to prevent bright washout)
    const glowSp = this.acquireSprite(
      this.towerGlowPool,
      index,
      this.entityGlowLayer,
      this.textureBank.vfx.vfx_glow_soft,
    );
    if (this.minimalVisual) {
      glowSp.visible = false;
    } else {
      glowSp.position.set(x, gemCenterY);
      glowSp.blendMode = 'add';
      glowSp.tint = glowTint;
      const glowSz = hexSize * (1.55 + tierProg.glowAlpha * 0.45 + (awDef ? 0.2 : 0)) * recoil;
      glowSp.width = glowSz;
      glowSp.height = glowSz;
      glowSp.alpha = Math.min(
        0.42,
        tierProg.glowAlpha * 0.36 + (tower.overcharge > 0 ? 0.08 : 0) + (awDef ? 0.08 : 0),
      );
    }

    // 4. Socketed element orbs around bottom pedestal rim
    if (tower.elementSockets.length > 0) {
      const spacing = tower.elementSockets.length >= 4 ? hexSize * 0.3 : hexSize * 0.36;
      for (let i = 0; i < tower.elementSockets.length; i++) {
        const sock = tower.elementSockets[i]!;
        const offset = (i - (tower.elementSockets.length - 1) / 2) * spacing;
        const sx = x + offset;
        const sy = ringY + hexSize * 0.6 * ys;
        eg.circle(sx, sy, Math.max(3.6, hexSize * 0.16))
          .fill({ color: hexToPixiColor(GEM_SPECS[sock.color].hexFill), alpha: 1 })
          .stroke({ width: 1.4, color: 0xffffff, alpha: 0.95 });
      }
    }

    // 5. Crisp Tier badge
    const badgeFill = awDef
      ? awDef.secondaryColor
      : tower.overcharge >= 2
        ? '#f0abfc'
        : tower.overcharge === 1
          ? '#fde047'
          : '#f8fafc';
    const badge = this.acquireText(
      this.towerBadgePool,
      index,
      this.entityLabelLayer,
      Math.max(9, Math.round(hexSize * (tower.overcharge > 0 || awDef ? 0.28 : 0.34))),
      badgeFill,
    );
    const baseLabel = tower.overcharge > 0 ? `T${tower.tier}+${tower.overcharge}` : `T${tower.tier}`;
    const masteryStars = (tower.masteryLevel ?? 0) > 0 ? '★'.repeat(tower.masteryLevel!) : '';
    const label = awDef ? `${awDef.badge}${baseLabel}${masteryStars}` : baseLabel;
    if (badge.text !== label) badge.text = label;
    if (badge.style.fill !== badgeFill) badge.style.fill = badgeFill;
    badge.position.set(x, badgeY);
  }

  private renderHoverOverlay(
    state: GameState,
    interaction: RenderInteraction,
    placementPreview: PlacementPreview | null,
    demolishPreview: PlacementPreview | null,
    candidateByKey: Map<string, unknown>,
    towerByKey: Map<string, unknown>,
  ): void {
    const og = this.overlayGraphics;
    og.clear();
    this.hoverBadgeText.visible = false;

    if (!interaction.hoverHex) return;
    const tr = this.transform;
    const { hexSize } = tr;
    const ys = getTransformYScale(tr);
    const hk = hexKey(interaction.hoverHex);
    const { x, y } = hexToScreen(interaction.hoverHex, tr);

    const drawBadge = (label: string, bgHex: number, textHex: string, minWidthPx: number): void => {
      if (this.hoverBadgeText.text !== label) this.hoverBadgeText.text = label;
      if (this.hoverBadgeText.style.fill !== textHex) this.hoverBadgeText.style.fill = textHex;
      const widthPx = Math.max(minWidthPx, Math.ceil(this.hoverBadgeText.width) + 16);
      const cx = Math.max(widthPx / 2 + 6, Math.min(tr.width - widthPx / 2 - 6, x));
      og.roundRect(cx - widthPx / 2, y - hexSize * ys - 20, widthPx, 19, 5)
        .fill({ color: bgHex, alpha: 0.94 })
        .stroke({ width: 1.2, color: hexToPixiColor(textHex), alpha: 0.85 });
      this.hoverBadgeText.position.set(cx, y - hexSize * ys - 10.5);
      this.hoverBadgeText.visible = true;
    };

    if (demolishPreview?.valid) {
      og.poly(buildHexPoints(x, y, hexSize * 0.92, ys), true)
        .fill({ color: 0xf59e0b, alpha: 0.3 })
        .stroke({ width: 2.6, color: 0xfbbf24, alpha: 0.98 });
      const deltaTxt =
        demolishPreview.deltaSteps !== 0
          ? ` (${demolishPreview.deltaSteps > 0 ? '+' : ''}${demolishPreview.deltaSteps}格)`
          : '';
      drawBadge(`⛏️ 拆牆 -${WALL_DEMOLISH_COST}G${deltaTxt}`, 0x451a03, '#fde047', 118);
    } else if (placementPreview) {
      if (placementPreview.valid) {
        if (placementPreview.onExistingWall) {
          og.poly(buildHexPoints(x, y, hexSize * 0.92, ys), true)
            .fill({ color: 0xfacc15, alpha: 0.24 })
            .stroke({ width: 2.4, color: 0xfde047, alpha: 0.96 });
          drawBadge('💎 點石成寶', 0x422006, '#fde047', 96);
        } else if (placementPreview.onPlateau) {
          const plY = y + (isObliqueTransform(tr) ? elevationOffsetPx(tr, VISUAL_ELEVATIONS.plateauHeight) : 0);
          og.poly(buildHexPoints(x, plY, hexSize * 0.92, ys), true)
            .fill({ color: 0xf59e0b, alpha: 0.28 })
            .stroke({ width: 2.4, color: 0xfcd34d, alpha: 0.98 });
          drawBadge('⛰ 高台建塔 (+1射程 +10%傷)', 0x451a03, '#fcd34d', 158);
        } else {
          og.poly(buildHexPoints(x, y, hexSize * 0.92, ys), true)
            .fill({ color: 0x34d399, alpha: 0.22 })
            .stroke({ width: 2.2, color: 0x34d399, alpha: 0.95 });
          const veinSuffix = state.terrain[hk] === 'vein' ? ' · ✨靈脈' : '';
          const label =
            placementPreview.deltaSteps > 0
              ? `+${placementPreview.deltaSteps}格 (+${placementPreview.deltaSeconds.toFixed(1)}s)${veinSuffix}`
              : `+0格${veinSuffix}`;
          drawBadge(label, 0x064e3b, '#6ee7b7', 92);
        }
      } else if (!candidateByKey.has(hk) && !towerByKey.has(hk)) {
        if (placementPreview.reason === '會封死怪物路徑！') {
          og.poly(buildHexPoints(x, y, hexSize * 0.92, ys), true)
            .fill({ color: 0xf43f5e, alpha: 0.28 })
            .stroke({ width: 2.2, color: 0xf43f5e, alpha: 0.96 });
          drawBadge('⛔ 封死路徑', 0x881337, '#fda4af', 92);
        } else {
          const tileHint = getTileHoverHint(state, interaction.hoverHex);
          if (tileHint) {
            og.poly(buildHexPoints(x, y, hexSize * 0.92, ys), true).stroke({
              width: 2.4,
              color: hexToPixiColor(tileHint.strokeHex),
              alpha: 0.96,
            });
            drawBadge(tileHint.label, hexToPixiColor(tileHint.bgHex), tileHint.textHex, 120);
          } else {
            og.poly(buildHexPoints(x, y, hexSize * 0.92, ys), true)
              .fill({ color: 0xf43f5e, alpha: 0.28 })
              .stroke({ width: 2.2, color: 0xf43f5e, alpha: 0.96 });
          }
        }
      }
    } else if (interaction.mode === 'pin_hex') {
      const selectedTower = state.towers.find((t) => t.id === state.selectedTowerId);
      const inRange = selectedTower
        ? hexDistance(selectedTower.coord, interaction.hoverHex) <= getTowerEffectiveRange(selectedTower, state)
        : false;
      og.poly(buildHexPoints(x, y, hexSize * 0.92, ys), true).stroke({
        width: 2.5,
        color: inRange ? 0x4ade80 : 0xf43f5e,
        alpha: 0.96,
      });
    } else if (interaction.mode === 'move_fixture' && interaction.movingFixtureFrom) {
      const fp = hexToScreen(interaction.movingFixtureFrom, tr);
      og.poly(buildHexPoints(fp.x, fp.y, hexSize * 0.94, ys), true).stroke({
        width: 2.8,
        color: 0xfacc15,
        alpha: 0.98,
      });
      if (!hexEquals(interaction.hoverHex, interaction.movingFixtureFrom)) {
        const prev = canMoveSchoolFixture(state, interaction.movingFixtureFrom, interaction.hoverHex);
        og.poly(buildHexPoints(x, y, hexSize * 0.92, ys), true)
          .fill({ color: prev.valid ? 0x22c55e : 0xf43f5e, alpha: prev.valid ? 0.24 : 0.28 })
          .stroke({ width: 2.4, color: prev.valid ? 0x4ade80 : 0xf43f5e, alpha: 0.96 });
        if (prev.valid && prev.newPathLength !== undefined) {
          drawBadge(`搬移 → 路徑 ${prev.newPathLength}`, 0x064e3b, '#a7f3d0', 110);
        } else if (!prev.valid && prev.reason) {
          drawBadge(prev.reason, 0x4c0519, '#fecdd3', 100);
        }
      }
    } else if (interaction.mode === 'move_slate') {
      if (!interaction.movingSlateFrom) {
        for (const sk of Object.keys(state.slates ?? {})) {
          const [sq, sr] = sk.split(',').map(Number);
          const sp = hexToScreen({ q: sq!, r: sr! }, tr);
          og.poly(buildHexPoints(sp.x, sp.y, hexSize * 0.92, ys), true).stroke({
            width: sk === hk ? 2.8 : 1.8,
            color: sk === hk ? 0xfacc15 : 0x38bdf8,
            alpha: sk === hk ? 0.98 : 0.78,
          });
        }
        if (state.slates?.[hk]) {
          drawBadge('點擊選取此石板', 0x0f172a, '#fef08a', 104);
        }
      } else {
        const fp = hexToScreen(interaction.movingSlateFrom, tr);
        og.poly(buildHexPoints(fp.x, fp.y, hexSize * 0.94, ys), true).stroke({
          width: 2.8,
          color: 0xfacc15,
          alpha: 0.98,
        });
        if (!hexEquals(interaction.hoverHex, interaction.movingSlateFrom)) {
          const prev = canMoveSlate(state, interaction.movingSlateFrom, interaction.hoverHex);
          og.poly(buildHexPoints(x, y, hexSize * 0.92, ys), true)
            .fill({ color: prev.valid ? 0x22c55e : 0xf43f5e, alpha: prev.valid ? 0.24 : 0.28 })
            .stroke({ width: 2.4, color: prev.valid ? 0x4ade80 : 0xf43f5e, alpha: 0.96 });
          if (prev.valid) {
            drawBadge('免費搬移石板', 0x064e3b, '#a7f3d0', 104);
          } else {
            drawBadge(prev.reason ?? '不可搬移至此', 0x4c0519, '#fecdd3', 104);
          }
        }
      }
    } else if (interaction.mode === 'normal' && !candidateByKey.has(hk) && !towerByKey.has(hk)) {
      const tileHint = getTileHoverHint(state, interaction.hoverHex);
      if (tileHint) {
        og.poly(buildHexPoints(x, y, hexSize * 0.92, ys), true).stroke({
          width: 2.2,
          color: hexToPixiColor(tileHint.strokeHex),
          alpha: 0.94,
        });
        drawBadge(tileHint.label, hexToPixiColor(tileHint.bgHex), tileHint.textHex, 120);
      }
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.app.destroy(
      { removeView: false },
      { children: true, context: true, style: true, texture: false, textureSource: false },
    );
    this.textureBank.dispose();
  }
}

function resolveUntainted2DCanvas(canvas: HTMLCanvasElement): HTMLCanvasElement {
  if (canvas.getContext('2d')) {
    return canvas;
  }
  const fresh = document.createElement('canvas');
  fresh.id = canvas.id;
  fresh.className = canvas.className;
  canvas.parentElement?.replaceChild(fresh, canvas);
  return fresh;
}

/**
 * Factory creating the primary PixiJS v8 WebGL2 renderer with automatic graceful
 * fallback to Canvas2DRenderer when WebGL is unavailable or ?renderer=canvas2d is set.
 */
export async function createGameRenderer(
  canvas: HTMLCanvasElement,
  initialState: GameState,
  options: CreateRendererOptions = {},
): Promise<GameRenderer> {
  if (options.forceCanvas2D || typeof document === 'undefined' || !probeWebGLSupport()) {
    await loadEnemyAtlasImage();
    return new Canvas2DRenderer(canvas, initialState);
  }
  try {
    return await PixiRenderer.create(canvas, initialState, {
      testMode: options.testMode,
      screenShakeEnabled: options.screenShakeEnabled,
    });
  } catch (err) {
    console.warn('[Renderer] WebGL2 PixiRenderer unavailable, falling back to Canvas2DRenderer:', err);
    await loadEnemyAtlasImage();
    const fallbackCanvas = resolveUntainted2DCanvas(canvas);
    return new Canvas2DRenderer(fallbackCanvas, initialState);
  }
}
