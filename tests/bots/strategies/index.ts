import type { SchoolId } from '../../../src/core/types';
import type { SchoolBotStrategy } from './base';
import { emberMortarStrategy } from './ember-mortar';
import { prismLensStrategy } from './prism-lens';
import { prismWeaverStrategy } from './prism-weaver';
import { sculptorStrategy } from './sculptor';
import { tinkerStrategy } from './tinker';
import { voltConductorStrategy } from './volt-conductor';

export type { BotDecisionContext, SchoolBotStrategy } from './base';
export { applyTerraformCardsFromHand, chooseBestTerraformCoord } from './base';

const STRATEGIES: Record<SchoolId, SchoolBotStrategy> = {
  tinker: tinkerStrategy,
  ember_mortar: emberMortarStrategy,
  volt_conductor: voltConductorStrategy,
  prism_lens: prismLensStrategy,
  prism_weaver: prismWeaverStrategy,
  sculptor: sculptorStrategy,
};

export function getBotStrategyForSchool(schoolId?: SchoolId): SchoolBotStrategy {
  if (!schoolId) return STRATEGIES.tinker;
  return STRATEGIES[schoolId] ?? STRATEGIES.tinker;
}
