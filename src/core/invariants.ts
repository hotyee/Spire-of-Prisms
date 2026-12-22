import {
  GEM_COLORS,
  LORDS_BY_ID,
  MAPS_BY_ID,
  MAX_GEM_TIER,
  RELICS,
  RULE_CORES,
  UNLOCK_NODE_IDS,
} from './data';
import { getMaxPoolLevel } from './build';
import { findFullPath, hexKey, hexNeighbors, offsetToAxial } from './hex';
import {
  computeSpireGates,
  getSelectableSpireNodeIds,
  computeSpireShapeAddition,
  getSpireActiveCells,
  SPIRE_COLS,
  SPIRE_ROWS,
} from './spire';
import { SPIRE2_RELICS_BY_ID } from './spire2-relics';
import {
  getActiveWarpPair,
  getAwakeningDef,
  getMaxPoisonStacks,
  getMaxRuleCoreSockets,
  getTowerMaxElementSockets,
  hasRelic,
} from './state';
import type { GameState, UnlockNodeId } from './types';

function isFiniteNum(n: number): boolean {
  return typeof n === 'number' && Number.isFinite(n);
}

const VALID_GEM_COLORS = new Set<string>(GEM_COLORS);

function validateSocketedGem(entry: unknown, label: string, errors: string[]): boolean {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    errors.push(`${label} must be a SocketedGem object`);
    return false;
  }
  const gem = entry as { color?: unknown; tier?: unknown; overcharge?: unknown };
  let ok = true;
  if (typeof gem.color !== 'string' || !VALID_GEM_COLORS.has(gem.color)) {
    errors.push(`${label} has invalid color=${String(gem.color)}`);
    ok = false;
  }
  if (typeof gem.tier !== 'number' || !Number.isInteger(gem.tier) || gem.tier < 1 || gem.tier > MAX_GEM_TIER) {
    errors.push(`${label} has invalid tier=${String(gem.tier)}`);
    ok = false;
  }
  if (
    gem.overcharge !== undefined &&
    (typeof gem.overcharge !== 'number' || !Number.isInteger(gem.overcharge) || gem.overcharge < 0)
  ) {
    errors.push(`${label} has invalid overcharge=${String(gem.overcharge)}`);
    ok = false;
  }
  return ok;
}

export interface InvariantCheckOptions {
  /** Re-runs full A* connectivity check. Defaults to true. */
  verifyPath?: boolean;
}

/**
 * Evaluates all Track B core state invariants and returns an array of violation messages.
 * An empty array indicates a completely valid state.
 */
export function checkInvariants(state: GameState, options: InvariantCheckOptions = {}): string[] {
  const verifyPath = options.verifyPath ?? true;
  const errors: string[] = [];

  // 1. Finite core scalar numbers
  const scalars: Array<[string, number]> = [
    ['hp', state.hp],
    ['maxHp', state.maxHp],
    ['tempShield', state.tempShield],
    ['gold', state.gold],
    ['poolLevel', state.poolLevel],
    ['wave', state.wave],
    ['tick', state.tick],
    ['simTime', state.simTime],
    ['waveElapsed', state.waveElapsed],
    ['baselinePathSeconds', state.baselinePathSeconds],
    ['rngState', state.rngState],
    ['freeRerollsLeftThisMap', state.freeRerollsLeftThisMap],
    ['freeTransmutesLeftThisMap', state.freeTransmutesLeftThisMap],
  ];
  for (const [name, val] of scalars) {
    if (!isFiniteNum(val)) errors.push(`Non-finite scalar state.${name}=${String(val)}`);
  }

  // 2. Legal ranges
  if (state.maxHp <= 0) errors.push(`Invalid maxHp=${state.maxHp}`);
  if (state.hp < 0 || state.hp > state.maxHp) {
    errors.push(`HP out of bounds: hp=${state.hp}, maxHp=${state.maxHp}`);
  }
  if (state.gold < 0) errors.push(`Negative gold: ${state.gold}`);
  if (state.tempShield < 0 || !Number.isInteger(state.tempShield)) {
    errors.push(`Invalid tempShield: ${state.tempShield}`);
  }
  if (!Number.isInteger(state.freeRerollsLeftThisMap) || state.freeRerollsLeftThisMap < 0) {
    errors.push(`Invalid freeRerollsLeftThisMap=${String(state.freeRerollsLeftThisMap)}`);
  }
  if (!Number.isInteger(state.freeTransmutesLeftThisMap) || state.freeTransmutesLeftThisMap < 0) {
    errors.push(`Invalid freeTransmutesLeftThisMap=${String(state.freeTransmutesLeftThisMap)}`);
  }
  if (!state.runConfig || typeof state.runConfig !== 'object') {
    errors.push('Missing state.runConfig');
  } else {
    if (!Object.prototype.hasOwnProperty.call(LORDS_BY_ID, state.runConfig.lordId)) {
      errors.push(`Invalid runConfig.lordId=${String(state.runConfig.lordId)}`);
    }
    if (
      !Number.isInteger(state.runConfig.ascension) ||
      state.runConfig.ascension < 0 ||
      state.runConfig.ascension > 10
    ) {
      errors.push(`Invalid runConfig.ascension=${String(state.runConfig.ascension)}`);
    }
    if (!Array.isArray(state.runConfig.unlockedFeatures)) {
      errors.push('Missing runConfig.unlockedFeatures');
    } else {
      const validNodes = new Set<string>(UNLOCK_NODE_IDS);
      const seenNodes = new Set<string>();
      for (const fid of state.runConfig.unlockedFeatures) {
        if (typeof fid !== 'string' || !validNodes.has(fid)) {
          errors.push(`Invalid runConfig.unlockedFeatures entry=${String(fid)}`);
        } else if (seenNodes.has(fid)) {
          errors.push(`Duplicate runConfig.unlockedFeatures entry=${fid}`);
        } else {
          seenNodes.add(fid as UnlockNodeId);
        }
      }
    }
  }
  const maxPool = getMaxPoolLevel(state);
  if (state.poolLevel < 1 || state.poolLevel > maxPool) {
    errors.push(`Invalid poolLevel=${state.poolLevel} (max=${maxPool})`);
  }
  if (!Number.isInteger(state.mapIndex) || state.mapIndex < 0) {
    errors.push(`Invalid mapIndex=${state.mapIndex}`);
  }
  const isSpireMap = Boolean(state.spire) && /^spire_act_[123]$/.test(state.mapId);
  if (state.mapId !== state.map.id || (!isSpireMap && !MAPS_BY_ID[state.mapId])) {
    errors.push(`Mismatched mapId=${state.mapId} / map.id=${state.map.id}`);
  }
  if (isSpireMap) {
    if (!Number.isInteger(state.wave) || state.wave < 1 || state.wave > 27) {
      errors.push(`Invalid Spire wave=${state.wave} for map ${state.map.id}`);
    }
  } else if (state.endlessMode) {
    if (!Number.isInteger(state.wave) || state.wave <= state.map.waves.length) {
      errors.push(`Invalid endless wave=${state.wave} for map ${state.map.id}`);
    }
  } else if (state.wave < 1 || state.wave > state.map.waves.length) {
    errors.push(`Invalid wave=${state.wave} for map ${state.map.id}`);
  }
  if (state.overloadTowerId !== null) {
    if (!hasRelic(state, 'RL-16')) {
      errors.push(`overloadTowerId=${state.overloadTowerId} set without RL-16`);
    } else {
      const target = state.towers.find((t) => t.id === state.overloadTowerId);
      if (!target || target.tier < 3) {
        errors.push(`overloadTowerId=${state.overloadTowerId} does not point to an existing T3+ tower`);
      }
    }
  }
  if (state.rewardDraft) {
    if (!Number.isInteger(state.rewardDraft.rerollsLeft) || state.rewardDraft.rerollsLeft < 0) {
      errors.push(`Invalid rewardDraft.rerollsLeft=${String(state.rewardDraft.rerollsLeft)}`);
    }
    if (!Array.isArray(state.rewardDraft.nextMapOptions)) {
      errors.push('rewardDraft.nextMapOptions must be an array');
    } else {
      for (const optId of state.rewardDraft.nextMapOptions) {
        const optMap = MAPS_BY_ID[optId];
        if (!optMap || optMap.index !== state.mapIndex + 1) {
          errors.push(`Invalid rewardDraft.nextMapOptions entry=${String(optId)} for stage ${state.mapIndex}`);
        }
      }
      if (
        state.rewardDraft.pickedNextMapId !== null &&
        !state.rewardDraft.nextMapOptions.includes(state.rewardDraft.pickedNextMapId)
      ) {
        errors.push(`Invalid rewardDraft.pickedNextMapId=${String(state.rewardDraft.pickedNextMapId)}`);
      }
    }
    if (state.rewardDraft.shop !== undefined && state.rewardDraft.shop !== null) {
      const shop = state.rewardDraft.shop;
      if (!Array.isArray(shop.items)) {
        errors.push('rewardDraft.shop.items must be an array');
      } else {
        for (const item of shop.items) {
          if (item.kind === 'rule_core') {
            if (!RULE_CORES[item.id]) {
              errors.push(`Invalid shop rule_core id=${String(item.id)}`);
            }
          } else if (item.kind === 'relic') {
            if (!RELICS[item.id] && !SPIRE2_RELICS_BY_ID[item.id]) {
              errors.push(`Invalid shop relic id=${String(item.id)}`);
            }
          } else if (item.kind === 'heal') {
            if (item.id !== 'heal') {
              errors.push(`Invalid shop heal id=${String(item.id)}`);
            }
          } else if (item.kind === 'terraform') {
            if (!item.terraformCard || typeof item.terraformCard.uid !== 'string' || !item.terraformCard.uid) {
              errors.push(`Invalid shop terraform item id=${String(item.id)}`);
            }
          } else {
            errors.push(`Invalid shop item kind=${String(item.kind)}`);
          }
          if (!isFiniteNum(item.price) || item.price < 0) {
            errors.push(`Invalid shop item price=${String(item.price)}`);
          }
          if (typeof item.purchased !== 'boolean') {
            errors.push(`Invalid shop item purchased=${String(item.purchased)}`);
          }
        }
      }
      if (!isFiniteNum(shop.rerollCost) || shop.rerollCost < 0) {
        errors.push(`Invalid rewardDraft.shop.rerollCost=${String(shop.rerollCost)}`);
      }
      if (!Number.isInteger(shop.rerollsUsed) || shop.rerollsUsed < 0) {
        errors.push(`Invalid rewardDraft.shop.rerollsUsed=${String(shop.rerollsUsed)}`);
      }
    }
  }

  // 3. Tower, terrain, landmarks & board consistency + Rule Core uniqueness
  const validTerrains = new Set(['vein', 'lava', 'mire', 'ice_slide', 'warp_a', 'warp_b']);
  if (!state.terrain || typeof state.terrain !== 'object' || Array.isArray(state.terrain)) {
    errors.push('Missing or invalid state.terrain');
  } else {
    for (const [k, tk] of Object.entries(state.terrain)) {
      if (!validTerrains.has(tk)) {
        errors.push(`Invalid terrain kind=${String(tk)} at ${k}`);
      }
      if (state.tiles[k] === 'void' || state.tiles[k] === 'chasm') {
        errors.push(`Terrain ${String(tk)} cannot overlap ${String(state.tiles[k])} at ${k}`);
      }
    }
  }
  if (state.fusedTerrain !== undefined) {
    const validFused = new Set(['magma_core', 'stasis_bog', 'steam_vent']);
    if (typeof state.fusedTerrain !== 'object' || state.fusedTerrain === null || Array.isArray(state.fusedTerrain)) {
      errors.push('Invalid state.fusedTerrain');
    } else {
      for (const [k, fk] of Object.entries(state.fusedTerrain)) {
        if (!validFused.has(fk)) {
          errors.push(`Invalid fusedTerrain kind=${String(fk)} at ${k}`);
        }
        const tile = state.tiles[k];
        if (!tile || tile === 'void' || tile === 'chasm') {
          errors.push(`fusedTerrain ${String(fk)} at ${k} sits on invalid tile=${String(tile)}`);
        }
        const tk = state.terrain?.[k];
        if (tk !== 'lava' && tk !== 'mire') {
          errors.push(`Orphan fusedTerrain ${String(fk)} at ${k} with terrain=${String(tk)}`);
        }
      }
    }
  }
  if (!state.elevation || typeof state.elevation !== 'object' || Array.isArray(state.elevation)) {
    errors.push('Missing or invalid state.elevation');
  } else {
    for (const [k, ev] of Object.entries(state.elevation)) {
      if (!isFiniteNum(ev) || ev < 0) {
        errors.push(`Invalid elevation value=${String(ev)} at ${k}`);
      } else if (ev >= 1 && (state.tiles[k] === 'void' || state.tiles[k] === 'chasm')) {
        errors.push(`Elevated tile at ${k} cannot overlap ${String(state.tiles[k])}`);
      }
    }
  }
  if (!Array.isArray(state.restoredPrisms)) {
    errors.push('state.restoredPrisms must be an array');
  } else {
    const seenPrisms = new Set<string>();
    for (const pk of state.restoredPrisms) {
      if (typeof pk !== 'string') {
        errors.push(`Invalid restoredPrism entry=${String(pk)}`);
        continue;
      }
      if (seenPrisms.has(pk)) {
        errors.push(`Duplicate restoredPrism entry=${pk}`);
      }
      seenPrisms.add(pk);
      if (state.tiles[pk] !== 'ancient_prism') {
        errors.push(`restoredPrism ${pk} does not point to an ancient_prism tile (tile=${String(state.tiles[pk])})`);
      }
    }
  }

  const seenTowerCoords = new Set<string>();
  const seenEquippedCores = new Set<string>();
  for (const t of state.towers) {
    const key = hexKey(t.coord);
    if (seenTowerCoords.has(key)) {
      errors.push(`Duplicate tower at ${key} (tower id=${t.id})`);
    }
    seenTowerCoords.add(key);

    if (state.tiles[key] !== 'tower') {
      errors.push(`Tower id=${t.id} at ${key} has mismatched tile=${String(state.tiles[key])}`);
    }
    const tTerrain = state.terrain?.[key];
    if (tTerrain && tTerrain !== 'vein') {
      errors.push(`Tower id=${t.id} at ${key} sits on unbuildable terrain=${String(tTerrain)}`);
    }
    if (t.tier < 1 || t.tier > MAX_GEM_TIER) {
      errors.push(`Tower id=${t.id} invalid tier=${t.tier}`);
    }
    if (!isFiniteNum(t.overcharge) || t.overcharge < 0) {
      errors.push(`Tower id=${t.id} invalid overcharge=${t.overcharge}`);
    }
    if (!isFiniteNum(t.cooldown) || !isFiniteNum(t.totalDamage)) {
      errors.push(`Tower id=${t.id} non-finite cooldown/totalDamage`);
    }
    if (!isFiniteNum(t.mergeHasteBonus) || t.mergeHasteBonus < 0) {
      errors.push(`Tower id=${t.id} invalid mergeHasteBonus=${String(t.mergeHasteBonus)}`);
    }
    if (t.slotLimitBroken !== undefined) {
      if (typeof t.slotLimitBroken !== 'boolean') {
        errors.push(`Tower id=${t.id} non-boolean slotLimitBroken=${String(t.slotLimitBroken)}`);
      } else if (t.slotLimitBroken && t.tier < 4) {
        errors.push(`Tower id=${t.id} has slotLimitBroken=true below T4 (tier=${t.tier})`);
      }
    }
    if (t.awakeningId !== undefined && t.awakeningId !== null) {
      const awDef = getAwakeningDef(t.awakeningId);
      if (!awDef) {
        errors.push(`Tower id=${t.id} has unknown awakeningId=${String(t.awakeningId)}`);
      } else if (t.tier < awDef.minCarrierTier) {
        errors.push(
          `Tower id=${t.id} awakening ${t.awakeningId} requires T${awDef.minCarrierTier} (tier=${t.tier})`,
        );
      }
    }
    if (t.awakeningAttackCounter !== undefined) {
      if (!Number.isInteger(t.awakeningAttackCounter) || t.awakeningAttackCounter < 0) {
        errors.push(`Tower id=${t.id} invalid awakeningAttackCounter=${String(t.awakeningAttackCounter)}`);
      }
    }
    const maxEl = getTowerMaxElementSockets(t, state);
    if (!Array.isArray(t.elementSockets)) {
      errors.push(`Tower id=${t.id} elementSockets must be an array`);
    } else {
      if (t.elementSockets.length > maxEl) {
        errors.push(`Tower id=${t.id} exceeds elementSockets (${t.elementSockets.length} > ${maxEl})`);
      }
      const seenNonBaseColors = new Set<string>();
      for (let si = 0; si < t.elementSockets.length; si++) {
        const s = t.elementSockets[si];
        if (!validateSocketedGem(s, `Tower id=${t.id} elementSockets[${si}]`, errors)) continue;
        if (s.color !== t.color) {
          if (seenNonBaseColors.has(s.color)) {
            errors.push(`Tower id=${t.id} has duplicate support gem color=${s.color}`);
          }
          seenNonBaseColors.add(s.color);
        }
      }
    }
    if (t.masteryLevel !== undefined) {
      if (!Number.isInteger(t.masteryLevel) || t.masteryLevel < 0 || t.masteryLevel > 2) {
        errors.push(`Tower id=${t.id} invalid masteryLevel=${String(t.masteryLevel)}`);
      } else if (t.masteryLevel > 0 && !t.awakeningId) {
        errors.push(`Tower id=${t.id} has masteryLevel=${t.masteryLevel} without awakeningId`);
      }
    }
    const maxCores = getMaxRuleCoreSockets(t, state);
    if (t.ruleCoreIds.length > maxCores) {
      errors.push(`Tower id=${t.id} exceeds ruleCoreIds (${t.ruleCoreIds.length} > ${maxCores})`);
    }
    for (const coreId of t.ruleCoreIds) {
      if (!state.ruleCoreBag.includes(coreId)) {
        errors.push(`Tower id=${t.id} equips unowned rule core ${coreId}`);
      }
      if (seenEquippedCores.has(coreId)) {
        errors.push(`Rule core ${coreId} equipped on multiple towers/slots`);
      }
      seenEquippedCores.add(coreId);
    }
  }

  // Validate state.gemBag entries
  if (!Array.isArray(state.gemBag)) {
    errors.push('state.gemBag must be an array');
  } else {
    for (let bi = 0; bi < state.gemBag.length; bi++) {
      validateSocketedGem(state.gemBag[bi], `state.gemBag[${bi}]`, errors);
    }
  }

  // Ensure no tile says 'tower' without an actual Tower entity
  for (const [key, kind] of Object.entries(state.tiles)) {
    if (kind === 'tower' && !seenTowerCoords.has(key)) {
      errors.push(`Orphan tower tile at ${key} with no matching Tower entity`);
    }
  }

  // 4. Path connectivity invariant (anti-blocking)
  if (state.phase !== 'DEFEAT' && state.phase !== 'VICTORY') {
    if (state.path.length < 2) {
      errors.push(`Invalid state.path length=${state.path.length}`);
    }
    if (verifyPath) {
      const extra = new Set<string>(state.candidates.map((c) => hexKey(c.coord)));
      const verifiedPath = findFullPath(
        state.map.start,
        state.map.checkpoints,
        state.map.goal,
        state.tiles,
        state.map.cols,
        state.map.rows,
        extra,
        getActiveWarpPair(state),
      );
      if (!verifiedPath) {
        errors.push(`Path connectivity broken (softlock/blocked maze) on map ${state.map.id} wave ${state.wave}`);
      }
    }
  }

  // 5. No ghost entities & candidate bounds
  if (state.candidates.length > 5) {
    errors.push(`Too many candidates: ${state.candidates.length}`);
  }
  if (state.phase !== 'PLACE_5' && state.candidates.length > 0) {
    errors.push(`Candidates exist outside PLACE_5 phase (phase=${state.phase}, count=${state.candidates.length})`);
  }
  let lockedCandCount = 0;
  for (const c of state.candidates) {
    if (c.locked !== undefined && typeof c.locked !== 'boolean') {
      errors.push(`Candidate #${c.index} has non-boolean locked=${String(c.locked)}`);
    }
    if (c.locked) lockedCandCount++;
  }
  if (lockedCandCount > 4) {
    errors.push(`Too many locked candidates (${lockedCandCount} > 4)`);
  }
  if (lockedCandCount > 0 && state.candidates.length < 5) {
    errors.push(`Locked candidates (${lockedCandCount}) cannot exist when candidates.length=${state.candidates.length} < 5`);
  }
  const maxPoison = getMaxPoisonStacks(state);
  for (const e of state.enemies) {
    if (!isFiniteNum(e.hp) || !isFiniteNum(e.maxHp) || !isFiniteNum(e.x) || !isFiniteNum(e.y)) {
      errors.push(`Enemy id=${e.id} has non-finite hp/pos`);
    }
    if (e.hp <= 0) {
      errors.push(`Ghost enemy id=${e.id} remains in state.enemies with hp=${e.hp}`);
    }
    if (e.maxHp <= 0 || e.hp > e.maxHp + 1e-6) {
      errors.push(`Enemy id=${e.id} hp out of bounds (${e.hp}/${e.maxHp})`);
    }
    if (e.poisonStacks.length > maxPoison) {
      errors.push(`Enemy id=${e.id} poisonStacks (${e.poisonStacks.length}) exceeds cap (${maxPoison})`);
    }
    if (e.bossPhase !== 1 && e.bossPhase !== 2 && e.bossPhase !== 3) {
      errors.push(`Enemy id=${e.id} invalid bossPhase=${String(e.bossPhase)}`);
    }
    if (e.pullImmunity !== undefined && (!isFiniteNum(e.pullImmunity) || e.pullImmunity < 0)) {
      errors.push(`Enemy id=${e.id} invalid pullImmunity=${String(e.pullImmunity)}`);
    }
    if (e.shieldHp !== undefined && (!isFiniteNum(e.shieldHp) || e.shieldHp < 0)) {
      errors.push(`Enemy id=${e.id} invalid shieldHp=${String(e.shieldHp)}`);
    }
    if (e.shieldMax !== undefined && (!isFiniteNum(e.shieldMax) || e.shieldMax < 0)) {
      errors.push(`Enemy id=${e.id} invalid shieldMax=${String(e.shieldMax)}`);
    }
    if (e.shieldHp !== undefined && e.shieldMax !== undefined && e.shieldHp > e.shieldMax + 1e-6) {
      errors.push(`Enemy id=${e.id} shieldHp (${e.shieldHp}) exceeds shieldMax (${e.shieldMax})`);
    }
    if (e.shieldTimer !== undefined && (!isFiniteNum(e.shieldTimer) || e.shieldTimer < 0)) {
      errors.push(`Enemy id=${e.id} invalid shieldTimer=${String(e.shieldTimer)}`);
    }
    if (e.shieldCooldown !== undefined && (!isFiniteNum(e.shieldCooldown) || e.shieldCooldown < 0)) {
      errors.push(`Enemy id=${e.id} invalid shieldCooldown=${String(e.shieldCooldown)}`);
    }
    if (e.blinkCooldown !== undefined && (!isFiniteNum(e.blinkCooldown) || e.blinkCooldown < 0)) {
      errors.push(`Enemy id=${e.id} invalid blinkCooldown=${String(e.blinkCooldown)}`);
    }
    if (e.healCooldown !== undefined && (!isFiniteNum(e.healCooldown) || e.healCooldown < 0)) {
      errors.push(`Enemy id=${e.id} invalid healCooldown=${String(e.healCooldown)}`);
    }
    if (e.aliveTime !== undefined && (!isFiniteNum(e.aliveTime) || e.aliveTime < 0)) {
      errors.push(`Enemy id=${e.id} invalid aliveTime=${String(e.aliveTime)}`);
    }
    if (e.collapseCooldown !== undefined && (!isFiniteNum(e.collapseCooldown) || e.collapseCooldown < 0)) {
      errors.push(`Enemy id=${e.id} invalid collapseCooldown=${String(e.collapseCooldown)}`);
    }
  }

  // 6. Spire mode invariants
  if (state.spire) {
    checkSpireInvariants(state, errors);
  }

  // 7. M7-A Mirror Architect invariants (no orphan echo towers/walls)
  const towerById = new Map(state.towers.map((t) => [t.id, t]));
  for (const t of state.towers) {
    if (t.isMirrorEcho) {
      if (t.mirrorOwnerId === undefined) {
        errors.push(`Mirror echo tower id=${t.id} is missing mirrorOwnerId`);
      } else {
        const owner = towerById.get(t.mirrorOwnerId);
        if (!owner) {
          errors.push(`Mirror echo tower id=${t.id} references missing owner id=${t.mirrorOwnerId}`);
        } else if (owner.isMirrorEcho) {
          errors.push(`Mirror echo tower id=${t.id} cannot be owned by another echo tower id=${owner.id}`);
        }
      }
    }
  }
  if (state.mirrorWalls) {
    for (const [echoKey, ownerKey] of Object.entries(state.mirrorWalls)) {
      if (state.tiles[echoKey] !== 'wall') {
        errors.push(`Mirror echo wall at ${echoKey} has tile=${String(state.tiles[echoKey])}`);
      }
      if (state.tiles[ownerKey] !== 'wall') {
        errors.push(`Mirror echo wall at ${echoKey} references non-wall owner at ${ownerKey}`);
      }
    }
  }

  // 8. M7-B Resonance Alchemist chain counter invariant

  // 9. M7-C Sculptor zero-gem invariants
  if (state.schoolId === 'sculptor' && state.towers.length > 0) {
    errors.push(`Sculptor mode forbids gem towers, found ${state.towers.length}`);
  }
  for (const e of state.enemies) {
    if (e.terrainResonanceStacks !== undefined) {
      if (
        !Number.isInteger(e.terrainResonanceStacks) ||
        e.terrainResonanceStacks < 0 ||
        e.terrainResonanceStacks > 20
      ) {
        errors.push(`Enemy id=${e.id} invalid terrainResonanceStacks=${String(e.terrainResonanceStacks)}`);
      }
    }
  }
  if (state.terrainCoreLevel !== undefined) {
    if (!Number.isInteger(state.terrainCoreLevel) || state.terrainCoreLevel < 1 || state.terrainCoreLevel > 4) {
      errors.push(`Invalid terrainCoreLevel=${String(state.terrainCoreLevel)}`);
    }
  }
  if (state.checkpointLevels) {
    for (const [k, lvl] of Object.entries(state.checkpointLevels)) {
      if (!Number.isInteger(lvl) || lvl < 1 || lvl > 3) {
        errors.push(`Invalid checkpointLevel=${String(lvl)} at ${k}`);
      }
    }
  }

  return errors;
}

const VALID_TERRAFORM_KINDS = new Set([
  'checkpoint',
  'plateau',
  'vein',
  'lava',
  'mire',
  'chasm',
  'ancient_prism',
  'demolish_kit',
  'slate',
]);
const VALID_CHECKPOINT_AFFIXES = new Set(['shred', 'gold', 'frost', 'poison', 'burn']);
const VALID_SLATE_IDS = new Set([
  'slate_vuln',
  'slate_catalyze',
  'slate_alchemy',
  'slate_shatter',
  'slate_rift_amp',
  'slate_sniper',
  'slate_path_haste',
  'slate_purity',
  'slate_echo',
  'slate_axis',
]);

function checkSpireInvariants(state: GameState, errors: string[]): void {
  const sp = state.spire!;
  if (sp.act !== 1 && sp.act !== 2 && sp.act !== 3) {
    errors.push(`Invalid spire.act=${String(sp.act)}`);
    return;
  }
  const expectedMapId = `spire_act_${sp.act}`;
  if (state.mapId !== expectedMapId) {
    errors.push(`Spire mapId mismatch: expected ${expectedMapId}, got ${state.mapId}`);
  }
  if (state.map.cols !== SPIRE_COLS || state.map.rows !== SPIRE_ROWS) {
    errors.push(`Spire map dimensions mismatch: ${state.map.cols}x${state.map.rows}`);
  }
  if (!Number.isInteger(sp.floor) || sp.floor < -1 || sp.floor > 8) {
    errors.push(`Invalid spire.floor=${String(sp.floor)}`);
  }
  if (!Number.isInteger(sp.totalFloorsCleared) || sp.totalFloorsCleared < 0) {
    errors.push(`Invalid spire.totalFloorsCleared=${String(sp.totalFloorsCleared)}`);
  }

  // M5-E2: persisted shape (source of truth for the playable area)
  const shape = Array.isArray(sp.shapeCells) ? sp.shapeCells : [];
  const activeHexKeys = new Set<string>(shape.map(hexKey));
  if (shape.length === 0) {
    errors.push('Spire shapeCells missing or empty');
  }
  if (activeHexKeys.size !== shape.length) errors.push('Spire shapeCells contains duplicate cells');
  const baseKeys = new Set(getSpireActiveCells(1).map(hexKey));
  for (const k of baseKeys) {
    if (!activeHexKeys.has(k)) errors.push(`Spire shapeCells lost initial hexagon cell ${k}`);
  }
  // connectivity
  if (shape.length > 0) {
    const seen = new Set<string>([hexKey(shape[0]!)]);
    const stack = [shape[0]!];
    while (stack.length > 0) {
      const cur = stack.pop()!;
      for (const n of hexNeighbors(cur)) {
        const k = hexKey(n);
        if (activeHexKeys.has(k) && !seen.has(k)) {
          seen.add(k);
          stack.push(n);
        }
      }
    }
    if (seen.size !== activeHexKeys.size) errors.push('Spire shape is not connected');
  }
  for (let row = 0; row < SPIRE_ROWS; row++) {
    for (let col = 0; col < SPIRE_COLS; col++) {
      const key = hexKey(offsetToAxial(col, row));
      if (activeHexKeys.has(key)) {
        if (state.tiles[key] === 'void') {
          errors.push(`Spire Act ${sp.act} active hex ${key} (col=${col},row=${row}) is sealed void`);
        }
      } else if (state.tiles[key] !== 'void') {
        errors.push(`Spire Act ${sp.act} sealed outer hex ${key} (col=${col},row=${row}) has tile=${String(state.tiles[key])}`);
      }
    }
  }

  // expansion bookkeeping
  const history = Array.isArray(sp.expansionHistory) ? sp.expansionHistory : [];
  if (history.length !== sp.act - 1) {
    errors.push(`Spire expansionHistory length ${history.length} != act-1 (${sp.act - 1})`);
  }
  if (!Number.isInteger(sp.bonusDraws) || sp.bonusDraws < 0 || sp.bonusDraws > 2) {
    errors.push(`Invalid spire.bonusDraws=${String(sp.bonusDraws)}`);
  }
  if (sp.pendingExpansion) {
    const opts = sp.pendingExpansion.options;
    if (sp.act >= 3) errors.push('Spire pendingExpansion present in Act 3');
    if (state.phase !== 'SPIRE_MAP' && state.phase !== 'REWARD') {
      errors.push(`Spire pendingExpansion outside SPIRE_MAP/REWARD (phase=${state.phase})`);
    }
    const hasCompass = state.relics.includes('S2R-C03');
    const validCount =
      Array.isArray(opts) &&
      new Set(opts).size === opts.length &&
      (hasCompass ? opts.length === 3 || opts.length === 4 : opts.length === 3);
    if (!validCount) {
      errors.push(`Spire pendingExpansion must hold exactly ${hasCompass ? '3 or 4' : '3'} distinct options`);
    } else {
      for (const id of opts) {
        if (computeSpireShapeAddition(shape, id).length === 0) errors.push(`Spire pending option ${id} adds no cells`);
      }
    }
  }

  // M5-E1: enemy gates must sit on the top-left / bottom-right boundary of the active shape
  const expectedGates = computeSpireGates(shape.length > 0 ? shape : getSpireActiveCells(1));
  if (hexKey(state.map.start) !== hexKey(expectedGates.start) || state.tiles[hexKey(state.map.start)] !== 'start') {
    errors.push(`Spire Act ${sp.act} entry gate mismatch: expected ${hexKey(expectedGates.start)}, got ${hexKey(state.map.start)}`);
  }
  if (hexKey(state.map.goal) !== hexKey(expectedGates.goal) || state.tiles[hexKey(state.map.goal)] !== 'goal') {
    errors.push(`Spire Act ${sp.act} exit gate mismatch: expected ${hexKey(expectedGates.goal)}, got ${hexKey(state.map.goal)}`);
  }

  for (const t of state.towers) {
    const key = hexKey(t.coord);
    if (!activeHexKeys.has(key)) {
      errors.push(`Spire tower id=${t.id} at ${key} is outside Act ${sp.act} active bounds`);
    }
  }

  // Checkpoints (unlimited count; pure routing waypoints)
  const seenCpKeys = new Set<string>();
  const startKey = hexKey(state.map.start);
  const goalKey = hexKey(state.map.goal);
  for (const cp of state.map.checkpoints) {
    const cpKey = hexKey(cp);
    if (seenCpKeys.has(cpKey)) {
      errors.push(`Duplicate Spire checkpoint at ${cpKey}`);
    }
    seenCpKeys.add(cpKey);
    if (!activeHexKeys.has(cpKey)) {
      errors.push(`Spire checkpoint at ${cpKey} is outside Act ${sp.act} active bounds`);
    }
    if (cpKey === startKey || cpKey === goalKey) {
      errors.push(`Spire checkpoint overlaps start/goal at ${cpKey}`);
    }
    if (state.tiles[cpKey] !== 'checkpoint') {
      errors.push(`Spire checkpoint at ${cpKey} has mismatched tile=${String(state.tiles[cpKey])}`);
    }
  }
  if (state.checkpointAffixes) {
    for (const [k, affix] of Object.entries(state.checkpointAffixes)) {
      if (!seenCpKeys.has(k)) {
        errors.push(`Orphan checkpointAffix at ${k} with no checkpoint`);
      }
      if (!VALID_CHECKPOINT_AFFIXES.has(affix)) {
        errors.push(`Invalid checkpointAffix=${String(affix)} at ${k}`);
      }
    }
  }

  // Runic Floor Slates
  if (state.slates) {
    for (const [k, slateId] of Object.entries(state.slates)) {
      if (!VALID_SLATE_IDS.has(slateId)) {
        errors.push(`Invalid slateId=${String(slateId)} at ${k}`);
      }
      if (!activeHexKeys.has(k) || state.tiles[k] === 'void' || state.tiles[k] === 'chasm') {
        errors.push(`Slate ${String(slateId)} at ${k} sits on invalid tile=${String(state.tiles[k])}`);
      }
    }
  }

  // Terraform hand
  if (!Array.isArray(sp.terraformHand)) {
    errors.push('spire.terraformHand must be an array');
  } else {
    const seenUids = new Set<string>();
    for (const card of sp.terraformHand) {
      if (!card || typeof card.uid !== 'string' || !card.uid) {
        errors.push('Invalid terraform card uid');
        continue;
      }
      if (seenUids.has(card.uid)) {
        errors.push(`Duplicate terraform card uid=${card.uid}`);
      }
      seenUids.add(card.uid);
      if (!VALID_TERRAFORM_KINDS.has(card.kind)) {
        errors.push(`Invalid terraform card kind=${String(card.kind)} (uid=${card.uid})`);
      }
    }
  }

  // DAG graph & node state machine
  const nodeIds = new Set<string>();
  for (const node of sp.graph) {
    if (nodeIds.has(node.id)) {
      errors.push(`Duplicate Spire DAG node id=${node.id}`);
    }
    nodeIds.add(node.id);
  }
  const visitedSet = new Set<string>();
  const curActPrefix = `a${sp.act}_`;
  for (const vid of sp.visitedNodeIds) {
    if (visitedSet.has(vid)) {
      errors.push(`Duplicate Spire visitedNodeId=${vid}`);
    }
    visitedSet.add(vid);
    if (vid.startsWith(curActPrefix)) {
      if (!nodeIds.has(vid)) {
        errors.push(`Spire visitedNodeId=${vid} not found in current Act graph`);
      }
    } else if (!/^a[123]_f\d+_c\d+$/.test(vid)) {
      errors.push(`Invalid Spire visitedNodeId format=${vid}`);
    }
  }
  if (sp.currentNodeId !== null && !nodeIds.has(sp.currentNodeId)) {
    errors.push(`Spire currentNodeId=${sp.currentNodeId} not found in current Act graph`);
  }

  const pendingModals =
    (sp.pendingCampfire ? 1 : 0) +
    (sp.pendingShrineChoices && sp.pendingShrineChoices.length > 0 ? 1 : 0) +
    (sp.pendingEventId ? 1 : 0) +
    (sp.pendingSpire2EventId ? 1 : 0);

  if (sp.pendingExpansion && pendingModals > 0) {
    errors.push('Spire pendingExpansion coexists with another pending modal');
  }
  if (pendingModals > 1) {
    errors.push(`Multiple Spire non-combat modals pending simultaneously (count=${pendingModals})`);
  }
  if (state.phase === 'SPIRE_MAP') {
    if (pendingModals === 0 && !sp.pendingExpansion && getSelectableSpireNodeIds(state).length === 0) {
      errors.push(`Spire softlock: phase=SPIRE_MAP with no pending modal and 0 selectable nodes (act=${sp.act}, floor=${sp.floor})`);
    }
  } else if (pendingModals > 0) {
    errors.push(`Spire non-combat modal pending outside SPIRE_MAP (phase=${state.phase})`);
  }
}

/**
 * Throws a detailed Error if any Track B core invariant is violated.
 */
export function assertInvariants(state: GameState, options?: InvariantCheckOptions): void {
  const violations = checkInvariants(state, options);
  if (violations.length > 0) {
    throw new Error(`Core invariant violation(s) at tick=${state.tick}:\n- ${violations.join('\n- ')}`);
  }
}
