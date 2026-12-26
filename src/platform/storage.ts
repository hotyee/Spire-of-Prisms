import { z } from 'zod';
import { GEM_COLORS, LORD_IDS, SPIRE_DATA } from '../core/data';
import {
  computeRunStardustReward,
  computeStageStars,
  createDefaultMetaProgression,
  normalizeUnlockedFeatures,
  type MetaProgression,
  type RunStardustReward,
  type StageRecord,
} from '../core/meta';
import { formatSpireRunReport } from '../core/run-report';
import { deserializeState, serializeState } from '../core/save';
import { normalizeSchoolId } from '../core/schools';
import { formatSeedShareCode } from '../core/seed-code';
import type { GameState, GemColor, LordId, SchoolId } from '../core/types';
import { UnlockNodeIdSchema } from '../data/schema';
import type { PlatformAdapter } from './types';

export const SAVE_SLOT_ACTIVE_RUN = 'active_run';
export const SAVE_SLOT_SETTINGS = 'settings';
export const SAVE_SLOT_RUN_STATS = 'run_stats';
export const SAVE_SLOT_META_PROGRESSION = 'meta_progression';
export const SAVE_SLOT_HALL_OF_FAME = 'hall_of_fame';
export const HALL_OF_FAME_MAX_ENTRIES = 30;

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
  tutorialDismissed?: boolean;
  colorblindMode?: boolean;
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
  selectedSchoolId: z
    .enum(['tinker', 'ember_mortar', 'volt_conductor', 'prism_lens', 'prism_weaver', 'sculptor'])
    .optional(),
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
  tutorialDismissed: false,
  colorblindMode: false,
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
      tutorialDismissed:
        typeof parsed.tutorialDismissed === 'boolean'
          ? parsed.tutorialDismissed
          : DEFAULT_SETTINGS.tutorialDismissed,
      colorblindMode:
        typeof parsed.colorblindMode === 'boolean'
          ? parsed.colorblindMode
          : DEFAULT_SETTINGS.colorblindMode,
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
    tutorialDismissed: Boolean(settings.tutorialDismissed),
    colorblindMode: Boolean(settings.colorblindMode),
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
        ...(parsed.selectedSchoolId ? { selectedSchoolId: parsed.selectedSchoolId } : {}),
        selectedAscension,
        unlockedStageIndex: Math.max(1, Math.floor(parsed.unlockedStageIndex ?? 1)),
        selectedMapId: parsed.selectedMapId || 'spire_act_1',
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
    if (!id) continue;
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
    ...(meta.selectedSchoolId ? { selectedSchoolId: meta.selectedSchoolId } : {}),
    selectedAscension: Math.max(0, Math.min(maxAsc, Math.floor(meta.selectedAscension))),
    unlockedStageIndex: Math.max(1, Math.floor(meta.unlockedStageIndex ?? 1)),
    selectedMapId: meta.selectedMapId || 'spire_act_1',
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
    const nextStage = Math.max(1, state.map.stageNumber);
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
  const baseWaves = state.spire ? SPIRE_DATA.endless.baseFloor : state.map.waves.length;
  const endlessWaveCleared = state.spire
    ? baseWaves + (state.spire.endlessFloorsCleared ?? Math.max(0, state.wave - 1 - baseWaves))
    : state.endlessMode && state.wave > state.map.waves.length
      ? state.wave - 1
      : 0;
  const records = meta.stageRecords ?? {};
  const prevStageRec = records[state.mapId] ?? { stars: 0, highestEndlessWave: 0 };
  const isNewStageRecord = endlessWaveCleared > prevStageRec.highestEndlessWave && endlessWaveCleared > baseWaves;
  const prevGlobalBest = meta.highestEndlessWave ?? 0;
  const isNewGlobalRecord = endlessWaveCleared > prevGlobalBest && endlessWaveCleared > baseWaves;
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

export interface HallOfFameEntry {
  id: string;
  recordedAt: string;
  victory: boolean;
  seed: number;
  shareCode: string;
  lordId: LordId;
  schoolId?: SchoolId;
  ascension: number;
  actReached: number;
  floorsCleared: number;
  hpRemaining: number;
  maxHp: number;
  totalKills: number;
  primaryColor: GemColor;
  towerCount: number;
  relicCount: number;
  slatesPlaced: number;
  checkpointsPlaced: number;
  endlessFloorCleared?: number;
  maxPathLen?: number;
  totalDamage?: number;
  leaks?: number;
  reportText?: string;
}

export interface HallOfFameRecords {
  bestEndlessFloors: number;
  longestPath: number;
  highestDamage: number;
  fewestRelicsWin: number | null;
}

const HallOfFameEntrySchema = z.object({
  id: z.string().min(1),
  recordedAt: z.string().min(1),
  victory: z.boolean(),
  seed: z.number().int().positive(),
  shareCode: z.string().min(1),
  lordId: z.enum(LORD_IDS as [LordId, ...LordId[]]),
  schoolId: z
    .enum(['tinker', 'ember_mortar', 'volt_conductor', 'prism_lens', 'prism_weaver', 'sculptor'])
    .optional(),
  ascension: z.number().int().min(0).max(10),
  actReached: z.number().int().min(1).max(3),
  floorsCleared: z.number().int().min(0),
  hpRemaining: z.number().int().min(0),
  maxHp: z.number().int().positive(),
  totalKills: z.number().int().min(0),
  primaryColor: z.enum(GEM_COLORS as [GemColor, ...GemColor[]]),
  towerCount: z.number().int().min(0),
  relicCount: z.number().int().min(0),
  slatesPlaced: z.number().int().min(0),
  checkpointsPlaced: z.number().int().min(0),
  endlessFloorCleared: z.number().int().min(0).optional(),
  maxPathLen: z.number().int().min(0).optional(),
  totalDamage: z.number().nonnegative().optional(),
  leaks: z.number().int().min(0).optional(),
  reportText: z.string().max(16000).optional(),
});

export function computeHallOfFameRecords(entries: readonly HallOfFameEntry[]): HallOfFameRecords {
  let bestEndlessFloors = 0;
  let longestPath = 0;
  let highestDamage = 0;
  let fewestRelicsWin: number | null = null;
  for (const e of entries) {
    if ((e.endlessFloorCleared ?? 0) > bestEndlessFloors) {
      bestEndlessFloors = e.endlessFloorCleared ?? 0;
    }
    if ((e.maxPathLen ?? 0) > longestPath) {
      longestPath = e.maxPathLen ?? 0;
    }
    if ((e.totalDamage ?? 0) > highestDamage) {
      highestDamage = e.totalDamage ?? 0;
    }
    if (e.victory && (fewestRelicsWin === null || e.relicCount < fewestRelicsWin)) {
      fewestRelicsWin = e.relicCount;
    }
  }
  return { bestEndlessFloors, longestPath, highestDamage, fewestRelicsWin };
}

function resolvePrimaryGemColor(state: GameState): GemColor {
  const dmg: Record<GemColor, number> = { red: 0, blue: 0, yellow: 0, green: 0, purple: 0 };
  const cnt: Record<GemColor, number> = { red: 0, blue: 0, yellow: 0, green: 0, purple: 0 };
  for (const t of state.towers) {
    dmg[t.color] += t.totalDamage;
    cnt[t.color] += 1;
  }
  let best: GemColor = 'red';
  let bestDmg = -1;
  let bestCnt = -1;
  for (const c of GEM_COLORS) {
    if (dmg[c] > bestDmg || (dmg[c] === bestDmg && cnt[c] > bestCnt)) {
      bestDmg = dmg[c];
      bestCnt = cnt[c];
      best = c;
    }
  }
  return best;
}

export function buildHallOfFameEntry(state: GameState, recordedAt: string): HallOfFameEntry {
  const lordId = state.runConfig.lordId;
  const schoolId = normalizeSchoolId(state.schoolId ?? lordId);
  const ascension = Math.max(0, Math.min(10, Math.floor(state.runConfig.ascension)));
  const shareCode = formatSeedShareCode(state.seed, lordId, ascension);
  const actReached = state.spire ? state.spire.act : Math.max(1, Math.min(3, state.mapIndex + 1));
  const endlessFloorCleared = state.spire && state.endlessMode ? Math.max(0, Math.floor(state.spire.endlessFloorsCleared ?? 0)) : 0;
  const floorsCleared = state.spire
    ? state.endlessMode
      ? Math.max(0, Math.min(SPIRE_DATA.endless.baseFloor, Math.floor(state.spire.totalFloorsCleared)))
      : Math.max(0, Math.floor(state.spire.totalFloorsCleared))
    : Math.max(0, Math.floor(state.wave));
  const totalDamage = Math.max(0, Math.round(state.towers.reduce((sum, t) => sum + t.totalDamage, 0)));

  return {
    id: `${recordedAt}_${state.seed}_${state.tick}`,
    recordedAt,
    victory: state.phase === 'VICTORY' || Boolean(state.endlessMode && state.spire),
    seed: state.seed,
    shareCode,
    lordId,
    schoolId,
    ascension,
    actReached,
    floorsCleared,
    hpRemaining: Math.max(0, Math.floor(state.hp)),
    maxHp: Math.max(1, Math.floor(state.maxHp)),
    totalKills: Math.max(0, Math.floor(state.totalKills)),
    primaryColor: resolvePrimaryGemColor(state),
    towerCount: state.towers.length,
    relicCount: state.relics.length,
    slatesPlaced: Object.keys(state.slates ?? {}).length,
    checkpointsPlaced: state.map.checkpoints.length,
    endlessFloorCleared,
    maxPathLen: Math.max(0, state.path.length),
    totalDamage,
    leaks: Math.max(0, Math.floor(state.totalLeaks)),
    reportText: formatSpireRunReport(state).slice(0, 16000),
  };
}

export function loadHallOfFame(platform: PlatformAdapter): HallOfFameEntry[] {
  const raw = platform.loadSave(SAVE_SLOT_HALL_OF_FAME);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: HallOfFameEntry[] = [];
    for (const item of parsed) {
      const res = HallOfFameEntrySchema.safeParse(item);
      if (res.success) valid.push(res.data);
    }
    return valid.slice(0, HALL_OF_FAME_MAX_ENTRIES);
  } catch {
    return [];
  }
}

function pruneHallOfFame(entries: HallOfFameEntry[]): HallOfFameEntry[] {
  const list = [...entries];
  while (list.length > HALL_OF_FAME_MAX_ENTRIES) {
    // Prefer evicting the oldest defeat (highest index with victory === false)
    let evictIdx = -1;
    for (let i = list.length - 1; i >= 0; i--) {
      if (!list[i]!.victory) {
        evictIdx = i;
        break;
      }
    }
    if (evictIdx === -1) {
      // All entries are victories: evict the oldest entry with the lowest ascension
      let minAsc = Infinity;
      for (let i = list.length - 1; i >= 0; i--) {
        if (list[i]!.ascension < minAsc) {
          minAsc = list[i]!.ascension;
          evictIdx = i;
        }
      }
    }
    list.splice(evictIdx >= 0 ? evictIdx : list.length - 1, 1);
  }
  return list;
}

export function recordHallOfFameRun(
  platform: PlatformAdapter,
  state: GameState,
  recordedAt = new Date().toISOString(),
): HallOfFameEntry[] {
  const existing = loadHallOfFame(platform);
  const entry = buildHallOfFameEntry(state, recordedAt);
  let filtered = existing;
  if ((entry.endlessFloorCleared ?? 0) > 0) {
    const matchIdx = existing.findIndex(
      (e) =>
        e.victory &&
        e.seed === entry.seed &&
        e.shareCode === entry.shareCode &&
        (e.endlessFloorCleared ?? 0) === 0,
    );
    if (matchIdx >= 0) {
      filtered = [...existing.slice(0, matchIdx), ...existing.slice(matchIdx + 1)];
    }
  }
  const next = pruneHallOfFame([entry, ...filtered]);
  platform.writeSave(SAVE_SLOT_HALL_OF_FAME, JSON.stringify(next));
  return next;
}

export function clearHallOfFame(platform: PlatformAdapter): void {
  platform.clearSave(SAVE_SLOT_HALL_OF_FAME);
}

export function clearAllStoredData(platform: PlatformAdapter): void {
  platform.clearSave(SAVE_SLOT_ACTIVE_RUN);
  platform.clearSave(SAVE_SLOT_SETTINGS);
  platform.clearSave(SAVE_SLOT_RUN_STATS);
  platform.clearSave(SAVE_SLOT_META_PROGRESSION);
  platform.clearSave(SAVE_SLOT_HALL_OF_FAME);
}
