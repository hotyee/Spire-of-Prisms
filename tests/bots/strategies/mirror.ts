import { hexKey } from '../../../src/core/hex';
import { getSpireCenter, getTowerCoveragePreview, mirrorSpireCoord } from '../../../src/core/simulation';
import { applyTerraformCardsFromHand, canProjectMirrorEcho, type SchoolBotStrategy } from './base';

/**
 * 鏡像對稱師 (Mirror) bot strategy:
 * - Strongly prefers off-axis placements where the reflected echo cell is open & non-blocking.
 * - Evaluates combined owner + echo path coverage when selecting which candidate to build.
 */
export const mirrorStrategy: SchoolBotStrategy = {
  schoolId: 'mirror',

  scoreCandidateHex(state, coord, baseScore) {
    return canProjectMirrorEcho(state, coord) ? baseScore + 3.5 : baseScore - 1.0;
  },

  scoreBuildCandidate(state, candidateIndex, baseScore) {
    const c = state.candidates[candidateIndex];
    if (!c) return baseScore;
    if (!canProjectMirrorEcho(state, c.coord)) return baseScore - 25;

    const reflected = mirrorSpireCoord(c.coord, getSpireCenter());
    const pathSet = new Set(state.path.map(hexKey));
    const echoCov = getTowerCoveragePreview(state, reflected, c.color, c.tier, null, null, [], 0);
    let echoHits = 0;
    for (const h of echoCov.hexes) {
      if (pathSet.has(hexKey(h))) echoHits++;
    }
    return baseScore + 35 + Math.min(10, echoHits) * 5;
  },

  shouldSocket(state, _candidateIndex, socketTarget, mergedTier, overcharge) {
    const ownerCount = state.towers.filter((t) => !t.isMirrorEcho).length;
    return (
      socketTarget !== undefined &&
      !socketTarget.isMirrorEcho &&
      ownerCount >= 3 &&
      overcharge === 0 &&
      (ownerCount >= 5 || mergedTier <= socketTarget.tier)
    );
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
    if (card.kind === 'slate') return 85;
    if (card.kind === 'checkpoint' && state.map.checkpoints.length < 2) return 80;
    if (card.kind === 'plateau' || card.kind === 'vein') return 65;
    return 40;
  },

  runPrepActions(ctx) {
    return applyTerraformCardsFromHand(ctx, false);
  },
};
