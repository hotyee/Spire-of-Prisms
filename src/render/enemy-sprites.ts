import { ImageSource, Rectangle, Texture } from 'pixi.js';
import enemiesAtlasUrl from '../assets/enemies-atlas.webp';
import type { EnemyArchetype } from '../core/types';

export interface EnemySpriteFrame {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** Target display height in multiples of board hexSize. */
  readonly scaleHex: number;
  /** Vertical anchor (0 = top, 1 = bottom feet). */
  readonly anchorY: number;
}

export const ENEMY_SPRITE_FRAMES: Record<EnemyArchetype, EnemySpriteFrame> = {
  GRUNT: { x: 0, y: 0, w: 128, h: 128, scaleHex: 1.5, anchorY: 0.86 },
  SWARM: { x: 128, y: 0, w: 128, h: 128, scaleHex: 1.18, anchorY: 0.82 },
  CHARGER: { x: 256, y: 0, w: 128, h: 128, scaleHex: 1.56, anchorY: 0.84 },
  JUGGER: { x: 384, y: 0, w: 128, h: 128, scaleHex: 1.76, anchorY: 0.88 },
  PHASER: { x: 0, y: 128, w: 128, h: 128, scaleHex: 1.55, anchorY: 0.72 },
  SPLITTER: { x: 128, y: 128, w: 128, h: 128, scaleHex: 1.44, anchorY: 0.86 },
  SPLITTER_MINI: { x: 256, y: 128, w: 128, h: 128, scaleHex: 1.06, anchorY: 0.86 },
  HERALD: { x: 384, y: 128, w: 144, h: 144, scaleHex: 1.95, anchorY: 0.88 },
  BERSERKER: { x: 256, y: 0, w: 128, h: 128, scaleHex: 1.62, anchorY: 0.85 },
  AEGIS: { x: 384, y: 0, w: 128, h: 128, scaleHex: 1.64, anchorY: 0.86 },
  REGEN: { x: 128, y: 128, w: 128, h: 128, scaleHex: 1.6, anchorY: 0.86 },
  HEALER: { x: 384, y: 128, w: 144, h: 144, scaleHex: 1.56, anchorY: 0.86 },
  UNSTOPPABLE: { x: 384, y: 0, w: 128, h: 128, scaleHex: 1.88, anchorY: 0.88 },
  JAMMER: { x: 0, y: 128, w: 128, h: 128, scaleHex: 1.5, anchorY: 0.84 },
  BOSS_STONEHIDE: { x: 0, y: 272, w: 192, h: 192, scaleHex: 2.65, anchorY: 0.88 },
  BOSS_PHASEWEAVER: { x: 192, y: 272, w: 192, h: 192, scaleHex: 2.7, anchorY: 0.78 },
  BOSS_PRISMDEVOURER: { x: 384, y: 272, w: 192, h: 192, scaleHex: 2.85, anchorY: 0.82 },
};

let cachedImage: HTMLImageElement | null = null;
let imagePromise: Promise<HTMLImageElement | null> | null = null;
let cachedPixiTextures: Record<EnemyArchetype, Texture> | null = null;

/**
 * Loads the packed RGBA WebP enemy sprite atlas once and caches the HTMLImageElement.
 * Safe in headless/Node unit tests (returns null when Image is unavailable).
 */
export function loadEnemyAtlasImage(): Promise<HTMLImageElement | null> {
  if (cachedImage) return Promise.resolve(cachedImage);
  if (typeof Image === 'undefined') return Promise.resolve(null);
  if (imagePromise) return imagePromise;

  imagePromise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      cachedImage = img;
      resolve(img);
    };
    img.onerror = () => {
      resolve(null);
    };
    img.src = enemiesAtlasUrl;
  });
  return imagePromise;
}

/** Synchronous accessor for Canvas2DRenderer; kicks off preload on first call. */
export function getCachedEnemyAtlasImage(): HTMLImageElement | null {
  if (!cachedImage && !imagePromise && typeof Image !== 'undefined') {
    void loadEnemyAtlasImage();
  }
  return cachedImage;
}

/**
 * Slices all 11 enemy archetypes from the shared WebP atlas into PixiJS v8 Textures.
 */
export async function loadPixiEnemyTextures(): Promise<Record<EnemyArchetype, Texture> | null> {
  if (cachedPixiTextures) return cachedPixiTextures;
  const img = await loadEnemyAtlasImage();
  if (!img) return null;

  const source = new ImageSource({ resource: img });
  const out = {} as Record<EnemyArchetype, Texture>;
  for (const [arch, frame] of Object.entries(ENEMY_SPRITE_FRAMES) as Array<[EnemyArchetype, EnemySpriteFrame]>) {
    out[arch] = new Texture({
      source,
      frame: new Rectangle(frame.x, frame.y, frame.w, frame.h),
    });
  }
  cachedPixiTextures = out;
  return out;
}
