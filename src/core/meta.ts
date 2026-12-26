import {
  LORD_IDS,
  LORDS_BY_ID,
  UNLOCK_NODE_IDS,
} from './data';
import type { GameState, LordId, RunConfig, RunConfigInput, SchoolId, UnlockNodeId } from './types';

export interface StageRecord {
  stars: 0 | 1 | 2 | 3;
  highestEndlessWave: number;
}

export interface MetaProgression {
  version: 2;
  stardust: number;
  totalStardustEarned: number;
  unlockedFeatures: UnlockNodeId[];
  maxUnlockedAscension: number; // 0..10
  highestAscensionCleared: number; // -1..10
  highestEndlessWave?: number; // legacy global endless record
  selectedLordId: LordId;
  selectedSchoolId?: SchoolId;
  selectedAscension: number; // 0..maxUnlockedAscension
  unlockedStageIndex?: number;
  selectedMapId?: string;
  stageRecords?: Record<string, StageRecord>;
}

export function computeStageStars(hp: number, maxHp: number): 1 | 2 | 3 {
  if (hp >= maxHp) return 3;
  if (hp * 2 >= maxHp) return 2;
  return 1;
}

export function isStageUnlocked(
  stageNumber: number,
  meta: Pick<MetaProgression, 'unlockedStageIndex'>,
  unlockAllStages = false,
): boolean {
  if (unlockAllStages || stageNumber <= 1) return true;
  return stageNumber <= (meta.unlockedStageIndex ?? 1);
}

export interface RunStardustReward {
  base: number;
  firstAscensionClearBonus: number;
  total: number;
  wavesCleared: number;
  unlockedAscension: number | null; // non-null if this run newly unlocked a higher Ascension
}

export function normalizeUnlockedFeatures(raw?: readonly string[]): UnlockNodeId[] {
  if (!Array.isArray(raw)) return [];
  const validSet = new Set<string>(raw);
  const out: UnlockNodeId[] = [];
  for (const id of UNLOCK_NODE_IDS) {
    if (validSet.has(id)) out.push(id);
  }
  return out;
}

export function isLordUnlocked(lordId: LordId, unlockedFeatures: readonly UnlockNodeId[]): boolean {
  const def = LORDS_BY_ID[lordId];
  if (!def) return false;
  if (def.defaultUnlocked || def.requiredUnlockNode === null) return true;
  return unlockedFeatures.includes(def.requiredUnlockNode);
}

export function getUnlockedLords(unlockedFeatures: readonly UnlockNodeId[]): LordId[] {
  return LORD_IDS.filter((id) => isLordUnlocked(id, unlockedFeatures));
}

export function getEffectiveUnlockedFeatures(
  meta: Pick<MetaProgression, 'unlockedFeatures'>,
  fullUnlockMode: boolean,
): UnlockNodeId[] {
  return fullUnlockMode ? [...UNLOCK_NODE_IDS] : normalizeUnlockedFeatures(meta.unlockedFeatures);
}

export function normalizeRunConfig(raw?: RunConfigInput): RunConfig {
  const mapId = typeof raw?.mapId === 'string' && raw.mapId.length > 0 ? raw.mapId : 'spire_act_1';
  const lordId: LordId =
    raw?.lordId && Object.prototype.hasOwnProperty.call(LORDS_BY_ID, raw.lordId)
      ? raw.lordId
      : 'architect';
  const asc =
    typeof raw?.ascension === 'number' && Number.isFinite(raw.ascension)
      ? Math.max(0, Math.min(10, Math.floor(raw.ascension)))
      : 0;
  const unlockedFeatures =
    raw?.unlockedFeatures === undefined
      ? [...UNLOCK_NODE_IDS]
      : normalizeUnlockedFeatures(raw.unlockedFeatures);
  return {
    mapId,
    lordId,
    ascension: asc,
    unlockedFeatures,
  };
}

export function createDefaultMetaProgression(): MetaProgression {
  return {
    version: 2,
    stardust: 0,
    totalStardustEarned: 0,
    unlockedFeatures: [...UNLOCK_NODE_IDS],
    maxUnlockedAscension: 0,
    highestAscensionCleared: -1,
    highestEndlessWave: 0,
    selectedLordId: 'architect',
    selectedAscension: 0,
    unlockedStageIndex: 1,
    selectedMapId: 'spire_act_1',
    stageRecords: {},
  };
}

export function computeRunStardustReward(
  state: GameState,
  highestAscensionCleared: number,
  maxUnlockedAscension: number,
): RunStardustReward {
  const won = state.phase === 'VICTORY';
  const asc = state.runConfig.ascension;
  const wavesCleared = won ? state.map.waves.length : Math.max(0, state.wave - 1);

  if (!won) {
    const base = wavesCleared * 4;
    return {
      base,
      firstAscensionClearBonus: 0,
      total: base,
      wavesCleared,
      unlockedAscension: null,
    };
  }

  const base = 60 + asc * 15;
  const isFirstClearAtCurrentCeiling = asc >= maxUnlockedAscension && asc > highestAscensionCleared;
  const firstAscensionClearBonus = isFirstClearAtCurrentCeiling ? 40 : 0;
  const unlockedAscension =
    isFirstClearAtCurrentCeiling && maxUnlockedAscension < 10 ? maxUnlockedAscension + 1 : null;

  return {
    base,
    firstAscensionClearBonus,
    total: base + firstAscensionClearBonus,
    wavesCleared,
    unlockedAscension,
  };
}
