import { dispatchCommand, getMaxElementSockets } from '../../../src/core/simulation';
import { applyTerraformCardsFromHand, countAdjacentTowers, type SchoolBotStrategy } from './base';

/**
 * 折光調色師 (Prism Weaver) bot strategy:
 * - Immediately equips starting/spare cross-color support gems from `gemBag` to remove the -20% pure penalty
 *   and activate the 1-ring refraction aura (+18% DMG / +10% haste).
 * - Clusters placements adjacent (dist === 1) to existing towers to maximize aura overlap.
 * - Prioritizes cross-color socketing onto pure single-color towers before building redundant towers.
 */
export const prismWeaverStrategy: SchoolBotStrategy = {
  schoolId: 'prism_weaver',

  scoreCandidateHex(state, coord, baseScore) {
    const adj = countAdjacentTowers(state, coord);
    return baseScore + Math.min(3, adj) * 2.5;
  },

  scoreBuildCandidate(state, candidateIndex, baseScore) {
    const c = state.candidates[candidateIndex];
    if (!c) return baseScore;
    const adj = countAdjacentTowers(state, c.coord);
    const hasPureTowerOfDiffColor = state.towers.some(
      (t) =>
        t.color !== c.color &&
        t.elementSockets.every((s) => s.color === t.color) &&
        t.elementSockets.length < getMaxElementSockets(t.tier),
    );
    return baseScore + Math.min(3, adj) * 18 + (hasPureTowerOfDiffColor ? 25 : 0);
  },

  shouldSocket(state, candidateIndex, socketTarget, mergedTier, overcharge) {
    if (!socketTarget || overcharge > 0) return false;
    const c = state.candidates[candidateIndex];
    if (!c) return false;
    const isTargetPure = socketTarget.elementSockets.every((s) => s.color === socketTarget.color);
    const addsNewColor =
      c.color !== socketTarget.color && !socketTarget.elementSockets.some((s) => s.color === c.color);

    // Always prioritize turning a pure tower into a mixed-color refraction tower!
    if (isTargetPure && addsNewColor) return true;
    // Also prefer socketing when it completes a 2- or 3-color mix
    if (addsNewColor && state.towers.length >= 2) return true;

    return state.towers.length >= 5 && mergedTier <= socketTarget.tier;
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
    if (card.kind === 'ancient_prism' || card.kind === 'vein') return 70;
    return 45;
  },

  runPrepActions(ctx) {
    const { state } = ctx;
    // Equip spare cross-color gems from bag onto pure towers first, then any open slot
    if (state.gemBag.length > 0 && state.towers.length > 0) {
      for (let bagIdx = state.gemBag.length - 1; bagIdx >= 0; bagIdx--) {
        const gem = state.gemBag[bagIdx];
        if (!gem) continue;
        const pureCrossTarget = state.towers.find(
          (t) =>
            !t.isMirrorEcho &&
            t.color !== gem.color &&
            t.elementSockets.length < getMaxElementSockets(t.tier) &&
            t.elementSockets.every((s) => s.color === t.color),
        );
        const crossTarget =
          pureCrossTarget ??
          state.towers.find(
            (t) =>
              !t.isMirrorEcho &&
              t.color !== gem.color &&
              t.elementSockets.length < getMaxElementSockets(t.tier) &&
              !t.elementSockets.some((s) => s.color === gem.color),
          );
        if (crossTarget) {
          dispatchCommand(state, {
            type: 'EQUIP_ELEMENT_SOCKET',
            towerId: crossTarget.id,
            bagIndex: bagIdx,
          });
        }
      }
    }
    return applyTerraformCardsFromHand(ctx, false);
  },
};
