import { describe, expect, it } from 'vitest';
import {
  createSpireRunState,
  createTerraformCard,
  drawSculptorCardChoices,
  generateTerraformChoices,
} from '../../src/core/simulation';

function createSculptorPrepState(seed = 101) {
  const state = createSpireRunState(seed, { schoolId: 'sculptor' });
  state.phase = 'PREP';
  drawSculptorCardChoices(state, 3);
  return state;
}

describe('Sculptor Plan B: unified spatial slates & tower building', () => {
  it('drafts only spatial slates and allows all 11 slates for Sculptor', () => {
    const state = createSculptorPrepState(2026);
    for (let i = 0; i < 40; i++) {
      const choices = generateTerraformChoices(state, 3);
      expect(choices).toHaveLength(3);
      for (const c of choices) {
        expect(c.kind).toBe('slate');
      }
    }
    expect(createTerraformCard(state, 'slate', { slateId: 'slate_sniper' }).slateId).toBe('slate_sniper');
    expect(createTerraformCard(state, 'slate', { slateId: 'slate_purity' }).slateId).toBe('slate_purity');
  });
});
