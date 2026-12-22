import { castHexRay, hexKey } from '../../../src/core/hex';
import { dispatchCommand, getMaxElementSockets } from '../../../src/core/simulation';
import type { GameState, HexCoord } from '../../../src/core/types';
import { applyTerraformCardsFromHand, type SchoolBotStrategy } from './base';

function parseHexKey(key: string): HexCoord {
  const [q, r] = key.split(',').map(Number);
  return { q: q!, r: r! };
}

/** Rotate each restored ancient_prism to maximize path hits + prism chaining along its 60° outgoing ray. */
function optimizePrismOrientations(state: GameState): void {
  if (state.restoredPrisms.length === 0) return;
  const pathSet = new Set(state.path.map(hexKey));
  for (const pk of state.restoredPrisms) {
    if (state.tiles[pk] !== 'ancient_prism') continue;
    const coord = parseHexKey(pk);
    let bestDir = state.prismDirs?.[pk] ?? 0;
    let bestScore = -1;
    for (let dir = 0; dir < 6; dir++) {
      const ray = castHexRay(coord, dir, 6, state.tiles, state.map.cols, state.map.rows, true);
      let pathHits = 0;
      for (const h of ray.hexes) {
        if (pathSet.has(hexKey(h))) pathHits++;
      }
      const chainsPrism =
        ray.hitPrismHex !== null && state.restoredPrisms.includes(hexKey(ray.hitPrismHex)) ? 1 : 0;
      const chasmBonus = ray.piercedChasm ? 1.5 : 0;
      const score = pathHits * 10 + chainsPrism * 18 + chasmBonus;
      if (score > bestScore) {
        bestScore = score;
        bestDir = dir;
      }
    }
    if (state.prismDirs?.[pk] !== bestDir) {
      dispatchCommand(state, { type: 'ROTATE_PRISM', coord, dir: bestDir });
    }
  }
}

/** Returns true if `coord` shares a 60° axial line with any restored ancient_prism. */
function alignsWithPrism(state: GameState, coord: HexCoord): boolean {
  for (const pk of state.restoredPrisms) {
    const p = parseHexKey(pk);
    if (coord.q === p.q || coord.r === p.r || coord.q + coord.r === p.q + p.r) {
      return true;
    }
  }
  return false;
}

/**
 * 折光稜鏡師 (Prism Lens) bot strategy (PR-C):
 * - Strongly prefers blue primary towers and eagerly sockets red/yellow into blue towers.
 * - Aligns builds along 60° axes of restored ancient prisms.
 * - Rotates every restored prism during PREP to maximize path coverage & multi-bounce chains.
 */
export const prismLensStrategy: SchoolBotStrategy = {
  schoolId: 'prism_lens',

  scoreCandidateHex(state, coord, baseScore) {
    return alignsWithPrism(state, coord) ? baseScore + 4 : baseScore;
  },

  scoreBuildCandidate(state, candidateIndex, baseScore) {
    const c = state.candidates[candidateIndex];
    if (!c) return baseScore;
    return c.color === 'blue' ? baseScore + 55 : baseScore;
  },

  shouldSocket(state, candidateIndex, socketTarget, mergedTier, overcharge) {
    const c = state.candidates[candidateIndex];
    if (!socketTarget || state.towers.length < 2) return false;
    if (c && c.color !== 'blue' && socketTarget.color === 'blue') {
      return socketTarget.elementSockets.length < getMaxElementSockets(socketTarget.tier);
    }
    return overcharge === 0 && (state.towers.length >= 6 || mergedTier <= socketTarget.tier);
  },

  shouldMeltUnused(state) {
    const wallCount = Object.values(state.tiles).filter((t) => t === 'wall').length;
    return wallCount >= 16;
  },

  chooseCampfireChoice(state) {
    if (state.hp <= Math.floor(state.maxHp * 0.6) && !state.relics.includes('S2R-B01')) {
      return 'rest';
    }
    if (state.poolLevel < 4) return 'upgrade_pool';
    return 'salvage';
  },

  scoreShrineCard(state, card) {
    if (card.kind === 'ancient_prism') return 95;
    if (card.kind === 'slate') return 80;
    if (card.kind === 'checkpoint' && state.map.checkpoints.length < 2) return 75;
    if (card.kind === 'chasm' || card.kind === 'plateau' || card.kind === 'vein') return 65;
    return 35;
  },

  runPrepActions(ctx) {
    const res = applyTerraformCardsFromHand(ctx, false);
    const { state } = ctx;
    for (let bagIdx = state.gemBag.length - 1; bagIdx >= 0; bagIdx--) {
      const gem = state.gemBag[bagIdx];
      if (!gem) continue;
      const target =
        state.towers.find(
          (t) => t.color === 'blue' && t.elementSockets.length < getMaxElementSockets(t.tier),
        ) ??
        state.towers.find((t) => t.elementSockets.length < getMaxElementSockets(t.tier));
      if (target) {
        dispatchCommand(state, {
          type: 'EQUIP_ELEMENT_SOCKET',
          towerId: target.id,
          bagIndex: bagIdx,
        });
      }
    }
    optimizePrismOrientations(state);
    return res;
  },
};
