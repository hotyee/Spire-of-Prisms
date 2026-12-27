export type GemColor = 'red' | 'blue' | 'yellow' | 'green' | 'purple';
export type GemTier = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type AttackShape = 'hex_ring' | 'axis_pierce' | 'cross_chain' | 'ground_zone' | 'single_sniper';

export type TargetingMode = 'first' | 'strongest' | 'elite' | 'smart_spread';

export type TileKind =
  | 'void'
  | 'empty'
  | 'rock'
  | 'wall'
  | 'tower'
  | 'start'
  | 'checkpoint'
  | 'goal'
  | 'chasm'
  | 'mine'
  | 'ancient_prism'
  | 'plateau'
  | 'ember_crucible'
  | 'arc_pylon';

export type TerrainKind = 'vein' | 'lava' | 'mire' | 'ice_slide' | 'warp_a' | 'warp_b';

export interface WarpPair {
  a: HexCoord;
  b: HexCoord;
}

export type EnemyArchetype =
  | 'GRUNT'
  | 'SWARM'
  | 'CHARGER'
  | 'JUGGER'
  | 'PHASER'
  | 'SPLITTER'
  | 'SPLITTER_MINI'
  | 'HERALD'
  | 'BERSERKER'
  | 'AEGIS'
  | 'REGEN'
  | 'HEALER'
  | 'UNSTOPPABLE'
  | 'JAMMER'
  | 'CHANTER'
  | 'PRISM_SHELL'
  | 'BOSS_STONEHIDE'
  | 'BOSS_PHASEWEAVER'
  | 'BOSS_PRISMDEVOURER'
  | 'BOSS_SLAGCORE'
  | 'BOSS_OBSERVER'
  | 'BOSS_PALEASTRAL'
  | 'BOSS_SHARDMOTHER'
  | 'BOSS_SUNDIAL'
  | 'BOSS_KALEIDOSCOPE';

export type GamePhase = 'SPIRE_MAP' | 'PLACE_5' | 'PREP' | 'COMBAT' | 'REWARD' | 'VICTORY' | 'DEFEAT';

export interface HexCoord {
  q: number;
  r: number;
}

export interface GemSpec {
  color: GemColor;
  name: string;
  elementName: string;
  shapeName: string;
  shape: AttackShape;
  hexFill: string;
  hexGlow: string;
  attackSpeed: number; // attacks per second
  range: [number, number, number, number, number, number, number]; // T1..T7
  effectiveness: number;
  baseDamage: [number, number, number, number, number, number, number]; // T1..T7
  // Socketed base stats (before * effectiveness)
  socketSummary: string;
  sameColorSummary: string;
  chassisSummary: string;
}

export interface SocketedGem {
  color: GemColor;
  tier: GemTier;
  overcharge?: number; // >0 if socketed from an overcharged 4x/5x T5 merge
}

export interface Tower {
  id: number;
  coord: HexCoord;
  color: GemColor;
  tier: GemTier;
  overcharge: number; // 0 normal; 1 (4xT5): 2x dmg + 2nd Rule Core slot; 2 (5xT5): 4x dmg + 2nd Rule Core + All 5 Elements
  elementSockets: SocketedGem[]; // 1 for T1-T2, 2 for T3-T4, 3 for T5-T7 (+limit break to 4 on T4+)
  slotLimitBroken?: boolean; // true when T4+ tower paid slotExpandCost to unlock 4 element sockets
  awakeningId?: string | null; // multi-color awakened form ID (e.g. 'AW-BY', 'AW-PRISM')
  masteryLevel?: number; // 0..2 specialization mastery for 2/3-color awakened towers
  awakeningAttackCounter?: number; // deterministic attack counter for periodic awakening procs (e.g. AW-RYGP / AW-RBY every 3rd hit)
  waveKillStacks?: number; // per-wave kill ramp stacks for AW-RGP (cap 40 => +80%, reset each wave)
  ruleCoreIds: string[]; // max 1 normally, max 2 when overcharge >= 1
  targeting: TargetingMode;
  pinnedDir: number | null; // 0..5 for Blue 60° pierce
  pinnedHex: HexCoord | null; // for Green ground zone
  cooldown: number;
  mergeHasteBonus: number; // +0.15 when built via jump-merge while holding RL-08
  totalDamage: number;
  kills: number;
  lastFireAngle: number;
  lastFireTime: number;
  lastShotCrit?: boolean; // transient per-shot flag for RL-26 crit cooldown reduction
  /** M7-A: true when this tower is a free Mirror Architect reflection linked to `mirrorOwnerId`. */
  isMirrorEcho?: boolean;
  mirrorOwnerId?: number;
}

export interface AwakeningDef {
  id: string;
  name: string;
  badge: string;
  colors: GemColor[];
  minCarrierTier: GemTier;
  minSocketTier: GemTier;
  cost: number;
  primaryColor: string;
  secondaryColor: string;
  shortTag: string;
  description: string;
}

export interface CandidateGem {
  index: number;
  coord: HexCoord;
  color: GemColor;
  tier: GemTier;
  locked?: boolean;
}

export interface PoisonStack {
  dps: number; // true DPS per stack
  remaining: number;
}

export interface Enemy {
  id: number;
  archetype: EnemyArchetype;
  name: string;
  isElite: boolean;
  isBoss: boolean;
  hp: number;
  maxHp: number;
  baseSpeed: number; // hexes per second
  baseArmor: number;
  leakCost: number;
  rewardGold: number;
  // Position along hex path or phaser line
  x: number; // normalized hex-pixel units (size = 1)
  y: number;
  currentHex: HexCoord;
  path: HexCoord[];
  pathIndex: number; // moving toward path[pathIndex]
  progress: number; // total hexes traveled for 'first' targeting
  // Topology behaviors
  lastMoveDir: number; // 0..5 or -1
  straightSteps: number; // Charger acceleration
  recentTurnTimer: number; // >0 within 1.0s of 60°/120° turn (for RC-15)
  rallyTimer?: number; // >0 briefly after a nearby elite dies under 'rally' affix
  phasedWallKeys: string[]; // Phaser tracks obstacles already damaged by
  // Boss behaviors
  bossThresholdTriggered: number; // 0..3 for Stonehide 25% spawns
  bossStepCounter: number; // for Phaseweaver teleport/phase
  bossPhase: 1 | 2 | 3; // for Prism Devourer 3-phase transitions
  bossOverheatTimer?: number; // >0 during Slagcore overheat surge (+32% speed)
  // Aura (applied each tick from nearby Herald)
  auraDamageReduction: number;
  auraSpeedBonus: number;
  // Statuses
  burnDps: number;
  burnRemaining: number;
  chillRatio: number; // 0..0.72
  chillRemaining: number;
  frostAccum: number;
  freezeRemaining: number;
  freezeImmunity: number;
  stunRemaining?: number;
  stunImmunity?: number;
  pullImmunity?: number; // 2.0s anti-permalock immunity after AW-BGP gravity pull
  bossTenacityMax: number;
  shockBonus: number; // e.g., 0.24
  shockRemaining: number;
  shatterAmount: number;
  shatterRemaining: number;
  poisonStacks: PoisonStack[];
  detonateCooldown: number; // RC-07 per-target CD
  hazardLingerTimer: number; // RC-04
  hazardLingerDps: number;
  // M3.16 new enemy & Blinker ability states
  shieldHp?: number;
  shieldMax?: number;
  shieldTimer?: number;
  shieldCooldown?: number;
  blinkCooldown?: number;
  healCooldown?: number;
  aliveTime?: number;
  collapseCooldown?: number; // M3.20 AW-RBY elemental collapse 2.0s CD
  prismMarkRemaining?: number; // M3.24 AW-PRISM 3.0s mark (+15% dmg from 2/3-color awakened towers)
  // M3 Spire Runic Slates & Checkpoint Affixes
  vulnRemaining?: number; // refraction / relic bonus damage taken
  vulnBonus?: number; // damage taken multiplier bonus while vulnerable (default 0.25)
  slateCatalyzeCd?: number; // legacy field retained for save compatibility
  repulseImmunity?: number; // slate_repulse: 5.0s pushback immunity
  vortexImmunity?: number; // slate_vortex: 5.0s pull immunity
  displacementCount?: number; // total spatial slate push/pull count (cap: Boss 2, normal 3)
  stasisExtendCd?: number; // slate_stasis: 4.0s status-extension cooldown
  bendImbalanceRemaining?: number; // slate_bend: 3.5s (+40% gem tower damage taken)
  spatialImbalanceRemaining?: number; // Sculptor passive: 4.0s (+35% gem tower damage taken)
  antiHealRemaining?: number; // S2R-S04: blocks healing on Boss/Elite during spatial imbalance
  triggeredCheckpoints?: string[]; // hexKeys of checkpoints already triggered by this enemy
  // #3 Color-counter enemy mechanics
  hardenHits?: number;
  hardenArmor?: number;
  kineticTime?: number;
  chantCooldown?: number;
  chantCastRemaining?: number;
  // Visual flash
  hitFlash: number;
}

export interface HazardZone {
  id: number;
  coord: HexCoord;
  sourceTowerId: number;
  tickDamage: number;
  remaining: number;
  tickTimer: number;
  tier: GemTier;
  overcharge: number;
  socketedGems: SocketedGem[];
  ruleCoreIds: string[];
  sameColorBonus: boolean;
}

export type UnlockTier = 'starter' | 'advanced';

export interface RuleCoreDef {
  id: string;
  name: string;
  rarity: 'common' | 'rare' | 'legendary';
  category: 'shape' | 'element' | 'geometry';
  unlockTier: UnlockTier;
  compatibleColors: GemColor[] | 'any';
  shortTag: string;
  description: string;
}

export interface RelicDef {
  id: string;
  name: string;
  category: 'maze' | 'economy' | 'element' | 'risk';
  unlockTier: UnlockTier;
  description: string;
}

export interface WaveSpawnGroup {
  archetype: EnemyArchetype;
  count: number;
  hpPerUnit: number;
  interval: number; // seconds between spawns
  delay: number; // initial delay
}

export interface WaveDef {
  waveNumber: number; // 1..10
  title: string;
  isElite?: boolean;
  isBoss?: boolean;
  summaryTag: string;
  groups: WaveSpawnGroup[];
  clearGold: number;
}

export interface MapModifier {
  tag: string;
  goldMult?: number;
  armorBonus?: number;
  hpMult?: number;
  fireResist?: number;
  phaserCountMult?: number;
  bonusEntryHeal?: number;
  bonusEntryGold?: number;
  bonusWave1Draws?: number;
  guaranteedHighRarityCore?: boolean;
}

export interface MapDef {
  id: string;
  index: number; // Legacy difficulty/tier tag (0..2)
  stageNumber: number; // 1..7 sequential campaign stage number
  name: string;
  subtitle: string;
  modifier?: MapModifier;
  cols: number;
  rows: number;
  /** Optional offset-space bounding box of the playable area (camera fit for non-rectangular boards). */
  view?: { minCol: number; maxCol: number; minRow: number; maxRow: number };
  start: HexCoord;
  checkpoints: HexCoord[];
  goal: HexCoord;
  rocks: HexCoord[];
  voidHexes?: HexCoord[];
  chasms?: HexCoord[];
  mines?: HexCoord[];
  ancientPrisms?: HexCoord[];
  plateaus?: HexCoord[];
  terrain?: Record<string, TerrainKind>;
  warpPair?: WarpPair | null;
  waves: WaveDef[];
}

export interface VisualEvent {
  id: number;
  kind:
    | 'beam'
    | 'ring'
    | 'chain'
    | 'sniper'
    | 'float_text'
    | 'burst'
    | 'phase_dmg';
  color: string;
  x1: number;
  y1: number;
  x2?: number;
  y2?: number;
  hexes?: HexCoord[];
  points?: Array<{ x: number; y: number }>;
  text?: string;
  age: number;
  duration: number;
}

export type DomainEvent =
  | { kind: 'visual'; event: VisualEvent }
  | { kind: 'sound'; cue: string };

export type ShopItemKind = 'rule_core' | 'relic' | 'heal' | 'terraform';

export interface ShopItem {
  kind: ShopItemKind;
  id: string; // coreId, relicId, 'heal', or terraformCard.uid
  price: number;
  purchased: boolean;
  terraformCard?: TerraformCard;
}

export interface BetweenMapShop {
  items: ShopItem[];
  rerollCost: number;
  rerollsUsed: number;
}

export interface RewardDraft {
  source: 'elite' | 'map_clear';
  ruleCoreOptions: string[];
  pickedRuleCore: boolean;
  relicOptions: string[];
  pickedRelic: boolean;
  needsRestChoice: boolean; // +5 HP vs +45 G between maps
  pickedRest: boolean;
  nextMapOptions: string[]; // Stage-next map IDs for cross-map selection
  pickedNextMapId: string | null;
  rerollsLeft: number; // from RL-15 (and M2-C talents)
  shop?: BetweenMapShop | null; // Between-Map Prism Shop (map_clear only)
}

export type LordId = 'architect' | 'alchemist' | 'geometer' | 'gambler';
export type SchoolId =
  | 'tinker'
  | 'ember_mortar'
  | 'volt_conductor'
  | 'prism_lens'
  | 'prism_weaver'
  | 'sculptor';

export type UnlockNodeId =
  | 'alchemy_workshop'
  | 'ancient_leylines'
  | 'prism_guild'
  | 'advanced_cores'
  | 'advanced_relics'
  | 'prism_awakening'
  | 'specialist_lords'
  | 'gambler_lord';

export interface LordDef {
  id: LordId;
  name: string;
  icon: string;
  shortPerk: string;
  description: string;
  hpDelta: number;
  goldDelta: number;
  freeRerollsPerMap: number;
  startingRuleCoreId: string | null;
  startingRelicId: string | null;
  colorWeightBonus: { color: GemColor; mult: number } | null;
  bluePierceRangeBonus: number;
  samePairBoostChance: number;
  fixedRerollCost: number | null;
  poolUpgradeCostMult: number;
  defaultUnlocked: boolean;
  requiredUnlockNode: UnlockNodeId | null;
}

export interface UnlockNodeDef {
  id: UnlockNodeId;
  tier: 1 | 2 | 3;
  name: string;
  icon: string;
  cost: number;
  shortTag: string;
  description: string;
}

export interface AscensionDef {
  level: number;
  name: string;
  description: string;
}

export interface RunConfig {
  mapId: string;
  lordId: LordId;
  ascension: number; // 0..10 (legacy compatibility; campaign defaults to 0)
  unlockedFeatures: UnlockNodeId[];
}

export interface RunConfigInput {
  mapId?: string;
  lordId?: LordId;
  schoolId?: SchoolId;
  spire2Mode?: boolean;
  ascension?: number;
  unlockedFeatures?: readonly UnlockNodeId[];
}

export type SpireAct = 1 | 2 | 3;
export type SpireNodeKind = 'combat' | 'elite' | 'shrine' | 'shop' | 'event' | 'campfire' | 'boss';
export type SpireAffixId =
  | 'armored'
  | 'swift'
  | 'bulky'
  | 'rich'
  | 'shielded'
  | 'haste_turn'
  | 'toxic_wake'
  | 'rally'
  | 'fortified_boss'
  | 'cursed_path'
  | 'hardened_carapace'
  | 'kinetic_rush'
  | 'synchronized'
  | 'heavy_leak';
export type SpireRewardKind = 'gold' | 'relic' | 'gem' | 'checkpoint' | 'slate';
export type SpireShapeId =
  | 'ring'
  | 'wing_nw'
  | 'wing_ne'
  | 'wing_e'
  | 'wing_se'
  | 'wing_sw'
  | 'wing_w'
  | 'long_axis'
  | 'waist';
export type SpireShapeTag = 'path' | 'space' | 'uniform';
export type SpireCampfireChoice =
  | 'heal'
  | 'upgrade_pool'
  | 'haste_tower'
  | 'rest'
  | 'upgrade'
  | 'copy'
  | 'salvage';

export type RunicSlateId =
  | 'slate_repulse'
  | 'slate_vortex'
  | 'slate_stasis'
  | 'slate_bend'
  | 'slate_alchemy'
  | 'slate_path_haste'
  | 'slate_sniper'
  | 'slate_solo'
  | 'slate_axis'
  | 'slate_purity'
  | 'slate_prism_amp';

export type TerraformCardKind =
  | 'checkpoint'
  | 'ancient_prism'
  | 'ember_crucible'
  | 'arc_pylon'
  | 'slate';

export interface TerraformCard {
  uid: string;
  kind: TerraformCardKind;
  name: string;
  badge: string;
  description: string;
  slateId?: RunicSlateId;
  charges?: number;
}

export type SpirePacingPattern = 'steady' | 'vanguard' | 'surge' | 'flank' | 'champion';

export interface SpireNodeContract {
  riskId: string;
  riskName: string;
  riskLabel: string;
  speedMult: number;
  hpMult: number;
  armorBonus: number;
  extraAffix: boolean;
  rewardId: string;
  rewardLabel: string;
  bonusGold: number;
  bonusRerolls: number;
  bonusSlate: number;
  upgradeLowestTower: boolean;
  healHp: number;
  fallbackGold: number;
}

export interface SpireNode {
  id: string;
  act: SpireAct;
  floor: number;
  col: number;
  kind: SpireNodeKind;
  nextIds: string[];
  legionName?: string;
  enemyArchetypes?: EnemyArchetype[];
  affixes?: SpireAffixId[];
  pacingPattern?: SpirePacingPattern;
  rewardKind?: SpireRewardKind;
  rewardLabel?: string;
  contract?: SpireNodeContract;
  waveDef?: WaveDef;
}

export type SpireEventId =
  | 'meteor_forge'
  | 'astral_usurer'
  | 'shattered_obelisk'
  | 'void_crucible'
  | 'geologist_notes'
  | 'lost_caravan'
  | 'time_rift'
  | 'gilded_altar'
  | 'prism_spring'
  | 'stardust_vault';

export interface SpireRunState {
  act: SpireAct;
  floor: number;
  totalFloorsCleared: number;
  graph: SpireNode[];
  currentNodeId: string | null;
  visitedNodeIds: string[];
  activeNodeId: string | null;
  activeAffixes: SpireAffixId[];
  /** M7-C: Sculptor free 3-pick-1 spatial slate card choices offered at floor start. */
  pendingSculptorChoices?: TerraformCard[];
  terraformHand: TerraformCard[];
  /** M5-E2: current playable hexagon-based shape (axial cells, row-major offset order). */
  shapeCells: HexCoord[];
  /** M5-E2: set after an Act 1/2 boss; blocks node selection until CHOOSE_SPIRE_EXPANSION. */
  pendingExpansion?: { options: SpireShapeId[] };
  /** M5-E2: shapes chosen so far (index 0 = after Act 1 boss). */
  expansionHistory: SpireShapeId[];
  /** M5-E2: extra PLACE_5 draws granted to the next combat (expansion compensation). */
  bonusDraws: number;
  /** Spire 2.0 Endless Mode: number of endless floors (22+) cleared after Act 3 Boss. */
  endlessFloorsCleared?: number;
}

export interface SpawnQueueEntry {
  time: number;
  archetype: EnemyArchetype;
  hp: number;
}

export interface GameState {
  seed: number;
  rngState: number;
  runConfig: RunConfig;
  tick: number;
  mapIndex: number; // 0 = Map 1, 1 = Map 2, 2 = Map 3
  mapId: string;
  map: MapDef;
  wave: number; // 1..10 (11+ in Endless Mode)
  endlessMode?: boolean;
  phase: GamePhase;
  spire?: SpireRunState;
  /** active redesigned school (falls back to mapped legacy runConfig.lordId). */
  schoolId?: SchoolId;
  /** prism_lens: restored ancient_prism hexKey -> outgoing axial dirIdx (0..5). */
  prismDirs?: Record<string, number>;
  /** M7-B: Resonance Alchemist free bonus draws triggered by merges this wave (0..3). */
  resonanceChainsThisWave?: number;
  prismWeaverShiftsThisWave?: number;
  /** S2R-P05 萬華鏡碎晶: tower IDs that already triggered +10G this floor (max once per tower per floor). */
  prismWeaverShiftTowerIdsThisWave?: number[];
  demolishesThisFloor?: number;
  meltsThisFloor?: number;
  extractsThisFloor?: number;
  nearGateRefundsThisFloor?: number;
  /** S2R-C11 蝕影標本: total maxHp gained this run (cap +6 regardless of starting HP). */
  eclipseSpecimenGained?: number;
  /** Spire 2.0 M8-A: enables 3 primary colors, 4-tier streamlined pool, and 15 HP pacing. */
  spire2Mode?: boolean;
  /** Spire 2.0 M8-B: HP snapshot at wave start for flawless wave-clear bonus (+15G). */
  waveStartHp?: number;
  /** Spire 2.0 M8-C: hexKeys charged by a merge Refraction Pulse (+30% next wave). */
  pulsedHexes?: string[];
  /** Deterministic cooldown timers (seconds) for pulsing path slates (`slate_repulse`, `slate_vortex`). */
  slatePulseTimers?: Record<string, number>;
  hp: number;
  maxHp: number;
  tempShield: number; // from RL-14
  gold: number;
  poolLevel: number; // 1..8
  drawsRemainingThisWave: number; // 2 on wave 1 (3 with RL-04), 1 otherwise
  rerollsThisWave: number;
  freeRerollsLeftThisMap: number; // from Architect lord
  freeTransmutesLeftThisMap: number; // from free_transmute talent
  freeRuleCoreSwapsLeft: number;
  // PRD pity counters
  lowTierDryStreak: number;
  colorDryStreak: Record<GemColor, number>;
  // Board state keyed by "q,r"
  tiles: Record<string, TileKind>;
  terrain: Record<string, TerrainKind>;
  elevation: Record<string, number>; // 1 for plateau hexes, 0/absent for ground level
  slates?: Record<string, RunicSlateId>; // M3 Runic Floor Slates keyed by "q,r"
  restoredPrisms: string[]; // hexKeys of restored ancient_prism landmarks
  towers: Tower[];
  candidates: CandidateGem[];
  selectedCandidateIndex: number | null;
  selectedTowerId: number | null;
  overloadTowerId: number | null; // RL-16 designated T3+ tower with extra rule core slot
  // Current validated ground path
  path: HexCoord[];
  baselinePathSeconds: number;
  // Cross-map inventory
  ruleCoreBag: string[]; // legacy ruleCore IDs
  gemBag: SocketedGem[]; // unequipped support gems available for free re-socketing
  relics: string[];
  // Active combat entities
  enemies: Enemy[];
  hazards: HazardZone[];
  spawnQueue: SpawnQueueEntry[];
  waveElapsed: number;
  simTime: number;
  nextEntityId: number;
  nextVisualId: number;
  // Reward draft modal
  rewardDraft: RewardDraft | null;
  // Visual & Audio transient queues (cleared/aged by renderer, excluded from logic hash)
  visualEvents: VisualEvent[];
  soundQueue: string[];
  // Run stats
  totalKills: number;
  totalLeaks: number;
  totalMerges: number;
  totalSockets: number;
}
