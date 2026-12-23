import { z } from 'zod';
import rawEvents from './spire-v2-events.json';
import rawRelics from './spire-v2-relics.json';

export const Spire2RelicPoolSchema = z.enum(['shared', 'school', 'boss']);
export const Spire2SchoolIdSchema = z.enum([
  'tinker',
  'ember_mortar',
  'volt_conductor',
  'prism_lens',
  'prism_weaver',
  'sculptor',
]);

export const Spire2RelicDefSchema = z
  .object({
    id: z.string().regex(/^S2R-[CTLRSPBEV]\d{2}$/),
    name: z.string().min(1),
    pool: Spire2RelicPoolSchema,
    schoolId: Spire2SchoolIdSchema.optional(),
    description: z.string().min(1),
  })
  .refine((r) => (r.pool === 'school' ? Boolean(r.schoolId) : r.schoolId === undefined), {
    message: 'Only school-pool relics may define schoolId, and they must define it.',
  });

export const Spire2RelicsFileSchema = z.object({
  relics: z.array(Spire2RelicDefSchema).min(36),
});

export const Spire2EventChoiceSchema = z.object({
  label: z.string().min(1),
  detail: z.string().min(1),
});

export const Spire2EventDefSchema = z
  .object({
    id: z.string().regex(/^s2e_[a-z0-9_]+$/),
    icon: z.string().min(1),
    title: z.string().min(1),
    pool: z.enum(['shared', 'school']),
    schoolId: Spire2SchoolIdSchema.optional(),
    description: z.string().min(1),
    choices: z.array(Spire2EventChoiceSchema).min(2),
  })
  .refine((e) => (e.pool === 'school' ? Boolean(e.schoolId) : e.schoolId === undefined), {
    message: 'Only school-pool events may define schoolId, and they must define it.',
  });

export const Spire2EventsFileSchema = z.object({
  events: z.array(Spire2EventDefSchema).min(12),
});

export type Spire2RelicPool = z.infer<typeof Spire2RelicPoolSchema>;
export type Spire2RelicDef = z.infer<typeof Spire2RelicDefSchema>;
export type Spire2EventDef = z.infer<typeof Spire2EventDefSchema>;

export const SPIRE2_RELICS_DATA = Spire2RelicsFileSchema.parse(rawRelics);
export const SPIRE2_EVENTS_DATA = Spire2EventsFileSchema.parse(rawEvents);
