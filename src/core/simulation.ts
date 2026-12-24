import { dispatchCommand, type GameCommand, type ReplayLog } from './commands';
import { createRunState } from './state';
import type { GameState } from './types';
import { stepCombatTick } from './waves';

export const FIXED_DT = 1 / 60;

/**
 * Advances the deterministic simulation by one fixed step (optionally applying queued commands first).
 */
export function stepSimulation(
  state: GameState,
  dt: number = FIXED_DT,
  commands?: readonly GameCommand[],
): void {
  if (commands) {
    for (const cmd of commands) {
      dispatchCommand(state, cmd);
    }
  }

  state.tick++;
  state.simTime += dt;

  // Age visual events even outside combat so bursts fade cleanly
  for (let i = state.visualEvents.length - 1; i >= 0; i--) {
    const ev = state.visualEvents[i]!;
    ev.age += dt;
    if (ev.age >= ev.duration) {
      state.visualEvents.splice(i, 1);
    }
  }

  if (state.phase !== 'COMBAT') return;
  stepCombatTick(state, dt);
}

/**
 * Deterministically replays a recorded ReplayLog up to `endTick` using FIXED_DT.
 * Command tick semantics: a command recorded when `state.tick === t` is dispatched
 * at that exact `state.tick === t` (after tick `t` completes, before tick `t + 1`).
 */
export function replayLog(log: ReplayLog, endTick: number): GameState {
  const state = createRunState(log.seed, log.runConfig);
  let cursor = 0;

  while (cursor < log.commands.length && log.commands[cursor]!.tick === 0) {
    dispatchCommand(state, log.commands[cursor]!.cmd);
    cursor++;
  }

  for (let t = 1; t <= endTick; t++) {
    stepSimulation(state, FIXED_DT);
    while (cursor < log.commands.length && log.commands[cursor]!.tick === t) {
      dispatchCommand(state, log.commands[cursor]!.cmd);
      cursor++;
    }
  }
  return state;
}

// Re-export modular core API for clean imports across UI, tests, sims, and bots
export {
  EXCAVATE_MINE_COST,
  MAX_LOCKED_CANDIDATES,
  RESTORE_PRISM_COST,
  WALL_DEMOLISH_COST,
  awakenTower,
  masterAwakeningTower,
  clearCandidates,
  confirmBuildTower,
  confirmSocketIntoTower,
  countLockedCandidates,
  countWalls,
  demolishWall,
  designateOverloadTower,
  canExtractTowerGem,
  equipElementSocketFromBag,
  EXTRACT_TOWER_MAX_TIER,
  extractTowerToGemBag,
  equipRuleCore,
  excavateMine,
  expandTowerElementSlot,
  getMergeOutcome,
  getMaxPoolLevel,
  getNextPoolUpgradeCost,
  getRerollBaseCost,
  getRerollCost,
  getRuleCoreSwapCost,
  getTransmuteCost,
  isRuleCoreEquippedElsewhere,
  placeCandidate,
  previewCandidatePlacement,
  previewDemolishWall,
  previewExcavateMine,
  previewRestoreAncientPrism,
  rerollCandidates,
  restoreAncientPrism,
  setTowerPinnedDir,
  setTowerPinnedHex,
  setTowerTargeting,
  toggleCandidateLock,
  transmuteCandidate,
  undoLastCandidate,
  unequipElementSocket,
  unequipRuleCore,
  upgradePool,
  type MergeOutcome,
  type PlacementPreview,
} from './build';
export {
  buildPhaserPath,
  getTowerColorStatusValues,
  getTowerCoveragePreview,
  type TowerColorStatusValues,
} from './combat';
export { dispatchCommand, type GameCommand, type ReplayLog } from './commands';
export { SPIRE_DATA } from '../data/spire-schema';
export { canonicalSerialize, hashState } from './hash';
export { assertInvariants, checkInvariants, type InvariantCheckOptions } from './invariants';
export {
  computeRunStardustReward,
  computeStageStars,
  createDefaultMetaProgression,
  getEffectiveUnlockedFeatures,
  getTotalCodexCost,
  getTotalSpentCodexStardust,
  getUnlockNodePrereqHint,
  getUnlockedLords,
  isLordUnlocked,
  isStageUnlocked,
  isUnlockNodePrereqMet,
  normalizeRunConfig,
  normalizeUnlockedFeatures,
  unlockCodexNodeInMeta,
  type MetaProgression,
  type RunStardustReward,
  type StageRecord,
} from './meta';
export {
  SAVE_FORMAT_VERSION,
  deserializeState,
  serializeState,
  type SerializedRunSave,
} from './save';
export {
  applyAscensionExtraRocks,
  buildElevationForMap,
  buildTerrainForMap,
  buildTilesForMap,
  canExpandTowerSlot,
  createInitialState,
  createRunState,
  getActiveWarpPair,
  getAwakeningMasteryCost,
  getAwakeningUpgradeCost,
  getDirectionIndexFromTowerToPixel,
  getEligibleAwakenings,
  getExtractTowerCost,
  getMaxElementSockets,
  getMaxPoisonStacks,
  getMaxRuleCoreSockets,
  getOffsetLabel,
  getPoisonDuration,
  getTowerAttackSpeed,
  getTowerBaseDamage,
  getTowerDistinctColors,
  getTowerEffectiveRange,
  getTowerEffectiveness,
  getTowerMasteryProcMult,
  getTowerMaxElementSockets,
  getTowerSameColorCount,
  getTowerSameColorMaxTier,
  getTowerSameColorPurityBonus,
  getTowerSlate,
  getTowerTotalGemTier,
  hasFeature,
  hasFlagshipAwakeningOnBoard,
  hasRelic,
  FLAGSHIP_AWAKENING_IDS,
  MAX_MASTERY_LEVEL,
  isCoordNearRestoredPrism,
  isCoordOnPlateau,
  isCoordOnVein,
  isSocketColorLockedByAwakening,
  isTowerNearRestoredPrism,
  isTowerOnPlateau,
  isTowerOnVein,
  listAllMapHexes,
  towerHasCore,
} from './state';
export {
  buyShopItem,
  enterEndlessMode,
  getBetweenMapRestHealAmount,
  getEndlessWaveDef,
  getWaveDefForState,
  pickBetweenMapRest,
  pickNextMap,
  pickRewardRelic,
  pickRewardRuleCore,
  rerollRewardDraft,
  rerollShop,
  startWave,
} from './waves';
export {
  SPIRE_AFFIX_META,
  SPIRE_COLS,
  SPIRE_FLOORS_PER_ACT,
  SPIRE_ROWS,
  createSpireMapForAct,
  createSpireRunState,
  chooseSpireExpansion,
  handleSpireWaveClear,
  computeSpireShapeAddition,
  createSpireMapForShape,
  drawSpireExpansionOptions,
  expandSpireBoardToAct,
  getSpireShapeMeta,
  previewSpireShape,
  generateSpireActGraph,
  getSelectableSpireNodeIds,
  getSpireActiveAffixBonuses,
  computeSpireGates,
  computeSpireViewBounds,
  getSpireActiveCells,
  getSpireCenter,
  spireRadiusForAct,
  SPIRE_BASE_RADIUS,
  SPIRE_PACING_META,
  isOffsetActiveInAct,
  leaveSpireShop,
  resolveSpireCampfire,
  selectSpireNode,
} from './spire';
export {
  SPIRE_EVENTS,
  SPIRE_EVENTS_BY_ID,
  SPIRE_EVENT_IDS,
  pickSpireEventForNode,
  resolveSpireEvent,
  type SpireEventChoice,
  type SpireEventDef,
} from './spire-events';
export {
  RUNIC_SLATE_IDS,
  RUNIC_SLATE_META,
  applyTerraformCard,
  canPlaceTerraformCard,
  createTerraformCard,
  generateTerraformChoices,
  isAltarSlate,
  isPathSlate,
  pickSpireShrineCard,
  type RunicSlateMeta,
} from './terraform';
export {
  formatSeedShareCode,
  hashStringToSeed,
  normalizeSeedInt,
  parseSeedShareInput,
  type SeedSharePayload,
} from './seed-code';
export {
  LORD_TO_SCHOOL,
  SCHOOL_DEFS,
  SCHOOL_IDS,
  SCULPTOR_BASE_TRAP_DAMAGE,
  SCULPTOR_BOSS_BURN_PCT,
  SCULPTOR_FREE_WALLS_PER_FLOOR,
  SCULPTOR_RESONANCE_MAX_STACKS,
  EMBER_MORTAR_CRUCIBLE_BONUS,
  EMBER_MORTAR_MAX_CHAINS,
  EMBER_MORTAR_MAX_HITS_PER_ENEMY,
  EMBER_MORTAR_NON_RED_MULT,
  EMBER_MORTAR_RED_WEIGHT_MULT,
  VOLT_CONDUCTOR_MAX_PYLON_HOPS,
  VOLT_CONDUCTOR_NON_YELLOW_MULT,
  VOLT_CONDUCTOR_PYLON_BONUS,
  VOLT_CONDUCTOR_PYLON_RANGE,
  VOLT_CONDUCTOR_YELLOW_WEIGHT_MULT,
  PRISM_LENS_BOUNCE_BONUS,
  PRISM_LENS_MAX_BOUNCES,
  PRISM_LENS_MAX_HITS_PER_ENEMY,
  PRISM_LENS_NON_BLUE_MULT,
  SCULPTOR_RESONANCE_PER_STACK,
  applyEmberMortarActBonus,
  applyEmberMortarRunStartKit,
  applyVoltConductorActBonus,
  applyVoltConductorRunStartKit,
  applyPrismLensActBonus,
  applyPrismLensRunStartKit,
  PRISM_LENS_BLUE_WEIGHT_MULT,
  applySculptorHexStepDamage,
  applySculptorRunStartKit,
  applyTinkerActBonus,
  computeSculptorResonanceMult,
  drawSculptorCardChoices,
  getActiveSchoolId,
  getPrismDir,
  getSchoolTowerDamageMult,
  isModifiedTerrainHex,
  isSculptorMode,
  canMoveSchoolFixture,
  isMovableSchoolFixture,
  moveSchoolFixture,
  normalizeSchoolId,
  pickSculptorCard,
  placeSculptorWall,
  previewSculptorWall,
  rotatePrism,
  type SchoolDef,
} from './schools';
export {
  PRIMARY_GEM_COLORS,
  REFRACTION_RECIPES,
  SPIRE2_FLAWLESS_GOLD,
  SPIRE2_FLOORS_PER_ACT,
  SPIRE2_MAX_POOL_LEVEL,
  SPIRE2_MAX_TERRAIN_CORE_LEVEL,
  SPIRE2_MELT_GOLD_PER_GEM,
  SPIRE2_POOL_LEVELS,
  SPIRE2_STARTING_HP,
  SPIRE2_TERRAIN_CORE_COSTS,
  getAvailablePoolColors,
  getPoolTableForState,
  getTerrainCoreMult,
  getTerrainCoreUpgradeCost,
  grantFlawlessWaveBonus,
  isSpire2Mode,
  resolveRefractionForm,
  upgradeTerrainCore,
  type RefractionFormId,
  type RefractionRecipe,
} from './spire2';
export {
  DUAL_SLATE_DEFS,
  DUAL_SLATE_IDS,
  FUSED_TERRAIN_META,
  applyMergeRefractionPulse,
  getAvailableDualSlatesForSchool,
  resolveTerrainReaction,
  tryFuseAdjacentTerrain,
  type DualSlateDef,
  type DualSlateId,
  type FusedTerrainKind,
  type TerrainReactionId,
  type TerrainReactionResult,
} from './spire2-world';
export {
  SPIRE2_RELICS,
  SPIRE2_RELICS_BY_ID,
  SPIRE2_RELIC_IDS,
  applyEclipseSpecimenOnKill,
  applyShattererOathImmediate,
  applyShattererOathOnWaveClear,
  drawSpire2RelicChoices,
  getAvailableSpire2RelicIds,
  getBlackMarketExtraSlateCount,
  getBlackMarketPriceMult,
  getCopyCardPriceMult,
  getCrownFloorStartGold,
  getFlawlessRelicExtraGold,
  getGoldenWeightInterest,
  getOmniprismEnemyArmorBonus,
  getOuterRingEffectMult,
  getSharpTurnVulnBonus,
  getSpire2ExpansionOptionCount,
  getSundialEnemySpeedMult,
  getSundialTerrainMult,
  hasOmniprismSigil,
  isCampfireHealBlocked,
  isNearGateBonusRange,
} from './spire2-relics';
export {
  getExtraCheckpointTrueDmgPct,
  getPrimaryIndexBonuses,
  getPrismLensBounceBonus,
  getPrismLensMaxBounces,
  getPrismLensMaxHitsPerEnemy,
  getRulerDamageMult,
  getSculptorBossBurnPctWithRelic,
  getSculptorDraftChoiceCountWithRelic,
  getSculptorResonanceCapWithRelic,
  getSculptorResonancePerStackWithRelic,
  getSketchFreeDemolishPerFloor,
  getSketchMeltBonusGold,
  getTitanForgeAntiHealSec,
  hasAllThreePrimaries,
  hasPrismLensBounceVuln,
  hasPrismLensEndpointPulse,
  hasPrismLensWorkshopRelic,
  hasTerrainSpreadRelic,
  shouldGrantMemoReward,
  upgradeLowestTierTower,
} from './spire2-school-relics';
export {
  SPIRE2_EVENTS,
  SPIRE2_EVENTS_BY_ID,
  SPIRE2_MARKET_COPY_COST,
  SPIRE2_MARKET_REMOVE_REFUND,
  SPIRE2_MARKET_UPGRADE_COST,
  copyTerraformCardInMarket,
  getMarketCopyCost,
  getMarketUpgradeCost,
  pickSpire2EventForNode,
  removeTerraformCardInMarket,
  resolveSpire2Campfire,
  resolveSpire2EventChoice,
  spawnExpansionLandmarks,
  upgradeTerraformCardInMarket,
  type ExpansionLandmarkKind,
  type Spire2CampfireChoice,
} from './spire2-events';
