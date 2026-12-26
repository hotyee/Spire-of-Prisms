import { axialToUnitPixel, SQRT3, unitPixelToAxial } from '../core/hex';
import type { GameState, HexCoord } from '../core/types';
import { getTransformYScale, getYScaleForViewMode, type ViewMode } from './projection';
import type { BoardTransform } from './renderer';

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
