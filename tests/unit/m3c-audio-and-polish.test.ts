import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AUDIO_CUES,
  AUDIO_RATE_LIMIT_MS,
  BGM_MOODS,
  PITCH_VARIANCE_RATIO,
  SoundEngine,
} from '../../src/audio';
import { CONFIG_HASH } from '../../src/core/data';

describe('M3-C / M3.17: Multi-Layer WebAudio Synth, Reverb, Adaptive BGM & Manifest Parity', () => {
  it('exposes a valid deterministic 8-hex CONFIG_HASH', () => {
    expect(CONFIG_HASH).toMatch(/^[0-9a-f]{8}$/);
  });

  it('matches all 29 audio cues and BGM moods registered in docs/art/asset-manifest.yaml', () => {
    expect(AUDIO_CUES.length).toBe(29);
    expect(AUDIO_CUES).toContain('boss_phase');
    expect(AUDIO_CUES).toContain('unequip');
    expect(AUDIO_CUES).toContain('awakening');
    expect(AUDIO_CUES).toContain('overkill');
    expect(AUDIO_CUES).toContain('shield_up');
    expect(AUDIO_CUES).toContain('shield_break');
    expect(AUDIO_CUES).toContain('blink');
    expect(AUDIO_CUES).toContain('heal_pulse');

    const manifestYaml = fs.readFileSync(
      path.resolve(process.cwd(), 'docs/art/asset-manifest.yaml'),
      'utf8',
    );
    for (const cue of AUDIO_CUES) {
      expect(manifestYaml, `asset-manifest.yaml missing cue ${cue}`).toContain(`- ${cue}`);
    }
    for (const mood of BGM_MOODS) {
      expect(manifestYaml, `asset-manifest.yaml missing bgmMood ${mood}`).toContain(`- ${mood}`);
    }
  });

  it('enforces 50ms per-cue rate limiting while allowing distinct cues concurrently', () => {
    expect(AUDIO_RATE_LIMIT_MS).toBe(50);
    const engine = new SoundEngine();

    expect(engine.acquireRateLimit('beam', 1000)).toBe(true);
    expect(engine.acquireRateLimit('beam', 1020)).toBe(false);
    expect(engine.acquireRateLimit('beam', 1049)).toBe(false);
    // Distinct cue fires immediately even within beam cooldown
    expect(engine.acquireRateLimit('chain', 1020)).toBe(true);
    // Same cue allowed again at >= 50ms
    expect(engine.acquireRateLimit('beam', 1050)).toBe(true);
  });

  it('computes deterministic ±4% pitch variance strictly within [0.96, 1.04]', () => {
    expect(PITCH_VARIANCE_RATIO).toBe(0.04);
    const engine = new SoundEngine();

    for (const cue of AUDIO_CUES) {
      const seen = new Set<number>();
      for (let i = 0; i < 16; i++) {
        const a = engine.computePitchMultiplier(cue, i);
        const b = engine.computePitchMultiplier(cue, i);
        expect(a).toBe(b); // deterministic
        expect(a).toBeGreaterThanOrEqual(1 - PITCH_VARIANCE_RATIO);
        expect(a).toBeLessThanOrEqual(1 + PITCH_VARIANCE_RATIO);
        seen.add(Number(a.toFixed(6)));
      }
      expect(seen.size).toBeGreaterThan(8);
    }
  });

  it('respects muted/volume guards, executes all 29 cues and adaptive BGM transitions safely in headless Node', () => {
    const engine = new SoundEngine();
    engine.muted = true;
    expect(engine.play('merge')).toBe(false);

    engine.muted = false;
    engine.volume = 0;
    expect(engine.play('merge')).toBe(false);

    engine.volume = 0.8;
    engine.resetRateLimits();
    for (const cue of AUDIO_CUES) {
      expect(engine.play(cue)).toBe(true);
    }

    // Adaptive BGM mood transitions are safe in headless Node
    expect(engine.getBgmMood()).toBe('off');
    for (const mood of BGM_MOODS) {
      engine.setBgmMood(mood);
      expect(engine.getBgmMood()).toBe(mood);
    }
    engine.bgmVolume = 0;
    engine.setBgmMood('combat');
    expect(engine.getBgmMood()).toBe('combat');
    engine.dispose();
    expect(engine.getBgmMood()).toBe('off');
  });
});
