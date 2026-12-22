import { hexDistance, hexKey, hexNeighbors } from '../../../src/core/hex';
import {
  canPlaceTerraformCard,
  dispatchCommand,
  isAltarSlate,
  isPathSlate,
  mirrorSpireCoord,
  getSpireCenter,
  getValidMirrorTarget,
} from '../../../src/core/simulation';
import type { GameState, HexCoord, SchoolId, SpireCampfireChoice, TerraformCard, Tower } from '../../../src/core/types';

export interface BotDecisionContext {
  state: GameState;
  seed: number;
  triedCardUids: Set<string>;
}

export interface SchoolBotStrategy {
  readonly schoolId: SchoolId;
  /** Optional bonus/penalty for placing a candidate gem on `coord`. */
  scoreCandidateHex(state: GameState, coord: HexCoord, baseScore: number): number;
  /** Optional bonus/penalty for selecting candidate index `i` to build or socket. */
  scoreBuildCandidate(state: GameState, candidateIndex: number, baseScore: number): number;
  /** Whether the bot should socket the chosen candidate instead of building a new tower. */
  shouldSocket(
    state: GameState,
    candidateIndex: number,
    socketTarget: Tower | undefined,
    mergedTier: number,
    overcharge: number,
  ): boolean;
  /** Whether the bot should melt the 4 unused candidates for gold instead of placing walls. */
  shouldMeltUnused(state: GameState): boolean;
  /** Campfire 4-pick-1 decision tailored to the school. */
  chooseCampfireChoice(state: GameState): SpireCampfireChoice;
  /** Shrine 3-pick-1 card scoring tailored to the school. */
  scoreShrineCard(state: GameState, card: TerraformCard): number;
  /** School-specific actions executed during `PREP` (e.g., bag equipping, sculptor drafts, terrain core). */
  runPrepActions(ctx: BotDecisionContext): { cardsApplied: number; slatesPlaced: number; checkpointsPlaced: number };
}

/** Shared helper: count existing non-echo towers within 1 hex ring of `coord`. */
export function countAdjacentTowers(state: GameState, coord: HexCoord): number {
  let count = 0;
  for (const t of state.towers) {
    if (hexDistance(t.coord, coord) === 1) count++;
  }
  return count;
}

/** Shared helper: check if `coord` lies off the Mirror symmetry axis and can legally project an echo. */
export function canProjectMirrorEcho(state: GameState, coord: HexCoord): boolean {
  const center = getSpireCenter();
  if (coord.q === center.q) return false;
  const reflected = mirrorSpireCoord(coord, center);
  return getValidMirrorTarget(state, reflected) !== null;
}

/** Shared helper: check if `coord` touches a complementary elemental terrain (enables terrain fusion). */
export function hasAdjacentFusionPartner(state: GameState, coord: HexCoord, kind: TerraformCard['kind']): boolean {
  if (kind !== 'lava' && kind !== 'mire') return false;
  const partner = kind === 'lava' ? 'mire' : 'lava';
  for (const n of hexNeighbors(coord)) {
    if (state.terrain?.[hexKey(n)] === partner) return true;
  }
  return false;
}

/** Shared helper: pick the highest-value valid hex for a terraform card. */
export function chooseBestTerraformCoord(
  state: GameState,
  card: TerraformCard,
  preferFusion = false,
): HexCoord | null {
  const path = state.path;
  if (card.kind === 'checkpoint') {
    let best: HexCoord | null = null;
    for (let i = Math.floor(path.length * 0.25); i < Math.floor(path.length * 0.8); i++) {
      const h = path[i];
      if (!h) continue;
      if (canPlaceTerraformCard(state, card.uid, h).valid) {
        best = h;
        break;
      }
    }
    return best;
  }

  if (card.kind === 'slate' && card.slateId && isPathSlate(card.slateId)) {
    for (let i = 1; i < path.length - 1; i++) {
      const h = path[i]!;
      if (canPlaceTerraformCard(state, card.uid, h).valid) return h;
    }
    return null;
  }

  if (card.kind === 'slate' && card.slateId && isAltarSlate(card.slateId)) {
    if (state.schoolId === 'sculptor' || state.towers.length === 0) {
      let bestHex: HexCoord | null = null;
      let bestScore = -1;
      for (const [k, tile] of Object.entries(state.tiles)) {
        if (tile !== 'empty' || state.terrain[k] || state.slates?.[k]) continue;
        const [qStr, rStr] = k.split(',');
        const h = { q: Number(qStr), r: Number(rStr) };
        if (!canPlaceTerraformCard(state, card.uid, h).valid) continue;
        let score = 0;
        for (const n of hexNeighbors(h)) {
          const nk = hexKey(n);
          if (state.fusedTerrain?.[nk]) score += 4;
          else if (state.terrain[nk] === 'lava' || state.terrain[nk] === 'mire') score += 3;
          else if (state.slates?.[nk]) score += 2;
        }
        if (score > bestScore) {
          bestScore = score;
          bestHex = h;
        }
      }
      return bestScore > 0 ? bestHex : null;
    }
    for (const t of state.towers) {
      if (canPlaceTerraformCard(state, card.uid, t.coord).valid) return t.coord;
    }
    return null;
  }

  if (card.kind === 'lava' || card.kind === 'mire') {
    let bestFusion: HexCoord | null = null;
    let firstValid: HexCoord | null = null;
    for (let i = 1; i < path.length - 1; i++) {
      const h = path[i]!;
      if (!canPlaceTerraformCard(state, card.uid, h).valid) continue;
      if (!firstValid) firstValid = h;
      if (preferFusion && hasAdjacentFusionPartner(state, h, card.kind)) {
        bestFusion = h;
        break;
      }
    }
    return bestFusion ?? firstValid;
  }

  if (card.kind === 'plateau' || card.kind === 'vein' || card.kind === 'ancient_prism') {
    const pathSet = new Set(path.map(hexKey));
    for (const [k, tile] of Object.entries(state.tiles)) {
      if (tile !== 'empty') continue;
      const [qStr, rStr] = k.split(',');
      const h = { q: Number(qStr), r: Number(rStr) };
      if (!canPlaceTerraformCard(state, card.uid, h).valid) continue;
      const nearPath = hexNeighbors(h).some((n) => pathSet.has(hexKey(n)));
      if (nearPath) return h;
    }
  }

  return null;
}

/** Shared helper: apply all unattempted terraform hand cards immediately. */
export function applyTerraformCardsFromHand(
  ctx: BotDecisionContext,
  preferFusion = false,
): { cardsApplied: number; slatesPlaced: number; checkpointsPlaced: number } {
  let cardsApplied = 0;
  let slatesPlaced = 0;
  let checkpointsPlaced = 0;
  const sp = ctx.state.spire;
  if (!sp || sp.terraformHand.length === 0) {
    return { cardsApplied, slatesPlaced, checkpointsPlaced };
  }
  for (const card of [...sp.terraformHand]) {
    if (ctx.triedCardUids.has(card.uid)) continue;
    ctx.triedCardUids.add(card.uid);
    const coord = chooseBestTerraformCoord(ctx.state, card, preferFusion);
    if (!coord) continue;
    if (dispatchCommand(ctx.state, { type: 'APPLY_TERRAFORM_CARD', cardUid: card.uid, coord })) {
      cardsApplied++;
      if (card.kind === 'slate') slatesPlaced++;
      if (card.kind === 'checkpoint') checkpointsPlaced++;
    }
  }
  return { cardsApplied, slatesPlaced, checkpointsPlaced };
}
