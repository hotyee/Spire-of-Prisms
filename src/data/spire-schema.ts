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

export const SpireDataSchema = z.object({
  runicSlates: z.record(z.string(), RunicSlateMetaSchema),
  checkpointAffixes: z.record(z.string(), CheckpointAffixMetaSchema),
  terrainCards: z.record(z.string(), TerrainCardMetaSchema),
  events: z.record(z.string(), SpireEventTextSchema),
});

export type RunicSlateMetaData = z.infer<typeof RunicSlateMetaSchema>;
export type CheckpointAffixMetaData = z.infer<typeof CheckpointAffixMetaSchema>;
export type TerrainCardMetaData = z.infer<typeof TerrainCardMetaSchema>;
export type SpireEventTextData = z.infer<typeof SpireEventTextSchema>;

export interface ValidatedSpireData {
  runicSlates: Record<RunicSlateId, RunicSlateMetaData>;
  checkpointAffixes: Record<CheckpointAffixId, CheckpointAffixMetaData>;
  terrainCards: Record<Exclude<TerraformCardKind, 'checkpoint' | 'slate'>, TerrainCardMetaData>;
  events: Record<SpireEventId, SpireEventTextData>;
}

const parsed = SpireDataSchema.parse(rawSpireData);

export const SPIRE_DATA: ValidatedSpireData = {
  runicSlates: parsed.runicSlates as Record<RunicSlateId, RunicSlateMetaData>,
  checkpointAffixes: parsed.checkpointAffixes as Record<CheckpointAffixId, CheckpointAffixMetaData>,
  terrainCards: parsed.terrainCards as Record<
    Exclude<TerraformCardKind, 'checkpoint' | 'slate'>,
    TerrainCardMetaData
  >,
  events: parsed.events as Record<SpireEventId, SpireEventTextData>,
};
