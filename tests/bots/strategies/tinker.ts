import { applyTerraformCardsFromHand, type SchoolBotStrategy } from './base';

/**
 * 原典修補匠 (Tinker) baseline bot strategy:
 * - Steady synthesis ladder, maze lengthening, smart melt when wall count is healthy.
 * - Campfire prioritizes healing at low HP, then pool upgrades, then salvage.
 */
export const tinkerStrategy: SchoolBotStrategy = {
  schoolId: 'tinker',

  scoreCandidateHex(_state, _coord, baseScore) {
    return baseScore;
  },

  scoreBuildCandidate(_state, _candidateIndex, baseScore) {
    return baseScore;
  },

  shouldSocket(state, _candidateIndex, socketTarget, mergedTier, overcharge) {
    return (
      socketTarget !== undefined &&
      state.towers.length >= 3 &&
      overcharge === 0 &&
      (state.towers.length >= 6 || mergedTier <= socketTarget.tier)
    );
  },

  shouldMeltUnused(state) {
    const wallCount = Object.values(state.tiles).filter((t) => t === 'wall').length;
    return wallCount >= 18;
  },

  chooseCampfireChoice(state) {
    if (state.hp <= Math.floor(state.maxHp * 0.6) && !state.relics.includes('S2R-B01')) {
      return 'rest';
    }
    if (state.poolLevel < 4) return 'upgrade_pool';
    return 'salvage';
  },

  scoreShrineCard(state, card) {
    if (card.kind === 'checkpoint' && state.map.checkpoints.length < 2) return 90;
    if (card.kind === 'slate') return 75;
    if (card.kind === 'plateau' || card.kind === 'vein' || card.kind === 'ancient_prism') return 65;
    if (card.kind === 'lava' || card.kind === 'mire') return 50;
    return 10;
  },

  runPrepActions(ctx) {
    return applyTerraformCardsFromHand(ctx, false);
  },
};
