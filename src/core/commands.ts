import {
  awakenTower,
  clearCandidates,
  confirmBuildTower,
  confirmSocketIntoTower,
  demolishWall,
  designateOverloadTower,
  equipElementSocketFromBag,
  equipRuleCore,
  excavateMine,
  expandTowerElementSlot,
  extractTowerToGemBag,
  masterAwakeningTower,
  placeCandidate,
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
} from './build';
import { chooseSpireExpansion, leaveSpireShop, resolveSpireCampfire, selectSpireNode } from './spire';
import { resolveSpireEvent } from './spire-events';
import { moveSchoolFixture, pickSculptorCard, placeSculptorWall, rotatePrism } from './schools';
import { upgradeTerrainCore } from './spire2';
import {
  copyTerraformCardInMarket,
  removeTerraformCardInMarket,
  upgradeTerraformCardInMarket,
} from './spire2-events';
import { applyTerraformCard, moveSlate, pickSpireShrineCard } from './terraform';
import type { GameState, HexCoord, RunConfigInput, SpireCampfireChoice, SpireShapeId, TargetingMode } from './types';
import {
  buyShopItem,
  enterEndlessMode,
  openSpireRewardDraft,
  pickBetweenMapRest,
  pickNextMap,
  pickRewardRelic,
  pickRewardRuleCore,
  rerollRewardDraft,
  rerollShop,
  startWave,
} from './waves';

export type GameCommand =
  | { type: 'SELECT_SPIRE_NODE'; nodeId: string }
  | { type: 'CHOOSE_SPIRE_EXPANSION'; shapeId: SpireShapeId }
  | { type: 'RESOLVE_SPIRE_CAMPFIRE'; choice: SpireCampfireChoice }
  | { type: 'PICK_SPIRE_SHRINE_CARD'; choiceIndex: number }
  | { type: 'PICK_SCULPTOR_CARD'; choiceIndex: number }
  | { type: 'PLACE_SCULPTOR_WALL'; coord: HexCoord }
  | { type: 'ROTATE_PRISM'; coord: HexCoord; dir?: number }
  | { type: 'MOVE_SCHOOL_FIXTURE'; from: HexCoord; to: HexCoord }
  | { type: 'MOVE_SLATE'; from: HexCoord; to: HexCoord }
  | { type: 'UPGRADE_TERRAIN_CORE' }
  | { type: 'RESOLVE_SPIRE_EVENT'; choiceIndex: number }
  | { type: 'LEAVE_SPIRE_SHOP' }
  | { type: 'MARKET_COPY_CARD'; cardUid: string }
  | { type: 'MARKET_UPGRADE_CARD'; cardUid: string }
  | { type: 'MARKET_REMOVE_CARD'; cardUid: string }
  | { type: 'APPLY_TERRAFORM_CARD'; cardUid: string; coord: HexCoord; insertIndex?: number }
  | { type: 'PLACE_CANDIDATE'; coord: HexCoord }
  | { type: 'UNDO_LAST_CANDIDATE' }
  | { type: 'CLEAR_CANDIDATES' }
  | { type: 'SELECT_CANDIDATE'; index: number | null }
  | { type: 'TOGGLE_CANDIDATE_LOCK'; candidateIndex: number }
  | { type: 'SELECT_TOWER'; towerId: number | null }
  | { type: 'CONFIRM_BUILD_TOWER'; candidateIndex: number; meltUnused?: boolean }
  | { type: 'CONFIRM_SOCKET_TOWER'; candidateIndex: number; targetTowerId: number; slotIndex?: number }
  | { type: 'UNEQUIP_ELEMENT_SOCKET'; towerId: number; slotIndex: number }
  | { type: 'EQUIP_ELEMENT_SOCKET'; towerId: number; bagIndex: number; slotIndex?: number }
  | { type: 'EXTRACT_TOWER_GEM'; towerId: number }
  | { type: 'DEMOLISH_WALL'; coord: HexCoord }
  | { type: 'EXCAVATE_MINE'; coord: HexCoord }
  | { type: 'RESTORE_PRISM'; coord: HexCoord }
  | { type: 'REROLL_CANDIDATES' }
  | { type: 'TRANSMUTE_CANDIDATE'; candidateIndex: number }
  | { type: 'UPGRADE_POOL' }
  | { type: 'EQUIP_RULE_CORE'; towerId: number; coreId: string }
  | { type: 'UNEQUIP_RULE_CORE'; towerId: number; coreId?: string }
  | { type: 'DESIGNATE_OVERLOAD_TOWER'; towerId: number }
  | { type: 'EXPAND_TOWER_SLOT'; towerId: number }
  | { type: 'AWAKEN_TOWER'; towerId: number; awakeningId: string }
  | { type: 'MASTER_AWAKENING'; towerId: number }
  | { type: 'SET_TOWER_TARGETING'; towerId: number; mode: TargetingMode }
  | { type: 'PIN_TOWER_DIR'; towerId: number; dir: number | null }
  | { type: 'PIN_TOWER_HEX'; towerId: number; coord: HexCoord | null }
  | { type: 'START_WAVE' }
  | { type: 'REROLL_REWARD' }
  | { type: 'PICK_REWARD_RULE_CORE'; coreId: string }
  | { type: 'PICK_REWARD_RELIC'; relicId: string }
  | { type: 'PICK_BETWEEN_MAP_REST'; choice: 'heal' | 'gold' }
  | { type: 'PICK_NEXT_MAP'; mapId: string }
  | { type: 'BUY_SHOP_ITEM'; slotIndex: number }
  | { type: 'REROLL_SHOP' }
  | { type: 'ENTER_ENDLESS_MODE' };

export interface ReplayLog {
  version: number;
  seed: number;
  configHash: string;
  runConfig?: RunConfigInput;
  commands: Array<{ tick: number; cmd: GameCommand }>;
}

/**
 * Single authoritative command dispatcher shared by DOM UI, Replay Driver, and AI Bots.
 * Invalid or out-of-phase commands return false safely without corrupting GameState.
 */
export function dispatchCommand(state: GameState, cmd: GameCommand): boolean {
  switch (cmd.type) {
    case 'SELECT_SPIRE_NODE':
      return selectSpireNode(state, cmd.nodeId, openSpireRewardDraft);
    case 'CHOOSE_SPIRE_EXPANSION':
      return chooseSpireExpansion(state, cmd.shapeId);
    case 'RESOLVE_SPIRE_CAMPFIRE':
      return resolveSpireCampfire(state, cmd.choice);
    case 'PICK_SPIRE_SHRINE_CARD':
      return pickSpireShrineCard(state, cmd.choiceIndex);
    case 'PICK_SCULPTOR_CARD':
      return pickSculptorCard(state, cmd.choiceIndex);
    case 'PLACE_SCULPTOR_WALL':
      return placeSculptorWall(state, cmd.coord);
    case 'ROTATE_PRISM':
      return rotatePrism(state, cmd.coord, cmd.dir);
    case 'MOVE_SCHOOL_FIXTURE':
      return moveSchoolFixture(state, cmd.from, cmd.to);
    case 'MOVE_SLATE':
      return moveSlate(state, cmd.from, cmd.to);
    case 'UPGRADE_TERRAIN_CORE':
      return upgradeTerrainCore(state);
    case 'RESOLVE_SPIRE_EVENT':
      return resolveSpireEvent(state, cmd.choiceIndex);
    case 'LEAVE_SPIRE_SHOP':
      return leaveSpireShop(state);
    case 'MARKET_COPY_CARD':
      if (state.phase !== 'REWARD' || !state.rewardDraft?.shop) return false;
      return copyTerraformCardInMarket(state, cmd.cardUid);
    case 'MARKET_UPGRADE_CARD':
      if (state.phase !== 'REWARD' || !state.rewardDraft?.shop) return false;
      return upgradeTerraformCardInMarket(state, cmd.cardUid);
    case 'MARKET_REMOVE_CARD':
      if (state.phase !== 'REWARD' || !state.rewardDraft?.shop) return false;
      return removeTerraformCardInMarket(state, cmd.cardUid);
    case 'APPLY_TERRAFORM_CARD':
      return applyTerraformCard(state, cmd.cardUid, cmd.coord, cmd.insertIndex);
    case 'PLACE_CANDIDATE':
      return placeCandidate(state, cmd.coord);
    case 'UNDO_LAST_CANDIDATE':
      return undoLastCandidate(state);
    case 'CLEAR_CANDIDATES':
      return clearCandidates(state);
    case 'SELECT_CANDIDATE': {
      if (cmd.index === null) {
        state.selectedCandidateIndex = null;
        return true;
      }
      if (!Number.isInteger(cmd.index) || cmd.index < 0 || cmd.index >= state.candidates.length) {
        return false;
      }
      state.selectedCandidateIndex = cmd.index;
      return true;
    }
    case 'TOGGLE_CANDIDATE_LOCK':
      return toggleCandidateLock(state, cmd.candidateIndex);
    case 'SELECT_TOWER': {
      if (cmd.towerId === null) {
        state.selectedTowerId = null;
        return true;
      }
      if (!Number.isInteger(cmd.towerId) || !state.towers.some((t) => t.id === cmd.towerId)) {
        return false;
      }
      state.selectedTowerId = cmd.towerId;
      return true;
    }
    case 'CONFIRM_BUILD_TOWER':
      return confirmBuildTower(state, cmd.candidateIndex, cmd.meltUnused);
    case 'CONFIRM_SOCKET_TOWER':
      return confirmSocketIntoTower(state, cmd.candidateIndex, cmd.targetTowerId, cmd.slotIndex);
    case 'UNEQUIP_ELEMENT_SOCKET':
      return unequipElementSocket(state, cmd.towerId, cmd.slotIndex);
    case 'EQUIP_ELEMENT_SOCKET':
      return equipElementSocketFromBag(state, cmd.towerId, cmd.bagIndex, cmd.slotIndex);
    case 'EXTRACT_TOWER_GEM':
      return extractTowerToGemBag(state, cmd.towerId);
    case 'DEMOLISH_WALL':
      return demolishWall(state, cmd.coord);
    case 'EXCAVATE_MINE':
      return excavateMine(state, cmd.coord);
    case 'RESTORE_PRISM':
      return restoreAncientPrism(state, cmd.coord);
    case 'REROLL_CANDIDATES':
      return rerollCandidates(state);
    case 'TRANSMUTE_CANDIDATE':
      return transmuteCandidate(state, cmd.candidateIndex);
    case 'UPGRADE_POOL':
      return upgradePool(state);
    case 'EQUIP_RULE_CORE':
      return equipRuleCore(state, cmd.towerId, cmd.coreId);
    case 'UNEQUIP_RULE_CORE':
      return unequipRuleCore(state, cmd.towerId, cmd.coreId);
    case 'DESIGNATE_OVERLOAD_TOWER':
      return designateOverloadTower(state, cmd.towerId);
    case 'EXPAND_TOWER_SLOT':
      return expandTowerElementSlot(state, cmd.towerId);
    case 'AWAKEN_TOWER':
      return awakenTower(state, cmd.towerId, cmd.awakeningId);
    case 'MASTER_AWAKENING':
      return masterAwakeningTower(state, cmd.towerId);
    case 'SET_TOWER_TARGETING':
      return setTowerTargeting(state, cmd.towerId, cmd.mode);
    case 'PIN_TOWER_DIR':
      return setTowerPinnedDir(state, cmd.towerId, cmd.dir);
    case 'PIN_TOWER_HEX':
      return setTowerPinnedHex(state, cmd.towerId, cmd.coord);
    case 'START_WAVE':
      return startWave(state);
    case 'REROLL_REWARD':
      return rerollRewardDraft(state);
    case 'PICK_REWARD_RULE_CORE':
      return pickRewardRuleCore(state, cmd.coreId);
    case 'PICK_REWARD_RELIC':
      return pickRewardRelic(state, cmd.relicId);
    case 'PICK_BETWEEN_MAP_REST':
      return pickBetweenMapRest(state, cmd.choice);
    case 'PICK_NEXT_MAP':
      return pickNextMap(state, cmd.mapId);
    case 'BUY_SHOP_ITEM':
      return buyShopItem(state, cmd.slotIndex);
    case 'REROLL_SHOP':
      return rerollShop(state);
    case 'ENTER_ENDLESS_MODE':
      return enterEndlessMode(state);
  }
}
