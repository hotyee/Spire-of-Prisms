import { resolveRefractionForm } from '../core/spire2';
import type { EnemyArchetype, GemColor, GemTier } from '../core/types';

export interface MapBiomeTheme {
  id: string;
  label: string;
  voidTop: string;
  voidBottom: string;
  nebulaTint: string;
  starColor: string;
  hexFill: string;
  hexBevelLight: string;
  hexBevelDark: string;
  hexBorderGold: string;
  wallTop: string;
  wallSide: string;
  wallEdge: string;
  rockTop: string;
  rockAccent: string;
  pathStart: string;
  pathEnd: string;
  pathGlow: string;
  accentPrimary: string;
  accentSecondary: string;
}

export interface GemVisualSpec {
  color: GemColor;
  coreHex: string;
  midHex: string;
  deepHex: string;
  highlightHex: string;
  glowHex: string;
  beamCoreHex: string;
  beamOuterHex: string;
  pedestalTrimHex: string;
  facetSides: number;
}

export interface TierVisualSpec {
  tier: GemTier;
  crystalScale: number;
  facetRings: number;
  glowAlpha: number;
  hasDoubleSockets: boolean;
  hasGoldHalo: boolean;
  hasOrbitalRing: boolean;
  hasPrismCrown: boolean;
}

export type EnemySilhouette =
  | 'diamond_golem'
  | 'crystal_mite'
  | 'arrow_striker'
  | 'hex_bastion'
  | 'spectral_wraith'
  | 'dual_core_slime'
  | 'shard_droplet'
  | 'crowned_aura_warden'
  | 'titan_colossus'
  | 'prism_weaver'
  | 'tri_phase_devourer';

export interface EnemyVisualSpec {
  archetype: EnemyArchetype;
  silhouette: EnemySilhouette;
  bodyHex: string;
  rimHex: string;
  coreHex: string;
  glowHex: string;
  radiusScale: number;
  isTranslucent?: boolean;
  phaseColors?: [string, string, string];
}

export const OBSERVATORY_THEME = {
  id: 'arcane-neon-prism-observatory',
  voidBg: '#050814',
  voidDeep: '#090f22',
  champagneGold: '#d4af5a',
  champagneBright: '#f5d078',
  slateSurface: '#0f172a',
  slateRaised: '#1a2742',
  startPortal: '#38bdf8',
  checkpointGold: '#f59e0b',
  goalSanctum: '#fbbf24',
  dangerRed: '#f43f5e',
  textPrimary: '#f1f5f9',
  textMuted: '#94a3b8',
} as const;

/**
 * M6-A: Brass Astrolabe × Stained Glass × Matte Slate palette for Spire of Prisms ("斷光紀").
 * Keeps the board and backdrop muted so the 5 faceted gem colors are the sole high-saturation elements.
 */
export const ASTROLABE_THEME = {
  id: 'brass-astrolabe-stained-glass',
  brass: '#c49a45',
  brassBright: '#e6c87a',
  brassMuted: '#7a6332',
  slateMatte: '#2a303b',
  slateRaised: '#373e4c',
  walnutDark: '#1b1d24',
  amberPath: '#eab363',
  amberGlow: '#d99a3c',
  riftGate: '#e07a5f',
  coreSanctum: '#f4d58d',
  parchmentText: '#f0eadc',
  mistMuted: '#a8a296',
} as const;

export const MAP_BIOME_THEMES: Record<string, MapBiomeTheme> = {
  spire_act_1: {
    id: 'spire_act_1',
    label: '暮光石基',
    voidTop: '#242d3e',
    voidBottom: '#4f4642',
    nebulaTint: '#b0865c',
    starColor: '#f5e8cf',
    hexFill: '#2f3540',
    hexBevelLight: '#434b59',
    hexBevelDark: '#1c2028',
    hexBorderGold: '#c49a45',
    wallTop: '#4a505c',
    wallSide: '#2c313b',
    wallEdge: '#8f7d57',
    rockTop: '#3c404a',
    rockAccent: '#c49a45',
    pathStart: '#eab363',
    pathEnd: '#fce4a6',
    pathGlow: '#d99a3c',
    accentPrimary: '#d9a44e',
    accentSecondary: '#f0d8a8',
  },
  spire_act_2: {
    id: 'spire_act_2',
    label: '星穹迴廊',
    voidTop: '#161e33',
    voidBottom: '#2d3756',
    nebulaTint: '#6a5b8e',
    starColor: '#e8e2d5',
    hexFill: '#262d3d',
    hexBevelLight: '#384156',
    hexBevelDark: '#171c27',
    hexBorderGold: '#c8a256',
    wallTop: '#3f475c',
    wallSide: '#242938',
    wallEdge: '#9b8759',
    rockTop: '#32384a',
    rockAccent: '#c8a256',
    pathStart: '#e8b460',
    pathEnd: '#dbe4f8',
    pathGlow: '#c89b4b',
    accentPrimary: '#c8a256',
    accentSecondary: '#b8c4e0',
  },
  spire_act_3: {
    id: 'spire_act_3',
    label: '蝕光之巔',
    voidTop: '#14111d',
    voidBottom: '#332438',
    nebulaTint: '#7a454d',
    starColor: '#f3e3d3',
    hexFill: '#25212d',
    hexBevelLight: '#383142',
    hexBevelDark: '#15121a',
    hexBorderGold: '#d8b467',
    wallTop: '#41394b',
    wallSide: '#26202e',
    wallEdge: '#a88c58',
    rockTop: '#332c3b',
    rockAccent: '#e0a96d',
    pathStart: '#f0a25e',
    pathEnd: '#fff0c9',
    pathGlow: '#d98a4a',
    accentPrimary: '#e0a96d',
    accentSecondary: '#f3d9a4',
  },
  map_1_vein: {
    id: 'map_1_vein',
    label: '深空星象礦脈',
    voidTop: '#050814',
    voidBottom: '#0b132b',
    nebulaTint: '#1e3a8a',
    starColor: '#dbeafe',
    hexFill: '#10192e',
    hexBevelLight: '#1c2b4a',
    hexBevelDark: '#090f1e',
    hexBorderGold: '#d4af5a',
    wallTop: '#263552',
    wallSide: '#152038',
    wallEdge: '#64748b',
    rockTop: '#1e293b',
    rockAccent: '#38bdf8',
    pathStart: '#22d3ee',
    pathEnd: '#f5d078',
    pathGlow: '#38bdf8',
    accentPrimary: '#38bdf8',
    accentSecondary: '#d4af5a',
  },
  map_2_canyon: {
    id: 'map_2_canyon',
    label: '幽藍裂谷星河',
    voidTop: '#040918',
    voidBottom: '#0c1a38',
    nebulaTint: '#1d4ed8',
    starColor: '#bfdbfe',
    hexFill: '#0e1a33',
    hexBevelLight: '#1a2e54',
    hexBevelDark: '#081022',
    hexBorderGold: '#93c5fd',
    wallTop: '#23385c',
    wallSide: '#132240',
    wallEdge: '#7dd3fc',
    rockTop: '#172554',
    rockAccent: '#60a5fa',
    pathStart: '#38bdf8',
    pathEnd: '#a78bfa',
    pathGlow: '#60a5fa',
    accentPrimary: '#60a5fa',
    accentSecondary: '#a78bfa',
  },
  map_2_narrow_gold: {
    id: 'map_2_narrow_gold',
    label: '燦金秘銀窄廊',
    voidTop: '#0b0907',
    voidBottom: '#1c150c',
    nebulaTint: '#78350f',
    starColor: '#fef3c7',
    hexFill: '#181410',
    hexBevelLight: '#2b2217',
    hexBevelDark: '#0e0b08',
    hexBorderGold: '#f59e0b',
    wallTop: '#3a2d1e',
    wallSide: '#221a11',
    wallEdge: '#fbbf24',
    rockTop: '#292117',
    rockAccent: '#fde047',
    pathStart: '#fbbf24',
    pathEnd: '#fde68a',
    pathGlow: '#f59e0b',
    accentPrimary: '#f59e0b',
    accentSecondary: '#fde68a',
  },
  map_2_magma_rift: {
    id: 'map_2_magma_rift',
    label: '熾紅黑曜火山',
    voidTop: '#0e0608',
    voidBottom: '#230d12',
    nebulaTint: '#9a3412',
    starColor: '#fed7aa',
    hexFill: '#1a1014',
    hexBevelLight: '#2f1920',
    hexBevelDark: '#10080b',
    hexBorderGold: '#fb923c',
    wallTop: '#3b1f26',
    wallSide: '#221015',
    wallEdge: '#fb7185',
    rockTop: '#261419',
    rockAccent: '#f97316',
    pathStart: '#fb923c',
    pathEnd: '#f43f5e',
    pathGlow: '#f97316',
    accentPrimary: '#f97316',
    accentSecondary: '#fb7185',
  },
  map_3_prism_sanctum: {
    id: 'map_3_prism_sanctum',
    label: '終局星界聖壇',
    voidTop: '#080514',
    voidBottom: '#180d2e',
    nebulaTint: '#6b21a8',
    starColor: '#f3e8ff',
    hexFill: '#140f28',
    hexBevelLight: '#261c47',
    hexBevelDark: '#0b0818',
    hexBorderGold: '#e9d5ff',
    wallTop: '#312357',
    wallSide: '#1c1436',
    wallEdge: '#c084fc',
    rockTop: '#22173e',
    rockAccent: '#e879f9',
    pathStart: '#e879f9',
    pathEnd: '#38bdf8',
    pathGlow: '#c084fc',
    accentPrimary: '#c084fc',
    accentSecondary: '#38bdf8',
  },
  map_3_phantom_mine: {
    id: 'map_3_phantom_mine',
    label: '翠青以太裂隙',
    voidTop: '#040e12',
    voidBottom: '#0a2229',
    nebulaTint: '#115e59',
    starColor: '#ccfbf1',
    hexFill: '#0c1c22',
    hexBevelLight: '#16323c',
    hexBevelDark: '#071115',
    hexBorderGold: '#5eead4',
    wallTop: '#1d3b46',
    wallSide: '#10242c',
    wallEdge: '#2dd4bf',
    rockTop: '#132a32',
    rockAccent: '#2dd4bf',
    pathStart: '#2dd4bf',
    pathEnd: '#67e8f9',
    pathGlow: '#2dd4bf',
    accentPrimary: '#2dd4bf',
    accentSecondary: '#67e8f9',
  },
  map_3_obsidian_citadel: {
    id: 'map_3_obsidian_citadel',
    label: '緋紅黑曜重城',
    voidTop: '#0b050a',
    voidBottom: '#1e0b16',
    nebulaTint: '#881337',
    starColor: '#ffe4e6',
    hexFill: '#160d14',
    hexBevelLight: '#291724',
    hexBevelDark: '#0d070b',
    hexBorderGold: '#fda4af',
    wallTop: '#361c2c',
    wallSide: '#1f0f1a',
    wallEdge: '#f43f5e',
    rockTop: '#24121d',
    rockAccent: '#f43f5e',
    pathStart: '#fb7185',
    pathEnd: '#f59e0b',
    pathGlow: '#f43f5e',
    accentPrimary: '#f43f5e',
    accentSecondary: '#f59e0b',
  },
  stage_8_mirror_hall: {
    id: 'stage_8_mirror_hall',
    label: '鏡像銀青迴廊',
    voidTop: '#050b16',
    voidBottom: '#0f2036',
    nebulaTint: '#0369a1',
    starColor: '#e0f2fe',
    hexFill: '#0e192a',
    hexBevelLight: '#1c324f',
    hexBevelDark: '#070e19',
    hexBorderGold: '#7dd3fc',
    wallTop: '#243c5a',
    wallSide: '#132338',
    wallEdge: '#38bdf8',
    rockTop: '#16283e',
    rockAccent: '#bae6fd',
    pathStart: '#38bdf8',
    pathEnd: '#a5f3fc',
    pathGlow: '#38bdf8',
    accentPrimary: '#38bdf8',
    accentSecondary: '#bae6fd',
  },
  stage_9_star_plateaus: {
    id: 'stage_9_star_plateaus',
    label: '碎星金石高台',
    voidTop: '#0d0905',
    voidBottom: '#22170b',
    nebulaTint: '#a16207',
    starColor: '#fef9c3',
    hexFill: '#1a150e',
    hexBevelLight: '#302517',
    hexBevelDark: '#0f0c08',
    hexBorderGold: '#fde047',
    wallTop: '#42321b',
    wallSide: '#261d10',
    wallEdge: '#facc15',
    rockTop: '#2d2315',
    rockAccent: '#fef08a',
    pathStart: '#facc15',
    pathEnd: '#fb923c',
    pathGlow: '#eab308',
    accentPrimary: '#facc15',
    accentSecondary: '#fef08a',
  },
  stage_10_frost_choke: {
    id: 'stage_10_frost_choke',
    label: '極寒冰晶窄谷',
    voidTop: '#040a14',
    voidBottom: '#0b1e33',
    nebulaTint: '#0284c7',
    starColor: '#f0f9ff',
    hexFill: '#0b1829',
    hexBevelLight: '#183454',
    hexBevelDark: '#060d18',
    hexBorderGold: '#93c5fd',
    wallTop: '#1e3a5f',
    wallSide: '#10233d',
    wallEdge: '#60a5fa',
    rockTop: '#132a46',
    rockAccent: '#bfdbfe',
    pathStart: '#60a5fa',
    pathEnd: '#e0f2fe',
    pathGlow: '#38bdf8',
    accentPrimary: '#60a5fa',
    accentSecondary: '#e0f2fe',
  },
  stage_11_void_warps: {
    id: 'stage_11_void_warps',
    label: '雙門虛空裂島',
    voidTop: '#070412',
    voidBottom: '#190b2e',
    nebulaTint: '#7e22ce',
    starColor: '#f5d0fe',
    hexFill: '#130c26',
    hexBevelLight: '#28184d',
    hexBevelDark: '#090614',
    hexBorderGold: '#d8b4fe',
    wallTop: '#331e5e',
    wallSide: '#1d1038',
    wallEdge: '#c084fc',
    rockTop: '#211340',
    rockAccent: '#f0abfc',
    pathStart: '#c084fc',
    pathEnd: '#2dd4bf',
    pathGlow: '#a855f7',
    accentPrimary: '#c084fc',
    accentSecondary: '#2dd4bf',
  },
  stage_12_astral_ring: {
    id: 'stage_12_astral_ring',
    label: '終焉星環殿堂',
    voidTop: '#070510',
    voidBottom: '#1c1028',
    nebulaTint: '#be185d',
    starColor: '#fef08a',
    hexFill: '#150e24',
    hexBevelLight: '#2b1b45',
    hexBevelDark: '#0a0714',
    hexBorderGold: '#fde047',
    wallTop: '#3b2154',
    wallSide: '#221233',
    wallEdge: '#f472b6',
    rockTop: '#29173d',
    rockAccent: '#fde047',
    pathStart: '#f472b6',
    pathEnd: '#fde047',
    pathGlow: '#ec4899',
    accentPrimary: '#f472b6',
    accentSecondary: '#fde047',
  },
};

export function getMapBiomeTheme(mapId: string): MapBiomeTheme {
  return MAP_BIOME_THEMES[mapId] ?? MAP_BIOME_THEMES['map_1_vein']!;
}

export const GEM_VISUAL_SPECS: Record<GemColor, GemVisualSpec> = {
  red: {
    color: 'red',
    coreHex: '#fff1f2',
    midHex: '#f43f5e',
    deepHex: '#881337',
    highlightHex: '#fda4af',
    glowHex: '#fb7185',
    beamCoreHex: '#ffe4e6',
    beamOuterHex: '#f43f5e',
    pedestalTrimHex: '#fb7185',
    facetSides: 6,
  },
  blue: {
    color: 'blue',
    coreHex: '#f0f9ff',
    midHex: '#38bdf8',
    deepHex: '#0c4a6e',
    highlightHex: '#bae6fd',
    glowHex: '#22d3ee',
    beamCoreHex: '#e0f2fe',
    beamOuterHex: '#38bdf8',
    pedestalTrimHex: '#7dd3fc',
    facetSides: 4,
  },
  yellow: {
    color: 'yellow',
    coreHex: '#fefce8',
    midHex: '#facc15',
    deepHex: '#854d0e',
    highlightHex: '#fef08a',
    glowHex: '#fde047',
    beamCoreHex: '#fef9c3',
    beamOuterHex: '#facc15',
    pedestalTrimHex: '#fde047',
    facetSides: 5,
  },
  green: {
    color: 'green',
    coreHex: '#f0fdf4',
    midHex: '#22c55e',
    deepHex: '#14532d',
    highlightHex: '#bbf7d0',
    glowHex: '#4ade80',
    beamCoreHex: '#dcfce7',
    beamOuterHex: '#22c55e',
    pedestalTrimHex: '#4ade80',
    facetSides: 6,
  },
  purple: {
    color: 'purple',
    coreHex: '#faf5ff',
    midHex: '#a855f7',
    deepHex: '#4c1d95',
    highlightHex: '#e9d5ff',
    glowHex: '#c084fc',
    beamCoreHex: '#f3e8ff',
    beamOuterHex: '#a855f7',
    pedestalTrimHex: '#d8b4fe',
    facetSides: 8,
  },
};

export const TIER_VISUAL_PROGRESSION: Record<GemTier, TierVisualSpec> = {
  1: {
    tier: 1,
    crystalScale: 0.68,
    facetRings: 1,
    glowAlpha: 0.25,
    hasDoubleSockets: false,
    hasGoldHalo: false,
    hasOrbitalRing: false,
    hasPrismCrown: false,
  },
  2: {
    tier: 2,
    crystalScale: 0.74,
    facetRings: 2,
    glowAlpha: 0.34,
    hasDoubleSockets: false,
    hasGoldHalo: false,
    hasOrbitalRing: false,
    hasPrismCrown: false,
  },
  3: {
    tier: 3,
    crystalScale: 0.8,
    facetRings: 2,
    glowAlpha: 0.44,
    hasDoubleSockets: true,
    hasGoldHalo: false,
    hasOrbitalRing: false,
    hasPrismCrown: false,
  },
  4: {
    tier: 4,
    crystalScale: 0.85,
    facetRings: 3,
    glowAlpha: 0.56,
    hasDoubleSockets: true,
    hasGoldHalo: true,
    hasOrbitalRing: false,
    hasPrismCrown: false,
  },
  5: {
    tier: 5,
    crystalScale: 0.9,
    facetRings: 3,
    glowAlpha: 0.68,
    hasDoubleSockets: true,
    hasGoldHalo: true,
    hasOrbitalRing: true,
    hasPrismCrown: false,
  },
  6: {
    tier: 6,
    crystalScale: 0.95,
    facetRings: 3,
    glowAlpha: 0.8,
    hasDoubleSockets: true,
    hasGoldHalo: true,
    hasOrbitalRing: true,
    hasPrismCrown: true,
  },
  7: {
    tier: 7,
    crystalScale: 1.0,
    facetRings: 4,
    glowAlpha: 0.92,
    hasDoubleSockets: true,
    hasGoldHalo: true,
    hasOrbitalRing: true,
    hasPrismCrown: true,
  },
};

export const ENEMY_VISUAL_SPECS: Record<EnemyArchetype, EnemyVisualSpec> = {
  GRUNT: {
    archetype: 'GRUNT',
    silhouette: 'diamond_golem',
    bodyHex: '#94a3b8',
    rimHex: '#e2e8f0',
    coreHex: '#f8fafc',
    glowHex: '#cbd5e1',
    radiusScale: 0.95,
  },
  SWARM: {
    archetype: 'SWARM',
    silhouette: 'crystal_mite',
    bodyHex: '#fb923c',
    rimHex: '#ffedd5',
    coreHex: '#fff7ed',
    glowHex: '#f97316',
    radiusScale: 0.68,
  },
  CHARGER: {
    archetype: 'CHARGER',
    silhouette: 'arrow_striker',
    bodyHex: '#f97316',
    rimHex: '#fed7aa',
    coreHex: '#fef08a',
    glowHex: '#fb923c',
    radiusScale: 0.96,
  },
  JUGGER: {
    archetype: 'JUGGER',
    silhouette: 'hex_bastion',
    bodyHex: '#64748b',
    rimHex: '#f1f5f9',
    coreHex: '#38bdf8',
    glowHex: '#94a3b8',
    radiusScale: 1.18,
  },
  PHASER: {
    archetype: 'PHASER',
    silhouette: 'spectral_wraith',
    bodyHex: '#14b8a6',
    rimHex: '#99f6e4',
    coreHex: '#f0fdfa',
    glowHex: '#2dd4bf',
    radiusScale: 0.96,
    isTranslucent: true,
  },
  SPLITTER: {
    archetype: 'SPLITTER',
    silhouette: 'dual_core_slime',
    bodyHex: '#84cc16',
    rimHex: '#ecfccb',
    coreHex: '#d9f99d',
    glowHex: '#a3e635',
    radiusScale: 1.04,
  },
  SPLITTER_MINI: {
    archetype: 'SPLITTER_MINI',
    silhouette: 'shard_droplet',
    bodyHex: '#bef264',
    rimHex: '#f7fee7',
    coreHex: '#ffffff',
    glowHex: '#a3e635',
    radiusScale: 0.62,
  },
  HERALD: {
    archetype: 'HERALD',
    silhouette: 'crowned_aura_warden',
    bodyHex: '#ec4899',
    rimHex: '#fbcfe8',
    coreHex: '#fdf2f8',
    glowHex: '#f472b6',
    radiusScale: 1.15,
  },
  BERSERKER: {
    archetype: 'BERSERKER',
    silhouette: 'arrow_striker',
    bodyHex: '#dc2626',
    rimHex: '#fca5a5',
    coreHex: '#fde047',
    glowHex: '#ef4444',
    radiusScale: 1.04,
  },
  AEGIS: {
    archetype: 'AEGIS',
    silhouette: 'hex_bastion',
    bodyHex: '#0284c7',
    rimHex: '#bae6fd',
    coreHex: '#fde047',
    glowHex: '#38bdf8',
    radiusScale: 1.08,
  },
  REGEN: {
    archetype: 'REGEN',
    silhouette: 'dual_core_slime',
    bodyHex: '#059669',
    rimHex: '#a7f3d0',
    coreHex: '#d9f99d',
    glowHex: '#10b981',
    radiusScale: 1.06,
  },
  HEALER: {
    archetype: 'HEALER',
    silhouette: 'crowned_aura_warden',
    bodyHex: '#e2e8f0',
    rimHex: '#ffffff',
    coreHex: '#fef08a',
    glowHex: '#f8fafc',
    radiusScale: 1.02,
  },
  UNSTOPPABLE: {
    archetype: 'UNSTOPPABLE',
    silhouette: 'titan_colossus',
    bodyHex: '#ca8a04',
    rimHex: '#fef08a',
    coreHex: '#fb923c',
    glowHex: '#eab308',
    radiusScale: 1.2,
  },
  JAMMER: {
    archetype: 'JAMMER',
    silhouette: 'spectral_wraith',
    bodyHex: '#9333ea',
    rimHex: '#e9d5ff',
    coreHex: '#f472b6',
    glowHex: '#c084fc',
    radiusScale: 1.0,
  },
  CHANTER: {
    archetype: 'CHANTER',
    silhouette: 'spectral_wraith',
    bodyHex: '#d97706',
    rimHex: '#fef08a',
    coreHex: '#fbbf24',
    glowHex: '#f59e0b',
    radiusScale: 1.02,
  },
  PRISM_SHELL: {
    archetype: 'PRISM_SHELL',
    silhouette: 'hex_bastion',
    bodyHex: '#0891b2',
    rimHex: '#cffafe',
    coreHex: '#e879f9',
    glowHex: '#22d3ee',
    radiusScale: 1.14,
  },
  BOSS_STONEHIDE: {
    archetype: 'BOSS_STONEHIDE',
    silhouette: 'titan_colossus',
    bodyHex: '#be123c',
    rimHex: '#fda4af',
    coreHex: '#fde047',
    glowHex: '#f43f5e',
    radiusScale: 1.62,
  },
  BOSS_PHASEWEAVER: {
    archetype: 'BOSS_PHASEWEAVER',
    silhouette: 'prism_weaver',
    bodyHex: '#0891b2',
    rimHex: '#a5f3fc',
    coreHex: '#e879f9',
    glowHex: '#22d3ee',
    radiusScale: 1.65,
    isTranslucent: true,
  },
  BOSS_PRISMDEVOURER: {
    archetype: 'BOSS_PRISMDEVOURER',
    silhouette: 'tri_phase_devourer',
    bodyHex: '#c026d3',
    rimHex: '#f5d0fe',
    coreHex: '#fef08a',
    glowHex: '#e879f9',
    radiusScale: 1.78,
    phaseColors: ['#e11d48', '#f59e0b', '#d946ef'],
  },
  BOSS_SLAGCORE: {
    archetype: 'BOSS_SLAGCORE',
    silhouette: 'titan_colossus',
    bodyHex: '#c2410c',
    rimHex: '#fdba74',
    coreHex: '#fde047',
    glowHex: '#f97316',
    radiusScale: 1.62,
  },
  BOSS_OBSERVER: {
    archetype: 'BOSS_OBSERVER',
    silhouette: 'prism_weaver',
    bodyHex: '#0369a1',
    rimHex: '#bae6fd',
    coreHex: '#e0f2fe',
    glowHex: '#38bdf8',
    radiusScale: 1.66,
    isTranslucent: true,
  },
  BOSS_PALEASTRAL: {
    archetype: 'BOSS_PALEASTRAL',
    silhouette: 'tri_phase_devourer',
    bodyHex: '#475569',
    rimHex: '#fef08a',
    coreHex: '#ffffff',
    glowHex: '#fde047',
    radiusScale: 1.74,
  },
  BOSS_SHARDMOTHER: {
    archetype: 'BOSS_SHARDMOTHER',
    silhouette: 'prism_weaver',
    bodyHex: '#86198f',
    rimHex: '#f5d0fe',
    coreHex: '#e879f9',
    glowHex: '#d946ef',
    radiusScale: 1.6,
  },
  BOSS_SUNDIAL: {
    archetype: 'BOSS_SUNDIAL',
    silhouette: 'titan_colossus',
    bodyHex: '#b45309',
    rimHex: '#fde68a',
    coreHex: '#f59e0b',
    glowHex: '#fbbf24',
    radiusScale: 1.68,
  },
  BOSS_KALEIDOSCOPE: {
    archetype: 'BOSS_KALEIDOSCOPE',
    silhouette: 'tri_phase_devourer',
    bodyHex: '#0e7490',
    rimHex: '#a5f3fc',
    coreHex: '#f472b6',
    glowHex: '#22d3ee',
    radiusScale: 1.72,
    isTranslucent: true,
  },
};

export const VFX_PALETTE = {
  burn: '#fb7185',
  chill: '#38bdf8',
  freeze: '#bae6fd',
  shock: '#fde047',
  poison: '#4ade80',
  shatter: '#c084fc',
  critGold: '#fde047',
  prismRainbow: ['#f43f5e', '#facc15', '#22c55e', '#38bdf8', '#a855f7'] as const,
} as const;

export const SHAKE_PRESETS = {
  crit: { amplitudePx: 1.5, durationSec: 0.08 },
  detonate: { amplitudePx: 3.5, durationSec: 0.14 },
  mergeJump: { amplitudePx: 3.0, durationSec: 0.14 },
  leak: { amplitudePx: 5.5, durationSec: 0.22 },
  bossPhase: { amplitudePx: 5.5, durationSec: 0.24 },
} as const;

export function hexToPixiColor(hex: string): number {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const parsed = Number.parseInt(clean, 16);
  return Number.isFinite(parsed) ? parsed : 0xffffff;
}

export type ActiveRefractionFormId =
  | 'orange_flare'
  | 'green_blight'
  | 'purple_shatter'
  | 'white_prism';

export interface RefractionVisualSpec {
  id: ActiveRefractionFormId;
  coreHex: string;
  highlightHex: string;
  midHex: string;
  deepHex: string;
  glowHex: string;
  pedestalTrimHex: string;
  facetSides: number;
}

export const REFRACTION_VISUAL_SPECS: Record<ActiveRefractionFormId, RefractionVisualSpec> = {
  orange_flare: {
    id: 'orange_flare',
    coreHex: '#fff7ed',
    highlightHex: '#fed7aa',
    midHex: '#f97316',
    deepHex: '#9a3412',
    glowHex: '#fb923c',
    pedestalTrimHex: '#fdba74',
    facetSides: 6,
  },
  green_blight: {
    id: 'green_blight',
    coreHex: '#f0fdf4',
    highlightHex: '#bbf7d0',
    midHex: '#22c55e',
    deepHex: '#14532d',
    glowHex: '#4ade80',
    pedestalTrimHex: '#86efac',
    facetSides: 6,
  },
  purple_shatter: {
    id: 'purple_shatter',
    coreHex: '#faf5ff',
    highlightHex: '#e9d5ff',
    midHex: '#a855f7',
    deepHex: '#4c1d95',
    glowHex: '#c084fc',
    pedestalTrimHex: '#d8b4fe',
    facetSides: 6,
  },
  white_prism: {
    id: 'white_prism',
    coreHex: '#ffffff',
    highlightHex: '#f8fafc',
    midHex: '#cbd5e1',
    deepHex: '#64748b',
    glowHex: '#f8fafc',
    pedestalTrimHex: '#e2e8f0',
    facetSides: 8,
  },
};

/**
 * Returns the full crystal visual palette for an active optical refraction form
 * once the tower meets the `resolveRefractionForm` tier threshold (T3+ 2-color, T4+ 3-color).
 */
export function getTowerRefractionVisualSpec(
  primaryColor: GemColor,
  socketColors: readonly GemColor[],
  tier: GemTier,
): RefractionVisualSpec | null {
  if (socketColors.length === 0) return null;
  const form = resolveRefractionForm([primaryColor, ...socketColors], tier);
  if (!form) return null;
  return REFRACTION_VISUAL_SPECS[form.id as ActiveRefractionFormId] ?? null;
}

/**
 * Returns the optical refraction tint hex for a tower when its refraction form is active,
 * or null when only a single primary color is present or below tier threshold.
 */
export function getTowerRefractionTintHex(
  primaryColor: GemColor,
  socketColors: readonly GemColor[],
  tier: GemTier,
): string | null {
  return getTowerRefractionVisualSpec(primaryColor, socketColors, tier)?.glowHex ?? null;
}

