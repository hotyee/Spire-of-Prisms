import { axialToUnitPixel, hexKey } from '../core/hex';
import type { Enemy, GameState, HexCoord, VisualEvent } from '../core/types';
import type { BossBannerInfo } from './renderer';
import type { VfxSpriteTextureKind } from './textures';
import { ENEMY_VISUAL_SPECS, SHAKE_PRESETS, VFX_PALETTE, hexToPixiColor } from './theme';

export const MAX_VFX_PARTICLES = 240;
export const MAX_VFX_SHOCKWAVES = 40;

export interface PooledParticle {
  active: boolean;
  kind: VfxSpriteTextureKind;
  ux: number; // normalized unit-hex coords
  uy: number;
  vx: number; // unit-hex / sec
  vy: number;
  color: number;
  age: number;
  duration: number;
  sizeScale: number;
  rotation: number;
  spin: number;
}

export interface PooledShockwave {
  active: boolean;
  ux: number;
  uy: number;
  color: number;
  age: number;
  duration: number;
  startRadiusUnits: number;
  endRadiusUnits: number;
  lineAlpha: number;
}

interface ShakeImpulse {
  amplitudePx: number;
  remaining: number;
  duration: number;
  phaseSeed: number;
}

/**
 * Deterministic hash returning a float in [0, 1). Zero Math.random() calls.
 */
export function deterministicUnitHash(seed: number, salt: number): number {
  let h = (Math.imul(seed | 0, 374761393) + Math.imul(salt | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 0x100000000;
}

export function getBossPhaseLabel(enemy: Enemy): string {
  if (enemy.archetype === 'BOSS_PRISMDEVOURER') {
    if (enemy.bossPhase === 1) return 'P1 · 深紅重甲';
    if (enemy.bossPhase === 2) return 'P2 · 熾金衝鋒';
    return 'P3 · 霓虹分裂';
  }
  if (enemy.archetype === 'BOSS_STONEHIDE') {
    return '岩甲巨獸 · 25% 召喚衝擊';
  }
  if (enemy.archetype === 'BOSS_PHASEWEAVER') {
    return '稜鏡織者 · 短距穿牆躍遷';
  }
  return '關底首領';
}

export function computeBossBannerInfo(
  state: GameState,
  transitionFlashRemaining = 0,
): BossBannerInfo | null {
  const boss = state.enemies.find((e) => e.isBoss && e.hp > 0);
  if (!boss) return null;

  const spec = ENEMY_VISUAL_SPECS[boss.archetype];
  const accentHex =
    boss.archetype === 'BOSS_PRISMDEVOURER' && spec.phaseColors
      ? spec.phaseColors[boss.bossPhase - 1] ?? spec.glowHex
      : spec.glowHex;

  return {
    archetype: boss.archetype,
    name: boss.name,
    phaseLabel: getBossPhaseLabel(boss),
    accentHex,
    hpRatio: Math.max(0, Math.min(1, boss.hp / Math.max(1, boss.maxHp))),
    isTransitionFlash: transitionFlashRemaining > 0,
  };
}

export class GameFeelController {
  readonly particles: PooledParticle[];
  readonly shockwaves: PooledShockwave[];

  private readonly testMode: boolean;
  private screenShakeEnabled: boolean;
  private lastSimTime = 0;
  private lastTick = 0;
  private lastNextVisualId = 0;
  private lastVisualId = 0;
  private lastTotalLeaks = 0;
  private lastTotalMerges = 0;
  private lastTotalSockets = 0;
  private lastTowerCount = 0;
  private lastCandidateCoords: HexCoord[] = [];
  private lastMapId = '';
  private lastSeed = 0;
  private bossPhases = new Map<number, 1 | 2 | 3>();
  private seenBossIds = new Set<number>();
  private bossBannerFlash = 0;
  private shakes: ShakeImpulse[] = [];
  private lastShakeOffset = { x: 0, y: 0 };
  private particleCursor = 0;
  private shockwaveCursor = 0;

  constructor(options: { testMode: boolean; screenShakeEnabled: boolean }) {
    this.testMode = options.testMode;
    this.screenShakeEnabled = options.screenShakeEnabled;

    this.particles = Array.from({ length: MAX_VFX_PARTICLES }, () => ({
      active: false,
      kind: 'vfx_spark_diamond',
      ux: 0,
      uy: 0,
      vx: 0,
      vy: 0,
      color: 0xffffff,
      age: 0,
      duration: 0.3,
      sizeScale: 1,
      rotation: 0,
      spin: 0,
    }));

    this.shockwaves = Array.from({ length: MAX_VFX_SHOCKWAVES }, () => ({
      active: false,
      ux: 0,
      uy: 0,
      color: 0xffffff,
      age: 0,
      duration: 0.35,
      startRadiusUnits: 0.2,
      endRadiusUnits: 1.6,
      lineAlpha: 0.9,
    }));
  }

  setScreenShakeEnabled(enabled: boolean): void {
    this.screenShakeEnabled = enabled;
    if (!enabled) {
      this.shakes.length = 0;
      this.lastShakeOffset = { x: 0, y: 0 };
    }
  }

  isScreenShakeEnabled(): boolean {
    return this.screenShakeEnabled;
  }

  getLastShakeOffset(): { x: number; y: number } {
    return { x: this.lastShakeOffset.x, y: this.lastShakeOffset.y };
  }

  getActiveParticleCount(): number {
    let count = 0;
    for (const p of this.particles) {
      if (p.active) count++;
    }
    return count;
  }

  getActiveShockwaveCount(): number {
    let count = 0;
    for (const s of this.shockwaves) {
      if (s.active) count++;
    }
    return count;
  }

  getBossBannerInfo(state: GameState): BossBannerInfo | null {
    return computeBossBannerInfo(state, this.bossBannerFlash);
  }

  reset(state?: GameState): void {
    for (const p of this.particles) p.active = false;
    for (const s of this.shockwaves) s.active = false;
    this.shakes.length = 0;
    this.bossPhases.clear();
    this.seenBossIds.clear();
    this.bossBannerFlash = 0;
    this.lastShakeOffset = { x: 0, y: 0 };
    this.lastSimTime = state?.simTime ?? 0;
    this.lastTick = state?.tick ?? 0;
    this.lastNextVisualId = state?.nextVisualId ?? 0;
    this.lastVisualId = state?.visualEvents.reduce((m, e) => Math.max(m, e.id), 0) ?? 0;
    this.lastTotalLeaks = state?.totalLeaks ?? 0;
    this.lastTotalMerges = state?.totalMerges ?? 0;
    this.lastTotalSockets = state?.totalSockets ?? 0;
    this.lastTowerCount = state?.towers.length ?? 0;
    this.lastCandidateCoords = state ? state.candidates.map((c) => ({ q: c.coord.q, r: c.coord.r })) : [];
    this.lastMapId = state?.mapId ?? '';
    this.lastSeed = state?.seed ?? 0;
  }

  triggerShake(preset: keyof typeof SHAKE_PRESETS, seed: number): void {
    if (this.testMode || !this.screenShakeEnabled) return;
    const cfg = SHAKE_PRESETS[preset];
    this.shakes.push({
      amplitudePx: cfg.amplitudePx,
      remaining: cfg.durationSec,
      duration: cfg.durationSec,
      phaseSeed: seed,
    });
    if (this.shakes.length > 8) {
      this.shakes.shift();
    }
  }

  private spawnParticle(init: Omit<PooledParticle, 'active' | 'age'>): void {
    // Prefer inactive slot; otherwise recycle cursor slot deterministically (zero allocations)
    let slot: PooledParticle | null = null;
    for (let i = 0; i < MAX_VFX_PARTICLES; i++) {
      const idx = (this.particleCursor + i) % MAX_VFX_PARTICLES;
      const cand = this.particles[idx]!;
      if (!cand.active) {
        slot = cand;
        this.particleCursor = (idx + 1) % MAX_VFX_PARTICLES;
        break;
      }
    }
    if (!slot) {
      slot = this.particles[this.particleCursor]!;
      this.particleCursor = (this.particleCursor + 1) % MAX_VFX_PARTICLES;
    }

    slot.active = true;
    slot.kind = init.kind;
    slot.ux = init.ux;
    slot.uy = init.uy;
    slot.vx = init.vx;
    slot.vy = init.vy;
    slot.color = init.color;
    slot.age = 0;
    slot.duration = init.duration;
    slot.sizeScale = init.sizeScale;
    slot.rotation = init.rotation;
    slot.spin = init.spin;
  }

  private spawnShockwave(init: Omit<PooledShockwave, 'active' | 'age'>): void {
    let slot: PooledShockwave | null = null;
    for (let i = 0; i < MAX_VFX_SHOCKWAVES; i++) {
      const idx = (this.shockwaveCursor + i) % MAX_VFX_SHOCKWAVES;
      const cand = this.shockwaves[idx]!;
      if (!cand.active) {
        slot = cand;
        this.shockwaveCursor = (idx + 1) % MAX_VFX_SHOCKWAVES;
        break;
      }
    }
    if (!slot) {
      slot = this.shockwaves[this.shockwaveCursor]!;
      this.shockwaveCursor = (this.shockwaveCursor + 1) % MAX_VFX_SHOCKWAVES;
    }

    slot.active = true;
    slot.ux = init.ux;
    slot.uy = init.uy;
    slot.color = init.color;
    slot.age = 0;
    slot.duration = init.duration;
    slot.startRadiusUnits = init.startRadiusUnits;
    slot.endRadiusUnits = init.endRadiusUnits;
    slot.lineAlpha = init.lineAlpha;
  }

  private emitRadialBurst(
    ux: number,
    uy: number,
    colorHex: string,
    count: number,
    seed: number,
    kind: VfxSpriteTextureKind = 'vfx_spark_diamond',
    speedUnits = 2.6,
    duration = 0.34,
    sizeScale = 0.55,
  ): void {
    const color = hexToPixiColor(colorHex);
    for (let i = 0; i < count; i++) {
      const angle = ((i + deterministicUnitHash(seed, i * 3 + 1)) / count) * Math.PI * 2;
      const spd = speedUnits * (0.55 + deterministicUnitHash(seed, i * 3 + 2) * 0.75);
      const dur = duration * (0.75 + deterministicUnitHash(seed, i * 3 + 3) * 0.5);
      this.spawnParticle({
        kind,
        ux,
        uy,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        color,
        duration: dur,
        sizeScale,
        rotation: angle,
        spin: (deterministicUnitHash(seed, i + 97) - 0.5) * 6,
      });
    }
  }

  private ingestVisualEvent(ev: VisualEvent, state: GameState): void {
    const seed = ev.id * 31 + state.tick;

    if (ev.kind === 'ring') {
      this.spawnShockwave({
        ux: ev.x1,
        uy: ev.y1,
        color: hexToPixiColor(ev.color),
        duration: Math.max(0.24, ev.duration),
        startRadiusUnits: 0.35,
        endRadiusUnits: 2.3,
        lineAlpha: 0.85,
      });
      this.emitRadialBurst(ev.x1, ev.y1, ev.color, 8, seed, 'vfx_spark_diamond', 3.1, 0.32, 0.52);
      // Poison+Burn detonation ring (combat.ts emits ring with #fb923c / #f97316)
      if (ev.color.toLowerCase() === '#fb923c' || ev.color.toLowerCase() === '#f97316') {
        this.triggerShake('detonate', seed);
      }
    } else if (ev.kind === 'beam' && ev.x2 !== undefined && ev.y2 !== undefined) {
      // Wall-impact frost crystal burst at beam terminus
      this.emitRadialBurst(ev.x2, ev.y2, VFX_PALETTE.freeze, 6, seed, 'vfx_frost_shard', 2.2, 0.28, 0.48);
    } else if (ev.kind === 'chain' && ev.points && ev.points.length >= 2) {
      for (let i = 1; i < ev.points.length; i++) {
        const pt = ev.points[i]!;
        this.emitRadialBurst(pt.x, pt.y, VFX_PALETTE.shock, 4, seed + i * 17, 'vfx_spark_diamond', 2.0, 0.22, 0.42);
      }
    } else if (ev.kind === 'sniper' && ev.x2 !== undefined && ev.y2 !== undefined) {
      this.emitRadialBurst(ev.x2, ev.y2, ev.color, 5, seed, 'vfx_crit_starburst', 1.8, 0.24, 0.44);
    } else if (ev.kind === 'burst') {
      this.spawnShockwave({
        ux: ev.x1,
        uy: ev.y1,
        color: hexToPixiColor(ev.color),
        duration: Math.max(0.32, ev.duration),
        startRadiusUnits: 0.25,
        endRadiusUnits: 2.5,
        lineAlpha: 0.95,
      });
      this.emitRadialBurst(ev.x1, ev.y1, ev.color, 10, seed, 'vfx_spark_diamond', 3.4, 0.36, 0.56);
      if (ev.color.toLowerCase() === '#f97316' || ev.color.toLowerCase() === '#fb923c') {
        this.triggerShake('detonate', seed);
      }
    } else if (ev.kind === 'phase_dmg') {
      this.spawnShockwave({
        ux: ev.x1,
        uy: ev.y1,
        color: hexToPixiColor('#2dd4bf'),
        duration: 0.32,
        startRadiusUnits: 0.2,
        endRadiusUnits: 1.35,
        lineAlpha: 0.85,
      });
      this.emitRadialBurst(ev.x1, ev.y1, '#5eead4', 6, seed, 'vfx_spark_diamond', 1.8, 0.26, 0.4);
    } else if (ev.kind === 'float_text' && ev.text) {
      if (ev.text.includes('!') || ev.text.includes('！') || ev.text.includes('暴擊')) {
        this.emitRadialBurst(ev.x1, ev.y1, VFX_PALETTE.critGold, 5, seed, 'vfx_crit_starburst', 2.1, 0.28, 0.48);
        this.triggerShake('crit', seed);
      }
      if (ev.text.includes('引爆') || ev.text.includes('毒焰爆破')) {
        this.triggerShake('detonate', seed);
      }
      if (ev.text.includes('稜鏡化') || ev.text.includes('稜鏡大滿貫')) {
        for (let i = 0; i < VFX_PALETTE.prismRainbow.length; i++) {
          this.spawnShockwave({
            ux: ev.x1,
            uy: ev.y1,
            color: hexToPixiColor(VFX_PALETTE.prismRainbow[i]!),
            duration: 0.52 + i * 0.06,
            startRadiusUnits: 0.2 + i * 0.14,
            endRadiusUnits: 3.1 + i * 0.3,
            lineAlpha: 0.92,
          });
        }
        this.triggerShake('mergeJump', seed);
      }
    }
  }

  /**
   * Advances pooled VFX, ingests new GameState transitions, and computes deterministic screen shake.
   */
  update(state: GameState): { x: number; y: number } {
    // Detect new run or map change (including same-seed tick-0 restarts) -> clean reset
    if (
      state.seed !== this.lastSeed ||
      state.mapId !== this.lastMapId ||
      state.simTime < this.lastSimTime ||
      state.tick < this.lastTick ||
      state.nextVisualId < this.lastNextVisualId
    ) {
      this.reset(state);
      return this.lastShakeOffset;
    }

    const dt = Math.max(0, Math.min(0.1, state.simTime - this.lastSimTime));
    this.lastSimTime = state.simTime;
    this.lastTick = state.tick;
    this.lastNextVisualId = state.nextVisualId;

    // 1. Detect 5-pick-1 conversion -> wall dust puffs + tower build/merge celebration
    if (this.lastCandidateCoords.length === 5 && state.candidates.length === 0) {
      for (let i = 0; i < this.lastCandidateCoords.length; i++) {
        const hc = this.lastCandidateCoords[i]!;
        const kind = state.tiles[hexKey(hc)];
        const up = axialToUnitPixel(hc);
        if (kind === 'wall') {
          this.emitRadialBurst(up.x, up.y, '#94a3b8', 5, state.tick + i * 19, 'vfx_glow_soft', 1.5, 0.34, 0.55);
        }
      }
      if (state.towers.length > this.lastTowerCount) {
        const newest = state.towers[state.towers.length - 1]!;
        const up = axialToUnitPixel(newest.coord);
        if (newest.overcharge >= 2) {
          for (let i = 0; i < VFX_PALETTE.prismRainbow.length; i++) {
            this.spawnShockwave({
              ux: up.x,
              uy: up.y,
              color: hexToPixiColor(VFX_PALETTE.prismRainbow[i]!),
              duration: 0.55 + i * 0.05,
              startRadiusUnits: 0.25,
              endRadiusUnits: 3.2 + i * 0.25,
              lineAlpha: 0.95,
            });
          }
          this.triggerShake('mergeJump', state.tick + newest.id);
        } else if (state.totalMerges > this.lastTotalMerges) {
          this.spawnShockwave({
            ux: up.x,
            uy: up.y,
            color: hexToPixiColor(VFX_PALETTE.critGold),
            duration: 0.42,
            startRadiusUnits: 0.2,
            endRadiusUnits: 2.6,
            lineAlpha: 0.95,
          });
          this.emitRadialBurst(up.x, up.y, VFX_PALETTE.critGold, 10, state.tick + newest.id, 'vfx_crit_starburst', 2.6, 0.4, 0.58);
          this.triggerShake('mergeJump', state.tick + newest.id);
        } else {
          this.spawnShockwave({
            ux: up.x,
            uy: up.y,
            color: hexToPixiColor('#d4af5a'),
            duration: 0.3,
            startRadiusUnits: 0.25,
            endRadiusUnits: 1.55,
            lineAlpha: 0.78,
          });
        }
      } else if (state.totalSockets > this.lastTotalSockets) {
        this.triggerShake('crit', state.tick + state.totalSockets);
      }
    }

    // 2. Detect player leak -> heavy shake
    if (state.totalLeaks > this.lastTotalLeaks) {
      this.triggerShake('leak', state.tick + state.totalLeaks * 13);
    }

    // 3. Detect Boss entrance & Boss phase transitions
    const liveBossIds = new Set<number>();
    for (const enemy of state.enemies) {
      if (!enemy.isBoss || enemy.hp <= 0) continue;
      liveBossIds.add(enemy.id);
      if (!this.seenBossIds.has(enemy.id)) {
        this.seenBossIds.add(enemy.id);
        this.bossPhases.set(enemy.id, enemy.bossPhase);
        this.bossBannerFlash = 1.6;
        const spec = ENEMY_VISUAL_SPECS[enemy.archetype];
        this.spawnShockwave({
          ux: enemy.x,
          uy: enemy.y,
          color: hexToPixiColor(spec.glowHex),
          duration: 0.55,
          startRadiusUnits: 0.4,
          endRadiusUnits: 3.4,
          lineAlpha: 0.95,
        });
        this.triggerShake('bossPhase', state.tick + enemy.id);
      } else {
        const prevPhase = this.bossPhases.get(enemy.id) ?? 1;
        if (enemy.bossPhase > prevPhase) {
          this.bossPhases.set(enemy.id, enemy.bossPhase);
          this.bossBannerFlash = 1.8;
          const spec = ENEMY_VISUAL_SPECS[enemy.archetype];
          const phaseHex = spec.phaseColors?.[enemy.bossPhase - 1] ?? spec.glowHex;
          this.spawnShockwave({
            ux: enemy.x,
            uy: enemy.y,
            color: hexToPixiColor(phaseHex),
            duration: 0.6,
            startRadiusUnits: 0.35,
            endRadiusUnits: 3.8,
            lineAlpha: 1,
          });
          this.emitRadialBurst(enemy.x, enemy.y, phaseHex, 14, state.tick + enemy.bossPhase * 41, 'vfx_crit_starburst', 3.6, 0.46, 0.65);
          this.triggerShake('bossPhase', state.tick + enemy.id * 7 + enemy.bossPhase);
        }
      }
    }
    for (const oldId of Array.from(this.bossPhases.keys())) {
      if (!liveBossIds.has(oldId)) {
        this.bossPhases.delete(oldId);
      }
    }

    // 4. Ingest newly emitted visualEvents
    let maxSeenId = this.lastVisualId;
    for (const ev of state.visualEvents) {
      if (ev.id > this.lastVisualId) {
        this.ingestVisualEvent(ev, state);
        if (ev.id > maxSeenId) maxSeenId = ev.id;
      }
    }
    this.lastVisualId = maxSeenId;
    this.lastTotalLeaks = state.totalLeaks;
    this.lastTotalMerges = state.totalMerges;
    this.lastTotalSockets = state.totalSockets;
    this.lastTowerCount = state.towers.length;
    this.lastCandidateCoords = state.candidates.map((c) => ({ q: c.coord.q, r: c.coord.r }));

    // 5. Step pooled particles & shockwaves by simTime dt
    if (dt > 0) {
      this.bossBannerFlash = Math.max(0, this.bossBannerFlash - dt);

      for (const p of this.particles) {
        if (!p.active) continue;
        p.age += dt;
        if (p.age >= p.duration) {
          p.active = false;
          continue;
        }
        p.ux += p.vx * dt;
        p.uy += p.vy * dt;
        p.vx *= Math.max(0, 1 - dt * 3.2);
        p.vy *= Math.max(0, 1 - dt * 3.2);
        p.rotation += p.spin * dt;
      }

      for (const s of this.shockwaves) {
        if (!s.active) continue;
        s.age += dt;
        if (s.age >= s.duration) {
          s.active = false;
        }
      }

      for (let i = this.shakes.length - 1; i >= 0; i--) {
        const sh = this.shakes[i]!;
        sh.remaining -= dt;
        if (sh.remaining <= 0) {
          this.shakes.splice(i, 1);
        }
      }
    }

    // 6. Compute screen shake offset (strictly 0 in testMode or when disabled)
    if (this.testMode || !this.screenShakeEnabled || this.shakes.length === 0) {
      this.lastShakeOffset = { x: 0, y: 0 };
      return this.lastShakeOffset;
    }

    let ox = 0;
    let oy = 0;
    for (const sh of this.shakes) {
      const progress = Math.max(0, Math.min(1, sh.remaining / Math.max(0.001, sh.duration)));
      const damped = sh.amplitudePx * progress;
      const angle = state.simTime * 68 + sh.phaseSeed * 1.73;
      ox += Math.cos(angle) * damped;
      oy += Math.sin(angle * 1.31) * damped;
    }
    this.lastShakeOffset = {
      x: Math.max(-7, Math.min(7, ox)),
      y: Math.max(-7, Math.min(7, oy)),
    };
    return this.lastShakeOffset;
  }
}
