import { dispatchCommand, getMaxElementSockets } from '../../../src/core/simulation';
import { applyTerraformCardsFromHand, type SchoolBotStrategy } from './base';

/**
 * 折光稜鏡師 (Prism Lens) initial bot strategy (PR-A compile-safe + functional baseline;
 * PR-C will add full beam-bounce rotation search and N=200 tuning).
 */
export const prismLensStrategy: SchoolBotStrategy = {
  schoolId: 'prism_lens',

  scoreCandidateHex(_state, _coord, baseScore) {
    return baseScore;
  },

  scoreBuildCandidate(state, candidateIndex, baseScore) {
    const c = state.candidates[candidateIndex];
    if (!c) return baseScore;
    // Prefer blue primaries to avoid the 75% non-blue main-tower tradeoff
    return c.color === 'blue' ? baseScore + 45 : baseScore;
  },

  shouldSocket(state, candidateIndex, socketTarget, mergedTier, overcharge) {
    const c = state.candidates[candidateIndex];
    if (!socketTarget || state.towers.length < 2) return false;
    // Socket non-blue gems eagerly into blue towers (no penalty + unlocks refraction)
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
    // Equip spare gems from bag onto blue towers first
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
    return res;
  },
};
