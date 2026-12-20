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
export { buildPhaserPath, getTowerCoveragePreview } from './combat';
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
  CHECKPOINT_AFFIX_IDS,
  CHECKPOINT_AFFIX_META,
  CHECKPOINT_OVERFLOW_GOLD,
  MAX_SPIRE_CHECKPOINTS,
  RUNIC_SLATE_IDS,
  RUNIC_SLATE_META,
  applyTerraformCard,
  canPlaceTerraformCard,
  createTerraformCard,
  generateTerraformChoices,
  grantCheckpointOrOverflow,
  isAltarSlate,
  isPathSlate,
  isSpireCheckpointCapReached,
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
  LEGACY_LORD_TO_SCHOOL,
  MIRROR_ECHO_DAMAGE_MULT,
  MIRROR_OWNER_DAMAGE_MULT,
  RESONANCE_MAX_CHAINS_PER_WAVE,
  RESONANCE_REROLL_COST_MULT,
  SCHOOL_DEFS,
  SCHOOL_IDS,
  SCULPTOR_BASE_TRAP_DAMAGE,
  SCULPTOR_BOSS_BURN_PCT,
  SCULPTOR_RESONANCE_MAX_STACKS,
  SCULPTOR_RESONANCE_PER_STACK,
  applySculptorHexStepDamage,
  applySculptorRunStartKit,
  applyTinkerActBonus,
  computeSculptorResonanceMult,
  drawSculptorCardChoices,
  getActiveSchoolId,
  getSchoolRerollCostMult,
  getSchoolTowerDamageMult,
  getValidMirrorTarget,
  isModifiedTerrainHex,
  isSculptorMode,
  mirrorSpireCoord,
  normalizeSchoolId,
  pickSculptorCard,
  removeMirrorTowerForOwner,
  removeMirrorWallForDemolish,
  resetResonanceChainsForWave,
  syncMirrorTowerForOwner,
  syncMirrorWallForPlacement,
  tryGrantResonanceBonusDraw,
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
  generateOrbitalChoices,
  getAvailablePoolColors,
  getPoolTableForState,
  getTerrainCoreMult,
  getTerrainCoreUpgradeCost,
  grantFlawlessWaveBonus,
  isSpire2Mode,
  rerollOrbitalChoices,
  resolveRefractionForm,
  upgradeTerrainCore,
  type OrbitalGateDef,
  type RefractionFormId,
  type RefractionRecipe,
} from './spire2';
export {
  DUAL_SLATE_DEFS,
  DUAL_SLATE_IDS,
  FUSED_TERRAIN_META,
  SPIRE2_BASE_MAX_CHECKPOINTS,
  SPIRE2_HARD_MAX_CHECKPOINTS,
  SPIRE2_MAX_CHECKPOINT_LEVEL,
  applyMergeRefractionPulse,
  getAvailableDualSlatesForSchool,
  getCheckpointOverflowRewardKind,
  getCheckpointPotencyMult,
  getSpire2MaxCheckpoints,
  resolveTerrainReaction,
  tryFuseAdjacentTerrain,
  upgradeCheckpointAffix,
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
  applyResonanceCoreBuff,
  getExtraCheckpointTrueDmgPct,
  getMirrorDualHitTrueDmg,
  getMirrorEchoDmgMultWithRelic,
  getMirrorEchoInheritRatio,
  getMirrorWallVulnBonus,
  getPrimaryIndexBonuses,
  getResonanceChainCapWithRelic,
  getResonanceChainGold,
  getResonanceEmptyRerollRefund,
  getResonanceRerollTaxMultWithRelic,
  getRulerDamageMult,
  getSculptorBossBurnPctWithRelic,
  getSculptorDraftChoiceCountWithRelic,
  getSculptorResonanceCapWithRelic,
  getSculptorResonancePerStackWithRelic,
  getSelfMirrorBonuses,
  getSketchFreeDemolishPerFloor,
  getSketchMeltBonusGold,
  getTitanForgeAntiHealSec,
  hasAllThreePrimaries,
  hasTerrainSpreadRelic,
  isSelfMirrorAxisTower,
  rollResonanceDieTierBoost,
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
