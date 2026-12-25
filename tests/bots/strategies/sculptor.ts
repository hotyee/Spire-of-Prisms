import { hexDirectionIndex, hexKey, hexNeighbors } from '../../../src/core/hex';
import {
  canMoveSlate,
  dispatchCommand,
  isAltarSlate,
  isPathSlate,
} from '../../../src/core/simulation';
import { isPureMonoColorTower } from '../../../src/core/state';
import type { HexCoord, RunicSlateId } from '../../../src/core/types';
import {
  applyTerraformCardsFromHand,
  chooseBestAltarSlateCoord,
  chooseBestPathSlateCoord,
  equipGemBagSmart,
  type SchoolBotStrategy,
} from './base';

function isMisplacedSlate(
  state: Parameters<typeof canMoveSlate>[0],
  coord: HexCoord,
  slateId: RunicSlateId,
): boolean {
  const k = hexKey(coord);
  if (isPathSlate(slateId)) {
    const idx = state.path.findIndex((p) => p.q === coord.q && p.r === coord.r);
    if (idx <= 0 || idx >= state.path.length - 1) return true;
    if (slateId === 'slate_bend') {
      const prev = state.path[idx - 1]!;
      const next = state.path[idx + 1]!;
      if (hexDirectionIndex(prev, coord) === hexDirectionIndex(coord, next)) return true;
    }
    return false;
  }
  if (isAltarSlate(slateId)) {
    const tower = state.towers.find((t) => hexKey(t.coord) === k);
    if (!tower) return true;
    if (slateId === 'slate_solo') {
      const hasAdjTower = hexNeighbors(coord).some((n) => state.tiles[hexKey(n)] === 'tower');
      if (hasAdjTower) return true;
    }
    if (slateId === 'slate_purity' && !isPureMonoColorTower(tower)) {
      return true;
    }
    return false;
  }
  return false;
}

/**
 * 萬象刻紋師 (Plan B Sculptor) bot strategy:
 * - Builds normal gem towers alongside high-frequency spatial slates.
 * - Picks bonus spatial slate choices whenever `pendingSculptorChoices` is offered.
 * - Uses free `MOVE_SLATE` to rescue off-path or suboptimal slates each floor (max 3 moves).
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
    let score = 40;
    if (card.slateId === 'slate_vortex' || card.slateId === 'slate_repulse') score = 92;
    else if (card.slateId === 'slate_bend' || card.slateId === 'slate_stasis') score = 88;
    else if (card.kind === 'slate') score = 82;

    if (card.slateId && state.relics.includes('S2R-S03')) {
      const placedIds = new Set(Object.values(state.slates ?? {}));
      if (!placedIds.has(card.slateId)) {
        score += 12;
      }
    }
    return score;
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
    const result = applyTerraformCardsFromHand(ctx, false);
    equipGemBagSmart(state);

    // Deterministic free relocation pass (max 3 MOVE_SLATE per floor)
    if (state.slates) {
      let moves = 0;
      const slateEntries = Object.entries(state.slates).sort(([a], [b]) => a.localeCompare(b));
      for (const [k, slateId] of slateEntries) {
        if (moves >= 3) break;
        const [qStr, rStr] = k.split(',');
        const from: HexCoord = { q: Number(qStr), r: Number(rStr) };
        if (!isMisplacedSlate(state, from, slateId)) continue;
        const dest = isPathSlate(slateId)
          ? chooseBestPathSlateCoord(state, slateId, (h) => canMoveSlate(state, from, h).valid)
          : isAltarSlate(slateId)
            ? chooseBestAltarSlateCoord(state, slateId, (h) => canMoveSlate(state, from, h).valid)
            : null;
        if (dest && hexKey(dest) !== k && dispatchCommand(state, { type: 'MOVE_SLATE', from, to: dest })) {
          moves++;
        }
      }
    }

    return result;
  },
};
