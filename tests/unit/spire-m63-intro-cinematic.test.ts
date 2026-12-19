import { describe, expect, it } from 'vitest';
import {
  INTRO_DURATION_MS,
  INTRO_SESSION_KEY,
  shouldPlayIntroCinematic,
} from '../../src/ui/intro-cinematic';

describe('Spire M6.3: Opening intro cinematic guard', () => {
  it('plays once per session only outside testMode and without reduced motion', () => {
    expect(shouldPlayIntroCinematic({ testMode: false, alreadySeen: false, reducedMotion: false })).toBe(true);
    expect(shouldPlayIntroCinematic({ testMode: true, alreadySeen: false, reducedMotion: false })).toBe(false);
    expect(shouldPlayIntroCinematic({ testMode: false, alreadySeen: true, reducedMotion: false })).toBe(false);
    expect(shouldPlayIntroCinematic({ testMode: false, alreadySeen: false, reducedMotion: true })).toBe(false);
  });

  it('uses a stable session key and reasonable duration', () => {
    expect(INTRO_SESSION_KEY).toContain('spire_of_prisms_intro');
    expect(INTRO_DURATION_MS).toBeGreaterThanOrEqual(3000);
    expect(INTRO_DURATION_MS).toBeLessThanOrEqual(7000);
  });
});
