import { dispatchCommand } from '../../../src/core/simulation';
import { applyTerraformCardsFromHand, type SchoolBotStrategy } from './base';

/**
 * 萬象刻紋師 (Plan B Sculptor) bot strategy:
 * - Builds normal gem towers alongside high-frequency spatial slates.
 * - Picks bonus spatial slate choices whenever `pendingSculptorChoices` is offered.
 */
export const sculptorStrategy: SchoolBotStrategy = {
  schoolId: 'sculptor',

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
    if (state.hp <= Math.floor(state.maxHp * 0.65) && !state.relics.includes('S2R-B01')) {
      return 'rest';
    }
    return 'salvage';
  },

  scoreShrineCard(state, card) {
    if (card.kind === 'checkpoint' && state.map.checkpoints.length < 3) return 95;
    if (card.slateId === 'slate_vortex' || card.slateId === 'slate_repulse') return 92;
    if (card.slateId === 'slate_bend' || card.slateId === 'slate_stasis') return 88;
    if (card.kind === 'slate') return 82;
    return 40;
  },

  runPrepActions(ctx) {
    const { state } = ctx;
    if (state.spire?.pendingSculptorChoices && state.spire.pendingSculptorChoices.length > 0) {
      const choices = state.spire.pendingSculptorChoices;
      let bestIdx = 0;
      let bestScore = -1;
      for (let i = 0; i < choices.length; i++) {
        const s = this.scoreShrineCard(state, choices[i]!);
        if (s > bestScore) {
          bestScore = s;
          bestIdx = i;
        }
      }
      dispatchCommand(state, { type: 'PICK_SCULPTOR_CARD', choiceIndex: bestIdx });
    }
    return applyTerraformCardsFromHand(ctx, false);
  },
};
