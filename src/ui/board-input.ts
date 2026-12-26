import { hexKey, isInBounds } from '../core/hex';
import { getDirectionIndexFromTowerToPixel, type GameCommand } from '../core/simulation';
import type { GameState, HexCoord } from '../core/types';
import {
  screenToHex,
  screenToUnit,
  type BoardTransform,
  type GameRenderer,
  type RenderInteraction,
} from '../render/board-geometry';
import { panCameraBy, zoomCameraAroundPoint, type CameraState } from '../render/renderer';

export interface BoardInputDeps {
  isInteractive: () => boolean;
  getRenderer: () => GameRenderer | null;
  getState: () => GameState;
  getTransform: () => BoardTransform;
  getCameraState: () => CameraState;
  applyCamera: (next: CameraState) => void;
  interaction: RenderInteraction;
  getPendingTouchHex: () => HexCoord | null;
  setPendingTouchHex: (hex: HexCoord | null) => void;
  setPendingTouchDir: (dir: number | null) => void;
  clearTouchPreview: () => void;
  renderTouchActionBar: () => void;
  handleTouchTap: (pt: { x: number; y: number }) => void;
  executeBoardClickAt: (h: HexCoord, pt: { x: number; y: number }) => void;
  setMode: (mode: RenderInteraction['mode']) => void;
  dispatch: (cmd: GameCommand) => boolean;
}

export function bindBoardCanvasEvents(targetCanvas: HTMLCanvasElement, deps: BoardInputDeps): void {
  const { interaction } = deps;
  const activeTouches = new Map<number, { x: number; y: number }>();
  let touchStartPt: { x: number; y: number } | null = null;
  let touchLastPt: { x: number; y: number } | null = null;
  let touchGestureMoved = false;
  let lastPinchDist = 0;
  let lastPinchMid: { x: number; y: number } | null = null;
  let lastTouchHandledAt = 0;

  const getCanvasPointer = (ev: { clientX: number; clientY: number }): { x: number; y: number } => {
    const rect = targetCanvas.getBoundingClientRect();
    return { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
  };

  const resetAllActiveTouches = () => {
    activeTouches.clear();
    touchStartPt = null;
    touchLastPt = null;
    touchGestureMoved = false;
    lastPinchDist = 0;
    lastPinchMid = null;
  };

  const syncTwoFingerPinchBaseline = () => {
    const pts = Array.from(activeTouches.values());
    const a = pts[0];
    const b = pts[1];
    if (a && b) {
      lastPinchDist = Math.hypot(b.x - a.x, b.y - a.y);
      lastPinchMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    } else {
      lastPinchDist = 0;
      lastPinchMid = null;
    }
  };

  window.addEventListener('blur', resetAllActiveTouches);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) resetAllActiveTouches();
  });

  targetCanvas.addEventListener('pointerdown', (ev) => {
    if (ev.pointerType !== 'touch') return;
    lastTouchHandledAt = performance.now();
    if (!deps.isInteractive()) return;
    ev.preventDefault();
    const pt = getCanvasPointer(ev);
    activeTouches.set(ev.pointerId, pt);
    try {
      targetCanvas.setPointerCapture(ev.pointerId);
    } catch {
      // Synthetic pointer events in headless tests may not have active capture state
    }

    if (activeTouches.size === 1) {
      touchStartPt = pt;
      touchLastPt = pt;
      touchGestureMoved = false;
      lastPinchDist = 0;
      lastPinchMid = null;
    } else if (activeTouches.size === 2) {
      touchGestureMoved = true;
      syncTwoFingerPinchBaseline();
    } else {
      touchGestureMoved = true;
    }
  });

  targetCanvas.addEventListener('pointermove', (ev) => {
    if (ev.pointerType !== 'touch') return;
    if (!deps.isInteractive()) return;
    const renderer = deps.getRenderer();
    if (!renderer) return;
    if (!activeTouches.has(ev.pointerId)) return;
    ev.preventDefault();
    const pt = getCanvasPointer(ev);
    activeTouches.set(ev.pointerId, pt);

    if (activeTouches.size === 2) {
      const pts = Array.from(activeTouches.values());
      const a = pts[0]!;
      const b = pts[1]!;
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (lastPinchDist > 8 && lastPinchMid) {
        const base = renderer.getBaseTransform();
        const scale = dist / lastPinchDist;
        const cameraState = deps.getCameraState();
        let nextCam = zoomCameraAroundPoint(base, cameraState, cameraState.zoom * scale, mid.x, mid.y);
        nextCam = panCameraBy(base, nextCam, mid.x - lastPinchMid.x, mid.y - lastPinchMid.y);
        deps.applyCamera(nextCam);
      }
      lastPinchDist = dist;
      lastPinchMid = mid;
      touchGestureMoved = true;
      return;
    }

    if (activeTouches.size === 1 && touchStartPt && touchLastPt) {
      const totalMoved = Math.hypot(pt.x - touchStartPt.x, pt.y - touchStartPt.y);
      const state = deps.getState();
      const transform = deps.getTransform();
      const cameraState = deps.getCameraState();
      if (interaction.mode === 'pin_dir' && state.selectedTowerId !== null) {
        // Ignore tiny 1-6px tap jitter so tap #1 previews cleanly at pointerup;
        // deliberate drags (>6px) live-aim the beam and keep preview open for explicit confirm.
        if (totalMoved > 6) {
          touchGestureMoved = true;
          const tower = state.towers.find((t) => t.id === state.selectedTowerId);
          if (tower) {
            const u = screenToUnit(pt.x, pt.y, transform);
            const dir = getDirectionIndexFromTowerToPixel(tower.coord, u.x, u.y);
            interaction.hoverDirPreview = dir;
            deps.setPendingTouchDir(dir);
            const h = screenToHex(pt.x, pt.y, transform);
            if (isInBounds(h, state.map.cols, state.map.rows) && state.tiles[hexKey(h)] !== 'void') {
              deps.setPendingTouchHex(h);
              interaction.hoverHex = h;
              deps.renderTouchActionBar();
            }
          }
        }
      } else if (cameraState.zoom > 1.01 && totalMoved > 8) {
        touchGestureMoved = true;
        const base = renderer.getBaseTransform();
        deps.applyCamera(panCameraBy(base, cameraState, pt.x - touchLastPt.x, pt.y - touchLastPt.y));
      } else if (totalMoved > 14) {
        touchGestureMoved = true;
      }
      touchLastPt = pt;
    }
  });

  const handleTouchEnd = (ev: PointerEvent, isCancel: boolean) => {
    if (ev.pointerType !== 'touch') return;
    // Unconditionally stamp touch time so compatibility `click` after pan/pinch/drag is suppressed
    lastTouchHandledAt = performance.now();
    if (!activeTouches.has(ev.pointerId)) return;
    const pt = getCanvasPointer(ev);
    const wasSingleTap = !isCancel && activeTouches.size === 1 && !touchGestureMoved;
    activeTouches.delete(ev.pointerId);
    if (activeTouches.size === 2) {
      // Re-baseline pinch distance/midpoint if a 3rd finger lifted
      syncTwoFingerPinchBaseline();
    } else if (activeTouches.size < 2) {
      lastPinchDist = 0;
      lastPinchMid = null;
    }
    if (activeTouches.size === 1) {
      const remaining = Array.from(activeTouches.values())[0]!;
      touchStartPt = remaining;
      touchLastPt = remaining;
      touchGestureMoved = true; // Lifting second finger of a pinch must never fire a tap
    }
    if (activeTouches.size === 0) {
      touchStartPt = null;
      touchLastPt = null;
    }
    if (wasSingleTap && deps.isInteractive()) {
      deps.handleTouchTap(pt);
    }
  };

  targetCanvas.addEventListener('pointerup', (ev) => handleTouchEnd(ev, false));
  targetCanvas.addEventListener('pointercancel', (ev) => handleTouchEnd(ev, true));
  targetCanvas.addEventListener('lostpointercapture', (ev) => {
    if (ev.pointerType === 'touch' && activeTouches.has(ev.pointerId)) {
      handleTouchEnd(ev, true);
    }
  });

  targetCanvas.addEventListener('mousemove', (ev) => {
    if (performance.now() - lastTouchHandledAt < 500) return;
    if (!deps.isInteractive()) return;
    const state = deps.getState();
    const transform = deps.getTransform();
    const pt = getCanvasPointer(ev);
    const h = screenToHex(pt.x, pt.y, transform);
    interaction.hoverHex =
      isInBounds(h, state.map.cols, state.map.rows) && state.tiles[hexKey(h)] !== 'void' ? h : null;

    if (interaction.mode === 'pin_dir' && state.selectedTowerId !== null) {
      const tower = state.towers.find((t) => t.id === state.selectedTowerId);
      if (tower) {
        const u = screenToUnit(pt.x, pt.y, transform);
        interaction.hoverDirPreview = getDirectionIndexFromTowerToPixel(tower.coord, u.x, u.y);
      }
    }
  });

  targetCanvas.addEventListener('mouseleave', () => {
    if (deps.getPendingTouchHex()) return;
    interaction.hoverHex = null;
    interaction.hoverDirPreview = null;
  });

  targetCanvas.addEventListener('click', (ev) => {
    if (performance.now() - lastTouchHandledAt < 500) return;
    if (!deps.isInteractive()) return;
    deps.clearTouchPreview();
    const pt = getCanvasPointer(ev);
    const h = screenToHex(pt.x, pt.y, deps.getTransform());
    deps.executeBoardClickAt(h, pt);
  });

  targetCanvas.addEventListener('contextmenu', (ev) => {
    ev.preventDefault();
    if (!deps.isInteractive()) return;
    deps.clearTouchPreview();
    if (interaction.mode !== 'normal') {
      deps.setMode('normal');
      return;
    }
    const state = deps.getState();
    if (state.phase === 'PLACE_5' && state.candidates.length > 0) {
      deps.dispatch({ type: 'UNDO_LAST_CANDIDATE' });
    }
  });
}
