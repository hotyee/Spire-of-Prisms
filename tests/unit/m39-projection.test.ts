import { describe, expect, it } from 'vitest';
import { hexEquals } from '../../src/core/hex';
import { createRunState, listAllMapHexes } from '../../src/core/simulation';
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '../../src/platform/storage';
import type { PlatformAdapter } from '../../src/platform/types';
import { computeBoardTransform, hexToScreen, screenToHex } from '../../src/render/board-geometry';
import {
  elevationOffsetPx,
  getChasmInnerFaces,
  getHexFrontFaces,
  getHexVertices2D,
  isObliqueTransform,
  OBLIQUE_Y_SCALE,
} from '../../src/render/projection';
import { applyCameraToTransform, zoomCameraAroundPoint } from '../../src/render/renderer';

function createMemoryPlatform(): PlatformAdapter {
  const store = new Map<string, string>();
  return {
    kind: 'web',
    isDemo: false,
    loadSave: (slot) => store.get(slot) ?? null,
    writeSave: (slot, data) => {
      store.set(slot, data);
      return true;
    },
    clearSave: (slot) => {
      store.delete(slot);
    },
    unlockAchievement: () => {},
  };
}

describe('M3.9-A: Oblique 2.5D Projection, Hex Extrusion Geometry & ViewMode Settings', () => {
  it('round-trips hexToScreen -> screenToHex accurately for every tile in 2D and 2.5D modes', () => {
    const state = createRunState(12345);
    const hexes = listAllMapHexes(state);

    for (const viewMode of ['2d', '2.5d'] as const) {
      const tr = computeBoardTransform(state, 1280, 720, viewMode);
      expect(tr.yScale).toBe(viewMode === '2.5d' ? OBLIQUE_Y_SCALE : 1);
      expect(isObliqueTransform(tr)).toBe(viewMode === '2.5d');

      for (const h of hexes) {
        const pt = hexToScreen(h, tr);
        const back = screenToHex(pt.x, pt.y, tr);
        expect(hexEquals(back, h)).toBe(true);
      }
    }
  });

  it('preserves yScale and exact hex round-trip under camera zoom and pan in 2.5D mode', () => {
    const state = createRunState(54321);
    const base = computeBoardTransform(state, 390, 620, '2.5d');
    const zoomedCam = zoomCameraAroundPoint(base, { zoom: 1, panX: 0, panY: 0 }, 2.1, 180, 290);
    const tr = applyCameraToTransform(base, zoomedCam);

    expect(tr.yScale).toBe(OBLIQUE_Y_SCALE);
    for (const h of listAllMapHexes(state)) {
      const pt = hexToScreen(h, tr);
      expect(hexEquals(screenToHex(pt.x, pt.y, tr), h)).toBe(true);
    }
  });

  it('computes elevation lift only in 2.5D mode and builds 2 front/inner extruded faces', () => {
    const state = createRunState(777);
    const tr2d = computeBoardTransform(state, 1280, 720, '2d');
    const tr25d = computeBoardTransform(state, 1280, 720, '2.5d');

    expect(elevationOffsetPx(tr2d, 1)).toBe(0);
    expect(elevationOffsetPx(tr25d, 1)).toBeLessThan(0);
    expect(elevationOffsetPx(tr25d, -0.5)).toBeGreaterThan(0);

    const verts = getHexVertices2D(100, 100, 30, OBLIQUE_Y_SCALE);
    expect(verts).toHaveLength(6);
    // Pointy-top bottom vertex (v2) should be vertically foreshortened
    expect(verts[2]!.y - 100).toBeCloseTo(30 * OBLIQUE_Y_SCALE, 5);

    const frontFaces = getHexFrontFaces(100, 100, 30, OBLIQUE_Y_SCALE, 10);
    expect(frontFaces).toHaveLength(2);
    expect(frontFaces[0]!.shade).toBe('light');
    expect(frontFaces[1]!.shade).toBe('dark');
    expect(getHexFrontFaces(100, 100, 30, 1, 10)).toHaveLength(0);

    const chasmFaces = getChasmInnerFaces(100, 100, 30, OBLIQUE_Y_SCALE, 12);
    expect(chasmFaces).toHaveLength(2);
    expect(getChasmInnerFaces(100, 100, 30, 1, 12)).toHaveLength(0);
  });

  it('persists UserSettings.viewMode and falls back safely on legacy saves without viewMode', () => {
    const platform = createMemoryPlatform();
    // Legacy save lacking viewMode
    platform.writeSave(
      'settings',
      JSON.stringify({ muted: true, volume: 0.5, defaultSpeed: 2, screenShake: false }),
    );
    const loadedLegacy = loadSettings(platform);
    expect(loadedLegacy.viewMode).toBe(DEFAULT_SETTINGS.viewMode);

    saveSettings(platform, { ...loadedLegacy, viewMode: '2.5d' });
    expect(loadSettings(platform).viewMode).toBe('2.5d');
  });
});
