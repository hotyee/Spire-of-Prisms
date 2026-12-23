import { dispatchCommand, getMaxElementSockets } from '../../../src/core/simulation';
import { applyTerraformCardsFromHand, type SchoolBotStrategy } from './base';

/**
 * 雷脈導師 (Volt Conductor) bot strategy:
 * - Strongly prefers yellow primary towers and eagerly sockets red/blue into yellow towers.
 * - Prioritizes arc_pylon cards to relay and amplify chain lightning across the maze.
 */
export const voltConductorStrategy: SchoolBotStrategy = {
  schoolId: 'volt_conductor',

  scoreCandidateHex(_state, _coord, baseScore) {
    return baseScore;
  },

  scoreBuildCandidate(state, candidateIndex, baseScore) {
    const c = state.candidates[candidateIndex];
    if (!c) return baseScore;
    return c.color === 'yellow' ? baseScore + 55 : baseScore;
  },

  shouldSocket(state, candidateIndex, socketTarget, mergedTier, overcharge) {
    const c = state.candidates[candidateIndex];
    if (!socketTarget || state.towers.length < 2) return false;
    if (c && c.color !== 'yellow' && socketTarget.color === 'yellow') {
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
    if (card.kind === 'arc_pylon') return 95;
    if (card.kind === 'slate') return 80;
    if (card.kind === 'checkpoint' && state.map.checkpoints.length < 2) return 75;
    if (card.kind === 'plateau' || card.kind === 'vein' || card.kind === 'mire') return 65;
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
          (t) => t.color === 'yellow' && t.elementSockets.length < getMaxElementSockets(t.tier),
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
    return res;
  },
};
