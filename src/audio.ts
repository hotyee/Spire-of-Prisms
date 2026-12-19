/**
 * Multi-layer procedural Web Audio synthesizer & adaptive ambient BGM engine
 * for Hex Gem TD (M3-C + M3.17 Audio 2.0).
 *
 * Features:
 * - Master DynamicsCompressorNode + deterministic procedural ConvolverNode reverb
 *   (Crystal Observatory Hall) with per-voice Dry/Wet sends.
 * - Cached deterministic filtered noise bursts, dual-oscillator detuned crystal
 *   shimmer chords, ±4% deterministic pitch micro-variation, and 50ms per-cue rate limiter.
 * - Adaptive procedural BGM engine ('off' | 'title' | 'build' | 'combat' | 'boss')
 *   in D Dorian / D Minor Pentatonic with independent BGM & SFX volume controls.
 */

export const AUDIO_CUES = [
  'place',
  'place_done',
  'merge_ready',
  'build',
  'merge',
  'socket',
  'unequip',
  'awakening',
  'reroll',
  'beam',
  'splash',
  'chain',
  'poison',
  'sniper',
  'overkill',
  'freeze',
  'detonate',
  'shield_up',
  'shield_break',
  'blink',
  'heal_pulse',
  'leak',
  'demolish',
  'wave_start',
  'boss_horn',
  'wave_clear',
  'victory',
  'click',
  'boss_phase',
] as const;

export type AudioCue = (typeof AUDIO_CUES)[number];

export const BGM_MOODS = ['off', 'title', 'build', 'combat', 'boss'] as const;
export type BgmMood = (typeof BGM_MOODS)[number];

export type BgmAct = 1 | 2 | 3;

export function normalizeBgmAct(act: number): BgmAct {
  if (!Number.isFinite(act)) return 1;
  const rounded = Math.round(act);
  if (rounded <= 1) return 1;
  if (rounded >= 3) return 3;
  return 2;
}

/**
 * Chapter-level transposition in semitones:
 * - Act 1: 0 (standard D Dorian)
 * - Act 2: +2 (brighter, tighter tension)
 * - Act 3: -2 (deeper, monumental finale)
 */
export function getBgmActTransposeSemitones(act: BgmAct): number {
  if (act === 2) return 2;
  if (act === 3) return -2;
  return 0;
}

export function getBgmActPitchMultiplier(act: BgmAct): number {
  return Math.pow(2, getBgmActTransposeSemitones(act) / 12);
}

export const AUDIO_RATE_LIMIT_MS = 50;
export const PITCH_VARIANCE_RATIO = 0.04;

export interface VoiceFilterOptions {
  type: BiquadFilterType;
  frequency: number;
  q?: number;
}

// D Dorian / D Minor Pentatonic note frequencies (Hz)
const NOTE_HZ = {
  A1: 55.0,
  C2: 65.41,
  D2: 73.42,
  Eb2: 77.78,
  F2: 87.31,
  G2: 98.0,
  A2: 110.0,
  Bb2: 116.54,
  C3: 130.81,
  D3: 146.83,
  E3: 164.81,
  F3: 174.61,
  G3: 196.0,
  A3: 220.0,
  C4: 261.63,
  D4: 293.66,
  E4: 329.63,
  F4: 349.23,
  G4: 392.0,
  A4: 440.0,
  Bb4: 466.16,
  C5: 523.25,
  D5: 587.33,
  E5: 659.25,
  F5: 698.46,
  A5: 880.0,
} as const;

interface BgmPattern {
  stepSec: number; // 16th-note / 8th-note grid interval in seconds
  bass: readonly (number | null)[];
  arp: readonly (number | null)[];
  padRoots: readonly [number, number];
  kickSteps: readonly number[];
  hatSteps: readonly number[];
  bassCutoff: number;
  bassType: OscillatorType;
}

const BGM_PATTERNS: Record<Exclude<BgmMood, 'off'>, BgmPattern> = {
  title: {
    stepSec: 0.395, // ~76 BPM 8th-note feel
    bass: [NOTE_HZ.D2, null, null, null, NOTE_HZ.A2, null, null, null, NOTE_HZ.F2, null, null, null, NOTE_HZ.G2, null, null, null],
    arp: [NOTE_HZ.A4, null, NOTE_HZ.D5, null, null, NOTE_HZ.F5, null, NOTE_HZ.E5, NOTE_HZ.C5, null, null, NOTE_HZ.A4, null, NOTE_HZ.D5, null, null],
    padRoots: [NOTE_HZ.D3, NOTE_HZ.A3],
    kickSteps: [],
    hatSteps: [],
    bassCutoff: 280,
    bassType: 'triangle',
  },
  build: {
    stepSec: 0.348, // ~86 BPM relaxed observatory pulse
    bass: [NOTE_HZ.D2, null, null, NOTE_HZ.A2, null, null, NOTE_HZ.F2, null, NOTE_HZ.G2, null, null, NOTE_HZ.D2, null, null, NOTE_HZ.C2, null],
    arp: [NOTE_HZ.D4, null, NOTE_HZ.A4, NOTE_HZ.F4, null, NOTE_HZ.C5, null, NOTE_HZ.A4, NOTE_HZ.G4, null, NOTE_HZ.D5, null, NOTE_HZ.E4, null, NOTE_HZ.A4, null],
    padRoots: [NOTE_HZ.D3, NOTE_HZ.F3],
    kickSteps: [0, 8],
    hatSteps: [4, 12],
    bassCutoff: 340,
    bassType: 'triangle',
  },
  combat: {
    stepSec: 0.268, // ~112 BPM energetic 8th-note pulse
    bass: [NOTE_HZ.D2, NOTE_HZ.D2, NOTE_HZ.F2, null, NOTE_HZ.G2, null, NOTE_HZ.A2, NOTE_HZ.G2, NOTE_HZ.F2, null, NOTE_HZ.G2, NOTE_HZ.F2, NOTE_HZ.C2, null, NOTE_HZ.A1, null],
    arp: [NOTE_HZ.D5, null, NOTE_HZ.A4, NOTE_HZ.F4, NOTE_HZ.C5, null, NOTE_HZ.A4, NOTE_HZ.D5, NOTE_HZ.E5, null, NOTE_HZ.C5, NOTE_HZ.G4, NOTE_HZ.A4, NOTE_HZ.C5, NOTE_HZ.D5, null],
    padRoots: [NOTE_HZ.D3, NOTE_HZ.A3],
    kickSteps: [0, 4, 8, 12],
    hatSteps: [2, 6, 10, 14],
    bassCutoff: 520,
    bassType: 'sawtooth',
  },
  boss: {
    stepSec: 0.238, // ~126 BPM high-tension astral battle
    bass: [NOTE_HZ.D2, NOTE_HZ.D2, NOTE_HZ.Eb2, NOTE_HZ.D2, NOTE_HZ.F2, NOTE_HZ.D2, NOTE_HZ.G2, NOTE_HZ.F2, NOTE_HZ.C2, NOTE_HZ.C2, NOTE_HZ.Eb2, NOTE_HZ.C2, NOTE_HZ.A1, NOTE_HZ.A1, NOTE_HZ.C2, NOTE_HZ.D2],
    arp: [NOTE_HZ.D5, NOTE_HZ.F5, NOTE_HZ.A4, NOTE_HZ.Bb4, NOTE_HZ.D5, NOTE_HZ.A5, NOTE_HZ.F5, NOTE_HZ.E5, NOTE_HZ.C5, NOTE_HZ.E5, NOTE_HZ.G4, NOTE_HZ.A4, NOTE_HZ.D5, NOTE_HZ.C5, NOTE_HZ.Bb4, NOTE_HZ.A4],
    padRoots: [NOTE_HZ.D3, NOTE_HZ.A3],
    kickSteps: [0, 3, 6, 8, 11, 14],
    hatSteps: [1, 2, 5, 7, 9, 10, 13, 15],
    bassCutoff: 680,
    bassType: 'sawtooth',
  },
};

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbReturnGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private lastPlayedMs = new Map<string, number>();
  private callCounter = 0;

  private bgmMood: BgmMood = 'off';
  private bgmAct: BgmAct = 1;
  private bgmTimer: ReturnType<typeof setInterval> | null = null;
  private bgmNextNoteTime = 0;
  private bgmStep = 0;

  public muted = false;
  public volume = 0.8; // SFX volume (0..1)
  public bgmVolume = 0.45; // BGM volume (0..1)

  private getNowMs(): number {
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
      return performance.now();
    }
    return Date.now();
  }

  public getBgmMood(): BgmMood {
    return this.bgmMood;
  }

  public getBgmAct(): BgmAct {
    return this.bgmAct;
  }

  /**
   * Shift adaptive BGM chapter transposition (Act 1: 0, Act 2: +2, Act 3: -2 semitones).
   * Takes effect smoothly on subsequent scheduled BGM steps without affecting SFX.
   */
  public setBgmAct(act: number): void {
    this.bgmAct = normalizeBgmAct(act);
  }

  /**
   * Returns true if the cue has passed the 50ms per-cue rate-limit window,
   * recording the trigger timestamp when allowed.
   */
  public acquireRateLimit(cue: string, nowMs = this.getNowMs()): boolean {
    const prev = this.lastPlayedMs.get(cue);
    if (prev !== undefined && nowMs - prev < AUDIO_RATE_LIMIT_MS) {
      return false;
    }
    this.lastPlayedMs.set(cue, nowMs);
    return true;
  }

  /**
   * Deterministic ±4% pitch multiplier (zero Math.random()) so rapid combat cues
   * sound organic without ear fatigue.
   */
  public computePitchMultiplier(cue: string, seqIndex: number): number {
    let hash = 2166136261;
    for (let i = 0; i < cue.length; i++) {
      hash = Math.imul(hash ^ cue.charCodeAt(i), 16777619);
    }
    const frac = ((((hash >>> 0) * 0.000001 + seqIndex * 0.61803398875) % 1) + 1) % 1;
    const signed = frac * 2 - 1; // [-1, 1)
    return 1 + signed * PITCH_VARIANCE_RATIO;
  }

  public resetRateLimits(): void {
    this.lastPlayedMs.clear();
  }

  /**
   * Build deterministic stereo algorithmic impulse response (Crystal Observatory Hall, 1.5s).
   */
  private createReverbImpulse(ctx: AudioContext): AudioBuffer {
    const durationSec = 1.5;
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    let seed = 0x7b2d9e13;
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const white = seed / 0x80000000 - 1;
        // One-pole lowpass so reverb tail feels warm and spacious rather than harsh hiss
        lp = lp * 0.72 + white * 0.28;
        const t = i / length;
        const decay = Math.pow(1 - t, 2.7);
        data[i] = lp * decay;
      }
    }
    return buffer;
  }

  private ensureGraph(forBgm = false): { ctx: AudioContext; sfxBus: GainNode; bgmBus: GainNode; reverbBus: ConvolverNode | null } | null {
    if (this.muted) return null;
    if (!forBgm && this.volume <= 0.001) return null;
    if (forBgm && this.bgmVolume <= 0.001) return null;
    if (typeof window === 'undefined') return null;

    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      const ctx = new AC();
      const sfxGain = ctx.createGain();
      const bgmGain = ctx.createGain();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-14, ctx.currentTime);
      comp.knee.setValueAtTime(18, ctx.currentTime);
      comp.ratio.setValueAtTime(6, ctx.currentTime);
      comp.attack.setValueAtTime(0.004, ctx.currentTime);
      comp.release.setValueAtTime(0.14, ctx.currentTime);

      sfxGain.connect(comp);
      bgmGain.connect(comp);

      let reverb: ConvolverNode | null = null;
      let reverbReturn: GainNode | null = null;
      if (typeof ctx.createConvolver === 'function') {
        reverb = ctx.createConvolver();
        reverb.buffer = this.createReverbImpulse(ctx);
        reverbReturn = ctx.createGain();
        reverbReturn.gain.setValueAtTime(0.32, ctx.currentTime);
        reverb.connect(reverbReturn);
        reverbReturn.connect(comp);
      }

      comp.connect(ctx.destination);
      this.ctx = ctx;
      this.sfxGain = sfxGain;
      this.bgmGain = bgmGain;
      this.reverbNode = reverb;
      this.reverbReturnGain = reverbReturn;
      this.compressor = comp;
    }

    if (!this.sfxGain || !this.bgmGain) return null;
    if (this.ctx.state === 'suspended' && !forBgm) {
      void this.ctx.resume();
    }
    this.syncBusGains();
    return { ctx: this.ctx, sfxBus: this.sfxGain, bgmBus: this.bgmGain, reverbBus: this.reverbNode };
  }

  public syncBusGains(): void {
    if (!this.ctx || !this.sfxGain || !this.bgmGain) return;
    const now = this.ctx.currentTime;
    const sfxVol = this.muted ? 0 : Math.max(0, Math.min(1, this.volume));
    const bgmVol = this.muted ? 0 : Math.max(0, Math.min(1, this.bgmVolume));
    this.sfxGain.gain.setTargetAtTime(sfxVol, now, 0.02);
    this.bgmGain.gain.setTargetAtTime(bgmVol, now, 0.08);
    if (this.reverbReturnGain) {
      this.reverbReturnGain.gain.setTargetAtTime(this.muted ? 0 : 0.32, now, 0.04);
    }
  }

  /**
   * Call on first user interaction (pointerdown/keydown) to unlock Web Audio for BGM.
   */
  public unlockAudio(): void {
    if (this.muted) return;
    const graph = this.ensureGraph(this.bgmMood !== 'off');
    if (graph && graph.ctx.state === 'suspended') {
      void graph.ctx.resume();
    }
  }

  /**
   * Set the adaptive BGM mood. Transitions smoothly on the next scheduled beat.
   */
  public setBgmMood(mood: BgmMood): void {
    this.bgmMood = mood;
    if (mood === 'off' || this.muted || this.bgmVolume <= 0.001) {
      this.stopBgmTimer();
      this.syncBusGains();
      return;
    }
    this.syncBusGains();
    if (typeof window === 'undefined') return;
    if (!this.bgmTimer) {
      this.bgmNextNoteTime = 0;
      this.bgmTimer = setInterval(() => this.tickBgmScheduler(), 120);
      this.tickBgmScheduler();
    }
  }

  private stopBgmTimer(): void {
    if (this.bgmTimer !== null) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  private tickBgmScheduler(): void {
    if (this.bgmMood === 'off' || this.muted || this.bgmVolume <= 0.001) {
      this.stopBgmTimer();
      return;
    }
    if (!this.ctx || this.ctx.state !== 'running' || !this.bgmGain) {
      // Wait quietly until first user gesture unlocks AudioContext
      return;
    }
    const pattern = BGM_PATTERNS[this.bgmMood];
    const now = this.ctx.currentTime;
    if (this.bgmNextNoteTime < now - 0.5 || this.bgmNextNoteTime === 0) {
      this.bgmNextNoteTime = now + 0.06;
    }
    const lookaheadSec = 0.28;
    while (this.bgmNextNoteTime < now + lookaheadSec) {
      this.scheduleBgmStep(pattern, this.bgmStep % 16, this.bgmNextNoteTime);
      this.bgmNextNoteTime += pattern.stepSec;
      this.bgmStep = (this.bgmStep + 1) % 64;
    }
  }

  private scheduleBgmStep(pattern: BgmPattern, step16: number, time: number): void {
    if (!this.ctx || !this.bgmGain) return;
    const ctx = this.ctx;
    const bus = this.bgmGain;
    const actPitch = getBgmActPitchMultiplier(this.bgmAct);
    const cutoffMult = this.bgmAct === 2 ? 1.08 : this.bgmAct === 3 ? 0.92 : 1;

    // 1. Warm sustained astral pad every 16 steps (once per bar)
    if (step16 === 0) {
      const barDur = pattern.stepSec * 15.8;
      for (let i = 0; i < pattern.padRoots.length; i++) {
        const freq = pattern.padRoots[i]! * actPitch;
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, time);
        osc.detune.setValueAtTime(i === 0 ? -5 : +5, time);
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(420 * cutoffMult, time);
        gain.gain.setValueAtTime(0.0001, time);
        gain.gain.linearRampToValueAtTime(0.042, time + barDur * 0.28);
        gain.gain.exponentialRampToValueAtTime(0.0001, time + barDur);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(bus);
        if (this.reverbNode) {
          const wet = ctx.createGain();
          wet.gain.setValueAtTime(0.45, time);
          gain.connect(wet);
          wet.connect(this.reverbNode);
        }
        osc.start(time);
        osc.stop(time + barDur + 0.05);
      }
    }

    // 2. Bassline ostinato
    const bassFreq = pattern.bass[step16];
    if (bassFreq) {
      const dur = pattern.stepSec * 1.45;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      const cutoff = pattern.bassCutoff * cutoffMult;
      osc.type = pattern.bassType;
      osc.frequency.setValueAtTime(bassFreq * actPitch, time);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(cutoff, time);
      filter.frequency.exponentialRampToValueAtTime(Math.max(120, cutoff * 0.45), time + dur);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.075, time + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(bus);
      osc.start(time);
      osc.stop(time + dur + 0.03);
    }

    // 3. Crystalline observatory arpeggio bell
    const arpFreq = pattern.arp[step16];
    if (arpFreq) {
      const dur = pattern.stepSec * 1.7;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(arpFreq * actPitch, time);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.038, time + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
      osc.connect(gain);
      gain.connect(bus);
      if (this.reverbNode) {
        const wet = ctx.createGain();
        wet.gain.setValueAtTime(0.55, time);
        gain.connect(wet);
        wet.connect(this.reverbNode);
      }
      osc.start(time);
      osc.stop(time + dur + 0.03);
    }

    // 4. Soft sub-kick pulse (build/combat/boss)
    if (pattern.kickSteps.includes(step16)) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(118, time);
      osc.frequency.exponentialRampToValueAtTime(42, time + 0.12);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(this.bgmMood === 'boss' ? 0.11 : 0.075, time + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);
      osc.connect(gain);
      gain.connect(bus);
      osc.start(time);
      osc.stop(time + 0.16);
    }

    // 5. Filtered hi-hat tick
    if (pattern.hatSteps.includes(step16)) {
      const src = ctx.createBufferSource();
      src.buffer = this.getNoiseBuffer(ctx);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(6500, time);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.022, time + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);
      src.connect(hp);
      hp.connect(gain);
      gain.connect(bus);
      src.start(time);
      src.stop(time + 0.055);
    }
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.max(1, Math.floor(ctx.sampleRate * 0.5));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Deterministic LCG white noise (zero Math.random())
    let seed = 0x51a7c3d9;
    for (let i = 0; i < length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      data[i] = seed / 0x80000000 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private connectWithReverb(
    ctx: AudioContext,
    source: AudioNode,
    sfxBus: GainNode,
    reverbBus: ConvolverNode | null,
    reverbSend: number,
    now: number,
  ): void {
    source.connect(sfxBus);
    if (reverbBus && reverbSend > 0.01) {
      const sendGain = ctx.createGain();
      sendGain.gain.setValueAtTime(reverbSend * Math.max(0, Math.min(1, this.volume)), now);
      source.connect(sendGain);
      sendGain.connect(reverbBus);
    }
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainVal = 0.08,
    delay = 0,
    pitchMult = 1,
    filter?: VoiceFilterOptions,
    detuneCents = 0,
    reverbSend = 0.14,
  ): void {
    const graph = this.ensureGraph(false);
    if (!graph) return;
    const { ctx, sfxBus, reverbBus } = graph;
    const now = ctx.currentTime + delay;
    const startHz = Math.max(20, freq * pitchMult);
    const endHz = Math.max(20, endFreq * pitchMult);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startHz, now);
    if (detuneCents !== 0) {
      osc.detune.setValueAtTime(detuneCents, now);
    }
    if (endHz !== startHz) {
      osc.frequency.exponentialRampToValueAtTime(endHz, now + duration);
    }

    const attack = Math.min(0.012, duration * 0.25);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(Math.max(0.0003, gainVal), now + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    if (filter) {
      const biquad = ctx.createBiquadFilter();
      biquad.type = filter.type;
      biquad.frequency.setValueAtTime(filter.frequency, now);
      if (filter.q !== undefined) {
        biquad.Q.setValueAtTime(filter.q, now);
      }
      osc.connect(biquad);
      biquad.connect(gain);
    } else {
      osc.connect(gain);
    }

    this.connectWithReverb(ctx, gain, sfxBus, reverbBus, reverbSend, now);
    osc.start(now);
    osc.stop(now + duration + 0.025);
  }

  /**
   * Dual-oscillator micro-detuned crystalline shimmer voice for merges, sockets & fanfares.
   */
  private shimmerVoice(
    freq: number,
    endFreq: number,
    duration: number,
    gainVal: number,
    delay: number,
    pitchMult: number,
    reverbSend = 0.34,
  ): void {
    this.tone(freq, endFreq, duration, 'triangle', gainVal * 0.62, delay, pitchMult, undefined, -6, reverbSend);
    this.tone(freq, endFreq, duration, 'sine', gainVal * 0.55, delay, pitchMult, undefined, +6, reverbSend);
  }

  /**
   * Filtered noise burst for tactile stone impacts, explosions & electric crackle.
   */
  private noiseBurst(
    duration: number,
    gainVal: number,
    delay: number,
    filter: VoiceFilterOptions,
    reverbSend = 0.1,
  ): void {
    const graph = this.ensureGraph(false);
    if (!graph) return;
    const { ctx, sfxBus, reverbBus } = graph;
    const now = ctx.currentTime + delay;

    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);

    const biquad = ctx.createBiquadFilter();
    biquad.type = filter.type;
    biquad.frequency.setValueAtTime(filter.frequency, now);
    if (filter.q !== undefined) {
      biquad.Q.setValueAtTime(filter.q, now);
    }

    const gain = ctx.createGain();
    const attack = Math.min(0.008, duration * 0.2);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(Math.max(0.0003, gainVal), now + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(biquad);
    biquad.connect(gain);
    this.connectWithReverb(ctx, gain, sfxBus, reverbBus, reverbSend, now);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  play(cue: string): boolean {
    if (this.muted || this.volume <= 0.001) return false;
    if (!this.acquireRateLimit(cue)) return false;

    const seq = this.callCounter++;
    const pitch = this.computePitchMultiplier(cue, seq);

    switch (cue) {
      case 'place':
        this.shimmerVoice(540, 720, 0.085, 0.09, 0, pitch, 0.24);
        this.noiseBurst(0.03, 0.03, 0, { type: 'highpass', frequency: 2400, q: 1.2 }, 0.08);
        break;
      case 'place_done':
        this.shimmerVoice(587, 880, 0.14, 0.11, 0, pitch, 0.34);
        this.tone(1174, 1318, 0.12, 'sine', 0.045, 0.04, pitch, undefined, 0, 0.34);
        break;
      case 'merge_ready':
        this.shimmerVoice(587, 587, 0.11, 0.1, 0, pitch, 0.38);
        this.shimmerVoice(880, 1174, 0.2, 0.12, 0.07, pitch, 0.42);
        break;
      case 'build':
        // Stone thud + forged crystal ring
        this.noiseBurst(0.09, 0.08, 0, { type: 'lowpass', frequency: 420, q: 1.0 }, 0.14);
        this.tone(145, 78, 0.11, 'triangle', 0.1, 0, pitch, undefined, 0, 0.12);
        this.shimmerVoice(440, 660, 0.14, 0.09, 0.02, pitch, 0.35);
        break;
      case 'merge':
        // Tri-chord crystalline shimmer arpeggio
        this.shimmerVoice(523, 523, 0.12, 0.1, 0, pitch, 0.42);
        this.shimmerVoice(659, 659, 0.12, 0.1, 0.065, pitch, 0.45);
        this.shimmerVoice(1046, 1318, 0.28, 0.13, 0.13, pitch, 0.52);
        this.noiseBurst(0.07, 0.04, 0.12, { type: 'bandpass', frequency: 3600, q: 2.5 }, 0.22);
        break;
      case 'socket':
        this.shimmerVoice(440, 880, 0.19, 0.11, 0, pitch, 0.4);
        this.shimmerVoice(660, 1320, 0.22, 0.08, 0.05, pitch, 0.45);
        break;
      case 'unequip':
        // M3.15/M3.17: Crisp downward crystal detach chime
        this.shimmerVoice(880, 440, 0.13, 0.095, 0, pitch, 0.32);
        this.noiseBurst(0.035, 0.03, 0, { type: 'bandpass', frequency: 2600, q: 2.0 }, 0.1);
        break;
      case 'awakening':
        // M3.15/M3.17: Five-voice astral prism resonance chord
        this.shimmerVoice(523, 523, 0.16, 0.1, 0, pitch, 0.48);
        this.shimmerVoice(659, 659, 0.18, 0.1, 0.06, pitch, 0.5);
        this.shimmerVoice(784, 784, 0.2, 0.1, 0.12, pitch, 0.52);
        this.shimmerVoice(988, 988, 0.24, 0.11, 0.18, pitch, 0.55);
        this.shimmerVoice(1318, 1568, 0.42, 0.13, 0.24, pitch, 0.62);
        this.noiseBurst(0.12, 0.045, 0.18, { type: 'highpass', frequency: 3800, q: 1.8 }, 0.35);
        break;
      case 'reroll':
        this.tone(392, 523, 0.065, 'triangle', 0.06, 0, pitch, undefined, 0, 0.2);
        this.tone(494, 659, 0.085, 'triangle', 0.06, 0.055, pitch, undefined, 0, 0.24);
        this.noiseBurst(0.04, 0.035, 0.01, { type: 'bandpass', frequency: 1800, q: 1.8 }, 0.08);
        break;
      case 'beam':
        this.tone(1040, 380, 0.11, 'sawtooth', 0.045, 0, pitch, {
          type: 'bandpass',
          frequency: 1400,
          q: 2.0,
        }, 0, 0.16);
        this.tone(1560, 920, 0.09, 'sine', 0.03, 0.01, pitch, undefined, 0, 0.2);
        this.noiseBurst(0.06, 0.025, 0, { type: 'highpass', frequency: 3200, q: 1.4 }, 0.08);
        break;
      case 'splash':
        this.noiseBurst(0.14, 0.085, 0, { type: 'lowpass', frequency: 650, q: 0.9 }, 0.16);
        this.tone(168, 54, 0.15, 'sawtooth', 0.07, 0, pitch, {
          type: 'lowpass',
          frequency: 520,
        }, 0, 0.14);
        break;
      case 'chain':
        this.tone(1220, 640, 0.075, 'square', 0.032, 0, pitch, {
          type: 'bandpass',
          frequency: 2100,
          q: 2.2,
        }, 0, 0.18);
        this.noiseBurst(0.055, 0.045, 0, { type: 'highpass', frequency: 2800, q: 1.5 }, 0.1);
        break;
      case 'poison':
        this.tone(240, 330, 0.1, 'sine', 0.048, 0, pitch, {
          type: 'bandpass',
          frequency: 520,
          q: 2.4,
        }, 0, 0.18);
        this.noiseBurst(0.07, 0.028, 0.015, { type: 'bandpass', frequency: 900, q: 3.0 }, 0.12);
        break;
      case 'sniper':
        this.noiseBurst(0.035, 0.055, 0, { type: 'highpass', frequency: 2600, q: 1.0 }, 0.08);
        this.tone(860, 210, 0.09, 'triangle', 0.065, 0, pitch, undefined, 0, 0.14);
        this.tone(1480, 740, 0.05, 'sine', 0.035, 0, pitch, undefined, 0, 0.16);
        break;
      case 'overkill':
        // M3.15/M3.17: Purple chassis void overkill implosion shockwave
        this.tone(190, 44, 0.24, 'sawtooth', 0.105, 0, pitch, {
          type: 'lowpass',
          frequency: 480,
        }, 0, 0.36);
        this.shimmerVoice(920, 340, 0.2, 0.085, 0.02, pitch, 0.48);
        this.noiseBurst(0.16, 0.08, 0, { type: 'bandpass', frequency: 820, q: 1.4 }, 0.25);
        break;
      case 'freeze':
        this.shimmerVoice(1320, 1760, 0.13, 0.07, 0, pitch, 0.36);
        this.noiseBurst(0.08, 0.035, 0.01, { type: 'highpass', frequency: 4200, q: 2.0 }, 0.22);
        break;
      case 'detonate':
        this.noiseBurst(0.22, 0.12, 0, { type: 'lowpass', frequency: 780, q: 0.8 }, 0.24);
        this.tone(220, 52, 0.24, 'sawtooth', 0.1, 0, pitch, {
          type: 'lowpass',
          frequency: 600,
        }, 0, 0.22);
        this.shimmerVoice(680, 240, 0.18, 0.075, 0.025, pitch, 0.32);
        break;
      case 'shield_up':
        // M3.16/M3.17: AEGIS energy barrier activation
        this.shimmerVoice(360, 820, 0.18, 0.085, 0, pitch, 0.42);
        this.tone(720, 1080, 0.14, 'sine', 0.045, 0.03, pitch, undefined, 0, 0.38);
        break;
      case 'shield_break':
        // M3.16/M3.17: AEGIS crystalline barrier shatter
        this.noiseBurst(0.11, 0.085, 0, { type: 'highpass', frequency: 3400, q: 1.5 }, 0.3);
        this.shimmerVoice(1420, 520, 0.16, 0.09, 0, pitch, 0.38);
        break;
      case 'blink':
        // M3.16/M3.17: PHASER 2-hex phase warp swoop
        this.tone(420, 1580, 0.11, 'sine', 0.06, 0, pitch, {
          type: 'bandpass',
          frequency: 1200,
          q: 2.0,
        }, 0, 0.35);
        this.shimmerVoice(980, 1460, 0.09, 0.055, 0.02, pitch, 0.38);
        break;
      case 'heal_pulse':
        // M3.16/M3.17: HEALER warm emerald harmonic triad
        this.tone(440, 440, 0.18, 'sine', 0.055, 0, pitch, undefined, 0, 0.42);
        this.tone(554, 554, 0.18, 'sine', 0.05, 0.025, pitch, undefined, 0, 0.45);
        this.tone(659, 740, 0.22, 'triangle', 0.055, 0.05, pitch, undefined, 0, 0.48);
        break;
      case 'leak':
        this.tone(220, 96, 0.26, 'sawtooth', 0.11, 0, pitch, {
          type: 'lowpass',
          frequency: 680,
        }, 0, 0.25);
        this.tone(165, 74, 0.28, 'triangle', 0.08, 0.04, pitch, undefined, 0, 0.25);
        break;
      case 'demolish':
        this.noiseBurst(0.14, 0.095, 0, { type: 'bandpass', frequency: 480, q: 1.1 }, 0.16);
        this.tone(180, 68, 0.15, 'square', 0.055, 0, pitch, {
          type: 'lowpass',
          frequency: 420,
        }, 0, 0.12);
        this.tone(125, 48, 0.13, 'sawtooth', 0.05, 0.04, pitch, {
          type: 'lowpass',
          frequency: 360,
        }, 0, 0.12);
        break;
      case 'wave_start':
        this.shimmerVoice(330, 440, 0.14, 0.09, 0, pitch, 0.38);
        this.shimmerVoice(440, 659, 0.2, 0.095, 0.09, pitch, 0.44);
        break;
      case 'boss_horn':
        this.tone(110, 92, 0.48, 'sawtooth', 0.11, 0, pitch, {
          type: 'lowpass',
          frequency: 440,
        }, 0, 0.46);
        this.tone(165, 138, 0.48, 'triangle', 0.085, 0.05, pitch, undefined, 0, 0.46);
        this.noiseBurst(0.22, 0.045, 0.02, { type: 'lowpass', frequency: 280, q: 1.2 }, 0.28);
        break;
      case 'boss_phase':
        // Deep astral sub-drop + dissonant crystalline resonance swell
        this.tone(146, 58, 0.42, 'sawtooth', 0.12, 0, pitch, {
          type: 'lowpass',
          frequency: 520,
        }, 0, 0.44);
        this.shimmerVoice(440, 622, 0.34, 0.1, 0.05, pitch, 0.52);
        this.noiseBurst(0.18, 0.075, 0.02, { type: 'bandpass', frequency: 1100, q: 1.6 }, 0.3);
        break;
      case 'wave_clear':
        this.shimmerVoice(523, 659, 0.13, 0.09, 0, pitch, 0.42);
        this.shimmerVoice(659, 784, 0.18, 0.095, 0.085, pitch, 0.48);
        break;
      case 'victory':
        this.shimmerVoice(523, 523, 0.13, 0.1, 0, pitch, 0.45);
        this.shimmerVoice(659, 659, 0.13, 0.1, 0.1, pitch, 0.48);
        this.shimmerVoice(784, 784, 0.13, 0.1, 0.2, pitch, 0.52);
        this.shimmerVoice(1046, 1318, 0.38, 0.13, 0.3, pitch, 0.6);
        break;
      case 'click':
      default:
        this.tone(480, 560, 0.042, 'triangle', 0.045, 0, pitch, undefined, 0, 0.06);
        break;
    }
    return true;
  }

  public dispose(): void {
    this.stopBgmTimer();
    this.bgmMood = 'off';
    this.sfxGain?.disconnect();
    this.bgmGain?.disconnect();
    this.reverbNode?.disconnect();
    this.reverbReturnGain?.disconnect();
    this.compressor?.disconnect();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.sfxGain = null;
      this.bgmGain = null;
      this.reverbNode = null;
      this.reverbReturnGain = null;
      this.compressor = null;
      this.noiseBuffer = null;
    }
    this.lastPlayedMs.clear();
  }
}

export const sound = new SoundEngine();
