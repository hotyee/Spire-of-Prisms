import { z } from 'zod';
import { findFullPath, hexKey, offsetToAxial } from '../core/hex';
import type {
  AscensionDef,
  AwakeningDef,
  EnemyArchetype,
  GemColor,
  GemSpec,
  GemTier,
  LordDef,
  LordId,
  MapDef,
  RelicDef,
  RuleCoreDef,
  TerrainKind,
  TileKind,
  UnlockNodeDef,
  UnlockNodeId,
  WarpPair,
} from '../core/types';
import awakeningsRaw from './awakenings.json';
import economyRaw from './economy.json';
import enemiesRaw from './enemies.json';
import gemsRaw from './gems.json';
import mapsRaw from './maps.json';
import metaRaw from './meta.json';
import relicsRaw from './relics.json';
import ruleCoresRaw from './rule-cores.json';
import { SPIRE_ENCOUNTERS } from './spire-encounters-schema';
import { SPIRE_DATA } from './spire-schema';
import { SPIRE2_RELICS_DATA } from './spire-v2-schema';

const GemColorSchema = z.enum(['red', 'blue', 'yellow', 'green', 'purple']);
const LordIdSchema = z.enum(['architect', 'alchemist', 'geometer', 'gambler']);
const UnlockTierSchema = z.enum(['starter', 'advanced']);
export const UnlockNodeIdSchema = z.enum([
  'alchemy_workshop',
  'ancient_leylines',
  'prism_guild',
  'advanced_cores',
  'advanced_relics',
  'prism_awakening',
  'specialist_lords',
  'gambler_lord',
]);
const AttackShapeSchema = z.enum(['hex_ring', 'axis_pierce', 'cross_chain', 'ground_zone', 'single_sniper']);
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

const Tuple7Number = z.tuple([
  z.number().nonnegative(),
  z.number().nonnegative(),
  z.number().nonnegative(),
  z.number().nonnegative(),
  z.number().nonnegative(),
  z.number().nonnegative(),
  z.number().nonnegative(),
]);

const GemSpecSchema = z.object({
  color: GemColorSchema,
  name: z.string().min(1),
  elementName: z.string().min(1),
  shapeName: z.string().min(1),
  shape: AttackShapeSchema,
  hexFill: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  hexGlow: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  attackSpeed: z.number().positive(),
  range: Tuple7Number,
  effectiveness: z.number().positive(),
  baseDamage: Tuple7Number,
  chassisSummary: z.string().min(1),
  socketSummary: z.string().min(1),
  sameColorSummary: z.string().min(1),
});

export const GemsDataSchema = z.object({
  gemColors: z.array(GemColorSchema).length(5),
  maxGemTier: z.literal(7),
  tierNames: z.tuple([
    z.literal(''),
    z.string().min(1),
    z.string().min(1),
    z.string().min(1),
    z.string().min(1),
    z.string().min(1),
    z.string().min(1),
    z.string().min(1),
  ]),
  gemSpecs: z.object({
    red: GemSpecSchema,
    blue: GemSpecSchema,
    yellow: GemSpecSchema,
    green: GemSpecSchema,
    purple: GemSpecSchema,
  }),
  socketValues: z.object({
    red: z.object({ burnTotal: Tuple7Number, dmgBonus: Tuple7Number }),
    blue: z.object({ chillRatio: Tuple7Number, frostAccum: Tuple7Number }),
    yellow: z.object({ shockBonus: Tuple7Number, bounces: Tuple7Number }),
    green: z.object({ poisonDps: Tuple7Number }),
    purple: z.object({ shatterArmor: Tuple7Number, critChance: Tuple7Number }),
  }),
});

export const RuleCoresDataSchema = z.object({
  ruleCores: z.record(
    z.string().min(1),
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      rarity: z.enum(['common', 'rare', 'legendary']),
      category: z.enum(['shape', 'element', 'geometry']),
      unlockTier: UnlockTierSchema,
      compatibleColors: z.union([z.literal('any'), z.array(GemColorSchema).min(1)]),
      shortTag: z.string().min(1),
      description: z.string().min(1),
    }),
  ),
});

export const RelicsDataSchema = z.object({
  relics: z.record(
    z.string().min(1),
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      category: z.enum(['maze', 'economy', 'element', 'risk']),
      unlockTier: UnlockTierSchema,
      description: z.string().min(1),
    }),
  ),
});

const EnemyMetaEntrySchema = z.object({
  name: z.string().min(1),
  baseSpeed: z.number().positive(),
  baseArmor: z.number().nonnegative(),
  leakCost: z.number().int().positive(),
  rewardGold: z.number().int().nonnegative(),
  isElite: z.boolean(),
  isBoss: z.boolean(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  badge: z.string().min(1),
  tip: z.string().min(1),
});

export const EnemiesDataSchema = z.object({
  enemyMeta: z.object({
    GRUNT: EnemyMetaEntrySchema,
    SWARM: EnemyMetaEntrySchema,
    CHARGER: EnemyMetaEntrySchema,
    JUGGER: EnemyMetaEntrySchema,
    PHASER: EnemyMetaEntrySchema,
    SPLITTER: EnemyMetaEntrySchema,
    SPLITTER_MINI: EnemyMetaEntrySchema,
    HERALD: EnemyMetaEntrySchema,
    BERSERKER: EnemyMetaEntrySchema,
    AEGIS: EnemyMetaEntrySchema,
    REGEN: EnemyMetaEntrySchema,
    HEALER: EnemyMetaEntrySchema,
    UNSTOPPABLE: EnemyMetaEntrySchema,
    JAMMER: EnemyMetaEntrySchema,
    CHANTER: EnemyMetaEntrySchema,
    PRISM_SHELL: EnemyMetaEntrySchema,
    BOSS_STONEHIDE: EnemyMetaEntrySchema,
    BOSS_PHASEWEAVER: EnemyMetaEntrySchema,
    BOSS_PRISMDEVOURER: EnemyMetaEntrySchema,
    BOSS_SLAGCORE: EnemyMetaEntrySchema,
    BOSS_OBSERVER: EnemyMetaEntrySchema,
    BOSS_PALEASTRAL: EnemyMetaEntrySchema,
    BOSS_SHARDMOTHER: EnemyMetaEntrySchema,
    BOSS_SUNDIAL: EnemyMetaEntrySchema,
    BOSS_KALEIDOSCOPE: EnemyMetaEntrySchema,
  }),
});

const OffsetPairSchema = z.tuple([z.number().int().nonnegative(), z.number().int().nonnegative()]);

const WaveSpawnGroupSchema = z.object({
  archetype: EnemyArchetypeSchema,
  count: z.number().int().positive(),
  hpPerUnit: z.number().positive(),
  interval: z.number().positive(),
  delay: z.number().nonnegative(),
});

const WaveDefSchema = z.object({
  waveNumber: z.number().int().positive(),
  title: z.string().min(1),
  isElite: z.boolean().optional(),
  isBoss: z.boolean().optional(),
  summaryTag: z.string().min(1),
  clearGold: z.number().int().nonnegative(),
  groups: z.array(WaveSpawnGroupSchema).min(1),
});

const MapModifierSchema = z.object({
  tag: z.string().min(1),
  goldMult: z.number().positive().optional(),
  armorBonus: z.number().int().optional(),
  hpMult: z.number().positive().optional(),
  fireResist: z.number().min(0).max(0.5).optional(),
  phaserCountMult: z.number().positive().optional(),
  bonusEntryHeal: z.number().int().nonnegative().optional(),
  bonusEntryGold: z.number().int().nonnegative().optional(),
  bonusWave1Draws: z.number().int().nonnegative().optional(),
  guaranteedHighRarityCore: z.boolean().optional(),
});

export const MapsDataSchema = z.object({
  maps: z
    .array(
      z.object({
        id: z.string().min(1),
        index: z.number().int().min(0).max(5),
        name: z.string().min(1),
        subtitle: z.string().min(1),
        modifier: MapModifierSchema.optional(),
        cols: z.number().int().positive(),
        rows: z.number().int().positive(),
        startOffset: OffsetPairSchema,
        checkpointOffsets: z.array(OffsetPairSchema).min(1),
        goalOffset: OffsetPairSchema,
        rockOffsets: z.array(OffsetPairSchema),
        voidOffsets: z.array(OffsetPairSchema).optional(),
        chasmOffsets: z.array(OffsetPairSchema).optional(),
        veinOffsets: z.array(OffsetPairSchema).optional(),
        lavaOffsets: z.array(OffsetPairSchema).optional(),
        mireOffsets: z.array(OffsetPairSchema).optional(),
        iceOffsets: z.array(OffsetPairSchema).optional(),
        mineOffsets: z.array(OffsetPairSchema).optional(),
        prismOffsets: z.array(OffsetPairSchema).optional(),
        plateauOffsets: z.array(OffsetPairSchema).optional(),
        warpPairOffset: z.tuple([OffsetPairSchema, OffsetPairSchema]).optional(),
        waves: z.array(WaveDefSchema).min(1).optional(),
      }),
    )
    .min(1),
  stageWaves: z.record(z.string(), z.array(WaveDefSchema).min(1)).optional(),
});

export const PoolLevelSchema = z.object({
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
      message: 'Pool odds must sum to 100',
    }),
});

export const EconomyDataSchema = z.object({
  startingHp: z.number().int().positive(),
  startingGold: z.number().int().nonnegative(),
  wallDemolishCost: z.number().int().nonnegative(),
  extractTowerCost: z.number().int().nonnegative(),
  rerollBaseCost: z.number().int().nonnegative(),
  rerollIncrementCost: z.number().int().nonnegative(),
  lockRerollSurchargePerGem: z.number().int().nonnegative(),
  transmuteCost: z.number().int().nonnegative(),
  ruleCoreSwapCost: z.number().int().nonnegative(),
  freeRuleCoreSwapsPerWave: z.number().int().nonnegative(),
  restHealAmount: z.number().int().positive(),
  restGoldAmount: z.number().int().nonnegative(),
  shopCorePrices: z.object({
    common: z.number().int().positive(),
    rare: z.number().int().positive(),
    legendary: z.number().int().positive(),
  }),
  shopRelicPrice: z.number().int().positive(),
  shopHealPrice: z.number().int().positive(),
  shopHealAmount: z.number().int().positive(),
  shopRerollCost: z.number().int().nonnegative(),
  slotExpandCost: z.number().int().positive(),
  excavateMineCost: z.number().int().positive(),
  restorePrismCost: z.number().int().positive(),
  plateauRangeBonus: z.number().int().nonnegative(),
  plateauDamageMult: z.number().positive(),
  endless: z.object({
    hpGrowthPerWave: z.number().gt(1),
    armorPerWave: z.number().int().nonnegative(),
    entryGoldBonus: z.number().int().nonnegative(),
    entryHealAmount: z.number().int().nonnegative(),
    bossInterval: z.number().int().positive(),
  }),
  baselineGruntSpeed: z.number().positive(),
  poolLevels: z.array(PoolLevelSchema).min(1),
});

export const AwakeningDefSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    badge: z.string().min(1),
    colors: z.array(GemColorSchema).min(2).max(5),
    minCarrierTier: z.number().int().min(2).max(7),
    minSocketTier: z.number().int().min(1).max(7),
    cost: z.number().int().positive(),
    primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    secondaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    shortTag: z.string().min(1),
    description: z.string().min(1),
  })
  .refine((a) => new Set(a.colors).size === a.colors.length, {
    message: 'Awakening recipe colors must be distinct',
  });

export const AwakeningDataSchema = z.object({
  awakenings: z.array(AwakeningDefSchema).min(1),
});

export const LordDefSchema = z.object({
  id: LordIdSchema,
  name: z.string().min(1),
  icon: z.string().min(1),
  shortPerk: z.string().min(1),
  description: z.string().min(1),
  hpDelta: z.number().int(),
  goldDelta: z.number().int(),
  freeRerollsPerMap: z.number().int().nonnegative(),
  startingRuleCoreId: z.string().min(1).nullable(),
  startingRelicId: z.string().min(1).nullable(),
  colorWeightBonus: z
    .object({
      color: GemColorSchema,
      mult: z.number().positive(),
    })
    .nullable(),
  bluePierceRangeBonus: z.number().int().nonnegative(),
  samePairBoostChance: z.number().min(0).max(0.5),
  fixedRerollCost: z.number().int().positive().nullable(),
  poolUpgradeCostMult: z.number().positive(),
  defaultUnlocked: z.boolean(),
  requiredUnlockNode: UnlockNodeIdSchema.nullable(),
});

export const UnlockNodeDefSchema = z.object({
  id: UnlockNodeIdSchema,
  tier: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  name: z.string().min(1),
  icon: z.string().min(1),
  cost: z.number().int().positive(),
  shortTag: z.string().min(1),
  description: z.string().min(1),
});

export const AscensionDefSchema = z.object({
  level: z.number().int().min(1).max(10),
  name: z.string().min(1),
  description: z.string().min(1),
});

export const MetaDataSchema = z.object({
  lords: z.array(LordDefSchema).length(4),
  unlockNodes: z.array(UnlockNodeDefSchema).length(8),
  ascensions: z.array(AscensionDefSchema).length(10),
});

export type PoolLevelDef = z.infer<typeof PoolLevelSchema>;
export type EconomyConfig = z.infer<typeof EconomyDataSchema>;
export type EnemyArchetypeMeta = z.infer<typeof EnemyMetaEntrySchema>;
export type SocketValuesConfig = z.infer<typeof GemsDataSchema>['socketValues'];

export interface ValidatedGameConfig {
  gemColors: readonly GemColor[];
  maxGemTier: 7;
  tierNames: readonly ['', string, string, string, string, string, string, string];
  gemSpecs: Record<GemColor, GemSpec>;
  socketValues: SocketValuesConfig;
  ruleCores: Record<string, RuleCoreDef>;
  ruleCoreIds: readonly string[];
  relics: Record<string, RelicDef>;
  relicIds: readonly string[];
  enemyMeta: Record<EnemyArchetype, EnemyArchetypeMeta>;
  maps: readonly MapDef[];
  mapsById: Record<string, MapDef>;
  totalStages: number;
  economy: EconomyConfig;
  lords: readonly LordDef[];
  lordsById: Record<LordId, LordDef>;
  lordIds: readonly LordId[];
  unlockNodes: readonly UnlockNodeDef[];
  unlockNodesById: Record<UnlockNodeId, UnlockNodeDef>;
  unlockNodeIds: readonly UnlockNodeId[];
  ascensions: readonly AscensionDef[];
  awakenings: readonly AwakeningDef[];
  awakeningsById: Record<string, AwakeningDef>;
  awakeningIds: readonly string[];
  configHash: string;
}

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

function assertOffsetInBounds(pair: readonly [number, number], cols: number, rows: number, label: string): void {
  const [c, r] = pair;
  if (c < 0 || c >= cols || r < 0 || r >= rows) {
    throw new Error(`Map coordinate out of bounds (${label}): [${c},${r}] outside ${cols}x${rows}`);
  }
}

export function validateGameConfig(raw: {
  gems: unknown;
  ruleCores: unknown;
  relics: unknown;
  enemies: unknown;
  maps: unknown;
  economy: unknown;
  meta?: unknown;
  awakenings?: unknown;
  spire?: unknown;
  spireEncounters?: unknown;
  spire2Relics?: unknown;
}): ValidatedGameConfig {
  const gems = GemsDataSchema.parse(raw.gems);
  const ruleCoresData = RuleCoresDataSchema.parse(raw.ruleCores);
  const relicsData = RelicsDataSchema.parse(raw.relics);
  const enemies = EnemiesDataSchema.parse(raw.enemies);
  const mapsData = MapsDataSchema.parse(raw.maps);
  const economy = EconomyDataSchema.parse(raw.economy);
  const meta = MetaDataSchema.parse(raw.meta ?? metaRaw);
  const awakeningsData = AwakeningDataSchema.parse(raw.awakenings ?? awakeningsRaw);

  const mapsById: Record<string, MapDef> = {};

  // M3.16: Pure-wave 30-wave campaign pool (normal waves = 1 enemy type; elite/boss <= 2) + steep exponential curve
  const mkPureWave = (
    waveNumber: number,
    title: string,
    summaryTag: string,
    clearGold: number,
    groups: import('../core/types').WaveSpawnGroup[],
    flags?: { isElite?: boolean; isBoss?: boolean },
  ): import('../core/types').WaveDef => ({
    waveNumber,
    title,
    summaryTag,
    clearGold,
    groups,
    ...(flags?.isElite ? { isElite: true } : {}),
    ...(flags?.isBoss ? { isBoss: true } : {}),
  });

  const full30Waves: import('../core/types').WaveDef[] = [
    // Act I (W1-W10): Pure introductory waves + W5 Elite + W10 Stonehide Boss
    mkPureWave(1, '裂隙先遣', '純波：蝕影行者（均衡入門）', 22, [
      { archetype: 'GRUNT', count: 14, hpPerUnit: 155, interval: 0.72, delay: 0.3 },
    ]),
    mkPureWave(2, '碎光湧動', '純波：碎光蟲群（高速量多，怕範圍）', 24, [
      { archetype: 'SWARM', count: 28, hpPerUnit: 95, interval: 0.36, delay: 0.3 },
    ]),
    mkPureWave(3, '裂隙衝鋒', '純波：裂隙疾影（直線加速，靠轉角克制）', 26, [
      { archetype: 'CHARGER', count: 16, hpPerUnit: 280, interval: 0.65, delay: 0.3 },
    ]),
    mkPureWave(4, '石基進逼', '純波：石基重裝體（80 高甲，怕折光破甲／碎甲）', 30, [
      { archetype: 'JUGGER', count: 9, hpPerUnit: 760, interval: 1.05, delay: 0.3 },
    ]),
    mkPureWave(5, '★ 菁英：蝕光領主', '菁英：蝕光領主＋蝕影行者（周圍減傷加速）', 42, [
      { archetype: 'HERALD', count: 2, hpPerUnit: 1350, interval: 2.2, delay: 0.4 },
      { archetype: 'GRUNT', count: 12, hpPerUnit: 420, interval: 0.65, delay: 1.0 },
    ], { isElite: true }),
    mkPureWave(6, '裂影增殖', '純波：裂影核（死亡分裂 3 枚殘影微粒）', 32, [
      { archetype: 'SPLITTER', count: 12, hpPerUnit: 620, interval: 0.85, delay: 0.3 },
    ]),
    mkPureWave(7, '相位閃現', '純波：相位蝕影（沿路瞬移 2 格，凍結打斷）', 34, [
      { archetype: 'PHASER', count: 14, hpPerUnit: 680, interval: 0.78, delay: 0.3 },
    ]),
    mkPureWave(8, '癒影石傀', '純波：癒影石傀（每秒回血，火灼燒 -70%）', 36, [
      { archetype: 'REGEN', count: 12, hpPerUnit: 920, interval: 0.9, delay: 0.3 },
    ]),
    mkPureWave(9, '稜鏡盾陣', '純波：稜鏡盾衛（定時開盾，考驗破盾爆發）', 38, [
      { archetype: 'AEGIS', count: 12, hpPerUnit: 1050, interval: 0.9, delay: 0.3 },
    ]),
    mkPureWave(10, '👑 幕間首領：岩甲巨獸', 'Boss：岩甲巨獸＋碎光蟲群（高甲喚蟲）', 75, [
      { archetype: 'BOSS_STONEHIDE', count: 1, hpPerUnit: 11500, interval: 1.0, delay: 0.5 },
      { archetype: 'SWARM', count: 14, hpPerUnit: 260, interval: 0.45, delay: 2.2 },
    ], { isElite: true, isBoss: true }),

    // Act II (W11-W20): Steep 1.75x scaling + Berserker, Jammer, Healer, Unstoppable
    mkPureWave(11, '過載狂奔', '純波：過載蝕獸（越拖越快，反純長迷宮）', 42, [
      { archetype: 'BERSERKER', count: 16, hpPerUnit: 2100, interval: 0.7, delay: 0.3 },
    ]),
    mkPureWave(12, '靜默干擾', '純波：靜默擾頻體（2 格內塔攻速 -30%，靠遠程點殺）', 44, [
      { archetype: 'JAMMER', count: 14, hpPerUnit: 2400, interval: 0.78, delay: 0.3 },
    ]),
    mkPureWave(13, '逆光織補', '純波：逆光織補者（2 格群補，優先狙擊／灼燒）', 46, [
      { archetype: 'HEALER', count: 12, hpPerUnit: 2750, interval: 0.88, delay: 0.3 },
    ]),
    mkPureWave(14, '無相衝陣', '純波：無相巨偶（免凍免拉，靠純 DPS 硬吃）', 48, [
      { archetype: 'UNSTOPPABLE', count: 10, hpPerUnit: 4200, interval: 1.0, delay: 0.3 },
    ]),
    mkPureWave(15, '★ 菁英：癒影領主', '菁英：蝕光領主＋癒影石傀（雙重續戰）', 62, [
      { archetype: 'HERALD', count: 3, hpPerUnit: 5600, interval: 1.8, delay: 0.4 },
      { archetype: 'REGEN', count: 10, hpPerUnit: 3900, interval: 0.85, delay: 1.2 },
    ], { isElite: true }),
    mkPureWave(16, '高階瞬移', '純波：相位蝕影（高血沿路閃現，凍結克制）', 52, [
      { archetype: 'PHASER', count: 16, hpPerUnit: 4400, interval: 0.72, delay: 0.3 },
    ]),
    mkPureWave(17, '重盾推進', '純波：稜鏡盾衛（厚盾交替開啟）', 54, [
      { archetype: 'AEGIS', count: 14, hpPerUnit: 5200, interval: 0.82, delay: 0.3 },
    ]),
    mkPureWave(18, '過載洪流', '純波：過載蝕獸（高壓時間競速）', 56, [
      { archetype: 'BERSERKER', count: 18, hpPerUnit: 5600, interval: 0.65, delay: 0.3 },
    ]),
    mkPureWave(19, '靜默封鎖', '純波：靜默擾頻體（大範圍降攻速封鎖）', 58, [
      { archetype: 'JAMMER', count: 16, hpPerUnit: 6200, interval: 0.74, delay: 0.3 },
    ]),
    mkPureWave(20, '👑 幕間首領：相位編織者', 'Boss：相位編織者＋相位蝕影', 95, [
      { archetype: 'BOSS_PHASEWEAVER', count: 1, hpPerUnit: 48000, interval: 1.0, delay: 0.5 },
      { archetype: 'PHASER', count: 8, hpPerUnit: 4200, interval: 0.9, delay: 2.0 },
    ], { isElite: true, isBoss: true }),

    // Act III (W21-W30): Steep 3.4x endgame scaling for epic multi-entry mazes
    mkPureWave(21, '終局無相', '純波：無相巨偶（免控重壓測試純輸出）', 64, [
      { archetype: 'UNSTOPPABLE', count: 12, hpPerUnit: 11800, interval: 0.95, delay: 0.3 },
    ]),
    mkPureWave(22, '逆光織陣', '純波：逆光織補者（高頻群補，考驗點殺與灼燒）', 66, [
      { archetype: 'HEALER', count: 14, hpPerUnit: 10500, interval: 0.82, delay: 0.3 },
    ]),
    mkPureWave(23, '裂隙過載', '純波：過載蝕獸（終局高速壓迫）', 68, [
      { archetype: 'BERSERKER', count: 20, hpPerUnit: 12400, interval: 0.62, delay: 0.3 },
    ]),
    mkPureWave(24, '靜默亂頻陣', '純波：靜默擾頻體（考驗全圖狙擊覆蓋）', 70, [
      { archetype: 'JAMMER', count: 16, hpPerUnit: 13600, interval: 0.72, delay: 0.3 },
    ]),
    mkPureWave(25, '★ 菁英：無相領主', '菁英：蝕光領主＋無相巨偶（終局雙壓）', 88, [
      { archetype: 'HERALD', count: 4, hpPerUnit: 19500, interval: 1.6, delay: 0.4 },
      { archetype: 'UNSTOPPABLE', count: 10, hpPerUnit: 16800, interval: 0.9, delay: 1.2 },
    ], { isElite: true }),
    mkPureWave(26, '折射盾壁', '純波：稜鏡盾衛（極厚護盾檢驗爆發）', 74, [
      { archetype: 'AEGIS', count: 16, hpPerUnit: 18500, interval: 0.78, delay: 0.3 },
    ]),
    mkPureWave(27, '不滅石傀', '純波：癒影石傀（高額回血，無灼燒極難擊殺）', 76, [
      { archetype: 'REGEN', count: 16, hpPerUnit: 21000, interval: 0.8, delay: 0.3 },
    ]),
    mkPureWave(28, '相位奇襲', '純波：相位蝕影（終局連續閃現）', 78, [
      { archetype: 'PHASER', count: 18, hpPerUnit: 22500, interval: 0.68, delay: 0.3 },
    ]),
    mkPureWave(29, '終焉過載', '純波：過載蝕獸（關底前最終極限檢驗）', 82, [
      { archetype: 'BERSERKER', count: 22, hpPerUnit: 25000, interval: 0.58, delay: 0.3 },
    ]),
    mkPureWave(30, '👑 終局首領：稜鏡吞噬者', 'Boss：稜鏡吞噬者＋蝕光領主（三階段終戰）', 150, [
      { archetype: 'BOSS_PRISMDEVOURER', count: 1, hpPerUnit: 215000, interval: 1.0, delay: 0.5 },
      { archetype: 'HERALD', count: 3, hpPerUnit: 26000, interval: 2.0, delay: 2.5 },
    ], { isElite: true, isBoss: true }),
  ];

  const cloneWave = (w: import('../core/types').WaveDef, waveNumber: number, hpMult: number): import('../core/types').WaveDef => ({
    ...w,
    waveNumber,
    groups: w.groups.map((g) => ({ ...g, hpPerUnit: Math.max(1, Math.round(g.hpPerUnit * hpMult)) })),
  });

  // 12-Stage Campaign progression (Ch.1: S1-7, Ch.2 Astral Frontier: S8-12) + steep stage multipliers
  const STAGE_ORDER: Record<string, number> = {
    map_1_vein: 1,
    map_2_canyon: 2,
    map_2_narrow_gold: 3,
    map_2_magma_rift: 4,
    map_3_phantom_mine: 5,
    map_3_obsidian_citadel: 6,
    map_3_prism_sanctum: 7,
    stage_8_mirror_hall: 8,
    stage_9_star_plateaus: 9,
    stage_10_frost_choke: 10,
    stage_11_void_warps: 11,
    stage_12_astral_ring: 12,
  };
  const STAGE_WAVE_COUNTS: Record<string, number> = {
    map_1_vein: 15,
    map_2_canyon: 20,
    map_2_narrow_gold: 20,
    map_2_magma_rift: 25,
    map_3_phantom_mine: 25,
    map_3_obsidian_citadel: 30,
    map_3_prism_sanctum: 30,
    stage_8_mirror_hall: 25,
    stage_9_star_plateaus: 25,
    stage_10_frost_choke: 30,
    stage_11_void_warps: 30,
    stage_12_astral_ring: 30,
  };
  const STAGE_HP_MULT: Record<string, number> = {
    map_1_vein: 1.0,
    map_2_canyon: 1.08,
    map_2_narrow_gold: 1.14,
    map_2_magma_rift: 1.22,
    map_3_phantom_mine: 1.28,
    map_3_obsidian_citadel: 1.36,
    map_3_prism_sanctum: 1.45,
    stage_8_mirror_hall: 1.5,
    stage_9_star_plateaus: 1.54,
    stage_10_frost_choke: 1.58,
    stage_11_void_warps: 1.62,
    stage_12_astral_ring: 1.68,
  };

  // M3.21 Chapter 2 stage-themed pure wave overrides (0-indexed wave slots -> signature archetype)
  const STAGE_THEME_OVERRIDES: Record<string, Record<number, { title: string; archetype: import('../core/types').EnemyArchetype; count: number; hpScale?: number; interval?: number }>> = {
    stage_8_mirror_hall: {
      7: { title: '迴廊狂戰潮', archetype: 'BERSERKER', count: 16, interval: 0.9 },
      13: { title: '鏡像瞬移陣', archetype: 'PHASER', count: 16, interval: 0.95 },
      17: { title: '狂怒疾風隊', archetype: 'BERSERKER', count: 18, interval: 0.85 },
      21: { title: '相位閃襲波', archetype: 'PHASER', count: 18, interval: 0.85 },
    },
    stage_9_star_plateaus: {
      11: { title: '干擾力場隊', archetype: 'JAMMER', count: 13, interval: 1.05 },
      16: { title: '霸體重裝陣', archetype: 'UNSTOPPABLE', count: 12, interval: 1.15 },
      20: { title: '高空干擾群', archetype: 'JAMMER', count: 15, interval: 1.0 },
    },
    stage_10_frost_choke: {
      12: { title: '冰道極速突襲', archetype: 'CHARGER', count: 22, interval: 0.72 },
      18: { title: '狂戰雪崩', archetype: 'BERSERKER', count: 18, interval: 0.8 },
      23: { title: '極寒蟲群海', archetype: 'SWARM', count: 38, interval: 0.42 },
    },
    stage_11_void_warps: {
      10: { title: '聖盾先鋒團', archetype: 'AEGIS', count: 15, interval: 1.05 },
      15: { title: '再生不死群', archetype: 'REGEN', count: 15, interval: 1.05 },
      21: { title: '秘術醫者聯隊', archetype: 'HEALER', count: 14, interval: 1.05 },
      25: { title: '聖盾鐵壁陣', archetype: 'AEGIS', count: 16, interval: 1.0 },
    },
    stage_12_astral_ring: {
      12: { title: '星環聖盾陣', archetype: 'AEGIS', count: 16, interval: 1.0 },
      17: { title: '星環霸體軍', archetype: 'UNSTOPPABLE', count: 13, interval: 1.1 },
      22: { title: '星環干擾隊', archetype: 'JAMMER', count: 15, interval: 1.0 },
      27: { title: '終焉瞬移潮', archetype: 'PHASER', count: 18, interval: 0.85 },
    },
  };

  const buildCampaignWavesForMap = (mapId: string): import('../core/types').WaveDef[] => {
    const targetLen = STAGE_WAVE_COUNTS[mapId] ?? 20;
    const stageMult = STAGE_HP_MULT[mapId] ?? 1.0;
    let waves: import('../core/types').WaveDef[];
    if (targetLen === 15) {
      // Stage 1 (15W): W1-W9 + W10 Elite + W11-W14 + W15 Final Boss (Stonehide boosted)
      waves = [
        ...full30Waves.slice(0, 9).map((w, i) => cloneWave(w, i + 1, stageMult)),
        { ...cloneWave(full30Waves[14]!, 10, 0.42 * stageMult), isElite: true, isBoss: false },
        ...full30Waves.slice(10, 14).map((w, i) => cloneWave(w, 11 + i, 0.85 * stageMult)),
        { ...cloneWave(full30Waves[9]!, 15, 2.2 * stageMult), isBoss: true },
      ];
    } else if (targetLen === 20) {
      waves = full30Waves.slice(0, 20).map((w, i) => cloneWave(w, i + 1, stageMult));
    } else if (targetLen === 25) {
      waves = [
        ...full30Waves.slice(0, 24).map((w, i) => cloneWave(w, i + 1, stageMult)),
        { ...cloneWave(full30Waves[29]!, 25, 0.72 * stageMult), isBoss: true },
      ];
    } else {
      waves = full30Waves.slice(0, 30).map((w, i) => cloneWave(w, i + 1, stageMult));
    }

    const overrides = STAGE_THEME_OVERRIDES[mapId];
    if (overrides) {
      for (const [idxStr, spec] of Object.entries(overrides)) {
        const idx = Number(idxStr);
        const orig = waves[idx];
        if (!orig || orig.isBoss || orig.isElite) continue;
        const baseHp = orig.groups[0]?.hpPerUnit ?? 1000;
        const metaEntry = enemies.enemyMeta[spec.archetype];
        waves[idx] = {
          ...orig,
          title: spec.title,
          summaryTag: `純波：${metaEntry?.name ?? spec.archetype}×${spec.count}`,
          groups: [
            {
              archetype: spec.archetype,
              count: spec.count,
              hpPerUnit: Math.max(1, Math.round(baseHp * (spec.hpScale ?? 1.0))),
              interval: spec.interval ?? orig.groups[0]?.interval ?? 1.0,
              delay: 0.25,
            },
          ],
        };
      }
    }
    return waves;
  };

  const maps: MapDef[] = mapsData.maps.map((m, mapOrderIdx) => {
    if (mapsById[m.id]) {
      throw new Error(`Duplicate map id: ${m.id}`);
    }
    const stageNumber = STAGE_ORDER[m.id] ?? mapOrderIdx + 1;
    const waves = buildCampaignWavesForMap(m.id);
    if (!waves || waves.length === 0) {
      throw new Error(`Map ${m.id} (stage ${stageNumber}) has no waves defined`);
    }

    assertOffsetInBounds(m.startOffset, m.cols, m.rows, `${m.id}.start`);
    assertOffsetInBounds(m.goalOffset, m.cols, m.rows, `${m.id}.goal`);
    for (const cp of m.checkpointOffsets) assertOffsetInBounds(cp, m.cols, m.rows, `${m.id}.checkpoint`);
    for (const rk of m.rockOffsets) assertOffsetInBounds(rk, m.cols, m.rows, `${m.id}.rock`);
    for (const v of m.voidOffsets ?? []) assertOffsetInBounds(v, m.cols, m.rows, `${m.id}.void`);
    for (const ch of m.chasmOffsets ?? []) assertOffsetInBounds(ch, m.cols, m.rows, `${m.id}.chasm`);
    for (const vn of m.veinOffsets ?? []) assertOffsetInBounds(vn, m.cols, m.rows, `${m.id}.vein`);
    for (const lv of m.lavaOffsets ?? []) assertOffsetInBounds(lv, m.cols, m.rows, `${m.id}.lava`);
    for (const mr of m.mireOffsets ?? []) assertOffsetInBounds(mr, m.cols, m.rows, `${m.id}.mire`);
    for (const ic of m.iceOffsets ?? []) assertOffsetInBounds(ic, m.cols, m.rows, `${m.id}.ice`);
    for (const mn of m.mineOffsets ?? []) assertOffsetInBounds(mn, m.cols, m.rows, `${m.id}.mine`);
    for (const pr of m.prismOffsets ?? []) assertOffsetInBounds(pr, m.cols, m.rows, `${m.id}.prism`);
    for (const pl of m.plateauOffsets ?? []) assertOffsetInBounds(pl, m.cols, m.rows, `${m.id}.plateau`);
    if (m.warpPairOffset) {
      assertOffsetInBounds(m.warpPairOffset[0], m.cols, m.rows, `${m.id}.warpA`);
      assertOffsetInBounds(m.warpPairOffset[1], m.cols, m.rows, `${m.id}.warpB`);
    }

    const start = offsetToAxial(m.startOffset[0], m.startOffset[1]);
    const checkpoints = m.checkpointOffsets.map(([c, r]) => offsetToAxial(c, r));
    const goal = offsetToAxial(m.goalOffset[0], m.goalOffset[1]);
    const rocks = m.rockOffsets.map(([c, r]) => offsetToAxial(c, r));
    const voidHexes = (m.voidOffsets ?? []).map(([c, r]) => offsetToAxial(c, r));
    const chasms = (m.chasmOffsets ?? []).map(([c, r]) => offsetToAxial(c, r));
    const mines = (m.mineOffsets ?? []).map(([c, r]) => offsetToAxial(c, r));
    const ancientPrisms = (m.prismOffsets ?? []).map(([c, r]) => offsetToAxial(c, r));
    const plateaus = (m.plateauOffsets ?? []).map(([c, r]) => offsetToAxial(c, r));
    const warpPair: WarpPair | null = m.warpPairOffset
      ? {
          a: offsetToAxial(m.warpPairOffset[0][0], m.warpPairOffset[0][1]),
          b: offsetToAxial(m.warpPairOffset[1][0], m.warpPairOffset[1][1]),
        }
      : null;

    // Verify no obstacles/special tiles overlap start/checkpoints/goal or each other, and initial path is traversable
    const reserved = new Set<string>([hexKey(start), hexKey(goal), ...checkpoints.map(hexKey)]);
    const tiles: Record<string, TileKind> = {};
    for (let row = 0; row < m.rows; row++) {
      for (let col = 0; col < m.cols; col++) {
        tiles[hexKey(offsetToAxial(col, row))] = 'empty';
      }
    }
    const placeStructural = (list: readonly { q: number; r: number }[], kind: TileKind, label: string) => {
      for (const h of list) {
        const k = hexKey(h);
        if (reserved.has(k)) {
          throw new Error(`Map ${m.id} has ${label} overlapping start/checkpoint/goal at ${k}`);
        }
        if (tiles[k] !== 'empty') {
          throw new Error(`Map ${m.id} has overlapping structural tile (${label} on ${tiles[k]}) at ${k}`);
        }
        tiles[k] = kind;
      }
    };
    placeStructural(voidHexes, 'void', 'void');
    placeStructural(rocks, 'rock', 'rock');
    placeStructural(chasms, 'chasm', 'chasm');
    placeStructural(mines, 'mine', 'mine');
    placeStructural(ancientPrisms, 'ancient_prism', 'ancient_prism');
    placeStructural(plateaus, 'plateau', 'plateau');

    const terrain: Record<string, TerrainKind> = {};
    const placeTerrain = (list: readonly [number, number][] | undefined, kind: TerrainKind) => {
      for (const [c, r] of list ?? []) {
        const k = hexKey(offsetToAxial(c, r));
        if (reserved.has(k) || tiles[k] !== 'empty') {
          throw new Error(`Map ${m.id} has terrain ${kind} overlapping non-empty tile at ${k}`);
        }
        if (terrain[k]) {
          throw new Error(`Map ${m.id} has duplicate terrain (${kind} on ${terrain[k]}) at ${k}`);
        }
        terrain[k] = kind;
      }
    };
    placeTerrain(m.veinOffsets, 'vein');
    placeTerrain(m.lavaOffsets, 'lava');
    placeTerrain(m.mireOffsets, 'mire');
    placeTerrain(m.iceOffsets, 'ice_slide');
    if (warpPair) {
      const aKey = hexKey(warpPair.a);
      const bKey = hexKey(warpPair.b);
      if (aKey === bKey) {
        throw new Error(`Map ${m.id} warpPair endpoints must be distinct`);
      }
      if (reserved.has(aKey) || tiles[aKey] !== 'empty' || terrain[aKey]) {
        throw new Error(`Map ${m.id} warpA overlaps blocked/terrain tile at ${aKey}`);
      }
      if (reserved.has(bKey) || tiles[bKey] !== 'empty' || terrain[bKey]) {
        throw new Error(`Map ${m.id} warpB overlaps blocked/terrain tile at ${bKey}`);
      }
      terrain[aKey] = 'warp_a';
      terrain[bKey] = 'warp_b';
    }

    // Verify valid ground path BOTH without warp (so blocking portal never softlocks) and with warp!
    const directPath = findFullPath(start, checkpoints, goal, tiles, m.cols, m.rows);
    if (!directPath || directPath.length < 2) {
      throw new Error(`Map ${m.id} has no valid direct ground path from start through checkpoints to goal`);
    }
    if (warpPair) {
      const portalPath = findFullPath(start, checkpoints, goal, tiles, m.cols, m.rows, undefined, warpPair);
      if (!portalPath || portalPath.length < 2) {
        throw new Error(`Map ${m.id} has no valid portal path`);
      }
    }

    const mapDef: MapDef = {
      id: m.id,
      index: m.index,
      stageNumber,
      name: m.name,
      subtitle: m.subtitle,
      modifier: m.modifier,
      cols: m.cols,
      rows: m.rows,
      start,
      checkpoints,
      goal,
      rocks,
      voidHexes,
      chasms,
      mines,
      ancientPrisms,
      plateaus,
      terrain,
      warpPair,
      waves,
    };
    mapsById[m.id] = mapDef;
    return mapDef;
  });
  maps.sort((a, b) => a.stageNumber - b.stageNumber);

  const totalStages = 1;

  // Validate unlock nodes (8 unique Codex nodes across Tiers 1..3)
  const unlockNodesById = {} as Record<UnlockNodeId, UnlockNodeDef>;
  for (const node of meta.unlockNodes) {
    if (unlockNodesById[node.id]) throw new Error(`Duplicate unlockNode id: ${node.id}`);
    unlockNodesById[node.id] = node;
  }

  // Validate lords and cross-references
  const lordsById = {} as Record<LordId, LordDef>;
  for (const lord of meta.lords) {
    if (lordsById[lord.id]) throw new Error(`Duplicate lord id: ${lord.id}`);
    if (lord.startingRuleCoreId && !ruleCoresData.ruleCores[lord.startingRuleCoreId]) {
      throw new Error(`Lord ${lord.id} references unknown startingRuleCoreId=${lord.startingRuleCoreId}`);
    }
    if (lord.startingRelicId && !relicsData.relics[lord.startingRelicId]) {
      throw new Error(`Lord ${lord.id} references unknown startingRelicId=${lord.startingRelicId}`);
    }
    if (lord.requiredUnlockNode && !unlockNodesById[lord.requiredUnlockNode]) {
      throw new Error(`Lord ${lord.id} references unknown requiredUnlockNode=${lord.requiredUnlockNode}`);
    }
    lordsById[lord.id] = lord;
  }

  for (let i = 0; i < meta.ascensions.length; i++) {
    if (meta.ascensions[i]!.level !== i + 1) {
      throw new Error(`Ascension definitions must be ordered 1..10, got ${meta.ascensions[i]!.level} at index ${i}`);
    }
  }

  // Validate awakening recipe uniqueness (ID + unordered color signature)
  const awakeningsById: Record<string, AwakeningDef> = {};
  const seenColorSets = new Set<string>();
  const awakenings: AwakeningDef[] = awakeningsData.awakenings.map((rawAw) => {
    if (awakeningsById[rawAw.id]) {
      throw new Error(`Duplicate awakening id: ${rawAw.id}`);
    }
    const sig = [...rawAw.colors].sort().join('+');
    if (seenColorSets.has(sig)) {
      throw new Error(`Duplicate unordered awakening color combination: ${sig} (${rawAw.id})`);
    }
    seenColorSets.add(sig);
    const def: AwakeningDef = {
      ...rawAw,
      minCarrierTier: rawAw.minCarrierTier as GemTier,
      minSocketTier: rawAw.minSocketTier as GemTier,
    };
    awakeningsById[def.id] = def;
    return def;
  });

  const configHash = fnv1aHex(
    JSON.stringify({
      gems,
      ruleCoresData,
      relicsData,
      enemies,
      mapsData,
      economy,
      meta,
      awakeningsData,
      spire: raw.spire ?? SPIRE_DATA,
      spireEncounters: raw.spireEncounters ?? SPIRE_ENCOUNTERS,
      spire2Relics: raw.spire2Relics ?? SPIRE2_RELICS_DATA,
    }),
  );

  return {
    gemColors: gems.gemColors,
    maxGemTier: gems.maxGemTier,
    tierNames: gems.tierNames,
    gemSpecs: gems.gemSpecs,
    socketValues: gems.socketValues,
    ruleCores: ruleCoresData.ruleCores,
    ruleCoreIds: Object.keys(ruleCoresData.ruleCores),
    relics: relicsData.relics,
    relicIds: Object.keys(relicsData.relics),
    enemyMeta: enemies.enemyMeta,
    maps,
    mapsById,
    totalStages,
    economy,
    lords: meta.lords,
    lordsById,
    lordIds: meta.lords.map((l) => l.id),
    unlockNodes: meta.unlockNodes,
    unlockNodesById,
    unlockNodeIds: meta.unlockNodes.map((n) => n.id),
    ascensions: meta.ascensions,
    awakenings,
    awakeningsById,
    awakeningIds: awakenings.map((a) => a.id),
    configHash,
  };
}

export const GAME_CONFIG: ValidatedGameConfig = validateGameConfig({
  gems: gemsRaw,
  ruleCores: ruleCoresRaw,
  relics: relicsRaw,
  enemies: enemiesRaw,
  maps: mapsRaw,
  economy: economyRaw,
  meta: metaRaw,
  awakenings: awakeningsRaw,
});
