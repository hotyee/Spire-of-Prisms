import { hexKey } from './hex';
import { getActiveSchoolId } from './schools';
import {
  drawSpire2RelicChoices,
  getBlackMarketPriceMult,
  getCopyCardPriceMult,
  isCampfireHealBlocked,
} from './spire2-relics';
import { pushSound, withRng } from './state';
import { tryFuseAdjacentTerrain } from './spire2-world';
import { createTerraformCard, generateTerraformChoices } from './terraform';
import { SPIRE2_EVENTS_DATA, type Spire2EventDef } from '../data/spire-v2-schema';
import type { GameState, HexCoord, TerraformCard } from './types';

export const SPIRE2_EVENTS: readonly Spire2EventDef[] = SPIRE2_EVENTS_DATA.events;
export const SPIRE2_EVENTS_BY_ID: Record<string, Spire2EventDef> = Object.fromEntries(
  SPIRE2_EVENTS.map((e) => [e.id, e]),
);

/**
 * Picks a Spire 2.0 event deterministically:
 * - Only shared events and the active school's highlighted event are eligible.
 * - The active school's highlighted event receives 3x weight!
 */
export function pickSpire2EventForNode(state: GameState): Spire2EventDef {
  const school = getActiveSchoolId(state);
  const eligible = SPIRE2_EVENTS.filter((e) => e.pool === 'shared' || e.schoolId === school);
  const weights = eligible.map((e) => (e.pool === 'school' ? 3 : 1));
  return withRng(state, (rng) => rng.pickWeighted(eligible, weights));
}

function duplicateCard(state: GameState, src: TerraformCard): TerraformCard {
  return { ...src, uid: `tf_${state.nextEntityId++}` };
}

function getFirstModifiableCard(hand: readonly TerraformCard[]): TerraformCard | undefined {
  return hand.find((c) => c.kind !== 'checkpoint');
}

/** Resolves one of the 12 Spire 2.0 dual-tension events deterministically. */
export function resolveSpire2EventChoice(
  state: GameState,
  eventId: string,
  choiceIndex: number,
): boolean {
  const sp = state.spire;
  if (!sp || !SPIRE2_EVENTS_BY_ID[eventId]) return false;
  if (choiceIndex !== 0 && choiceIndex !== 1) return false;

  switch (eventId) {
    case 's2e_lightbreaker_scale': {
      if (choiceIndex === 0) {
        if (state.maxHp <= 6) return false;
        state.maxHp = Math.max(4, state.maxHp - 2);
        state.hp = Math.min(state.hp, state.maxHp);
        const pick = drawSpire2RelicChoices(state, 1, ['school'])[0];
        if (pick) state.relics.push(pick);
        else state.gold += 60;
      } else {
        state.gold += 30;
      }
      break;
    }
    case 's2e_eclipse_mirror_hall': {
      if (choiceIndex === 0) {
        const win = withRng(state, (r) => r.next() < 0.5);
        const target = getFirstModifiableCard(sp.terraformHand);
        if (win && target) {
          sp.terraformHand.push(duplicateCard(state, target));
        } else if (win) {
          sp.terraformHand.push(createTerraformCard(state, 'slate'));
        } else {
          state.hp = Math.max(1, state.hp - 3);
        }
      } else {
        state.hp = Math.min(state.maxHp, state.hp + 2);
      }
      break;
    }
    case 's2e_astrolabe_rewriter': {
      if (choiceIndex === 0) {
        sp.terraformHand.push(...generateTerraformChoices(state, 1, 'slate'));
      } else {
        state.gold += 25;
      }
      break;
    }
    case 's2e_sunken_sundial': {
      if (choiceIndex === 0) {
        if (state.gold < 40) return false;
        state.gold -= 40;
        const cards = generateTerraformChoices(state, 2, 'terrain');
        sp.terraformHand.push(...cards);
      } else {
        state.gold += 35;
      }
      break;
    }
    case 's2e_twin_stargate': {
      if (choiceIndex === 0) {
        const pick = drawSpire2RelicChoices(state, 1, ['shared', 'school'])[0];
        if (pick) state.relics.push(pick);
        else state.gold += 55;
      }
      break;
    }
    case 's2e_forgotten_anvil': {
      if (choiceIndex === 0) {
        const target = getFirstModifiableCard(sp.terraformHand);
        if (target) {
          target.charges = (target.charges ?? 1) + 1;
        } else {
          sp.terraformHand.push(createTerraformCard(state, 'slate'));
        }
      } else {
        state.gold += 35;
      }
      break;
    }
    case 's2e_blood_moon_tide': {
      if (choiceIndex === 0) {
        if (state.hp <= 2) return false;
        state.hp = Math.max(1, state.hp - 2);
        const empties = state.path.filter((h) => state.tiles[hexKey(h)] === 'empty');
        if (!state.terrain) state.terrain = {};
        if (empties[0]) {
          state.terrain[hexKey(empties[0])] = 'lava';
          tryFuseAdjacentTerrain(state, empties[0], 'lava');
        }
        if (empties[1]) {
          state.terrain[hexKey(empties[1])] = 'mire';
          tryFuseAdjacentTerrain(state, empties[1], 'mire');
        }
      } else {
        state.hp = Math.min(state.maxHp, state.hp + 3);
      }
      break;
    }
    case 's2e_wandering_smith': {
      if (choiceIndex === 0) {
        const replacement = drawSpire2RelicChoices(state, 1, ['shared', 'school'])[0];
        if (state.relics.length > 0 && replacement) {
          const idx = withRng(state, (r) => r.int(state.relics.length));
          state.relics[idx] = replacement;
        } else {
          state.gold += 40;
        }
      } else {
        state.gold += 20;
      }
      break;
    }
    case 's2e_tinker_workshop': {
      if (choiceIndex === 0) {
        state.freeRerollsLeftThisMap += 1;
        sp.terraformHand.push(createTerraformCard(state, 'slate'));
      } else {
        state.gold += 60;
      }
      break;
    }
    case 's2e_prism_lens_observatory': {
      if (choiceIndex === 0) {
        if (state.maxHp <= 6) return false;
        state.maxHp = Math.max(4, state.maxHp - 2);
        state.hp = Math.min(state.hp, state.maxHp);
        if (!state.relics.includes('S2R-L01')) state.relics.push('S2R-L01');
        else state.gold += 65;
      } else {
        sp.terraformHand.push(
          createTerraformCard(state, 'ancient_prism'),
          createTerraformCard(state, 'ancient_prism'),
        );
      }
      break;
    }
    case 's2e_ember_mortar_foundry': {
      if (choiceIndex === 0) {
        if (state.maxHp <= 6) return false;
        state.maxHp = Math.max(4, state.maxHp - 2);
        state.hp = Math.min(state.hp, state.maxHp);
        if (!state.relics.includes('S2R-E01')) state.relics.push('S2R-E01');
        else state.gold += 65;
      } else {
        sp.terraformHand.push(
          createTerraformCard(state, 'ember_crucible'),
          createTerraformCard(state, 'ember_crucible'),
        );
      }
      break;
    }
    case 's2e_volt_conductor_spire': {
      if (choiceIndex === 0) {
        if (state.maxHp <= 6) return false;
        state.maxHp = Math.max(4, state.maxHp - 2);
        state.hp = Math.min(state.hp, state.maxHp);
        if (!state.relics.includes('S2R-V01')) state.relics.push('S2R-V01');
        else state.gold += 65;
      } else {
        sp.terraformHand.push(
          createTerraformCard(state, 'arc_pylon'),
          createTerraformCard(state, 'arc_pylon'),
        );
      }
      break;
    }
    case 's2e_earth_awakening_stele': {
      if (choiceIndex === 0) {
        const empties = state.path.filter((h) => state.tiles[hexKey(h)] === 'empty').slice(0, 3);
        if (!state.terrain) state.terrain = {};
        empties.forEach((h, i) => {
          const kind = i % 2 === 0 ? 'lava' : 'mire';
          state.terrain![hexKey(h)] = kind;
          tryFuseAdjacentTerrain(state, h, kind);
        });
      } else {
        const cards = generateTerraformChoices(state, 2, 'terrain');
        sp.terraformHand.push(...cards);
      }
      break;
    }
    case 's2e_prism_atelier': {
      if (choiceIndex === 0) {
        state.gemBag.push({ color: 'red', tier: 2 }, { color: 'yellow', tier: 2 });
      } else {
        const upgradeable = [...state.towers]
          .filter((t) => t.tier < 5)
          .sort((a, b) => a.tier - b.tier);
        if (upgradeable.length > 0) {
          upgradeable[0]!.tier = (upgradeable[0]!.tier + 1) as import('./types').GemTier;
        } else {
          state.gold += 45;
        }
      }
      break;
    }
    default:
      return false;
  }

  pushSound(state, 'merge');
  return true;
}

// --- Black Market 3 New Services (Copy / Upgrade / Remove) ---

export const SPIRE2_MARKET_COPY_COST = 45;
export const SPIRE2_MARKET_UPGRADE_COST = 40;
export const SPIRE2_MARKET_REMOVE_REFUND = 25;

export function getMarketCopyCost(state: GameState): number {
  return Math.round(SPIRE2_MARKET_COPY_COST * getCopyCardPriceMult(state) * getBlackMarketPriceMult(state));
}

export function getMarketUpgradeCost(state: GameState): number {
  return Math.round(SPIRE2_MARKET_UPGRADE_COST * getBlackMarketPriceMult(state));
}

export function copyTerraformCardInMarket(state: GameState, cardUid: string): boolean {
  const sp = state.spire;
  if (!sp) return false;
  const src = sp.terraformHand.find((c) => c.uid === cardUid);
  const cost = getMarketCopyCost(state);
  if (!src || src.kind === 'checkpoint' || state.gold < cost) return false;
  state.gold -= cost;
  sp.terraformHand.push(duplicateCard(state, src));
  pushSound(state, 'merge');
  return true;
}

export function upgradeTerraformCardInMarket(state: GameState, cardUid: string): boolean {
  const sp = state.spire;
  if (!sp) return false;
  const card = sp.terraformHand.find((c) => c.uid === cardUid);
  const cost = getMarketUpgradeCost(state);
  if (!card || card.kind === 'checkpoint' || state.gold < cost) return false;
  state.gold -= cost;
  card.charges = (card.charges ?? 1) + 1;
  pushSound(state, 'awakening');
  return true;
}

export function removeTerraformCardInMarket(state: GameState, cardUid: string): boolean {
  const sp = state.spire;
  if (!sp) return false;
  const idx = sp.terraformHand.findIndex((c) => c.uid === cardUid);
  if (idx < 0) return false;
  sp.terraformHand.splice(idx, 1);
  state.gold += SPIRE2_MARKET_REMOVE_REFUND;
  pushSound(state, 'demolish');
  return true;
}

// --- Campfire 4-Pick-1 (Rest / Upgrade / Copy / Salvage) ---

export type Spire2CampfireChoice = 'rest' | 'upgrade' | 'copy' | 'salvage';

export function resolveSpire2Campfire(state: GameState, choice: Spire2CampfireChoice): boolean {
  const sp = state.spire;
  if (!sp) return false;

  if (choice === 'rest') {
    if (isCampfireHealBlocked(state)) return false; // S2R-B01 裂光王冠
    state.hp = Math.min(state.maxHp, state.hp + 5);
  } else if (choice === 'upgrade') {
    const target = getFirstModifiableCard(sp.terraformHand);
    if (target) {
      target.charges = (target.charges ?? 1) + 1;
    } else {
      sp.terraformHand.push(createTerraformCard(state, 'slate'));
    }
  } else if (choice === 'copy') {
    const target = getFirstModifiableCard(sp.terraformHand);
    if (!target) return false;
    sp.terraformHand.push(duplicateCard(state, target));
  } else if (choice === 'salvage') {
    state.gold += 45;
  } else {
    return false;
  }

  // S2R-C06 星火灰燼: extra random terrain card on every campfire choice
  if (state.relics.includes('S2R-C06')) {
    const bonus = generateTerraformChoices(state, 1, 'terrain')[0];
    if (bonus) sp.terraformHand.push(bonus);
  }

  pushSound(state, 'merge');
  return true;
}

// --- Expansion Landmarks ("Discover a New Continent") ---

export type ExpansionLandmarkKind = 'plateau' | 'vein' | 'ancient_prism';

export function spawnExpansionLandmarks(
  state: GameState,
  addedCells: readonly HexCoord[],
  count = 3,
): Array<{ coord: HexCoord; kind: ExpansionLandmarkKind }> {
  const empties = addedCells.filter((h) => state.tiles[hexKey(h)] === 'empty');
  if (empties.length === 0) return [];
  const take = Math.min(count, empties.length);
  const picked = withRng(state, (rng) => rng.sample(empties, take));
  const kinds: readonly ExpansionLandmarkKind[] = ['plateau', 'vein', 'ancient_prism'];
  const out: Array<{ coord: HexCoord; kind: ExpansionLandmarkKind }> = [];

  if (!state.terrain) state.terrain = {};
  if (!state.elevation) state.elevation = {};

  picked.forEach((coord, i) => {
    const kind = kinds[i % kinds.length]!;
    const k = hexKey(coord);
    if (kind === 'plateau') {
      state.tiles[k] = 'plateau';
      state.elevation![k] = 1;
    } else if (kind === 'vein') {
      state.terrain![k] = 'vein';
    } else {
      state.tiles[k] = 'ancient_prism';
    }
    out.push({ coord, kind });
  });
  return out;
}
