import { z } from 'zod';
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

export type Spire2RelicPool = z.infer<typeof Spire2RelicPoolSchema>;
export type Spire2RelicDef = z.infer<typeof Spire2RelicDefSchema>;

export const SPIRE2_RELICS_DATA = Spire2RelicsFileSchema.parse(rawRelics);
