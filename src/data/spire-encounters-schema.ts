import { z } from 'zod';
import rawEncounters from './spire-encounters.json';

const AffixIdSchema = z.enum([
  'armored',
  'swift',
  'bulky',
  'rich',
  'shielded',
  'haste_turn',
  'toxic_wake',
  'rally',
  'fortified_boss',
  'cursed_path',
  'hardened_carapace',
  'kinetic_rush',
  'synchronized',
  'heavy_leak',
]);

const AffixMetaSchema = z.object({
  id: AffixIdSchema,
  label: z.string().min(1),
  hpMult: z.number().positive(),
  armorBonus: z.number().min(0),
  speedMult: z.number().positive(),
  goldMult: z.number().positive(),
});

const EnemyArchetypeSchema = z.enum([
  'GRUNT',
  'SWARM',
  'CHARGER',
  'JUGGER',
  'PHASER',
  'SPLITTER',
  'SPLITTER_MINI',
  'HERALD',
  'BERSERKER',
  'AEGIS',
  'REGEN',
  'HEALER',
  'UNSTOPPABLE',
  'JAMMER',
  'CHANTER',
  'PRISM_SHELL',
  'BOSS_STONEHIDE',
  'BOSS_PHASEWEAVER',
  'BOSS_PRISMDEVOURER',
  'BOSS_SLAGCORE',
  'BOSS_OBSERVER',
  'BOSS_PALEASTRAL',
  'BOSS_SHARDMOTHER',
  'BOSS_SUNDIAL',
  'BOSS_KALEIDOSCOPE',
]);

const BossMetaSchema = z.object({
  archetype: EnemyArchetypeSchema,
  name: z.string().min(1),
  escort: EnemyArchetypeSchema,
  escorts: z.array(EnemyArchetypeSchema).min(1),
  phaseHint: z.string().min(1),
});

const LegionTemplateSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  minAct: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  minFloor: z.number().int().min(0).default(0),
  archetypes: z.array(EnemyArchetypeSchema).min(1).max(3),
  isElitePool: z.boolean().optional(),
});

export const SpireEncountersSchema = z.object({
  affixes: z.record(AffixIdSchema, AffixMetaSchema),
  bosses: z.object({
    '1': z.array(BossMetaSchema).min(1),
    '2': z.array(BossMetaSchema).min(1),
    '3': z.array(BossMetaSchema).min(1),
  }),
  legions: z.array(LegionTemplateSchema).min(1),
});

export const SPIRE_ENCOUNTERS = SpireEncountersSchema.parse(rawEncounters);
export type SpireLegionTemplate = z.infer<typeof LegionTemplateSchema>;
