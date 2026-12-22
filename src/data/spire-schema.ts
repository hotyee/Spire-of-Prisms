import { z } from 'zod';
import rawSpireData from './spire.json';
import type { CheckpointAffixId, RunicSlateId, SpireEventId, TerraformCardKind } from '../core/types';

export const RunicSlateMetaSchema = z.object({
  id: z.enum([
    'slate_vuln',
    'slate_catalyze',
    'slate_alchemy',
    'slate_shatter',
    'slate_sniper',
    'slate_path_haste',
    'slate_purity',
    'slate_echo',
    'slate_rift_amp',
    'slate_axis',
  ]),
  category: z.enum(['path', 'altar']),
  name: z.string().min(1),
  badge: z.string().min(1),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  description: z.string().min(1),
});

export const CheckpointAffixMetaSchema = z.object({
  id: z.enum(['shred', 'gold', 'frost', 'poison', 'burn']),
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

export const SpireEventChoiceTextSchema = z.object({
  label: z.string().min(1),
  detail: z.string().min(1),
});

export const SpireEventTextSchema = z.object({
  icon: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  choices: z.array(SpireEventChoiceTextSchema).min(2),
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

export const SpireDataSchema = z.object({
  expansionShapes: z.array(SpireExpansionShapeSchema).length(9),
  runicSlates: z.record(z.string(), RunicSlateMetaSchema),
  checkpointAffixes: z.record(z.string(), CheckpointAffixMetaSchema),
  terrainCards: z.record(z.string(), TerrainCardMetaSchema),
  events: z.record(z.string(), SpireEventTextSchema),
});

export type SpireExpansionShapeData = z.infer<typeof SpireExpansionShapeSchema>;
export type RunicSlateMetaData = z.infer<typeof RunicSlateMetaSchema>;
export type CheckpointAffixMetaData = z.infer<typeof CheckpointAffixMetaSchema>;
export type TerrainCardMetaData = z.infer<typeof TerrainCardMetaSchema>;
export type SpireEventTextData = z.infer<typeof SpireEventTextSchema>;

export interface ValidatedSpireData {
  expansionShapes: SpireExpansionShapeData[];
  runicSlates: Record<RunicSlateId, RunicSlateMetaData>;
  checkpointAffixes: Record<CheckpointAffixId, CheckpointAffixMetaData>;
  terrainCards: Record<Exclude<TerraformCardKind, 'checkpoint' | 'slate'>, TerrainCardMetaData>;
  events: Record<SpireEventId, SpireEventTextData>;
}

const parsed = SpireDataSchema.parse(rawSpireData);

export const SPIRE_DATA: ValidatedSpireData = {
  expansionShapes: parsed.expansionShapes,
  runicSlates: parsed.runicSlates as Record<RunicSlateId, RunicSlateMetaData>,
  checkpointAffixes: parsed.checkpointAffixes as Record<CheckpointAffixId, CheckpointAffixMetaData>,
  terrainCards: parsed.terrainCards as Record<
    Exclude<TerraformCardKind, 'checkpoint' | 'slate'>,
    TerrainCardMetaData
  >,
  events: parsed.events as Record<SpireEventId, SpireEventTextData>,
};
