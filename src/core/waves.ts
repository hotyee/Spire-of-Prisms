import { applySculptorHexStepDamage } from './schools';
import { handleSpireWaveClear } from './spire';
import {
  applyShattererOathImmediate,
  drawSpire2RelicChoices,
  getAvailableSpire2RelicIds,
  getBlackMarketExtraSlateCount,
  getBlackMarketPriceMult,
  SPIRE2_RELICS_BY_ID,
} from './spire2-relics';
import { pruneOrphanFusions, resolveTerrainReaction } from './spire2-world';
import { createTerraformCard, generateTerraformChoices } from './terraform';
import {
  applyElementalPayloads,
  dealDamageToEnemy,
  fireTower,
  getTowerModifierBonusForEnemy,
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
} from './data';
import {
  axialToUnitPixel,
  hexDirectionIndex,
  hexDistance,
  hexEquals,
  hexKey,
  hexLineBetween,
  hexNeighbors,
} from './hex';
import { SeededRNG } from './rng';
import {
  getTowerAttackSpeed,
  getTowerEffectiveness,
  hasFeature,
  hasRelic,
  isHexOnOuterRing,
  pushSound,
  pushVisual,
  withRng,
} from './state';
import type { GameState, WaveDef } from './types';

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
  const hpMult = (state.map.modifier?.hpMult ?? 1) * (asc >= 1 ? 1.12 : 1);
  const phaserCountMult = state.map.modifier?.phaserCountMult ?? 1;

  state.spawnQueue = [];
  for (const g of waveDef.groups) {
    const unitCount = g.archetype === 'PHASER' ? Math.max(1, Math.round(g.count * phaserCountMult)) : g.count;
    const unitHp = Math.max(1, Math.round(g.hpPerUnit * hpMult));
    for (let i = 0; i < unitCount; i++) {
      state.spawnQueue.push({
        time: g.delay + i * g.interval,
        archetype: g.archetype,
        hp: unitHp,
      });
    }
  }

  // Ascension 2+: Elite waves (W5 / W8) gain +1 additional HERALD escort
  if (asc >= 2 && (waveDef.isElite || state.wave === 5 || state.wave === 8)) {
    const existingHerald = waveDef.groups.find((g) => g.archetype === 'HERALD');
    const baseHeraldHp = existingHerald ? existingHerald.hpPerUnit : waveDef.groups[0]!.hpPerUnit * 3;
    state.spawnQueue.push({
      time: 0.5,
      archetype: 'HERALD',
      hp: Math.max(1, Math.round(baseHeraldHp * hpMult)),
    });
  }

  // Ascension 10: Map 3 Final Boss spawns with +1 additional HERALD aura guard immediately
  if (asc >= 10 && state.mapIndex === 2 && waveDef.isBoss) {
    const existingHerald = waveDef.groups.find((g) => g.archetype === 'HERALD');
    const baseHeraldHp = existingHerald ? existingHerald.hpPerUnit : 9200;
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

  // 3. Spire Black Market exclusive: Runic Floor Slate(s) + 1 Terrain/Checkpoint card!
  if (state.spire) {
    const slateCount = 1 + getBlackMarketExtraSlateCount(state);
    for (let si = 0; si < slateCount; si++) {
      const slateCard = createTerraformCard(state, 'slate');
      items.push({
        kind: 'terraform',
        id: slateCard.uid,
        price: Math.round(65 * priceMult),
        purchased: false,
        terraformCard: slateCard,
      });
    }
    const landCard = generateTerraformChoices(state, 1, rng.next() < 0.45 ? 'checkpoint' : 'terrain')[0];
    if (landCard) {
      items.push({
        kind: 'terraform',
        id: landCard.uid,
        price: Math.round(55 * priceMult),
        purchased: false,
        terraformCard: landCard,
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
    if (state.hp >= state.maxHp) return false;
    state.gold -= item.price;
    state.hp = Math.min(state.maxHp, state.hp + ECONOMY.shopHealAmount);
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
  cleanupTempTerrain(state);
  state.spawnQueue = [];
  state.phase = 'PLACE_5';
  pushSound(state, 'wave_start');
}

function cleanupTempTerrain(state: GameState): void {
  if (state.tempTerrainKeys && state.tempTerrainKeys.length > 0) {
    for (const tk of state.tempTerrainKeys) {
      delete state.terrain[tk];
    }
    state.tempTerrainKeys = [];
    pruneOrphanFusions(state);
  }
}

function pruneDeadEnemies(state: GameState): void {
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    if (state.enemies[i]!.hp <= 0) {
      state.enemies.splice(i, 1);
    }
  }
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

  // 4. Status ticks & movement for each enemy
  const pathLengthBonus = hasRelic(state, 'RL-01') ? Math.floor((state.path.length - 1) / 10) * 0.12 : 0;
  const hasPermafrostPlague = state.towers.some((t) => t.awakeningId === 'AW-BG');

  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const e = state.enemies[i]!;
    if (e.hp <= 0) {
      state.enemies.splice(i, 1);
      continue;
    }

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
    if (e.collapseCooldown && e.collapseCooldown > 0) e.collapseCooldown = Math.max(0, e.collapseCooldown - dt);
    if (e.prismMarkRemaining && e.prismMarkRemaining > 0) {
      e.prismMarkRemaining = Math.max(0, e.prismMarkRemaining - dt);
    }

    if (e.burnRemaining > 0) {
      e.burnRemaining = Math.max(0, e.burnRemaining - dt);
      const burnRelicMult = hasRelic(state, 'RL-22') ? 1.3 : 1.0;
      dealDamageToEnemy(state, e, e.burnDps * dt * (1 + pathLengthBonus) * burnRelicMult, {
        sourceTower: null,
        isFireDamage: true,
      });
      if (e.hp <= 0) {
        state.enemies.splice(i, 1);
        continue;
      }
    }

    if (e.poisonStacks.length > 0) {
      let poisonTick = 0;
      const pausePoisonDecay = hasPermafrostPlague && e.freezeRemaining > 0;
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
        dealDamageToEnemy(state, e, poisonTick * (1 + pathLengthBonus) + extraToxicDetonation, {
          sourceTower: null,
          isTrueDamage: true,
        });
        if (e.hp <= 0) {
          state.enemies.splice(i, 1);
          continue;
        }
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

    const curHexKey = hexKey(e.currentHex);
    const curTerrain = state.terrain[curHexKey];
    if (curTerrain === 'lava') {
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

    // M3/Spire 2.0: Checkpoints are pure maze-routing waypoints (extra affix effects removed).

    // M3 Spire: Runic Path Slates (vuln / shatter / catalyze)
    const curSlate = state.slates?.[curHexKey];
    if (curSlate === 'slate_vuln') {
      if ((e.vulnRemaining ?? 0) < 1.0) {
        pushVisual(state, {
          kind: 'ring',
          color: '#f59e0b',
          x1: e.x,
          y1: e.y,
          hexes: [e.currentHex],
          duration: 0.32,
        });
      }
      e.vulnRemaining = Math.max(e.vulnRemaining ?? 0, 3.5);
      e.vulnBonus = Math.max(e.vulnBonus ?? 0.25, 0.35);
    } else if (curSlate === 'slate_shatter') {
      if (e.chillRemaining < 1.0) {
        pushVisual(state, {
          kind: 'ring',
          color: '#38bdf8',
          x1: e.x,
          y1: e.y,
          hexes: [e.currentHex],
          duration: 0.36,
        });
      }
      const cap = e.archetype === 'UNSTOPPABLE' ? 0.25 : 0.45;
      e.chillRatio = Math.max(e.chillRatio, cap);
      e.chillRemaining = Math.max(e.chillRemaining, 3.0);
    } else if (curSlate === 'slate_catalyze' && (e.slateCatalyzeCd ?? 0) <= 0) {
      e.slateCatalyzeCd = 2.5;
      const pDps = Math.max(6, Math.round(e.maxHp * (e.isBoss ? 0.004 : 0.015)));
      const remPoison = e.poisonStacks.reduce((acc, s) => acc + s.dps * s.remaining, 0);
      if (remPoison > 0) {
        const neighbors = hexNeighbors(e.currentHex);
        const hasAdjEcho = neighbors.some((n) => state.slates?.[hexKey(n)] === 'slate_echo');
        const hasAdjHaste = neighbors.some((n) => state.slates?.[hexKey(n)] === 'slate_path_haste');
        const hasAdjAxis = neighbors.some((n) => state.slates?.[hexKey(n)] === 'slate_axis');
        const outerMult = state.relics.includes('S2R-C12') && isHexOnOuterRing(state, e.currentHex) ? 1.25 : 1;
        const sundialMult = state.relics.includes('S2R-B02') ? 1.35 : 1;
        const fusedCount = state.fusedTerrain ? Object.keys(state.fusedTerrain).length : 0;
        const notchMult = state.relics.includes('S2R-S03') ? 1 + Math.min(0.8, fusedCount * 0.2) : 1;
        const burst = Math.max(
          1,
          remPoison *
            0.4 *
            (hasAdjEcho ? 1.35 : 1) *
            (hasAdjHaste ? 1.25 : 1) *
            (hasAdjAxis ? 1.2 : 1) *
            outerMult *
            sundialMult *
            notchMult,
        );
        pushVisual(state, {
          kind: 'ring',
          color: '#f97316',
          x1: e.x,
          y1: e.y,
          hexes: [e.currentHex],
          duration: 0.4,
        });
        pushVisual(state, {
          kind: 'float_text',
          color: '#fb923c',
          x1: e.x,
          y1: e.y - 0.55,
          text: `🔥 催化引爆 ${Math.round(burst)}!`,
          duration: 1.1,
        });
        dealDamageToEnemy(state, e, burst, { sourceTower: null, isTrueDamage: true, fromDeathChain: true });
        if (e.hp <= 0) {
          state.enemies.splice(i, 1);
          continue;
        }
        if (e.poisonStacks.length < 12) {
          e.poisonStacks.push({ dps: pDps, remaining: 4.5 });
        }
      } else {
        for (let ps = 0; ps < 2; ps++) {
          if (e.poisonStacks.length < 12) {
            e.poisonStacks.push({ dps: pDps, remaining: 4.5 });
          }
        }
        pushVisual(state, {
          kind: 'ring',
          color: '#84cc16',
          x1: e.x,
          y1: e.y,
          hexes: [e.currentHex],
          duration: 0.36,
        });
        pushVisual(state, {
          kind: 'float_text',
          color: '#a3e635',
          x1: e.x,
          y1: e.y - 0.55,
          text: '☠️ 劇毒 +2',
          duration: 0.9,
        });
      }
    }

    e.aliveTime = (e.aliveTime ?? 0) + dt;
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

    if (e.chillRemaining > 0) {
      e.chillRemaining = Math.max(0, e.chillRemaining - dt);
      if (e.chillRemaining === 0) e.chillRatio = 0;
    }
    if (e.shockRemaining > 0) {
      e.shockRemaining = Math.max(0, e.shockRemaining - dt);
      if (e.shockRemaining === 0) e.shockBonus = 0;
    }
    if (e.shatterRemaining > 0) {
      e.shatterRemaining = Math.max(0, e.shatterRemaining - dt);
      if (e.shatterRemaining === 0) e.shatterAmount = 0;
    }
    if ((e.vulnRemaining ?? 0) > 0) {
      e.vulnRemaining = Math.max(0, (e.vulnRemaining ?? 0) - dt);
      if (e.vulnRemaining <= 0) {
        e.vulnBonus = undefined;
      }
    }
    if ((e.slateCatalyzeCd ?? 0) > 0) {
      e.slateCatalyzeCd = Math.max(0, (e.slateCatalyzeCd ?? 0) - dt);
    }
    if ((e.terrainReactionCd ?? 0) > 0) {
      e.terrainReactionCd = Math.max(0, (e.terrainReactionCd ?? 0) - dt);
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
    const curFused = state.fusedTerrain?.[curHexKey];
    const terrainSpeedMult =
      curFused === 'stasis_bog' ? 0.6 : curTerrain === 'mire' ? 0.75 : curTerrain === 'ice_slide' ? 1.35 : 1.0;
    const activeAffixes = state.spire?.activeAffixes;
    const baseChill = e.archetype === 'UNSTOPPABLE' ? Math.min(0.25, e.chillRatio) : e.chillRatio;
    const effectiveChill = activeAffixes?.includes('cursed_path') ? baseChill * 0.75 : baseChill;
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

        applySculptorHexStepDamage(state, e, targetHex, (target, amount) => {
          if (amount > 0) {
            dealDamageToEnemy(state, target, amount, {
              sourceTower: null,
              isTrueDamage: true,
              fromDeathChain: true,
            });
          }
        });
        const hk = hexKey(targetHex);
        const fused = state.fusedTerrain?.[hk];
        const terr = state.terrain?.[hk];
        const tile = state.tiles[hk];

        // Track riftAmpStacks & non-Sculptor terrain status effects (3-status model)
        if (e.hp > 0 && state.schoolId !== 'sculptor') {
          if (terr === 'lava' || fused === 'magma_core') {
            e.vulnRemaining = Math.max(e.vulnRemaining ?? 0, fused === 'magma_core' ? 4.0 : 2.5);
          } else if (terr === 'mire' || fused === 'stasis_bog') {
            const pDps = Math.max(4, Math.round(e.maxHp * 0.015));
            const stacksToAdd = fused === 'stasis_bog' ? 2 : 1;
            for (let ps = 0; ps < stacksToAdd; ps++) {
              if (e.poisonStacks.length < 12) {
                e.poisonStacks.push({ dps: pDps, remaining: 4.5 });
              }
            }
          }
          if (terr === 'lava' || terr === 'mire' || Boolean(fused)) {
            e.riftAmpStacks = Math.min(6, (e.riftAmpStacks ?? 0) + 1);
          }
          if (state.slates?.[hk] === 'slate_rift_amp' && (e.riftAmpStacks ?? 0) > 0) {
            const riftDmg = Math.round(Math.max(12, e.maxHp * 0.015) * (e.riftAmpStacks ?? 0));
            dealDamageToEnemy(state, e, riftDmg, {
              sourceTower: null,
              isTrueDamage: true,
              fromDeathChain: true,
            });
            pushVisual(state, {
              kind: 'float_text',
              color: '#fb7185',
              x1: e.x,
              y1: e.y - 0.5,
              text: `裂谷 ${riftDmg}`,
              duration: 0.8,
            });
          }
        }

        if (e.hp > 0) {
          const stepNeighbors = hexNeighbors(targetHex);
          const auraReady = (e.terrainReactionCd ?? 0) <= 0;
          const hasAdjPlateau =
            auraReady &&
            stepNeighbors.some((n) => {
              const nk = hexKey(n);
              return state.tiles[nk] === 'plateau' || (state.elevation?.[nk] ?? 0) >= 1;
            });
          const hasAdjPrismOrAxis =
            auraReady &&
            stepNeighbors.some((n) => {
              const nk = hexKey(n);
              return state.tiles[nk] === 'ancient_prism' || state.slates?.[nk] === 'slate_axis';
            });
          const reaction = resolveTerrainReaction({
            hasLavaOrMagma: terr === 'lava' || fused === 'magma_core',
            hasMireOrStasis: terr === 'mire' || fused === 'stasis_bog',
            hasSteamVent: fused === 'steam_vent',
            hasPlateau: auraReady && (tile === 'plateau' || hasAdjPlateau),
            hasPrismOrAxis:
              auraReady &&
              (tile === 'ancient_prism' || state.slates?.[hk] === 'slate_axis' || hasAdjPrismOrAxis),
            isChilled: e.chillRemaining > 0,
            isPoisoned: e.poisonStacks.length > 0,
            isVuln: (e.vulnRemaining ?? 0) > 0,
            maxHp: e.maxHp,
            isBoss: e.isBoss,
          });
          if (reaction) {
            if (reaction.id === 'cryo_shatter' || reaction.id === 'astral_chain') {
              e.terrainReactionCd = 2.0;
            }
            const neighbors = stepNeighbors;
            const hasAdjEcho = neighbors.some((n) => state.slates?.[hexKey(n)] === 'slate_echo');
            const hasAdjHaste = neighbors.some((n) => state.slates?.[hexKey(n)] === 'slate_path_haste');
            const hasAdjAxis = neighbors.some((n) => state.slates?.[hexKey(n)] === 'slate_axis');
            const outerMult = state.relics.includes('S2R-C12') && isHexOnOuterRing(state, targetHex) ? 1.25 : 1;
            const pulseMult = state.pulsedHexes?.includes(hk) ? 1.3 : 1;
            const sundialMult = state.relics.includes('S2R-B02') ? 1.35 : 1;
            const fusedCount = state.fusedTerrain ? Object.keys(state.fusedTerrain).length : 0;
            const notchMult = state.relics.includes('S2R-S03') ? 1 + Math.min(0.8, fusedCount * 0.2) : 1;
            const rulerMult =
              state.relics.includes('S2R-T01') && state.map.checkpoints.length > 0
                ? 1 + state.map.checkpoints.length * 0.08
                : 1;
            const bonus = Math.round(
              reaction.bonusTrueDamage *
                pulseMult *
                sundialMult *
                notchMult *
                rulerMult *
                (hasAdjEcho ? 1.35 : 1) *
                (hasAdjHaste ? 1.25 : 1) *
                (hasAdjAxis ? 1.2 : 1) *
                outerMult,
            );
            if (bonus > 0) {
              dealDamageToEnemy(state, e, bonus, {
                sourceTower: null,
                isTrueDamage: true,
                fromDeathChain: true,
              });
            }
            if (reaction.id === 'thermal_shock') {
              e.vulnRemaining = Math.max(e.vulnRemaining ?? 0, 3.0);
            }
            if (reaction.splashRadius > 0 && bonus > 0) {
              const splashDmg = Math.round(bonus * 0.65);
              for (const other of state.enemies) {
                if (other.id !== e.id && other.hp > 0 && hexDistance(other.currentHex, targetHex) <= reaction.splashRadius) {
                  dealDamageToEnemy(state, other, splashDmg, {
                    sourceTower: null,
                    isTrueDamage: true,
                    fromDeathChain: true,
                  });
                }
              }
              pushVisual(state, {
                kind: 'ring',
                color: '#84cc16',
                x1: e.x,
                y1: e.y,
                hexes: [targetHex],
                duration: 0.4,
              });
              pushVisual(state, {
                kind: 'float_text',
                color: '#a3e635',
                x1: e.x,
                y1: e.y - 0.5,
                text: `💥 毒焰 ${bonus}`,
                duration: 0.9,
              });
            } else if (reaction.chainTargets > 0 && bonus > 0) {
              const chainCandidates = state.enemies
                .filter((other) => other.id !== e.id && other.hp > 0 && hexDistance(other.currentHex, targetHex) <= 3)
                .sort((a, b) => hexDistance(a.currentHex, targetHex) - hexDistance(b.currentHex, targetHex))
                .slice(0, reaction.chainTargets);
              const chainDmg = Math.round(bonus * 0.75);
              for (const target of chainCandidates) {
                dealDamageToEnemy(state, target, chainDmg, {
                  sourceTower: null,
                  isTrueDamage: true,
                  fromDeathChain: true,
                });
                pushVisual(state, {
                  kind: 'beam',
                  color: '#38bdf8',
                  x1: e.x,
                  y1: e.y,
                  x2: target.x,
                  y2: target.y,
                  duration: 0.3,
                });
              }
              pushVisual(state, {
                kind: 'float_text',
                color: '#7dd3fc',
                x1: e.x,
                y1: e.y - 0.5,
                text: `⚡ 星鏈 ${bonus}`,
                duration: 0.9,
              });
            } else if (bonus > 0) {
              pushVisual(state, {
                kind: 'float_text',
                color: reaction.id === 'cryo_shatter' ? '#bae6fd' : '#fdba74',
                x1: e.x,
                y1: e.y - 0.5,
                text: reaction.id === 'cryo_shatter' ? `❄ 冰碎 ${bonus}` : `💨 熱震 ${bonus}`,
                duration: 0.85,
              });
            }
          }
        }

        if (e.hp <= 0) {
          break;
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
        let dmg = waveDef?.isBoss ? 1 : e.leakCost;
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
    cleanupTempTerrain(state);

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
