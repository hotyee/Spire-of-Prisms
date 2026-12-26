import { markSpatialImbalance } from './schools';
import { handleSpireWaveClear } from './spire';
import {
  applyShattererOathImmediate,
  drawSpire2RelicChoices,
  getAvailableSpire2RelicIds,
  getBlackMarketExtraSlateCount,
  getBlackMarketPriceMult,
  getBlackMarketSlatePriceMult,
  getCatalystDotMult,
  getSpire2ShopHealAmount,
  isShopHealBlocked,
  SPIRE2_RELICS_BY_ID,
} from './spire2-relics';
import { getSpatialSlatePulseCooldownMult, hasGravityShockRelic } from './spire2-school-relics';
import { createTerraformCard, generateTerraformChoices } from './terraform';
import {
  applyElementalPayloads,
  dealDamageToEnemy,
  fireTower,
  getTowerModifierBonusForEnemy,
  interruptChanter,
  isObstacleTile,
  spawnEnemy,
  triggerConductiveArc,
  triggerRailCritArc,
  triggerSupportGemProcs,
  tryCryoArbiterExecute,
  type ElementalPayloadEntry,
} from './combat';
import {
  ECONOMY,
  GEM_COLORS,
  LORDS_BY_ID,
  RELIC_IDS,
  RULE_CORE_IDS,
  RULE_CORES,
  SPIRE_DATA,
} from './data';
import {
  axialToUnitPixel,
  hexDirectionIndex,
  hexDistance,
  hexEquals,
  hexKey,
  hexLineBetween,
} from './hex';
import { SeededRNG } from './rng';
import {
  getTowerAttackSpeed,
  getTowerEffectiveness,
  hasFeature,
  hasRelic,
  pushSound,
  pushVisual,
  withRng,
} from './state';
import type { Enemy, GameState, HexCoord, WaveDef } from './types';

export function getBetweenMapRestHealAmount(state: GameState): number {
  return state.runConfig.ascension >= 3 ? 2 : ECONOMY.restHealAmount;
}

/**
 * Deterministic procedural wave generator for Endless Mode (waveNumber > map.waves.length).
 * Scales HP exponentially from Map 3 W9/W10 baseline and rotates high-pressure enemy compositions,
 * with a rotating Endless Boss wave every `ECONOMY.endless.bossInterval` waves (W15, W20, W25...).
 */
export function getEndlessWaveDef(waveNumber: number, map: { waves: readonly WaveDef[] }): WaveDef {
  const baseLen = map.waves.length;
  const endlessIdx = Math.max(1, waveNumber - baseLen);
  const scale = Math.pow(ECONOMY.endless.hpGrowthPerWave, endlessIdx);
  const isBoss = endlessIdx % ECONOMY.endless.bossInterval === 0;
  const isElite = !isBoss && endlessIdx % 2 === 0;
  const clearGold = Math.round((isBoss ? 80 : 45) + endlessIdx * 8);

  if (isBoss) {
    const bossCycle = Math.floor(endlessIdx / ECONOMY.endless.bossInterval - 1) % 3;
    const bossArch =
      bossCycle === 0 ? 'BOSS_STONEHIDE' : bossCycle === 1 ? 'BOSS_PHASEWEAVER' : 'BOSS_PRISMDEVOURER';
    const bossLabel =
      bossCycle === 0 ? '磐岩泰坦' : bossCycle === 1 ? '相位織影' : '稜鏡吞噬者';
    const bossHp = Math.round(88000 * scale);
    const escortHp = Math.round(11500 * scale);
    return {
      waveNumber,
      title: `無盡首領 · ${bossLabel}`,
      isBoss: true,
      summaryTag: `♾️ Boss ${bossLabel} + 光環×3 + 幽靈×9`,
      clearGold,
      groups: [
        { archetype: 'HERALD', count: 3, hpPerUnit: escortHp, interval: 1.45, delay: 0.25 },
        { archetype: bossArch, count: 1, hpPerUnit: bossHp, interval: 1.2, delay: 1.8 },
        { archetype: 'PHASER', count: 9, hpPerUnit: Math.round(6500 * scale), interval: 0.9, delay: 3.2 },
      ],
    };
  }

  const pattern = (endlessIdx - 1) % 4;
  if (pattern === 0) {
    const jCount = 6 + Math.min(8, Math.floor(endlessIdx / 3));
    return {
      waveNumber,
      title: `無盡浪潮 #${endlessIdx}`,
      isElite,
      summaryTag: `重甲×${jCount} + 衝鋒×14 + 光環×3`,
      clearGold,
      groups: [
        { archetype: 'JUGGER', count: jCount, hpPerUnit: Math.round(16800 * scale), interval: 1.35, delay: 0.25 },
        { archetype: 'CHARGER', count: 14, hpPerUnit: Math.round(7000 * scale), interval: 0.95, delay: 1.8 },
        { archetype: 'HERALD', count: 3, hpPerUnit: Math.round(11200 * scale), interval: 1.45, delay: 3.2 },
      ],
    };
  }
  if (pattern === 1) {
    const pCount = 12 + Math.min(10, Math.floor(endlessIdx / 2));
    return {
      waveNumber,
      title: `無盡幽影 #${endlessIdx}`,
      isElite,
      summaryTag: `相位瞬移怪×${pCount} + 分裂×9`,
      clearGold,
      groups: [
        { archetype: 'PHASER', count: pCount, hpPerUnit: Math.round(6800 * scale), interval: 0.9, delay: 0.25 },
        { archetype: 'SPLITTER', count: 9, hpPerUnit: Math.round(9800 * scale), interval: 1.05, delay: 1.8 },
      ],
    };
  }
  if (pattern === 2) {
    return {
      waveNumber,
      title: `無盡蟲海 #${endlessIdx}`,
      isElite,
      summaryTag: `蟲群×28 + 光環×4 + 重甲×6`,
      clearGold,
      groups: [
        { archetype: 'SWARM', count: 28, hpPerUnit: Math.round(3500 * scale), interval: 0.5, delay: 0.25 },
        { archetype: 'HERALD', count: 4, hpPerUnit: Math.round(12000 * scale), interval: 1.45, delay: 1.8 },
        { archetype: 'JUGGER', count: 6, hpPerUnit: Math.round(18000 * scale), interval: 1.35, delay: 3.4 },
      ],
    };
  }
  return {
    waveNumber,
    title: `無盡強襲 #${endlessIdx}`,
    isElite,
    summaryTag: `分裂×12 + 衝鋒×14 + 相位瞬移怪×9 + 光環×3`,
    clearGold,
    groups: [
      { archetype: 'SPLITTER', count: 12, hpPerUnit: Math.round(10200 * scale), interval: 1.05, delay: 0.25 },
      { archetype: 'CHARGER', count: 14, hpPerUnit: Math.round(7500 * scale), interval: 0.95, delay: 1.8 },
      { archetype: 'PHASER', count: 9, hpPerUnit: Math.round(7200 * scale), interval: 0.9, delay: 3.2 },
      { archetype: 'HERALD', count: 3, hpPerUnit: Math.round(12200 * scale), interval: 1.45, delay: 4.5 },
    ],
  };
}

export function getWaveDefForState(state: GameState, waveNumber = state.wave): WaveDef | undefined {
  if (waveNumber >= 1 && waveNumber <= state.map.waves.length) {
    return state.map.waves[waveNumber - 1];
  }
  if (state.endlessMode && waveNumber > state.map.waves.length) {
    return getEndlessWaveDef(waveNumber, state.map);
  }
  return undefined;
}

export function enterEndlessMode(state: GameState): boolean {
  if (state.phase !== 'VICTORY' || state.endlessMode) return false;
  state.endlessMode = true;
  state.wave = state.map.waves.length + 1;
  state.gold += ECONOMY.endless.entryGoldBonus;
  state.hp = Math.min(state.maxHp, state.hp + ECONOMY.endless.entryHealAmount);
  state.rerollsThisWave = 0;
  state.freeRuleCoreSwapsLeft = ECONOMY.freeRuleCoreSwapsPerWave;
  state.drawsRemainingThisWave = 1;
  state.candidates = [];
  state.selectedCandidateIndex = null;
  state.rewardDraft = null;
  state.phase = 'PLACE_5';
  pushSound(state, 'boss_horn');
  return true;
}

export function startWave(state: GameState): boolean {
  if (state.phase !== 'PREP') return false;
  const waveDef = getWaveDefForState(state);
  if (!waveDef) return false;

  const asc = state.runConfig.ascension;
  const ascHpMult =
    (asc >= 1 ? SPIRE_DATA.ascensionTuning.a1HpMult : 1) *
    (state.spire2Mode && asc >= 10 ? SPIRE_DATA.ascensionTuning.a10HpMult : 1);
  const hpMult = (state.map.modifier?.hpMult ?? 1) * ascHpMult;
  const phaserCountMult = state.map.modifier?.phaserCountMult ?? 1;

  state.spawnQueue = [];
  state.slatePulseTimers = {};
  const isSynchronized = !waveDef.isBoss && Boolean(state.spire?.activeAffixes?.includes('synchronized'));
  for (const g of waveDef.groups) {
    const unitCount = g.archetype === 'PHASER' ? Math.max(1, Math.round(g.count * phaserCountMult)) : g.count;
    const unitHp = Math.max(1, Math.round(g.hpPerUnit * hpMult));
    const clusterSync = isSynchronized && unitCount >= 3;
    for (let i = 0; i < unitCount; i++) {
      const time = clusterSync
        ? g.delay + Math.floor(i / 3) * 3 * g.interval + (i % 3) * 0.08
        : g.delay + i * g.interval;
      state.spawnQueue.push({
        time,
        archetype: g.archetype,
        hp: unitHp,
      });
    }
  }

  // Ascension 2+: Elite battles gain +1 additional HERALD escort (excludes Boss in Spire 2.0)
  const triggerA2Herald = state.spire2Mode
    ? asc >= 2 && waveDef.isElite && !waveDef.isBoss
    : asc >= 2 && (waveDef.isElite || state.wave === 5 || state.wave === 8);
  if (triggerA2Herald) {
    const existingHerald = waveDef.groups.find((g) => g.archetype === 'HERALD');
    const baseHeraldHp = existingHerald
      ? existingHerald.hpPerUnit
      : state.spire2Mode
        ? Math.round(waveDef.groups[0]!.hpPerUnit * 1.6)
        : waveDef.groups[0]!.hpPerUnit * 3;
    state.spawnQueue.push({
      time: 0.5,
      archetype: 'HERALD',
      hp: Math.max(1, Math.round(baseHeraldHp * hpMult)),
    });
  }

  // Ascension 10: Act 3 Boss (or legacy Map 3 Final Boss) spawns with +1 additional HERALD aura guard immediately
  const isAct3Boss = state.spire2Mode
    ? state.spire?.act === 3 && waveDef.isBoss
    : state.mapIndex === 2 && waveDef.isBoss;
  if (asc >= 10 && isAct3Boss) {
    const existingHerald = waveDef.groups.find((g) => g.archetype === 'HERALD');
    const bossGroup = waveDef.groups.find((g) => g.archetype.startsWith('BOSS_'));
    const baseHeraldHp = existingHerald
      ? existingHerald.hpPerUnit
      : state.spire2Mode && bossGroup
        ? Math.round(bossGroup.hpPerUnit * 0.16)
        : 9200;
    state.spawnQueue.push({
      time: 0,
      archetype: 'HERALD',
      hp: Math.max(1, Math.round(baseHeraldHp * hpMult)),
    });
  }

  state.spawnQueue.sort((a, b) => a.time - b.time);
  for (const t of state.towers) {
    if (t.waveKillStacks) t.waveKillStacks = 0;
  }
  if (hasRelic(state, 'RL-28') && state.hp > 1) {
    state.hp = Math.max(1, state.hp - 1);
  }
  state.waveElapsed = 0;
  state.waveStartHp = state.hp;
  state.phase = 'COMBAT';
  pushSound(state, waveDef.isBoss ? 'boss_horn' : 'wave_start');
  return true;
}

function getUnlockedRuleCoreIds(state: GameState): readonly string[] {
  if (hasFeature(state, 'advanced_cores')) return RULE_CORE_IDS;
  return RULE_CORE_IDS.filter((id) => RULE_CORES[id]?.unlockTier === 'starter');
}

function resolveRuleCorePool(
  state: GameState,
  highRarityOnly: boolean,
  prevExcludeIds: readonly string[] = [],
  shopExcludeIds: readonly string[] = [],
): readonly string[] {
  const unlockedIds = getUnlockedRuleCoreIds(state);
  const allUnowned = unlockedIds.filter((id) => !state.ruleCoreBag.includes(id));
  if (allUnowned.length === 0) return [];

  const highRarityUnowned = highRarityOnly
    ? allUnowned.filter((id) => RULE_CORES[id]?.rarity !== 'common')
    : allUnowned;
  const unowned = highRarityUnowned.length > 0 ? highRarityUnowned : allUnowned;

  const freshExcludingShop =
    prevExcludeIds.length > 0 || shopExcludeIds.length > 0
      ? unowned.filter((id) => !prevExcludeIds.includes(id) && !shopExcludeIds.includes(id))
      : unowned;
  if (freshExcludingShop.length >= Math.min(3, unowned.length)) return freshExcludingShop;
  if (shopExcludeIds.length > 0) {
    const unownedExcludingShop = unowned.filter((id) => !shopExcludeIds.includes(id));
    if (unownedExcludingShop.length >= Math.min(3, unowned.length)) return unownedExcludingShop;
  }
  return unowned;
}

function applyRelicImmediateEffects(state: GameState, relicId: string): void {
  if (relicId === 'RL-16') {
    state.maxHp = Math.max(4, state.maxHp - 4);
    state.hp = Math.min(state.hp, state.maxHp);
  }
  if (relicId === 'S2R-B03') {
    applyShattererOathImmediate(state);
  }
  if (relicId === 'S2R-L05' && state.spire) {
    state.spire.terraformHand.push(createTerraformCard(state, 'ancient_prism'));
  }
  if (relicId === 'S2R-E03' && state.spire) {
    state.spire.terraformHand.push(createTerraformCard(state, 'ember_crucible'));
  }
  if (relicId === 'S2R-V03' && state.spire) {
    state.spire.terraformHand.push(createTerraformCard(state, 'arc_pylon'));
  }
}

function generateBetweenMapShop(
  state: GameState,
  _excludeCoreIds: readonly string[],
  excludeRelicIds: readonly string[],
  prevRerollsUsed: number,
): import('./types').BetweenMapShop {
  const derivedSeed =
    ((state.rngState ^ 0x51a7e9b3) + Math.imul(prevRerollsUsed + 1, 2654435761) + state.wave * 9973) >>> 0;
  const rng = new SeededRNG(derivedSeed || 1);
  const items: import('./types').ShopItem[] = [];
  const priceMult = getBlackMarketPriceMult(state);

  // 1-2. Up to 2 Relic slots (M3.14: Rule Cores removed, shop focuses on Relics + Repair)
  const unownedRelics = getAvailableSpire2RelicIds(state, ['shared', 'school']);
  const freshRelics = unownedRelics.filter((id) => !excludeRelicIds.includes(id));
  const relicPool = freshRelics.length >= 2 ? freshRelics : unownedRelics;
  const pickedRelics = rng.sample(relicPool, Math.min(2, relicPool.length));
  for (const pickedRelicId of pickedRelics) {
    items.push({
      kind: 'relic',
      id: pickedRelicId,
      price: Math.round(ECONOMY.shopRelicPrice * priceMult),
      purchased: false,
    });
  }

  // 3. Spire Black Market exclusive: Spatial Slate cards
  if (state.spire) {
    const slatePriceMult = getBlackMarketSlatePriceMult(state);
    const slateCount = 1 + getBlackMarketExtraSlateCount(state);
    for (let si = 0; si < slateCount; si++) {
      const slateCard = createTerraformCard(state, 'slate');
      items.push({
        kind: 'terraform',
        id: slateCard.uid,
        price: Math.round(75 * slatePriceMult * priceMult),
        purchased: false,
        terraformCard: slateCard,
      });
    }
    const extraSlateCard = generateTerraformChoices(state, 1)[0];
    if (extraSlateCard) {
      items.push({
        kind: 'terraform',
        id: extraSlateCard.uid,
        price: Math.round(65 * slatePriceMult * priceMult),
        purchased: false,
        terraformCard: extraSlateCard,
      });
    }
  }

  // 4. Repair Core (+3 HP) slot
  items.push({
    kind: 'heal',
    id: 'heal',
    price: Math.round(ECONOMY.shopHealPrice * priceMult),
    purchased: false,
  });

  return {
    items,
    rerollCost: Math.round(ECONOMY.shopRerollCost * priceMult),
    rerollsUsed: prevRerollsUsed,
  };
}

function openRewardDraft(state: GameState, source: 'elite' | 'map_clear'): void {
  const isEndlessBoss = Boolean(state.endlessMode && source === 'elite');
  const relicOptions = drawSpire2RelicChoices(
    state,
    3,
    state.spire?.pendingExpansion ? ['boss', 'school', 'shared'] : ['shared', 'school'],
  );

  // If all Relics are already owned, convert exhausted relic reward into bonus gold and advance cleanly
  if (relicOptions.length === 0) {
    state.gold += isEndlessBoss ? 50 : 40;
    if (source === 'elite') {
      pushSound(state, 'victory');
      beginNextWaveBuildPhase(state);
      return;
    }
  }

  const shop =
    source === 'map_clear' || isEndlessBoss
      ? generateBetweenMapShop(state, [], relicOptions, 0)
      : null;

  const relicRerolls = source === 'elite' && hasRelic(state, 'RL-15') ? 1 : 0;

  state.rewardDraft = {
    source,
    ruleCoreOptions: [],
    pickedRuleCore: true,
    relicOptions,
    pickedRelic: relicOptions.length === 0,
    needsRestChoice: source === 'map_clear',
    pickedRest: source !== 'map_clear',
    nextMapOptions: [],
    pickedNextMapId: null,
    rerollsLeft: relicRerolls,
    shop,
  };
  state.phase = 'REWARD';
  pushSound(state, 'victory');
}

export function openSpireRewardDraft(state: GameState, source: 'elite' | 'shop'): void {
  if (source === 'elite') {
    openRewardDraft(state, 'elite');
    return;
  }
  const shop = generateBetweenMapShop(state, [], [], 0);
  state.rewardDraft = {
    source: 'map_clear',
    ruleCoreOptions: [],
    pickedRuleCore: true,
    relicOptions: [],
    pickedRelic: true,
    needsRestChoice: false,
    pickedRest: true,
    nextMapOptions: [],
    pickedNextMapId: null,
    rerollsLeft: 0,
    shop,
  };
  state.phase = 'REWARD';
  pushSound(state, 'click');
}

export function rerollRewardDraft(state: GameState): boolean {
  const draft = state.rewardDraft;
  if (state.phase !== 'REWARD' || !draft || draft.rerollsLeft <= 0) return false;
  if (draft.pickedRuleCore && draft.pickedRelic) return false;

  const highRarityOnly = draft.source === 'map_clear' && Boolean(state.map.modifier?.guaranteedHighRarityCore);
  const shopCoreIds = (draft.shop?.items ?? [])
    .filter((it) => !it.purchased && it.kind === 'rule_core')
    .map((it) => it.id);
  const shopRelicIds = (draft.shop?.items ?? [])
    .filter((it) => !it.purchased && it.kind === 'relic')
    .map((it) => it.id);

  draft.rerollsLeft--;
  withRng(state, (rng) => {
    if (!draft.pickedRuleCore) {
      const pool = resolveRuleCorePool(state, highRarityOnly, draft.ruleCoreOptions, shopCoreIds);
      draft.ruleCoreOptions = rng.sample(pool, Math.min(3, pool.length));
      if (draft.ruleCoreOptions.length === 0) {
        draft.pickedRuleCore = true;
      }
    }
    if (!draft.pickedRelic && draft.relicOptions.length > 0) {
      const unownedRelics = getAvailableSpire2RelicIds(
        state,
        state.spire?.pendingExpansion ? ['boss', 'school', 'shared'] : ['shared', 'school'],
      );
      const freshRelics = unownedRelics.filter(
        (id) => !draft.relicOptions.includes(id) && !shopRelicIds.includes(id),
      );
      const unownedExcludingShop = unownedRelics.filter((id) => !shopRelicIds.includes(id));
      const relicPool =
        freshRelics.length >= 3
          ? freshRelics
          : unownedExcludingShop.length >= 3
            ? unownedExcludingShop
            : unownedRelics;
      draft.relicOptions = rng.sample(relicPool, Math.min(3, relicPool.length));
      if (draft.relicOptions.length === 0) {
        draft.pickedRelic = true;
      }
    }
  });
  pushSound(state, 'reroll');
  checkRewardDraftCompletion(state);
  return true;
}

export function buyShopItem(state: GameState, slotIndex: number): boolean {
  const draft = state.rewardDraft;
  const shop = draft?.shop;
  if (state.phase !== 'REWARD' || !draft || !shop) return false;
  if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= shop.items.length) return false;
  const item = shop.items[slotIndex]!;
  if (item.purchased || state.gold < item.price) return false;

  if (item.kind === 'rule_core') {
    if (!RULE_CORES[item.id] || state.ruleCoreBag.includes(item.id)) return false;
    state.gold -= item.price;
    state.ruleCoreBag.push(item.id);
    item.purchased = true;
    pushSound(state, 'merge');
    return true;
  }

  if (item.kind === 'relic') {
    const validRelic = RELIC_IDS.includes(item.id) || Boolean(SPIRE2_RELICS_BY_ID[item.id]);
    if (!validRelic || state.relics.includes(item.id)) return false;
    state.gold -= item.price;
    state.relics.push(item.id);
    applyRelicImmediateEffects(state, item.id);
    item.purchased = true;
    pushSound(state, 'merge');
    return true;
  }

  if (item.kind === 'terraform') {
    if (!state.spire || !item.terraformCard) return false;
    state.gold -= item.price;
    state.spire.terraformHand.push({ ...item.terraformCard });
    item.purchased = true;
    pushSound(state, 'merge');
    return true;
  }

  if (item.kind === 'heal') {
    if (state.spire2Mode && isShopHealBlocked(state)) return false;
    if (state.hp >= state.maxHp) return false;
    const healAmt = state.spire2Mode ? getSpire2ShopHealAmount(state) : ECONOMY.shopHealAmount;
    state.gold -= item.price;
    state.hp = Math.min(state.maxHp, state.hp + healAmt);
    item.purchased = true;
    pushSound(state, 'click');
    return true;
  }

  return false;
}

export function rerollShop(state: GameState): boolean {
  const draft = state.rewardDraft;
  const shop = draft?.shop;
  if (state.phase !== 'REWARD' || !draft || !shop) return false;
  if (state.gold < shop.rerollCost) return false;

  state.gold -= shop.rerollCost;
  const prevCoreIds = shop.items.filter((i) => i.kind === 'rule_core').map((i) => i.id);
  const prevRelicIds = shop.items.filter((i) => i.kind === 'relic').map((i) => i.id);
  const excludeCores = [...(draft.pickedRuleCore ? [] : draft.ruleCoreOptions), ...prevCoreIds];
  const excludeRelics = [...(draft.pickedRelic ? [] : draft.relicOptions), ...prevRelicIds];

  draft.shop = generateBetweenMapShop(state, excludeCores, excludeRelics, shop.rerollsUsed + 1);
  pushSound(state, 'reroll');
  return true;
}

export function pickRewardRuleCore(state: GameState, coreId: string): boolean {
  const draft = state.rewardDraft;
  if (!draft || draft.pickedRuleCore || !draft.ruleCoreOptions.includes(coreId)) return false;
  if (
    state.ruleCoreBag.includes(coreId) &&
    draft.ruleCoreOptions.some((id) => !state.ruleCoreBag.includes(id))
  ) {
    return false;
  }
  if (!state.ruleCoreBag.includes(coreId)) {
    state.ruleCoreBag.push(coreId);
  }
  if (draft.shop) {
    for (const item of draft.shop.items) {
      if (item.kind === 'rule_core' && item.id === coreId) {
        item.purchased = true;
      }
    }
  }
  draft.pickedRuleCore = true;
  pushSound(state, 'merge');
  checkRewardDraftCompletion(state);
  return true;
}

export function pickRewardRelic(state: GameState, relicId: string): boolean {
  const draft = state.rewardDraft;
  if (!draft || draft.pickedRelic || !draft.relicOptions.includes(relicId)) return false;
  if (
    state.relics.includes(relicId) &&
    draft.relicOptions.some((id) => !state.relics.includes(id))
  ) {
    return false;
  }
  if (!state.relics.includes(relicId)) {
    state.relics.push(relicId);
    applyRelicImmediateEffects(state, relicId);
  }
  if (draft.shop) {
    for (const item of draft.shop.items) {
      if (item.kind === 'relic' && item.id === relicId) {
        item.purchased = true;
      }
    }
  }
  draft.pickedRelic = true;
  pushSound(state, 'merge');
  checkRewardDraftCompletion(state);
  return true;
}

export function pickBetweenMapRest(state: GameState, choice: 'heal' | 'gold'): boolean {
  const draft = state.rewardDraft;
  if (!draft || !draft.needsRestChoice || draft.pickedRest) return false;
  if (choice === 'heal') {
    state.hp = Math.min(state.maxHp, state.hp + getBetweenMapRestHealAmount(state));
  } else {
    state.gold += ECONOMY.restGoldAmount;
  }
  draft.pickedRest = true;
  pushSound(state, 'click');
  checkRewardDraftCompletion(state);
  return true;
}

export function pickNextMap(state: GameState, mapId: string): boolean {
  const draft = state.rewardDraft;
  if (state.phase !== 'REWARD' || !draft || draft.source !== 'map_clear') return false;
  if (draft.nextMapOptions.length === 0 || draft.pickedNextMapId !== null) return false;
  if (!draft.nextMapOptions.includes(mapId)) return false;

  draft.pickedNextMapId = mapId;
  pushSound(state, 'click');
  checkRewardDraftCompletion(state);
  return true;
}

function checkRewardDraftCompletion(state: GameState): void {
  const draft = state.rewardDraft;
  if (!draft) return;
  const needsNextMap = draft.nextMapOptions.length > 0;
  if (!draft.pickedRuleCore || !draft.pickedRelic || !draft.pickedRest) return;
  if (needsNextMap && draft.pickedNextMapId === null) return;

  const wasActClear = draft.source === 'map_clear';
  state.rewardDraft = null;
  if (wasActClear) {
    continueNextActOnSameMap(state);
  } else {
    beginNextWaveBuildPhase(state);
  }
}

function beginNextWaveBuildPhase(state: GameState): void {
  if (state.spire) {
    state.candidates = [];
    state.selectedCandidateIndex = null;
    state.phase = 'SPIRE_MAP';
    return;
  }
  state.wave++;
  state.rerollsThisWave = 0;
  state.freeRuleCoreSwapsLeft = ECONOMY.freeRuleCoreSwapsPerWave;
  state.drawsRemainingThisWave = 1;
  state.candidates = [];
  state.selectedCandidateIndex = null;
  state.phase = 'PLACE_5';
}

/**
 * M3.14: After beating an Act Boss (W10 / W20) and finishing intermission,
 * keep the player's entire maze, stone walls, towers, excavated mines, and restored prisms intact!
 */
function continueNextActOnSameMap(state: GameState): void {
  if (state.spire) {
    state.candidates = [];
    state.selectedCandidateIndex = null;
    state.phase = 'SPIRE_MAP';
    return;
  }
  const lord = LORDS_BY_ID[state.runConfig.lordId];
  state.wave++;
  state.rerollsThisWave = 0;
  state.freeRerollsLeftThisMap = lord.freeRerollsPerMap;
  state.freeRuleCoreSwapsLeft = ECONOMY.freeRuleCoreSwapsPerWave;
  state.drawsRemainingThisWave = hasRelic(state, 'RL-04') ? 2 : 1;
  state.candidates = [];
  state.selectedCandidateIndex = null;
  state.enemies = [];
  state.hazards = [];
  state.spawnQueue = [];
  state.phase = 'PLACE_5';
  pushSound(state, 'wave_start');
}

function pruneDeadEnemies(state: GameState): void {
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    if (state.enemies[i]!.hp <= 0) {
      state.enemies.splice(i, 1);
    }
  }
}

function tryTriggerSlateStasis(state: GameState, e: Enemy, coord: HexCoord): void {
  if (e.hp <= 0 || (e.stasisExtendCd ?? 0) > 0) return;
  e.stasisExtendCd = 4.0;
  if (e.burnRemaining > 0) e.burnRemaining = Math.min(6.0, e.burnRemaining + 2.0);
  if (e.chillRemaining > 0) e.chillRemaining = Math.min(6.0, e.chillRemaining + 2.0);
  if (e.shockRemaining > 0) e.shockRemaining = Math.min(6.0, e.shockRemaining + 2.0);
  if ((e.vulnRemaining ?? 0) > 0) {
    e.vulnRemaining = Math.min(6.0, (e.vulnRemaining ?? 0) + 2.0);
  }
  if (e.shatterRemaining > 0) e.shatterRemaining = Math.min(6.0, e.shatterRemaining + 2.0);
  for (const st of e.poisonStacks) {
    st.remaining = Math.min(6.0, st.remaining + 2.0);
  }
  markSpatialImbalance(state, e);
  pushVisual(state, {
    kind: 'ring',
    color: '#2dd4bf',
    x1: e.x,
    y1: e.y,
    hexes: [coord],
    duration: 0.36,
  });
  pushVisual(state, {
    kind: 'float_text',
    color: '#5eead4',
    x1: e.x,
    y1: e.y - 0.5,
    text: '⏳ 凝時+2s',
    duration: 0.85,
  });
}

export function stepCombatTick(state: GameState, dt: number): void {
  state.waveElapsed += dt;

  // 1. Spawn enemies
  while (state.spawnQueue.length > 0 && state.spawnQueue[0]!.time <= state.waveElapsed) {
    const entry = state.spawnQueue.shift()!;
    const spawned = spawnEnemy(state, entry.archetype, entry.hp);
    if (state.endlessMode && state.wave > state.map.waves.length) {
      const endlessIdx = state.wave - state.map.waves.length;
      spawned.baseArmor += endlessIdx * ECONOMY.endless.armorPerWave;
    }
  }

  // 2. Reset & apply Herald cross-wall 2-hex aura
  for (const e of state.enemies) {
    e.auraDamageReduction = 0;
    e.auraSpeedBonus = 0;
  }
  const heralds = state.enemies.filter((e) => e.hp > 0 && e.archetype === 'HERALD');
  for (const h of heralds) {
    for (const ally of state.enemies) {
      if (ally.hp > 0 && ally.id !== h.id && hexDistance(h.currentHex, ally.currentHex) <= 2) {
        ally.auraDamageReduction = 0.25;
        ally.auraSpeedBonus = 0.15;
      }
    }
  }

  // 3. Update Hazard Zones
  for (let i = state.hazards.length - 1; i >= 0; i--) {
    const hz = state.hazards[i]!;
    hz.remaining -= dt;
    hz.tickTimer -= dt;
    if (hz.tickTimer <= 0) {
      hz.tickTimer += 0.5;
      const srcTower = state.towers.find((t) => t.id === hz.sourceTowerId) ?? null;
      const hzTargets = state.enemies.filter((e) =>
        e.hp > 0 &&
        (hz.sameColorBonus ? hexDistance(e.currentHex, hz.coord) <= 1 : hexEquals(e.currentHex, hz.coord)),
      );
      for (const e of hzTargets) {
        if (e.hp > 0) {
          let payloadBonus = 0;
          let payloadCrit = 0;
          const awId = srcTower?.awakeningId ?? null;
          if (srcTower) {
            const eff = getTowerEffectiveness(srcTower, state);
            const hzSockets: ElementalPayloadEntry[] = hz.socketedGems.map((s) => ({ ...s }));
            const infuseAllFive = hz.overcharge >= 2 || awId === 'AW-PRISM';
            const hzElements: ElementalPayloadEntry[] = infuseAllFive
              ? [...GEM_COLORS.map((c) => ({ color: c, tier: hz.tier })), ...hzSockets]
              : [{ color: 'green', tier: hz.tier }, ...hzSockets];
            const hzPayload = applyElementalPayloads(state, e, srcTower, eff, hzElements);
            payloadBonus = hzPayload.directDmgBonus;
            payloadCrit = hzPayload.extraCritChance;
          }
          const isCryoArbiter = awId === 'AW-BP';
          const cryoFrozen = isCryoArbiter && e.freezeRemaining > 0;
          if (cryoFrozen) {
            e.shatterAmount = Math.max(e.shatterAmount, 25);
            e.shatterRemaining = Math.max(e.shatterRemaining, 4.0);
          }
          const cryoBonus = cryoFrozen ? 0.55 : isCryoArbiter && e.chillRemaining > 0 ? 0.25 : 0;
          const critChance = payloadCrit + (awId === 'AW-YP' ? 0.2 : 0);
          const critMult = awId === 'AW-YP' ? 2.1 : 1.75;
          const wasShocked = e.shockRemaining > 0;
          const hzExtraBonus =
            (srcTower ? getTowerModifierBonusForEnemy(state, srcTower, e) : 0) + payloadBonus + cryoBonus;
          let railCritDmg = 0;
          dealDamageToEnemy(state, e, hz.tickDamage, {
            sourceTower: srcTower,
            forceCrit: cryoFrozen,
            critChance,
            critMult,
            extraBonusMult: hzExtraBonus,
            onCrit:
              srcTower && awId === 'AW-YP'
                ? (dealt) => {
                    railCritDmg = dealt;
                  }
                : undefined,
          });
          if (srcTower && hz.socketedGems.length > 0) {
            triggerSupportGemProcs(state, srcTower, e, hz.tickDamage, hz.socketedGems);
          }
          if (srcTower && awId === 'AW-YP' && railCritDmg > 0) {
            triggerRailCritArc(state, srcTower, e, railCritDmg);
          }
          if (srcTower && cryoFrozen) {
            tryCryoArbiterExecute(state, srcTower, e);
          }
          if (srcTower && hz.ruleCoreIds.includes('RC-11') && wasShocked) {
            triggerConductiveArc(state, srcTower, e, hz.tickDamage, hzExtraBonus);
          }
          if (hz.ruleCoreIds.includes('RC-04')) {
            e.hazardLingerTimer = 2.0;
            e.hazardLingerDps = hz.tickDamage * 2;
          }
        }
      }
    }
    if (hz.remaining <= 0) {
      state.hazards.splice(i, 1);
    }
  }

  // 4a. Deterministic pulsing path slates (zero direct damage): slate_repulse & slate_vortex
  if (state.slates && state.enemies.length > 0) {
    const cdMult = getSpatialSlatePulseCooldownMult(state);
    const hasGravityShock = hasGravityShockRelic(state);
    const maxSlateDisplacements = (en: Enemy): number =>
      en.isBoss ? (state.runConfig.ascension >= 8 ? 1 : 2) : 3;
    if (!state.slatePulseTimers) state.slatePulseTimers = {};
    const slateKeys = Object.keys(state.slates).sort();
    for (const sk of slateKeys) {
      const sId = state.slates[sk];
      if (sId !== 'slate_repulse' && sId !== 'slate_vortex') continue;
      const prevTimer = state.slatePulseTimers[sk] ?? 0;
      const nextTimer = Math.max(0, prevTimer - dt);
      state.slatePulseTimers[sk] = nextTimer;
      if (nextTimer > 0) continue;

      const [sq, sr] = sk.split(',').map(Number);
      const sCoord: HexCoord = { q: sq!, r: sr! };
      const sPx = axialToUnitPixel(sCoord);

      if (sId === 'slate_repulse') {
        const targets = state.enemies.filter(
          (en) =>
            en.hp > 0 &&
            hexKey(en.currentHex) === sk &&
            (en.repulseImmunity ?? 0) <= 0 &&
            (en.displacementCount ?? 0) < maxSlateDisplacements(en),
        );
        if (targets.length === 0) continue;
        state.slatePulseTimers[sk] = 3.5 * cdMult;
        for (const en of targets) {
          const stepsBack = en.isBoss ? 1 : 2;
          const curIdx = Math.max(0, Math.min(en.path.length - 1, en.pathIndex - 1));
          const destIdx = Math.max(0, curIdx - stepsBack);
          const destHex = en.path[destIdx]!;
          const destPx = axialToUnitPixel(destHex);
          en.x = destPx.x;
          en.y = destPx.y;
          en.currentHex = destHex;
          en.pathIndex = Math.min(en.path.length, destIdx + 1);
          en.progress = Math.max(0, destIdx);
          en.repulseImmunity = 5.0;
          en.displacementCount = (en.displacementCount ?? 0) + 1;
          if (hasGravityShock) {
            en.stunRemaining = Math.max(en.stunRemaining ?? 0, 0.6);
          }
          interruptChanter(state, en);
          markSpatialImbalance(state, en);
        }
        pushVisual(state, { kind: 'ring', color: '#38bdf8', x1: sPx.x, y1: sPx.y, hexes: [sCoord], duration: 0.42 });
        pushVisual(state, { kind: 'float_text', color: '#7dd3fc', x1: sPx.x, y1: sPx.y - 0.5, text: '💨 回推!', duration: 0.8 });
      } else {
        // slate_vortex: pull eligible enemies within 2 hexes (not already on center) whose path visits this slate within 4 steps
        const pullEntries: Array<{ en: Enemy; bestIdx: number }> = [];
        for (const en of state.enemies) {
          if (
            en.hp <= 0 ||
            (en.vortexImmunity ?? 0) > 0 ||
            (en.displacementCount ?? 0) >= maxSlateDisplacements(en) ||
            hexKey(en.currentHex) === sk ||
            hexDistance(en.currentHex, sCoord) > 2
          ) {
            continue;
          }
          const curIdx = Math.max(0, Math.min(en.path.length - 1, en.pathIndex - 1));
          let bestIdx = -1;
          let bestDist = Infinity;
          for (let pi = 0; pi < en.path.length; pi++) {
            const p = en.path[pi]!;
            if (p.q === sCoord.q && p.r === sCoord.r) {
              const d = Math.abs(pi - curIdx);
              if (d <= 4 && d < bestDist) {
                bestDist = d;
                bestIdx = pi;
              }
            }
          }
          if (bestIdx >= 0) {
            pullEntries.push({ en, bestIdx });
          }
        }
        if (pullEntries.length === 0) continue;
        state.slatePulseTimers[sk] = 4.0 * cdMult;
        for (const { en, bestIdx } of pullEntries) {
          en.x = sPx.x;
          en.y = sPx.y;
          en.currentHex = sCoord;
          en.pathIndex = Math.min(en.path.length, bestIdx + 1);
          en.progress = Math.max(0, bestIdx);
          en.vortexImmunity = 5.0;
          en.displacementCount = (en.displacementCount ?? 0) + 1;
          en.stunRemaining = Math.max(en.stunRemaining ?? 0, hasGravityShock ? 1.2 : 0.6);
          interruptChanter(state, en);
          markSpatialImbalance(state, en);
        }
        pushVisual(state, { kind: 'ring', color: '#a855f7', x1: sPx.x, y1: sPx.y, hexes: [sCoord], duration: 0.48 });
        pushVisual(state, { kind: 'float_text', color: '#d8b4fe', x1: sPx.x, y1: sPx.y - 0.5, text: '🧲 奇點聚怪!', duration: 0.85 });
      }
    }
  }

  // 4. Status ticks & movement for each enemy
  const pathLengthBonus = hasRelic(state, 'RL-01') ? Math.floor((state.path.length - 1) / 10) * 0.12 : 0;
  const hasPermafrostPlague = state.towers.some((t) => t.awakeningId === 'AW-BG');

  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const e = state.enemies[i]!;
    if (e.hp <= 0) {
      state.enemies.splice(i, 1);
      continue;
    }

    const curHexKey = hexKey(e.currentHex);
    const curTerrain = state.terrain[curHexKey];
    const onStasis = state.slates?.[curHexKey] === 'slate_stasis';

    if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
    if (e.recentTurnTimer > 0) e.recentTurnTimer = Math.max(0, e.recentTurnTimer - dt);
    if (e.rallyTimer && e.rallyTimer > 0) e.rallyTimer = Math.max(0, e.rallyTimer - dt);
    if (e.bossOverheatTimer && e.bossOverheatTimer > 0) {
      e.bossOverheatTimer = Math.max(0, e.bossOverheatTimer - dt);
    }
    if (e.detonateCooldown > 0) e.detonateCooldown = Math.max(0, e.detonateCooldown - dt);
    if (e.freezeImmunity > 0) e.freezeImmunity = Math.max(0, e.freezeImmunity - dt);
    if ((e.stunImmunity ?? 0) > 0) e.stunImmunity = Math.max(0, e.stunImmunity! - dt);
    if (e.pullImmunity && e.pullImmunity > 0) e.pullImmunity = Math.max(0, e.pullImmunity - dt);
    if ((e.repulseImmunity ?? 0) > 0) e.repulseImmunity = Math.max(0, e.repulseImmunity! - dt);
    if ((e.vortexImmunity ?? 0) > 0) e.vortexImmunity = Math.max(0, e.vortexImmunity! - dt);
    if ((e.stasisExtendCd ?? 0) > 0) e.stasisExtendCd = Math.max(0, e.stasisExtendCd! - dt);
    if ((e.bendImbalanceRemaining ?? 0) > 0) {
      e.bendImbalanceRemaining = Math.max(0, e.bendImbalanceRemaining! - dt);
    }
    if ((e.spatialImbalanceRemaining ?? 0) > 0) {
      e.spatialImbalanceRemaining = Math.max(0, e.spatialImbalanceRemaining! - dt);
    }
    if (e.collapseCooldown && e.collapseCooldown > 0) e.collapseCooldown = Math.max(0, e.collapseCooldown - dt);
    if (e.prismMarkRemaining && e.prismMarkRemaining > 0) {
      e.prismMarkRemaining = Math.max(0, e.prismMarkRemaining - dt);
    }

    if (onStasis) {
      tryTriggerSlateStasis(state, e, e.currentHex);
    }

    if (e.burnRemaining > 0) {
      if (!onStasis) e.burnRemaining = Math.max(0, e.burnRemaining - dt);
      const burnRelicMult = hasRelic(state, 'RL-22') ? 1.3 : 1.0;
      const catalystMult = getCatalystDotMult(state, e);
      dealDamageToEnemy(state, e, e.burnDps * dt * (1 + pathLengthBonus) * burnRelicMult * catalystMult, {
        sourceTower: null,
        isFireDamage: true,
        shieldDmgMult: state.spire2Mode ? 2.0 : 1.0,
      });
      if (e.hp <= 0) {
        state.enemies.splice(i, 1);
        continue;
      }
    }

    if (e.poisonStacks.length > 0) {
      let poisonTick = 0;
      const pausePoisonDecay = onStasis || (hasPermafrostPlague && e.freezeRemaining > 0);
      for (let s = e.poisonStacks.length - 1; s >= 0; s--) {
        const st = e.poisonStacks[s]!;
        poisonTick += st.dps * dt;
        if (!pausePoisonDecay) {
          st.remaining -= dt;
          if (st.remaining <= 0) e.poisonStacks.splice(s, 1);
        }
      }
      if (poisonTick > 0) {
        let extraToxicDetonation = 0;
        if (hasRelic(state, 'RL-17') && e.burnRemaining > 0 && e.burnDps > 0) {
          extraToxicDetonation = e.burnDps * dt * e.poisonStacks.length * 0.18;
        }
        const catalystMult = getCatalystDotMult(state, e);
        dealDamageToEnemy(state, e, (poisonTick * (1 + pathLengthBonus) + extraToxicDetonation) * catalystMult, {
          sourceTower: null,
          isTrueDamage: true,
        });
        if (e.hp <= 0) {
          state.enemies.splice(i, 1);
          continue;
        }
      }
    }

    if (!state.spire && curTerrain === 'lava') {
      const lavaRate = e.isBoss ? 0.01 : 0.025;
      dealDamageToEnemy(state, e, e.maxHp * lavaRate * dt, {
        sourceTower: null,
        isFireDamage: true,
        allowFractional: true,
      });
      if (e.hp <= 0) {
        state.enemies.splice(i, 1);
        continue;
      }
    }

    if (e.hazardLingerTimer > 0) {
      e.hazardLingerTimer = Math.max(0, e.hazardLingerTimer - dt);
      dealDamageToEnemy(state, e, e.hazardLingerDps * dt, { sourceTower: null });
      if (e.hp <= 0) {
        state.enemies.splice(i, 1);
        continue;
      }
    }

    // M3/Spire 2.0: Checkpoints are pure maze-routing waypoints; slates deal 0 direct damage.

    if (e.archetype === 'BERSERKER' && e.chillRemaining > 0) {
      e.aliveTime = 0;
    } else {
      e.aliveTime = (e.aliveTime ?? 0) + dt;
    }
    if (state.spire?.activeAffixes?.includes('kinetic_rush')) {
      e.kineticTime = e.chillRemaining > 0 ? 0 : (e.kineticTime ?? 0) + dt;
    }
    if (e.archetype === 'BOSS_SUNDIAL' && e.hp > 0) {
      const nextStance = (Math.floor((e.aliveTime ?? 0) / 4.0) % 2 === 0 ? 1 : 2) as 1 | 2;
      if (nextStance !== e.bossPhase) {
        e.bossPhase = nextStance;
        pushVisual(state, {
          kind: 'float_text',
          color: nextStance === 1 ? '#fbbf24' : '#94a3b8',
          x1: e.x,
          y1: e.y - 0.55,
          text: nextStance === 1 ? '☀ 疾行態!' : '🛡 堅甲態!',
          duration: 0.9,
        });
      }
    }

    // AEGIS: periodic energy shield (30% maxHp for 2.5s every 4.5s)
    if (e.archetype === 'AEGIS' && e.hp > 0) {
      if ((e.shieldTimer ?? 0) > 0) {
        e.shieldTimer = Math.max(0, (e.shieldTimer ?? 0) - dt);
        if (e.shieldTimer <= 0) {
          e.shieldHp = 0;
        }
      } else {
        e.shieldCooldown = Math.max(0, (e.shieldCooldown ?? 2.0) - dt);
        if (e.shieldCooldown <= 0) {
          const sh = Math.max(10, Math.round(e.maxHp * 0.3));
          e.shieldMax = sh;
          e.shieldHp = sh;
          e.shieldTimer = 2.5;
          e.shieldCooldown = 4.5;
          pushVisual(state, {
            kind: 'float_text',
            color: '#38bdf8',
            x1: e.x,
            y1: e.y - 0.45,
            text: '🛡 護盾!',
            duration: 0.75,
          });
          pushSound(state, 'shield_up');
        }
      }
    }

    // REGEN: 3.5% maxHp/s passive regeneration (BOSS_SLAGCORE: 1.5%/s; -70% when poisoned/burning; RL-22 extra -50%)
    if (
      (e.archetype === 'REGEN' || e.archetype === 'BOSS_SLAGCORE') &&
      e.hp > 0 &&
      e.hp < e.maxHp &&
      (e.antiHealRemaining ?? 0) <= 0
    ) {
      const hasRL22 = hasRelic(state, 'RL-22');
      const antiHealActive = e.poisonStacks.length > 0 || e.burnRemaining > 0;
      const regenPenalty = antiHealActive ? (hasRL22 ? 0.15 : 0.3) : 1.0;
      const regenPct = e.archetype === 'BOSS_SLAGCORE' ? 0.015 : 0.035;
      e.hp = Math.min(e.maxHp, e.hp + e.maxHp * regenPct * regenPenalty * dt);
      if (hasRL22 && e.burnRemaining > 0) {
        e.burnRemaining = Math.max(e.burnRemaining, 3.0);
      }
    }

    if (e.chillRemaining > 0 && !onStasis) {
      e.chillRemaining = Math.max(0, e.chillRemaining - dt);
      if (e.chillRemaining === 0) e.chillRatio = 0;
    }
    if (e.shockRemaining > 0 && !onStasis) {
      e.shockRemaining = Math.max(0, e.shockRemaining - dt);
      if (e.shockRemaining === 0) e.shockBonus = 0;
    }
    if (e.shatterRemaining > 0 && !onStasis) {
      e.shatterRemaining = Math.max(0, e.shatterRemaining - dt);
      if (e.shatterRemaining === 0) e.shatterAmount = 0;
    }
    if ((e.vulnRemaining ?? 0) > 0 && !onStasis) {
      e.vulnRemaining = Math.max(0, (e.vulnRemaining ?? 0) - dt);
      if (e.vulnRemaining <= 0) {
        e.vulnBonus = undefined;
      }
    }
    if ((e.slateCatalyzeCd ?? 0) > 0) {
      e.slateCatalyzeCd = Math.max(0, (e.slateCatalyzeCd ?? 0) - dt);
    }
    if ((e.antiHealRemaining ?? 0) > 0) {
      e.antiHealRemaining = Math.max(0, (e.antiHealRemaining ?? 0) - dt);
    }

    if (e.freezeRemaining > 0) {
      e.freezeRemaining = Math.max(0, e.freezeRemaining - dt);
      continue;
    }
    if ((e.stunRemaining ?? 0) > 0) {
      e.stunRemaining = Math.max(0, e.stunRemaining! - dt);
      continue;
    }

    // CHANTER (星詠祭司): channels 1.5s every 4.0s to shield (20% maxHp) and rally allies within 2 hexes
    if (e.archetype === 'CHANTER' && e.hp > 0) {
      if ((e.chantCastRemaining ?? 0) > 0) {
        e.chantCastRemaining = Math.max(0, e.chantCastRemaining! - dt);
        if (e.chantCastRemaining <= 0) {
          e.chantCooldown = 4.0;
          for (const ally of state.enemies) {
            if (ally.hp > 0 && hexDistance(ally.currentHex, e.currentHex) <= 2) {
              const sh = Math.max(10, Math.round(ally.maxHp * 0.2));
              ally.shieldMax = Math.max(ally.shieldMax ?? 0, sh);
              ally.shieldHp = Math.min(ally.shieldMax, (ally.shieldHp ?? 0) + sh);
              ally.rallyTimer = Math.max(ally.rallyTimer ?? 0, 3.0);
            }
          }
          pushVisual(state, {
            kind: 'ring',
            color: '#fbbf24',
            x1: e.x,
            y1: e.y,
            hexes: [e.currentHex],
            duration: 0.45,
          });
          pushVisual(state, {
            kind: 'float_text',
            color: '#fde047',
            x1: e.x,
            y1: e.y - 0.5,
            text: '🔮 星詠護佑!',
            duration: 0.85,
          });
          pushSound(state, 'shield_up');
        }
        continue;
      }
      e.chantCooldown = Math.max(0, (e.chantCooldown ?? 4.0) - dt);
      if (e.chantCooldown <= 0) {
        e.chantCastRemaining = 1.5;
        pushVisual(state, {
          kind: 'float_text',
          color: '#fde047',
          x1: e.x,
          y1: e.y - 0.45,
          text: '🔮 詠唱中…',
          duration: 0.9,
        });
      }
    }

    // HEALER / BOSS_OBSERVER: periodically heal allies within 2 hexes (halved if poisoned/burning; RL-22 extra -50%)
    if ((e.archetype === 'HEALER' || e.archetype === 'BOSS_OBSERVER') && e.hp > 0) {
      const isObserver = e.archetype === 'BOSS_OBSERVER';
      e.healCooldown = Math.max(0, (e.healCooldown ?? (isObserver ? 2.8 : 2.5)) - dt);
      if (e.healCooldown <= 0) {
        e.healCooldown = isObserver ? 3.2 : 3.0;
        const hasRL22 = hasRelic(state, 'RL-22');
        const fullPct = isObserver ? 0.06 : 0.08;
        const casterSuppressed = e.poisonStacks.length > 0 || e.burnRemaining > 0;
        const baseHealPct = casterSuppressed ? fullPct * 0.5 : fullPct;
        let healedAny = false;
        for (const ally of state.enemies) {
          if (
            ally.hp > 0 &&
            ally.hp < ally.maxHp &&
            (ally.antiHealRemaining ?? 0) <= 0 &&
            hexDistance(ally.currentHex, e.currentHex) <= 2
          ) {
            const allySuppressed = ally.poisonStacks.length > 0 || ally.burnRemaining > 0;
            const allyHealPct = hasRL22 && allySuppressed ? baseHealPct * 0.5 : baseHealPct;
            ally.hp = Math.min(ally.maxHp, ally.hp + ally.maxHp * allyHealPct);
            if (hasRL22 && ally.burnRemaining > 0) {
              ally.burnRemaining = Math.max(ally.burnRemaining, 3.0);
            }
            healedAny = true;
          }
        }
        if (healedAny) {
          pushVisual(state, {
            kind: 'ring',
            color: isObserver ? '#38bdf8' : '#4ade80',
            x1: e.x,
            y1: e.y,
            hexes: [e.currentHex],
            duration: 0.35,
          });
          pushVisual(state, {
            kind: 'float_text',
            color: isObserver ? '#bae6fd' : '#86efac',
            x1: e.x,
            y1: e.y - 0.45,
            text: casterSuppressed ? '✚ 弱效治癒' : '✚ 群體治癒',
            duration: 0.75,
          });
          pushSound(state, 'heal_pulse');
        }
      }
    }

    // PHASER (Blinker): 100% follows player maze, blinks 2 hexes forward along path every 3.5s (paused by freeze, slowed by chill)
    if (e.archetype === 'PHASER' && e.hp > 0) {
      e.blinkCooldown = Math.max(0, (e.blinkCooldown ?? 3.5) - dt * (e.chillRemaining > 0 ? 0.5 : 1.0));
      if (e.blinkCooldown <= 0 && e.pathIndex + 2 < e.path.length) {
        let crossesWarp = false;
        for (let si = Math.max(0, e.pathIndex - 1); si < e.pathIndex + 2; si++) {
          if (hexDistance(e.path[si]!, e.path[si + 1]!) > 1) {
            crossesWarp = true;
            break;
          }
        }
        if (!crossesWarp) {
          e.blinkCooldown = 3.5;
          const fromX = e.x;
          const fromY = e.y;
          const destIdx = Math.min(e.path.length - 1, e.pathIndex + 1);
          const destHex = e.path[destIdx]!;
          const destPx = axialToUnitPixel(destHex);
          e.x = destPx.x;
          e.y = destPx.y;
          e.currentHex = destHex;
          e.pathIndex = Math.min(e.path.length, destIdx + 1);
          e.progress += 2;
          e.straightSteps = 0;
          pushVisual(state, {
            kind: 'chain',
            color: '#2dd4bf',
            x1: fromX,
            y1: fromY,
            points: [
              { x: fromX, y: fromY },
              { x: destPx.x, y: destPx.y },
            ],
            duration: 0.28,
          });
          pushVisual(state, {
            kind: 'float_text',
            color: '#5eead4',
            x1: destPx.x,
            y1: destPx.y - 0.4,
            text: '⚡ 瞬移',
            duration: 0.65,
          });
          pushSound(state, 'blink');
        }
      }
    }

    const isChargerLike = e.archetype === 'CHARGER' || (e.archetype === 'BOSS_PRISMDEVOURER' && e.bossPhase === 2);
    if (isChargerLike && e.chillRemaining > 0) {
      e.straightSteps = 0;
    }
    const chargerCap = state.runConfig.ascension >= 6 ? 1.0 : 0.8;
    const chargerMult = isChargerLike ? 1 + Math.min(chargerCap, e.straightSteps * 0.12) : 1.0;
    const berserkerMult =
      e.archetype === 'BERSERKER' ? 1 + Math.min(1.2, (e.aliveTime ?? 0) * 0.05) : 1.0;
    const bossPhaseSpeedMult =
      e.archetype === 'BOSS_PRISMDEVOURER'
        ? e.bossPhase === 2
          ? 1.35
          : e.bossPhase === 3
            ? 1.15
            : 1.0
        : e.archetype === 'BOSS_SUNDIAL'
          ? e.bossPhase === 1
            ? 1.35
            : 1.0
          : e.archetype === 'BOSS_KALEIDOSCOPE' && e.bossPhase >= 2
            ? 1.25
            : 1.0;
    const terrainSpeedMult =
      curTerrain === 'mire' ? 0.75 : curTerrain === 'ice_slide' ? 1.35 : 1.0;
    const activeAffixes = state.spire?.activeAffixes;
    const baseChill = e.archetype === 'UNSTOPPABLE' ? Math.min(0.25, e.chillRatio) : e.chillRatio;
    const effectiveChill = activeAffixes?.includes('cursed_path') ? baseChill * 0.75 : baseChill;
    const kineticRushMult = activeAffixes?.includes('kinetic_rush')
      ? 1 + Math.min(0.45, (e.kineticTime ?? 0) * 0.03)
      : 1.0;
    const turnHasteMult =
      e.recentTurnTimer > 0.2 && activeAffixes?.includes('haste_turn') ? 1.25 : 1.0;
    const rallyHasteMult = e.rallyTimer && e.rallyTimer > 0 ? 1.25 : 1.0;
    const overheatSpeedMult = e.bossOverheatTimer && e.bossOverheatTimer > 0 ? 1.32 : 1.0;
    const speedHexPerSec =
      e.baseSpeed *
      bossPhaseSpeedMult *
      overheatSpeedMult *
      chargerMult *
      berserkerMult *
      kineticRushMult *
      terrainSpeedMult *
      turnHasteMult *
      rallyHasteMult *
      (1 + e.auraSpeedBonus) *
      (1 - effectiveChill);
    let moveDist = speedHexPerSec * Math.sqrt(3) * dt;

    while (moveDist > 0 && e.pathIndex < e.path.length) {
      const targetHex = e.path[e.pathIndex]!;
      const targetPx = axialToUnitPixel(targetHex);

      // Bidirectional Warp Portal step (non-adjacent path edge): instantaneous teleport!
      if (hexDistance(e.currentHex, targetHex) > 1) {
        pushVisual(state, {
          kind: 'burst',
          color: '#22d3ee',
          x1: e.x,
          y1: e.y,
          duration: 0.35,
        });
        pushVisual(state, {
          kind: 'beam',
          color: '#c084fc',
          x1: e.x,
          y1: e.y,
          x2: targetPx.x,
          y2: targetPx.y,
          duration: 0.25,
        });
        pushVisual(state, {
          kind: 'burst',
          color: '#c084fc',
          x1: targetPx.x,
          y1: targetPx.y,
          duration: 0.35,
        });
        e.x = targetPx.x;
        e.y = targetPx.y;
        e.currentHex = targetHex;
        e.pathIndex++;
        e.progress += 1;
        e.straightSteps = 0;
        e.lastMoveDir = -1;
        moveDist = Math.max(0, moveDist - Math.sqrt(3) * 0.25);
        continue;
      }

      const dx = targetPx.x - e.x;
      const dy = targetPx.y - e.y;
      const dist = Math.hypot(dx, dy);

      if (dist <= moveDist) {
        const prevHex = e.currentHex;
        const prevProgress = e.progress;
        e.x = targetPx.x;
        e.y = targetPx.y;
        e.currentHex = targetHex;
        e.pathIndex++;
        e.progress += 1;
        moveDist -= dist;

        // S2R-C04 迴路沙漏: every 10 hex steps apply 50% Chill for 1.0s (no short root, max 3x per enemy per wave)
        if (state.relics.includes('S2R-C04') && e.hp > 0) {
          const prevTier = Math.floor(prevProgress / 10);
          const curTier = Math.floor(e.progress / 10);
          if (curTier > prevTier && curTier <= 3) {
            const cap = e.archetype === 'UNSTOPPABLE' ? 0.25 : 0.5;
            e.chillRatio = Math.max(e.chillRatio, cap);
            e.chillRemaining = Math.max(e.chillRemaining, 1.0);
            pushVisual(state, {
              kind: 'float_text',
              color: '#7dd3fc',
              x1: e.x,
              y1: e.y - 0.5,
              text: '⏳ 緩速',
              duration: 0.7,
            });
          }
        }

        const hk = hexKey(targetHex);
        const tile = state.tiles[hk];
        const steppedSlate = state.slates?.[hk];

        // Zero-damage path spatial slates on hex entry: slate_stasis & slate_bend
        if (e.hp > 0 && steppedSlate === 'slate_stasis') {
          tryTriggerSlateStasis(state, e, targetHex);
        } else if (e.hp > 0 && steppedSlate === 'slate_bend') {
          const targetIdx = e.pathIndex - 1;
          const bendPrev = e.path[targetIdx - 1];
          const bendNext = e.path[targetIdx + 1];
          if (
            bendPrev &&
            bendNext &&
            (targetHex.q - bendPrev.q !== bendNext.q - targetHex.q ||
              targetHex.r - bendPrev.r !== bendNext.r - targetHex.r)
          ) {
            e.bendImbalanceRemaining = Math.max(e.bendImbalanceRemaining ?? 0, 3.5);
            markSpatialImbalance(state, e);
            pushVisual(state, {
              kind: 'ring',
              color: '#f59e0b',
              x1: e.x,
              y1: e.y,
              hexes: [targetHex],
              duration: 0.36,
            });
            pushVisual(state, {
              kind: 'float_text',
              color: '#fbbf24',
              x1: e.x,
              y1: e.y - 0.5,
              text: '📐 急彎失衡!',
              duration: 0.85,
            });
          }
        }

        // S2R-C08 逆行指針: push enemy back 1 hex once per enemy per checkpoint
        if (
          state.relics.includes('S2R-C08') &&
          tile === 'checkpoint' &&
          !e.triggeredCheckpoints?.includes(hk)
        ) {
          if (!e.triggeredCheckpoints) e.triggeredCheckpoints = [];
          e.triggeredCheckpoints.push(hk);
          const backIdx = Math.max(0, e.pathIndex - 2);
          const backHex = e.path[backIdx]!;
          const backPx = axialToUnitPixel(backHex);
          e.pathIndex = backIdx + 1;
          e.x = backPx.x;
          e.y = backPx.y;
          e.currentHex = backHex;
          e.progress = Math.max(0, e.progress - 1);
          e.straightSteps = 0;
          pushVisual(state, {
            kind: 'float_text',
            color: '#fde047',
            x1: backPx.x,
            y1: backPx.y - 0.5,
            text: '⏪ 回推!',
            duration: 0.9,
          });
          break;
        }

        const newDir = hexDirectionIndex(prevHex, targetHex);
        if (newDir !== -1) {
          if (e.lastMoveDir !== -1 && newDir !== e.lastMoveDir) {
            e.straightSteps = 0;
            e.recentTurnTimer = 1.0;
            if (state.relics.includes('S2R-C01')) {
              e.vulnRemaining = Math.max(e.vulnRemaining ?? 0, 2.0);
            }
          } else {
            e.straightSteps++;
          }
          e.lastMoveDir = newDir;
        }

        if (e.archetype === 'BOSS_PHASEWEAVER' && e.hp > 0) {
          e.bossStepCounter++;
          if (e.bossStepCounter >= 6 && e.pathIndex + 2 < e.path.length) {
            e.bossStepCounter = 0;
            const targetIdx = Math.min(e.path.length - 1, e.pathIndex + 3);
            const leapTarget = e.path[targetIdx]!;
            let crossesWarp = false;
            for (let si = Math.max(0, e.pathIndex - 1); si < targetIdx; si++) {
              if (hexDistance(e.path[si]!, e.path[si + 1]!) > 1) {
                crossesWarp = true;
                break;
              }
            }
            let wallsCrossed = 0;
            if (!crossesWarp) {
              const line = hexLineBetween(e.currentHex, leapTarget);
              for (const h of line) {
                if (isObstacleTile(state.tiles[hexKey(h)])) wallsCrossed++;
              }
            }
            const lp = axialToUnitPixel(leapTarget);
            pushVisual(state, {
              kind: 'beam',
              color: '#22d3ee',
              x1: e.x,
              y1: e.y,
              x2: lp.x,
              y2: lp.y,
              duration: 0.4,
            });
            e.x = lp.x;
            e.y = lp.y;
            e.currentHex = leapTarget;
            e.pathIndex = targetIdx;
            e.progress += 3;
            if (wallsCrossed > 0) {
              const dmg = e.maxHp * 0.06 * wallsCrossed;
              dealDamageToEnemy(state, e, dmg, { sourceTower: null, isTrueDamage: true });
              pushVisual(state, {
                kind: 'float_text',
                color: '#22d3ee',
                x1: e.x,
                y1: e.y - 0.5,
                text: `相位撞牆 -${Math.round(dmg)}`,
                duration: 1.0,
              });
            }
            break;
          }
        }
      } else {
        e.x += (dx / dist) * moveDist;
        e.y += (dy / dist) * moveDist;
        e.progress += moveDist / Math.sqrt(3);
        moveDist = 0;
      }
    }

    if (e.hp <= 0) {
      state.enemies.splice(i, 1);
      continue;
    }

    if (e.pathIndex >= e.path.length) {
      state.enemies.splice(i, 1);
      state.totalLeaks++;
      if (e.isBoss) {
        state.hp = 0;
      } else {
        const waveDef = getWaveDefForState(state);
        const heavyLeakBonus = !waveDef?.isBoss && state.spire?.activeAffixes?.includes('heavy_leak') ? 1 : 0;
        let dmg = waveDef?.isBoss ? 1 : e.leakCost + heavyLeakBonus;
        if (state.tempShield > 0) {
          const absorbed = Math.min(state.tempShield, dmg);
          state.tempShield -= absorbed;
          dmg -= absorbed;
        }
        state.hp = Math.max(0, state.hp - dmg);
      }
      pushSound(state, 'leak');
      if (state.hp <= 0) {
        state.phase = 'DEFEAT';
        pruneDeadEnemies(state);
        return;
      }
    }
  }

  // 5. Tower firing + immediate dead-enemy pruning (ensures 0 ghost enemies at tick end)
  for (const tower of state.towers) {
    if (tower.cooldown > 0) tower.cooldown -= dt;
    if (tower.cooldown <= 0) {
      tower.lastShotCrit = false;
      const fired = fireTower(state, tower);
      if (fired) {
        let cd = 1 / getTowerAttackSpeed(tower, state);
        if (tower.lastShotCrit && hasRelic(state, 'RL-26')) {
          cd *= 0.8;
        }
        tower.cooldown = cd;
      }
      tower.lastShotCrit = false;
    }
  }
  pruneDeadEnemies(state);

  // 6. Check Wave Clear
  if (state.spawnQueue.length === 0 && state.enemies.length === 0) {
    const waveDef = getWaveDefForState(state)!;
    const goldMult = state.map.modifier?.goldMult ?? 1;
    state.gold += Math.round(waveDef.clearGold * goldMult);
    state.hazards = [];

    if (state.spire) {
      handleSpireWaveClear(state, openSpireRewardDraft);
    } else if (state.endlessMode) {
      if (waveDef.isBoss) {
        openRewardDraft(state, 'elite');
      } else {
        pushSound(state, 'wave_clear');
        beginNextWaveBuildPhase(state);
      }
    } else if (state.wave >= state.map.waves.length) {
      state.phase = 'VICTORY';
      pushSound(state, 'victory');
    } else if (waveDef.isBoss) {
      openRewardDraft(state, 'map_clear');
    } else if (waveDef.isElite || state.wave % 5 === 0) {
      openRewardDraft(state, 'elite');
    } else {
      pushSound(state, 'wave_clear');
      beginNextWaveBuildPhase(state);
    }
  }
}
