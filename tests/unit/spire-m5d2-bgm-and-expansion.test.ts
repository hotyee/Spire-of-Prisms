import { describe, expect, it } from 'vitest';
import {
  getBgmActPitchMultiplier,
  getBgmActTransposeSemitones,
  normalizeBgmAct,
  SoundEngine,
} from '../../src/audio';
import { formatBoardExpansionBanner } from '../../src/ui/expansion-banner';

describe('Spire M5-D2: Act 1–3 adaptive BGM transposition & board expansion banner', () => {
  it('normalizes and clamps Act numbers safely to 1 | 2 | 3', () => {
    expect(normalizeBgmAct(1)).toBe(1);
    expect(normalizeBgmAct(2)).toBe(2);
    expect(normalizeBgmAct(3)).toBe(3);
    expect(normalizeBgmAct(0)).toBe(1);
    expect(normalizeBgmAct(-5)).toBe(1);
    expect(normalizeBgmAct(4)).toBe(3);
    expect(normalizeBgmAct(Number.NaN)).toBe(1);
    expect(normalizeBgmAct(2.2)).toBe(2);
  });

  it('applies exact semitone transposition offsets per Act', () => {
    expect(getBgmActTransposeSemitones(1)).toBe(0);
    expect(getBgmActTransposeSemitones(2)).toBe(2);
    expect(getBgmActTransposeSemitones(3)).toBe(-2);

    expect(getBgmActPitchMultiplier(1)).toBeCloseTo(1, 6);
    expect(getBgmActPitchMultiplier(2)).toBeCloseTo(Math.pow(2, 2 / 12), 6);
    expect(getBgmActPitchMultiplier(3)).toBeCloseTo(Math.pow(2, -2 / 12), 6);
  });

  it('updates SoundEngine.bgmAct in headless environments without AudioContext', () => {
    const engine = new SoundEngine();
    expect(engine.getBgmAct()).toBe(1);
    engine.setBgmAct(2);
    expect(engine.getBgmAct()).toBe(2);
    engine.setBgmAct(3);
    expect(engine.getBgmAct()).toBe(3);
    engine.setBgmAct(99);
    expect(engine.getBgmAct()).toBe(3);
    engine.setBgmAct(0);
    expect(engine.getBgmAct()).toBe(1);
    engine.dispose();
  });

  it('formats board expansion celebration banners accurately', () => {
    expect(formatBoardExpansionBanner(1, 2)).toBe('🌌 星盤外環解封！11×9 → 13×11');
    expect(formatBoardExpansionBanner(2, 3)).toBe('🌌 星盤外環解封！13×11 → 15×13');
    expect(formatBoardExpansionBanner(1, 1)).toBeNull();
    expect(formatBoardExpansionBanner(2, 2)).toBeNull();
    expect(formatBoardExpansionBanner(3, 2)).toBeNull();
  });
});
