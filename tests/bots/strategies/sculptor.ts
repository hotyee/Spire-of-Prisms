import { hexKey, hexNeighbors } from '../../../src/core/hex';
import { dispatchCommand, previewSculptorWall } from '../../../src/core/simulation';
import { applyTerraformCardsFromHand, type SchoolBotStrategy } from './base';

/**
 * 萬象刻紋師 (Sculptor) bot strategy:
 * - Zero-gem school: relies on terrain fusion (`lava + mire`), checkpoints (resonance stacks),
 *   slates, and Terrain Core upgrades.
 * - Immediately applies drafted terraform cards during `PREP` instead of letting them sit idle.
 */
export const sculptorStrategy: SchoolBotStrategy = {
  schoolId: 'sculptor',

  scoreCandidateHex(_state, _coord, baseScore) {
    return baseScore;
  },

  scoreBuildCandidate(_state, _candidateIndex, baseScore) {
    return baseScore;
  },

  shouldSocket() {
    return false;
  },

  shouldMeltUnused() {
    return false;
  },

  chooseCampfireChoice(state) {
    if (state.hp <= Math.floor(state.maxHp * 0.65) && !state.relics.includes('S2R-B01')) {
      return 'rest';
    }
    if ((state.spire?.terraformHand.length ?? 0) > 0) return 'upgrade';
    return 'salvage';
  },

  scoreShrineCard(state, card) {
    if (card.kind === 'checkpoint' && state.map.checkpoints.length < 3) return 100;
    if (card.kind === 'lava' || card.kind === 'mire') {
      const hasPartner = Object.values(state.terrain ?? {}).some((t) =>
        card.kind === 'lava' ? t === 'mire' : t === 'lava',
      );
      return hasPartner ? 95 : 80;
    }
    if (card.kind === 'slate') return 85;
    return 40;
  },

  runPrepActions(ctx) {
    const { state } = ctx;
    // 1. Pick Sculptor 3-pick-1 card prioritizing fusion partner > checkpoint > lava > slate > mire
    if (state.spire?.pendingSculptorChoices && state.spire.pendingSculptorChoices.length > 0) {
      const choices = state.spire.pendingSculptorChoices;
      const existingTerrains = new Set(Object.values(state.terrain ?? {}));
      const pathKeys = new Set(state.path.map(hexKey));
      let bestIdx = 0;
      let bestScore = -1;
      for (let i = 0; i < choices.length; i++) {
        const c = choices[i]!;
        let score = 20;
        if (c.kind === 'checkpoint' && state.map.checkpoints.length < 3) score = 95;
        else if (c.kind === 'lava') score = existingTerrains.has('mire') ? 100 : 85;
        else if (c.kind === 'mire') score = existingTerrains.has('lava') ? 100 : 75;
        else if (c.kind === 'slate') score = 80;
        else if (c.kind === 'plateau' || c.kind === 'chasm') score = pathKeys.size < 18 ? 60 : 30;
        if (score > bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      }
      dispatchCommand(state, { type: 'PICK_SCULPTOR_CARD', choiceIndex: bestIdx });
    }

    // 2. Place free maze walls to lengthen the path (maximizing deltaSteps)
    while ((state.spire?.sculptorWallsRemaining ?? 0) > 0) {
      let bestCoord: { q: number; r: number } | null = null;
      let bestDelta = -1;
      for (const h of state.path.slice(1, -1)) {
        const prev = previewSculptorWall(state, h);
        if (prev.valid && prev.deltaSteps > bestDelta) {
          bestDelta = prev.deltaSteps;
          bestCoord = h;
        }
      }
      if (!bestCoord || bestDelta <= 0) break;
      if (!dispatchCommand(state, { type: 'PLACE_SCULPTOR_WALL', coord: bestCoord })) break;
    }

    // 3. Immediately apply all terraform cards in hand (preferring adjacent fusion!)
    const applied = applyTerraformCardsFromHand(ctx, true);

    // 3. Upgrade Terrain Core whenever affordable
    dispatchCommand(state, { type: 'UPGRADE_TERRAIN_CORE' });

    // 4. Upgrade checkpoints that sit on high-traffic segments
    if (state.gold >= 60 && state.map.checkpoints.length > 0) {
      for (const cp of state.map.checkpoints) {
        const lvl = state.checkpointLevels?.[hexKey(cp)] ?? 1;
        if (lvl < 3) {
          const nearHaz = hexNeighbors(cp).some((n) => Boolean(state.terrain?.[hexKey(n)]));
          if (nearHaz || state.gold >= 90) {
            dispatchCommand(state, { type: 'UPGRADE_CHECKPOINT', coord: cp });
            break;
          }
        }
      }
    }

    return applied;
  },
};
