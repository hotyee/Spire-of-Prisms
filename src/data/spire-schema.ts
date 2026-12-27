import { z } from 'zod';
import rawSpireData from './spire.json';
import type { RunicSlateId, TerraformCardKind } from '../core/types';

export const RunicSlateMetaSchema = z.object({
  id: z.enum([
    'slate_repulse',
    'slate_vortex',
    'slate_stasis',
    'slate_bend',
    'slate_alchemy',
    'slate_path_haste',
    'slate_sniper',
    'slate_solo',
    'slate_axis',
    'slate_purity',
    'slate_prism_amp',
  ]),
  category: z.enum(['path', 'altar']),
  name: z.string().min(1),
  badge: z.string().min(1),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  description: z.string().min(1),
});

export const TerrainCardMetaSchema = z.object({
  name: z.string().min(1),
  badge: z.string().min(1),
  description: z.string().min(1),
  charges: z.number().int().positive(),
});

export const SpireShapeRuleSchema = z.object({
  kind: z.enum(['ring', 'wing', 'long_axis', 'waist']),
  dir: z.enum(['NW', 'NE', 'E', 'SE', 'SW', 'W']).optional(),
});

export const SpireExpansionShapeSchema = z.object({
  id: z.enum(['ring', 'wing_nw', 'wing_ne', 'wing_e', 'wing_se', 'wing_sw', 'wing_w', 'long_axis', 'waist']),
  name: z.string().min(1),
  tag: z.enum(['path', 'space', 'uniform']),
  description: z.string().min(1),
  rule: SpireShapeRuleSchema,
});

export const Spire2PoolLevelSchema = z.object({
  level: z.number().int().positive(),
  upgradeCost: z.number().int().nonnegative(),
  odds: z
    .tuple([
      z.number().nonnegative(),
      z.number().nonnegative(),
      z.number().nonnegative(),
      z.number().nonnegative(),
      z.number().nonnegative(),
    ])
    .refine((arr) => arr[0] + arr[1] + arr[2] + arr[3] + arr[4] === 100, {
      message: 'Spire 2.0 pool odds must sum to 100',
    }),
});

export const SpireWaveScalingSchema = z.object({
  baseHp: z.number().positive(),
  hpExp: z.number().gt(1),
  actHpMult: z.tuple([z.number().positive(), z.number().positive(), z.number().positive()]),
  combatHpMult: z.number().positive().optional(),
  eliteHpMult: z.number().positive(),
  bossHpMult: z.number().positive(),
  nonBossActHpMult: z.tuple([z.number().positive(), z.number().positive(), z.number().positive()]).optional(),
  nonBossCountBonus: z.tuple([z.number().int().nonnegative(), z.number().int().nonnegative(), z.number().int().nonnegative()]).optional(),
  nonBossIntervalMult: z.number().gt(0.4).lte(1.5).optional(),
});

export const Spire2EconomySchema = z.object({
  flawlessGold: z.number().int().nonnegative(),
  clearGoldBase: z.number().nonnegative(),
  clearGoldPerFloor: z.number().nonnegative(),
  clearGoldEliteBonus: z.number().int().nonnegative(),
  clearGoldBossBonus: z.number().int().nonnegative(),
  goldRewardBase: z.number().int().nonnegative(),
  goldRewardPerAct: z.number().int().nonnegative(),
});

export const SpireAscensionTuningSchema = z.object({
  a1HpMult: z.number().positive(),
  a6SpeedMult: z.number().positive(),
  a8BossArmorBonus: z.number().int().nonnegative(),
  a9ClearGoldMult: z.number().gt(0).lte(1),
  a10HpMult: z.number().positive(),
});

export const SpireEndlessConfigSchema = z.object({
  baseFloor: z.number().int().positive(),
  hpGrowthPerFloor: z.number().gt(1),
  armorPerFloor: z.number().int().nonnegative(),
  bossInterval: z.number().int().positive(),
  entryGoldBonus: z.number().int().nonnegative(),
  entryHealAmount: z.number().int().nonnegative(),
  clearGoldBase: z.number().int().nonnegative(),
  clearGoldPerFloor: z.number().int().nonnegative(),
  clearGoldBossBonus: z.number().int().nonnegative(),
});

export const SpireContractRiskSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  label: z.string().min(1),
  eligibleKinds: z.array(z.enum(['combat', 'elite'])).min(1),
  speedMult: z.number().positive(),
  hpMult: z.number().positive(),
  armorBonus: z.number().int().nonnegative(),
  extraAffix: z.boolean(),
});

export const SpireContractRewardSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  bonusGold: z.number().int().nonnegative(),
  bonusRerolls: z.number().int().nonnegative(),
  bonusSlate: z.number().int().nonnegative(),
  upgradeLowestTower: z.boolean(),
  healHp: z.number().int().nonnegative(),
  fallbackGold: z.number().int().nonnegative(),
});

export const SpireDataSchema = z.object({
  expansionShapes: z.array(SpireExpansionShapeSchema).length(9),
  runicSlates: z.record(z.string(), RunicSlateMetaSchema),
  terrainCards: z.object({
    ancient_prism: TerrainCardMetaSchema,
    ember_crucible: TerrainCardMetaSchema,
    arc_pylon: TerrainCardMetaSchema,
  }),
  spire2PoolLevels: z.array(Spire2PoolLevelSchema).length(3),
  waveScaling: SpireWaveScalingSchema,
  spire2Economy: Spire2EconomySchema,
  ascensionTuning: SpireAscensionTuningSchema,
  endless: SpireEndlessConfigSchema,
  contractRisks: z.array(SpireContractRiskSchema).min(1),
  contractRewards: z.array(SpireContractRewardSchema).min(1),
});

export type SpireExpansionShapeData = z.infer<typeof SpireExpansionShapeSchema>;
export type RunicSlateMetaData = z.infer<typeof RunicSlateMetaSchema>;
export type TerrainCardMetaData = z.infer<typeof TerrainCardMetaSchema>;
export type Spire2PoolLevelData = z.infer<typeof Spire2PoolLevelSchema>;
export type SpireWaveScalingData = z.infer<typeof SpireWaveScalingSchema>;
export type Spire2EconomyData = z.infer<typeof Spire2EconomySchema>;
export type SpireAscensionTuningData = z.infer<typeof SpireAscensionTuningSchema>;
export type SpireEndlessConfigData = z.infer<typeof SpireEndlessConfigSchema>;
export type SpireContractRiskData = z.infer<typeof SpireContractRiskSchema>;
export type SpireContractRewardData = z.infer<typeof SpireContractRewardSchema>;

export interface ValidatedSpireData {
  expansionShapes: SpireExpansionShapeData[];
  runicSlates: Record<RunicSlateId, RunicSlateMetaData>;
  terrainCards: Record<Exclude<TerraformCardKind, 'checkpoint' | 'slate'>, TerrainCardMetaData>;
  spire2PoolLevels: Spire2PoolLevelData[];
  waveScaling: SpireWaveScalingData;
  spire2Economy: Spire2EconomyData;
  ascensionTuning: SpireAscensionTuningData;
  endless: SpireEndlessConfigData;
  contractRisks: SpireContractRiskData[];
  contractRewards: SpireContractRewardData[];
}

const parsed = SpireDataSchema.parse(rawSpireData);

export const SPIRE_DATA: ValidatedSpireData = {
  expansionShapes: parsed.expansionShapes,
  runicSlates: parsed.runicSlates as Record<RunicSlateId, RunicSlateMetaData>,
  terrainCards: parsed.terrainCards as Record<
    Exclude<TerraformCardKind, 'checkpoint' | 'slate'>,
    TerrainCardMetaData
  >,
  spire2PoolLevels: parsed.spire2PoolLevels,
  waveScaling: parsed.waveScaling,
  spire2Economy: parsed.spire2Economy,
  ascensionTuning: parsed.ascensionTuning,
  endless: parsed.endless,
  contractRisks: parsed.contractRisks,
  contractRewards: parsed.contractRewards,
};
