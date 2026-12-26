import { describe, expect, it } from 'vitest';
import { createRunState } from '../../src/core/simulation';
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '../../src/platform/storage';
import type { PlatformAdapter } from '../../src/platform/types';
import { computeBoardTransform } from '../../src/render/board-geometry';
import {
  applyCameraToTransform,
  CAMERA_MAX_ZOOM,
  CAMERA_MIN_ZOOM,
  clampCamera,
  DEFAULT_CAMERA,
  panCameraBy,
  zoomCameraAroundPoint,
} from '../../src/render/renderer';

function createMemoryPlatformAdapter(): PlatformAdapter {
  const store = new Map<string, string>();
  return {
    kind: 'web',
    isDemo: false,
    loadSave: (k) => store.get(k) ?? null,
    writeSave: (k, v) => {
      store.set(k, v);
      return true;
    },
    clearSave: (k) => {
      store.delete(k);
    },
    unlockAchievement: () => {},
  };
}

describe('M3.6: Mobile Camera Zoom/Pan, Compact Board Framing & Touch Settings', () => {
  it('returns bit-exact base transform at default zoom=1 and clamps out-of-range camera inputs', () => {
    const state = createRunState(42);
    const base = computeBoardTransform(state, 940, 650);

    expect(applyCameraToTransform(base, DEFAULT_CAMERA)).toBe(base);
    expect(applyCameraToTransform(base, { zoom: 1.002, panX: 50, panY: -50 })).toBe(base);

    const clampedLow = clampCamera(base, { zoom: 0.2, panX: 999, panY: -999 });
    expect(clampedLow).toEqual({ zoom: CAMERA_MIN_ZOOM, panX: 0, panY: 0 });

    const clampedHigh = clampCamera(base, { zoom: 10, panX: 99999, panY: -99999 });
    expect(clampedHigh.zoom).toBe(CAMERA_MAX_ZOOM);
    expect(Math.abs(clampedHigh.panX)).toBeLessThan(2000);
    expect(Math.abs(clampedHigh.panY)).toBeLessThan(2000);
  });

  it('preserves the focal screen point when zooming around an arbitrary pinch midpoint', () => {
    const state = createRunState(42);
    const base = computeBoardTransform(state, 390, 460);
    const focalX = 115;
    const focalY = 180;

    // Convert focal screen point to base-space unit coordinates before zoom
    const beforeU = {
      x: (focalX - base.originX) / base.hexSize,
      y: (focalY - base.originY) / base.hexSize,
    };

    const zoomedCam = zoomCameraAroundPoint(base, DEFAULT_CAMERA, 2.0, focalX, focalY);
    expect(zoomedCam.zoom).toBeCloseTo(2.0, 5);
    const zoomedTr = applyCameraToTransform(base, zoomedCam);

    // Same unit coordinate should project back to the exact focal screen point
    const projectedX = zoomedTr.originX + beforeU.x * zoomedTr.hexSize;
    const projectedY = zoomedTr.originY + beforeU.y * zoomedTr.hexSize;
    expect(projectedX).toBeCloseTo(focalX, 4);
    expect(projectedY).toBeCloseTo(focalY, 4);

    // Panning while zoomed shifts pan cleanly; panning at zoom=1 stays locked at 0
    const panned = panCameraBy(base, zoomedCam, 35, -20);
    expect(panned.panX).toBeCloseTo(zoomedCam.panX + 35, 4);
    expect(panned.panY).toBeCloseTo(zoomedCam.panY - 20, 4);
    expect(panCameraBy(base, DEFAULT_CAMERA, 35, -20)).toEqual(DEFAULT_CAMERA);
  });

  it('uses tighter padding on compact mobile viewports while preserving desktop framing', () => {
    const state = createRunState(42);
    const mobileTr = computeBoardTransform(state, 390, 440);
    const desktopTr = computeBoardTransform(state, 940, 640);

    // Mobile compact padding (10px) yields noticeably larger hexes than desktop padding (28px) on 390px width
    const unitW = (state.map.cols + 0.5) * Math.sqrt(3);
    expect(mobileTr.hexSize).toBeCloseTo((390 - 20) / unitW, 4);
    expect(desktopTr.hexSize).toBeCloseTo(
      Math.min((940 - 56) / unitW, (640 - 52) / (state.map.rows * 1.5 + 0.5)),
      4,
    );
  });

  it('persists touchConfirmMode in UserSettings with backward-compatible default "preview"', () => {
    const platform = createMemoryPlatformAdapter();
    // Legacy save lacking touchConfirmMode defaults cleanly to 'preview'
    platform.writeSave(
      'settings',
      JSON.stringify({ muted: true, volume: 0.5, defaultSpeed: 2, screenShake: false }),
    );
    const legacy = loadSettings(platform);
    expect(legacy.touchConfirmMode).toBe('preview');
    expect(legacy.muted).toBe(true);
    expect(legacy.defaultSpeed).toBe(2);

    // Saving 'instant' roundtrips cleanly
    saveSettings(platform, { ...DEFAULT_SETTINGS, touchConfirmMode: 'instant' });
    expect(loadSettings(platform).touchConfirmMode).toBe('instant');

    // Invalid value sanitizes back to 'preview'
    platform.writeSave('settings', JSON.stringify({ touchConfirmMode: 'bogus' }));
    expect(loadSettings(platform).touchConfirmMode).toBe('preview');
  });
});
