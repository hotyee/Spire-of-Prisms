import { z } from 'zod';
import { LORD_IDS, MAPS, MAPS_BY_ID } from '../core/data';
import {
  computeRunStardustReward,
  computeStageStars,
  createDefaultMetaProgression,
  normalizeUnlockedFeatures,
  type MetaProgression,
  type RunStardustReward,
  type StageRecord,
} from '../core/meta';
import { deserializeState, serializeState } from '../core/save';
import type { GameState } from '../core/types';
import { UnlockNodeIdSchema } from '../data/schema';
import type { PlatformAdapter } from './types';

export const SAVE_SLOT_ACTIVE_RUN = 'active_run';
export const SAVE_SLOT_SETTINGS = 'settings';
export const SAVE_SLOT_RUN_STATS = 'run_stats';
export const SAVE_SLOT_META_PROGRESSION = 'meta_progression';

export type { MetaProgression, RunStardustReward, StageRecord };

export type BattleSpeed = 1 | 2 | 4;
export type TouchConfirmMode = 'preview' | 'instant';
export type ViewMode = '2.5d' | '2d';

export interface UserSettings {
  muted: boolean;
  volume: number; // 0..1 (SFX volume)
  bgmVolume: number; // 0..1 (Adaptive ambient BGM volume)
  defaultSpeed: BattleSpeed;
  screenShake: boolean;
  touchConfirmMode: TouchConfirmMode;
  fullUnlockMode: boolean;
  unlockAllStages: boolean;
  viewMode: ViewMode;
  minimalVisual: boolean;
}

export interface RunStats {
  totalRuns: number;
  victories: number;
  bestMapReached: number;
  bestWaveReached: number;
  totalKills: number;
  totalMerges: number;
  totalSockets: number;
}

export type ActiveRunLoadResult =
  | { status: 'none' }
  | { status: 'ok'; state: GameState }
  | { status: 'corrupted'; reason: string };

export interface MetaLoadResult {
  meta: MetaProgression;
  corrupted: boolean;
}

const LordIdSchema = z.enum(['architect', 'alchemist', 'geometer', 'gambler']);

const StageRecordSchema = z.object({
  stars: z.number().int().min(0).max(3),
  highestEndlessWave: z.number().int().nonnegative(),
});

const MetaProgressionV2Schema = z.object({
  version: z.literal(2),
  stardust: z.number().int().nonnegative(),
  totalStardustEarned: z.number().int().nonnegative(),
  unlockedFeatures: z.array(UnlockNodeIdSchema),
  maxUnlockedAscension: z.number().int().min(0).max(10),
  highestAscensionCleared: z.number().int().min(-1).max(10).optional(),
  highestEndlessWave: z.number().int().nonnegative().optional(),
  selectedLordId: LordIdSchema,
  selectedAscension: z.number().int().min(0).max(10),
  unlockedStageIndex: z.number().int().min(1).max(20).optional(),
  selectedMapId: z.string().min(1).optional(),
  stageRecords: z.record(z.string(), StageRecordSchema).optional(),
});

const LegacyMetaProgressionV1Schema = z.object({
  version: z.literal(1),
  stardust: z.number().int().nonnegative(),
  totalStardustEarned: z.number().int().nonnegative(),
  unlockedLords: z.array(LordIdSchema).min(1),
  maxUnlockedAscension: z.number().int().min(0).max(10),
  highestAscensionCleared: z.number().int().min(-1).max(10).optional(),
  talentRanks: z.record(z.string(), z.number().int().nonnegative()),
  selectedLordId: LordIdSchema,
  selectedAscension: z.number().int().min(0).max(10),
});

/** Legacy M2-C Talent Tree costs used solely for 100% stardust refund on v1 -> v2 migration. */
const LEGACY_V1_TALENT_COSTS: Record<string, readonly number[]> = {
  max_hp: [25, 50],
  start_gold: [25, 50],
  free_transmute: [40],
  reward_reroll: [35, 65],
  attack_speed: [30, 60, 95],
  base_damage: [40, 80],
};

function computeLegacyV1TalentRefund(talentRanks: Record<string, number>): number {
  let refund = 0;
  for (const [tid, costs] of Object.entries(LEGACY_V1_TALENT_COSTS)) {
    const rank = Math.max(0, Math.min(costs.length, Math.floor(talentRanks[tid] ?? 0)));
    for (let i = 0; i < rank; i++) {
      refund += costs[i]!;
    }
  }
  return refund;
}

export const DEFAULT_SETTINGS: Readonly<UserSettings> = {
  muted: false,
  volume: 0.8,
  bgmVolume: 0.45,
  defaultSpeed: 1,
  screenShake: true,
  touchConfirmMode: 'preview',
  fullUnlockMode: false,
  unlockAllStages: false,
  viewMode: '2.5d',
  minimalVisual: false,
};

export const DEFAULT_RUN_STATS: Readonly<RunStats> = {
  totalRuns: 0,
  victories: 0,
  bestMapReached: 0,
  bestWaveReached: 0,
  totalKills: 0,
  totalMerges: 0,
  totalSockets: 0,
};

export function isSaveablePhase(phase: GameState['phase']): boolean {
  return phase === 'SPIRE_MAP' || phase === 'PLACE_5' || phase === 'PREP' || phase === 'REWARD';
}

export function saveActiveRun(platform: PlatformAdapter, state: GameState): boolean {
  if (!isSaveablePhase(state.phase)) {
    return false;
  }
  return platform.writeSave(SAVE_SLOT_ACTIVE_RUN, serializeState(state));
}

export function clearActiveRun(platform: PlatformAdapter): void {
  platform.clearSave(SAVE_SLOT_ACTIVE_RUN);
}

/**
 * Loads and validates the active run save. Automatically heals corrupted or incompatible
 * payloads by clearing the bad slot instead of crashing on startup.
 */
export function loadActiveRun(platform: PlatformAdapter): ActiveRunLoadResult {
  const raw = platform.loadSave(SAVE_SLOT_ACTIVE_RUN);
  if (!raw) return { status: 'none' };

  try {
    const state = deserializeState(raw);
    if (state.phase === 'VICTORY' || state.phase === 'DEFEAT') {
      platform.clearSave(SAVE_SLOT_ACTIVE_RUN);
      return { status: 'none' };
    }
    return { status: 'ok', state };
  } catch (err) {
    platform.clearSave(SAVE_SLOT_ACTIVE_RUN);
    const reason = err instanceof Error ? err.message : String(err);
    return { status: 'corrupted', reason };
  }
}

function clampVolume(v: unknown, fallback = DEFAULT_SETTINGS.volume): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(0, Math.min(1, v));
}

function normalizeSpeed(v: unknown): BattleSpeed {
  if (v === 1 || v === 2 || v === 4) return v;
  return DEFAULT_SETTINGS.defaultSpeed;
}

function normalizeTouchConfirmMode(v: unknown): TouchConfirmMode {
  if (v === 'preview' || v === 'instant') return v;
  return DEFAULT_SETTINGS.touchConfirmMode;
}

function normalizeViewMode(v: unknown): ViewMode {
  if (v === '2.5d' || v === '2d') return v;
  return DEFAULT_SETTINGS.viewMode;
}

export function loadSettings(platform: PlatformAdapter): UserSettings {
  const raw = platform.loadSave(SAVE_SLOT_SETTINGS);
  if (!raw) return { ...DEFAULT_SETTINGS };

  try {
    const parsed = JSON.parse(raw) as Partial<UserSettings>;
    return {
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : DEFAULT_SETTINGS.muted,
      volume: clampVolume(parsed.volume, DEFAULT_SETTINGS.volume),
      bgmVolume: clampVolume(parsed.bgmVolume, DEFAULT_SETTINGS.bgmVolume),
      defaultSpeed: normalizeSpeed(parsed.defaultSpeed),
      screenShake:
        typeof parsed.screenShake === 'boolean'
          ? parsed.screenShake
          : DEFAULT_SETTINGS.screenShake,
      touchConfirmMode: normalizeTouchConfirmMode(parsed.touchConfirmMode),
      fullUnlockMode:
        typeof parsed.fullUnlockMode === 'boolean'
          ? parsed.fullUnlockMode
          : DEFAULT_SETTINGS.fullUnlockMode,
      unlockAllStages:
        typeof parsed.unlockAllStages === 'boolean'
          ? parsed.unlockAllStages
          : DEFAULT_SETTINGS.unlockAllStages,
      viewMode: normalizeViewMode(parsed.viewMode),
      minimalVisual:
        typeof parsed.minimalVisual === 'boolean'
          ? parsed.minimalVisual
          : DEFAULT_SETTINGS.minimalVisual,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(platform: PlatformAdapter, settings: UserSettings): boolean {
  const normalized: UserSettings = {
    muted: Boolean(settings.muted),
    volume: clampVolume(settings.volume, DEFAULT_SETTINGS.volume),
    bgmVolume: clampVolume(settings.bgmVolume, DEFAULT_SETTINGS.bgmVolume),
    defaultSpeed: normalizeSpeed(settings.defaultSpeed),
    screenShake:
      typeof settings.screenShake === 'boolean'
        ? settings.screenShake
        : DEFAULT_SETTINGS.screenShake,
    touchConfirmMode: normalizeTouchConfirmMode(settings.touchConfirmMode),
    fullUnlockMode: Boolean(settings.fullUnlockMode),
    unlockAllStages: Boolean(settings.unlockAllStages),
    viewMode: normalizeViewMode(settings.viewMode),
    minimalVisual: Boolean(settings.minimalVisual),
  };
  return platform.writeSave(SAVE_SLOT_SETTINGS, JSON.stringify(normalized));
}

function nonNegInt(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return 0;
  return Math.floor(v);
}

export function loadRunStats(platform: PlatformAdapter): RunStats {
  const raw = platform.loadSave(SAVE_SLOT_RUN_STATS);
  if (!raw) return { ...DEFAULT_RUN_STATS };

  try {
    const parsed = JSON.parse(raw) as Partial<RunStats>;
    return {
      totalRuns: nonNegInt(parsed.totalRuns),
      victories: nonNegInt(parsed.victories),
      bestMapReached: nonNegInt(parsed.bestMapReached),
      bestWaveReached: nonNegInt(parsed.bestWaveReached),
      totalKills: nonNegInt(parsed.totalKills),
      totalMerges: nonNegInt(parsed.totalMerges),
      totalSockets: nonNegInt(parsed.totalSockets),
    };
  } catch {
    return { ...DEFAULT_RUN_STATS };
  }
}

export function loadMetaProgression(platform: PlatformAdapter): MetaLoadResult {
  const raw = platform.loadSave(SAVE_SLOT_META_PROGRESSION);
  if (!raw) return { meta: createDefaultMetaProgression(), corrupted: false };

  try {
    const json: unknown = JSON.parse(raw);

    // Auto-migrate legacy v1 Talent Tree saves to v2 Observatory Codex (100% stardust refund)
    if (typeof json === 'object' && json !== null && (json as { version?: unknown }).version === 1) {
      const legacy = LegacyMetaProgressionV1Schema.parse(json);
      const refund = computeLegacyV1TalentRefund(legacy.talentRanks);
      const stardust = legacy.stardust + refund;
      const maxUnlockedAscension = Math.max(0, Math.min(10, legacy.maxUnlockedAscension));
      const highestAscensionCleared =
        legacy.highestAscensionCleared !== undefined
          ? Math.max(-1, Math.min(10, legacy.highestAscensionCleared))
          : maxUnlockedAscension - 1;
      const selectedAscension = Math.max(0, Math.min(maxUnlockedAscension, legacy.selectedAscension));
      const migrated: MetaProgression = {
        version: 2,
        stardust,
        totalStardustEarned: Math.max(legacy.totalStardustEarned, stardust),
        unlockedFeatures: [],
        maxUnlockedAscension,
        highestAscensionCleared,
        selectedLordId: 'architect',
        selectedAscension,
        unlockedStageIndex: 1,
        selectedMapId: 'map_1_vein',
        stageRecords: {},
      };
      saveMetaProgression(platform, migrated);
      return { meta: migrated, corrupted: false };
    }

    const parsed = MetaProgressionV2Schema.parse(json);
    const maxUnlockedAscension = Math.max(0, Math.min(10, parsed.maxUnlockedAscension));
    const highestAscensionCleared =
      parsed.highestAscensionCleared !== undefined
        ? Math.max(-1, Math.min(10, parsed.highestAscensionCleared))
        : maxUnlockedAscension - 1;
    const selectedAscension = Math.max(0, Math.min(maxUnlockedAscension, parsed.selectedAscension));

    return {
      meta: {
        version: 2,
        stardust: parsed.stardust,
        totalStardustEarned: Math.max(parsed.totalStardustEarned, parsed.stardust),
        unlockedFeatures: normalizeUnlockedFeatures(parsed.unlockedFeatures),
        maxUnlockedAscension,
        highestAscensionCleared,
        highestEndlessWave: parsed.highestEndlessWave ?? 0,
        selectedLordId: parsed.selectedLordId,
        selectedAscension,
        unlockedStageIndex: Math.max(1, Math.min(MAPS.length, parsed.unlockedStageIndex ?? 1)),
        selectedMapId:
          parsed.selectedMapId && MAPS_BY_ID[parsed.selectedMapId]
            ? parsed.selectedMapId
            : (MAPS[0]?.id ?? 'map_1_vein'),
        stageRecords: (parsed.stageRecords as Record<string, StageRecord> | undefined) ?? {},
      },
      corrupted: false,
    };
  } catch {
    platform.clearSave(SAVE_SLOT_META_PROGRESSION);
    return { meta: createDefaultMetaProgression(), corrupted: true };
  }
}

export function saveMetaProgression(platform: PlatformAdapter, meta: MetaProgression): boolean {
  const maxAsc = Math.max(0, Math.min(10, Math.floor(meta.maxUnlockedAscension)));
  const cleanRecords: Record<string, StageRecord> = {};
  for (const [id, rec] of Object.entries(meta.stageRecords ?? {})) {
    if (!MAPS_BY_ID[id]) continue;
    cleanRecords[id] = {
      stars: Math.max(0, Math.min(3, Math.floor(rec.stars))) as 0 | 1 | 2 | 3,
      highestEndlessWave: nonNegInt(rec.highestEndlessWave),
    };
  }
  const normalized: MetaProgression = {
    version: 2,
    stardust: nonNegInt(meta.stardust),
    totalStardustEarned: Math.max(nonNegInt(meta.totalStardustEarned), nonNegInt(meta.stardust)),
    unlockedFeatures: normalizeUnlockedFeatures(meta.unlockedFeatures),
    maxUnlockedAscension: maxAsc,
    highestAscensionCleared: Math.max(-1, Math.min(10, Math.floor(meta.highestAscensionCleared))),
    highestEndlessWave: nonNegInt(meta.highestEndlessWave ?? 0),
    selectedLordId: LORD_IDS.includes(meta.selectedLordId) ? meta.selectedLordId : 'architect',
    selectedAscension: Math.max(0, Math.min(maxAsc, Math.floor(meta.selectedAscension))),
    unlockedStageIndex: Math.max(1, Math.min(MAPS.length, Math.floor(meta.unlockedStageIndex ?? 1))),
    selectedMapId:
      meta.selectedMapId && MAPS_BY_ID[meta.selectedMapId]
        ? meta.selectedMapId
        : (MAPS[0]?.id ?? 'map_1_vein'),
    stageRecords: cleanRecords,
  };
  return platform.writeSave(SAVE_SLOT_META_PROGRESSION, JSON.stringify(normalized));
}

export function applyCompletedRunToMeta(
  platform: PlatformAdapter,
  state: GameState,
): { meta: MetaProgression; reward: RunStardustReward; earnedStars: 0 | 1 | 2 | 3; newlyUnlockedStage: number | null } {
  const { meta } = loadMetaProgression(platform);
  const reward = computeRunStardustReward(state, meta.highestAscensionCleared, meta.maxUnlockedAscension);
  let earnedStars: 0 | 1 | 2 | 3 = 0;
  let newlyUnlockedStage: number | null = null;

  meta.stardust += reward.total;
  meta.totalStardustEarned += reward.total;
  if (state.phase === 'VICTORY') {
    if (state.runConfig.ascension > meta.highestAscensionCleared) {
      meta.highestAscensionCleared = state.runConfig.ascension;
    }
    if (reward.unlockedAscension !== null && reward.unlockedAscension > meta.maxUnlockedAscension) {
      meta.maxUnlockedAscension = reward.unlockedAscension;
    }
    earnedStars = computeStageStars(state.hp, state.maxHp);
    const records = meta.stageRecords ?? {};
    const prev = records[state.mapId] ?? { stars: 0, highestEndlessWave: 0 };
    records[state.mapId] = {
      stars: Math.max(prev.stars, earnedStars) as 0 | 1 | 2 | 3,
      highestEndlessWave: prev.highestEndlessWave,
    };
    meta.stageRecords = records;

    const prevUnlocked = meta.unlockedStageIndex ?? 1;
    const nextStage = Math.min(MAPS.length, state.map.stageNumber + 1);
    if (nextStage > prevUnlocked) {
      meta.unlockedStageIndex = nextStage;
      newlyUnlockedStage = nextStage;
    }
  }
  saveMetaProgression(platform, meta);
  return { meta, reward, earnedStars, newlyUnlockedStage };
}

export function recordEndlessResultToMeta(
  platform: PlatformAdapter,
  state: GameState,
): { meta: MetaProgression; endlessWaveCleared: number; isNewRecord: boolean } {
  const { meta } = loadMetaProgression(platform);
  const endlessWaveCleared = state.endlessMode && state.wave > state.map.waves.length ? state.wave - 1 : 0;
  const records = meta.stageRecords ?? {};
  const prevStageRec = records[state.mapId] ?? { stars: 0, highestEndlessWave: 0 };
  const isNewStageRecord = endlessWaveCleared > prevStageRec.highestEndlessWave && endlessWaveCleared > state.map.waves.length;
  const prevGlobalBest = meta.highestEndlessWave ?? 0;
  const isNewGlobalRecord = endlessWaveCleared > prevGlobalBest && endlessWaveCleared > state.map.waves.length;
  if (isNewStageRecord || isNewGlobalRecord) {
    if (isNewStageRecord) {
      records[state.mapId] = {
        stars: prevStageRec.stars,
        highestEndlessWave: endlessWaveCleared,
      };
      meta.stageRecords = records;
    }
    if (isNewGlobalRecord) {
      meta.highestEndlessWave = endlessWaveCleared;
    }
    saveMetaProgression(platform, meta);
  }
  platform.clearSave(SAVE_SLOT_ACTIVE_RUN);
  return { meta, endlessWaveCleared, isNewRecord: isNewStageRecord || isNewGlobalRecord };
}

export function recordCompletedRun(platform: PlatformAdapter, state: GameState): RunStats {
  const stats = loadRunStats(platform);
  const stageNum = state.map.stageNumber;

  stats.totalRuns += 1;
  if (state.phase === 'VICTORY') {
    stats.victories += 1;
  }
  if (stageNum > stats.bestMapReached || (stageNum === stats.bestMapReached && state.wave > stats.bestWaveReached)) {
    stats.bestMapReached = stageNum;
    stats.bestWaveReached = state.wave;
  }
  stats.totalKills += state.totalKills;
  stats.totalMerges += state.totalMerges;
  stats.totalSockets += state.totalSockets;

  platform.clearSave(SAVE_SLOT_ACTIVE_RUN);
  platform.writeSave(SAVE_SLOT_RUN_STATS, JSON.stringify(stats));
  return stats;
}

export function clearAllStoredData(platform: PlatformAdapter): void {
  platform.clearSave(SAVE_SLOT_ACTIVE_RUN);
  platform.clearSave(SAVE_SLOT_SETTINGS);
  platform.clearSave(SAVE_SLOT_RUN_STATS);
  platform.clearSave(SAVE_SLOT_META_PROGRESSION);
}
