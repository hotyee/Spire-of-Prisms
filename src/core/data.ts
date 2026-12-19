import { GAME_CONFIG } from '../data/schema';
export { SPIRE_DATA, type ValidatedSpireData } from '../data/spire-schema';

export type { EnemyArchetypeMeta, PoolLevelDef, EconomyConfig } from '../data/schema';

export const GEM_COLORS = GAME_CONFIG.gemColors;
export const GEM_SPECS = GAME_CONFIG.gemSpecs;
export const MAX_GEM_TIER = GAME_CONFIG.maxGemTier;
export const TIER_NAMES = GAME_CONFIG.tierNames;
export const SOCKET_VALUES = GAME_CONFIG.socketValues;
export const POOL_LEVELS = GAME_CONFIG.economy.poolLevels;
export const RULE_CORES = GAME_CONFIG.ruleCores;
export const RULE_CORE_IDS = GAME_CONFIG.ruleCoreIds;
export const RELICS = GAME_CONFIG.relics;
export const RELIC_IDS = GAME_CONFIG.relicIds;
export const ENEMY_META = GAME_CONFIG.enemyMeta;
export const MAPS = GAME_CONFIG.maps;
export const MAPS_BY_ID = GAME_CONFIG.mapsById;
export const TOTAL_STAGES = GAME_CONFIG.totalStages;
export const ECONOMY = GAME_CONFIG.economy;
export const LORDS = GAME_CONFIG.lords;
export const LORDS_BY_ID = GAME_CONFIG.lordsById;
export const LORD_IDS = GAME_CONFIG.lordIds;
export const UNLOCK_NODES = GAME_CONFIG.unlockNodes;
export const UNLOCK_NODES_BY_ID = GAME_CONFIG.unlockNodesById;
export const UNLOCK_NODE_IDS = GAME_CONFIG.unlockNodeIds;
export const ASCENSIONS = GAME_CONFIG.ascensions;
export const AWAKENINGS = GAME_CONFIG.awakenings;
export const AWAKENINGS_BY_ID = GAME_CONFIG.awakeningsById;
export const AWAKENING_IDS = GAME_CONFIG.awakeningIds;
export const CONFIG_HASH = GAME_CONFIG.configHash;

export function getMapsForStage(stageIndex: number): readonly import('./types').MapDef[] {
  return MAPS.filter((m) => m.index === stageIndex);
}
