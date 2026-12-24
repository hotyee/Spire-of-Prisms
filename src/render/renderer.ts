import { ECONOMY } from '../core/data';
import { HEX_DIR_LABELS, hexKey } from '../core/hex';
import { FUSED_TERRAIN_META } from '../core/spire2-world';
import { RUNIC_SLATE_META } from '../core/terraform';
import type { GameState, HexCoord } from '../core/types';
import type { ViewMode } from './projection';

export type { ViewMode };

export interface BoardTransform {
  hexSize: number;
  originX: number;
  originY: number;
  width: number;
  height: number;
  yScale?: number;
}

export interface RenderInteraction {
  hoverHex: HexCoord | null;
  mode: 'normal' | 'socket_target' | 'pin_dir' | 'pin_hex' | 'demolish_wall' | 'place_wall' | 'terraform' | 'move_fixture';
  hoverDirPreview: number | null;
  activeTerraformCardUid?: string | null;
  movingFixtureFrom?: HexCoord | null;
}

export type RendererKind = 'pixi' | 'canvas2d';

export interface BossBannerInfo {
  archetype: string;
  name: string;
  phaseLabel: string;
  accentHex: string;
  hpRatio: number;
  isTransitionFlash: boolean;
}

export interface TileHoverHint {
  label: string;
  bgHex: string;
  textHex: string;
  strokeHex: string;
}

export function getTileHoverHint(state: GameState, coord: HexCoord): TileHoverHint | null {
  const k = hexKey(coord);
  const kind = state.tiles[k];
  const terrain = state.terrain[k];
  const fused = state.fusedTerrain?.[k];
  const canInteract = state.phase === 'PLACE_5' || state.phase === 'PREP';

  const slateId = state.slates?.[k];
  if (slateId) {
    const meta = RUNIC_SLATE_META[slateId];
    return {
      label: `${meta.name} · ${meta.description}`,
      bgHex: '#1e1b4b',
      textHex: '#f8fafc',
      strokeHex: meta.color,
    };
  }
  if (kind === 'checkpoint') {
    return {
      label: '★ 中繼點 · 純路徑折返點（無數量上限，可自由插序）',
      bgHex: '#3b0764',
      textHex: '#fde047',
      strokeHex: '#f59e0b',
    };
  }

  if (kind === 'mine') {
    const canAfford = canInteract && state.gold >= ECONOMY.excavateMineCost;
    return {
      label: canAfford
        ? `⛏ 點擊開採 (${ECONOMY.excavateMineCost}G) → 靈脈 +1重抽 +1變色`
        : `⛏ 晶礦 (${ECONOMY.excavateMineCost}G 可開採 → 靈脈 +1重抽 +1變色)`,
      bgHex: canAfford ? '#064e3b' : '#1e293b',
      textHex: canAfford ? '#6ee7b7' : '#fde047',
      strokeHex: canAfford ? '#34d399' : '#f59e0b',
    };
  }
  if (kind === 'ancient_prism') {
    const restored = state.restoredPrisms.includes(k);
    if (restored) {
      if (state.schoolId === 'prism_lens') {
        const curDir = state.prismDirs?.[k];
        const dirText = curDir !== undefined ? HEX_DIR_LABELS[curDir]! : '自動順轉 +60°';
        const moveHint = state.spire ? '旋轉／搬移' : '免費旋轉';
        return {
          label: `🔷 折光稜鏡 · 出射 ${dirText} · ${canInteract ? `點擊${moveHint}` : '備戰階段可調整'}`,
          bgHex: '#0c4a6e',
          textHex: '#e0f2fe',
          strokeHex: '#38bdf8',
        };
      }
      return {
        label: state.spire
          ? '✦ 已覺醒稜鏡 · 2格 +15%傷/+1射程 · 折射藍光（可免費搬移）'
          : '✦ 已覺醒稜鏡 · 2格 +15%傷/+1射程 · 折射藍光',
        bgHex: '#3b0764',
        textHex: '#f0abfc',
        strokeHex: '#e879f9',
      };
    }
    const canAfford = canInteract && state.gold >= ECONOMY.restorePrismCost;
    return {
      label: canAfford
        ? `◇ 點擊修復 (${ECONOMY.restorePrismCost}G) → 2格 +15%傷/+1射程`
        : `◇ 古代稜鏡 (${ECONOMY.restorePrismCost}G 可修復 → 2格光環)`,
      bgHex: canAfford ? '#3b0764' : '#1e293b',
      textHex: canAfford ? '#f0abfc' : '#d8b4fe',
      strokeHex: canAfford ? '#e879f9' : '#a855f7',
    };
  }
  if (kind === 'ember_crucible') {
    return {
      label: '🔥 炎心爐 · 紅塔可主動引爆半徑 2 格熔核共振（可免費搬移）',
      bgHex: '#450a0a',
      textHex: '#fed7aa',
      strokeHex: '#f97316',
    };
  }
  if (kind === 'arc_pylon') {
    return {
      label: '⚡ 導雷樁 · 黃塔可主動導電延距 3 格並 +20% 增傷（可免費搬移）',
      bgHex: '#422006',
      textHex: '#fef08a',
      strokeHex: '#facc15',
    };
  }
  if (kind === 'chasm') {
    return {
      label: '🕳 深淵裂隙 · 怪物無法通行 · 藍光貫穿延距(+2)並 +15% 聚焦傷害',
      bgHex: '#0f172a',
      textHex: '#93c5fd',
      strokeHex: '#6366f1',
    };
  }
  if (fused) {
    const meta = FUSED_TERRAIN_META[fused];
    const palette =
      fused === 'magma_core'
        ? { bgHex: '#5c1206', textHex: '#fef08a', strokeHex: '#fbbf24' }
        : fused === 'stasis_bog'
          ? { bgHex: '#3b0764', textHex: '#f5d0fe', strokeHex: '#e879f9' }
          : { bgHex: '#134e4a', textHex: '#cffafe', strokeHex: '#67e8f9' };
    return {
      label: `${meta.name}（融合）· ${meta.summary} (不可建塔)`,
      ...palette,
    };
  }
  if (terrain === 'lava') {
    return {
      label:
        state.schoolId === 'sculptor'
          ? '🌋 熔岩裂隙 · 1.25× 地形傷＋強灼燒 (不可建塔；鄰熔岩→星核岩漿，鄰泥沼→蒸汽裂口)'
          : '🌋 熔岩裂隙 · 怪物每秒灼燒 2.5% 生命 (不可建塔)',
      bgHex: '#431407',
      textHex: '#fdba74',
      strokeHex: '#f97316',
    };
  }
  if (terrain === 'mire') {
    return {
      label:
        state.schoolId === 'sculptor'
          ? '🟣 晶化泥沼 · 0.65× 地形傷＋緩速 25%＋毒 (不可建塔；鄰泥沼→時滯沼澤，鄰熔岩→蒸汽裂口)'
          : '🟣 晶化泥沼 · 怪物移速 -25% (不可建塔)',
      bgHex: '#2e1065',
      textHex: '#ddd6fe',
      strokeHex: '#8b5cf6',
    };
  }
  if (terrain === 'ice_slide') {
    return {
      label: '❄️ 寒霜冰道 · 怪物移速 +35% (不可建塔)',
      bgHex: '#082f49',
      textHex: '#bae6fd',
      strokeHex: '#38bdf8',
    };
  }
  if (terrain === 'warp_a' || terrain === 'warp_b') {
    return {
      label: `🌀 時空傳送門 ${terrain === 'warp_a' ? 'A↔B' : 'B↔A'} · 怪物可雙向瞬移`,
      bgHex: '#164e63',
      textHex: '#67e8f9',
      strokeHex: '#22d3ee',
    };
  }
  if (kind === 'plateau') {
    return {
      label: '⛰ 戰術高台 · 阻擋地面怪 · 5選1可建塔 (+1射程 / +10%傷害)',
      bgHex: '#451a03',
      textHex: '#fcd34d',
      strokeHex: '#f59e0b',
    };
  }
  if (terrain === 'vein' && kind === 'empty') {
    return {
      label:
        state.schoolId === 'sculptor'
          ? '✨ 靈脈 · 放大鄰近 1 環地貌／石板傷 +30%（無直接傷害）'
          : '✨ 靈脈高台 · 建塔享 +8% 攻速 / +5% 效應',
      bgHex: '#064e3b',
      textHex: '#a7f3d0',
      strokeHex: '#10b981',
    };
  }
  return null;
}

export const CAMERA_MIN_ZOOM = 1;
export const CAMERA_MAX_ZOOM = 2.6;

export interface CameraState {
  zoom: number;
  panX: number;
  panY: number;
}

export const DEFAULT_CAMERA: Readonly<CameraState> = {
  zoom: 1,
  panX: 0,
  panY: 0,
};

export function clampCamera(base: BoardTransform, camera: CameraState): CameraState {
  const rawZoom = Number.isFinite(camera.zoom) ? camera.zoom : 1;
  const zoom = Math.max(CAMERA_MIN_ZOOM, Math.min(CAMERA_MAX_ZOOM, rawZoom));
  if (zoom <= 1.005) {
    return { zoom: 1, panX: 0, panY: 0 };
  }
  const maxPanX = Math.max(24, (base.width * (zoom - 1)) / 2 + base.hexSize * zoom * 1.2);
  const maxPanY = Math.max(24, (base.height * (zoom - 1)) / 2 + base.hexSize * zoom * 1.2);
  const rawPanX = Number.isFinite(camera.panX) ? camera.panX : 0;
  const rawPanY = Number.isFinite(camera.panY) ? camera.panY : 0;
  return {
    zoom,
    panX: Math.max(-maxPanX, Math.min(maxPanX, rawPanX)),
    panY: Math.max(-maxPanY, Math.min(maxPanY, rawPanY)),
  };
}

export function applyCameraToTransform(base: BoardTransform, camera: CameraState): BoardTransform {
  const c = clampCamera(base, camera);
  if (c.zoom === 1 && c.panX === 0 && c.panY === 0) {
    return base;
  }
  const cx = base.width / 2;
  const cy = base.height / 2;
  return {
    hexSize: base.hexSize * c.zoom,
    originX: cx + (base.originX - cx) * c.zoom + c.panX,
    originY: cy + (base.originY - cy) * c.zoom + c.panY,
    width: base.width,
    height: base.height,
    yScale: base.yScale,
  };
}

export function zoomCameraAroundPoint(
  base: BoardTransform,
  camera: CameraState,
  targetZoom: number,
  focalX: number,
  focalY: number,
): CameraState {
  const cur = clampCamera(base, camera);
  const nextZoom = Math.max(CAMERA_MIN_ZOOM, Math.min(CAMERA_MAX_ZOOM, targetZoom));
  if (nextZoom <= 1.005) {
    return { zoom: 1, panX: 0, panY: 0 };
  }
  const cx = base.width / 2;
  const cy = base.height / 2;
  const baseRelX = (focalX - cx - cur.panX) / cur.zoom;
  const baseRelY = (focalY - cy - cur.panY) / cur.zoom;
  const nextPanX = focalX - cx - baseRelX * nextZoom;
  const nextPanY = focalY - cy - baseRelY * nextZoom;
  return clampCamera(base, { zoom: nextZoom, panX: nextPanX, panY: nextPanY });
}

export function panCameraBy(
  base: BoardTransform,
  camera: CameraState,
  deltaX: number,
  deltaY: number,
): CameraState {
  const cur = clampCamera(base, camera);
  if (cur.zoom <= 1.005) {
    return { zoom: 1, panX: 0, panY: 0 };
  }
  return clampCamera(base, {
    zoom: cur.zoom,
    panX: cur.panX + deltaX,
    panY: cur.panY + deltaY,
  });
}

/**
 * Presentation seam decoupling GameState rendering from specific graphics backends.
 * M0-M2: Canvas2DRenderer | M3+: PixiRenderer (WebGL2) with automatic Canvas2D fallback.
 */
export interface GameRenderer {
  readonly kind: RendererKind;
  resize(state: GameState): BoardTransform;
  getTransform(): BoardTransform;
  getBaseTransform(): BoardTransform;
  getCamera(): CameraState;
  setCamera(camera: CameraState): BoardTransform;
  getViewMode(): ViewMode;
  setViewMode(mode: ViewMode, state: GameState): BoardTransform;
  setScreenShakeEnabled(enabled: boolean): void;
  setMinimalVisual(enabled: boolean): void;
  getLastShakeOffset(): { x: number; y: number };
  render(state: GameState, interaction: RenderInteraction): void;
  dispose(): void;
}
