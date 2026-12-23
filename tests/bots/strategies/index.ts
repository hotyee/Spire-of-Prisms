import type { SchoolId } from '../../../src/core/types';
import type { SchoolBotStrategy } from './base';
import { prismLensStrategy } from './prism-lens';
import { prismWeaverStrategy } from './prism-weaver';
import { sculptorStrategy } from './sculptor';
import { tinkerStrategy } from './tinker';

export type { BotDecisionContext, SchoolBotStrategy } from './base';
export { applyTerraformCardsFromHand, chooseBestTerraformCoord } from './base';

const STRATEGIES: Record<SchoolId, SchoolBotStrategy> = {
  tinker: tinkerStrategy,
  ember_mortar: tinkerStrategy,
  volt_conductor: tinkerStrategy,
  prism_lens: prismLensStrategy,
  prism_weaver: prismWeaverStrategy,
  sculptor: sculptorStrategy,
};

export function getBotStrategyForSchool(schoolId?: SchoolId): SchoolBotStrategy {
  if (!schoolId) return STRATEGIES.tinker;
  return STRATEGIES[schoolId] ?? STRATEGIES.tinker;
}
